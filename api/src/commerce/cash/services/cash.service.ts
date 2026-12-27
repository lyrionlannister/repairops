import { singleton } from "tsyringe";
import type { Page, PageRequest } from "../../../core/common/types/page.types.js";
import AppDataSource from "../../../core/config/data-source.js";
import { Decimal } from "decimal.js";
import { CashSessionDao } from "../daos/cash-session.dao.js";
import { CashMovementDao } from "../daos/cash-movement.dao.js";
import { LocalService } from "../../../app_platform/local/services/local.service.js";
import { UserDao } from "../../../identity/auth/daos/user.dao.js";
import { UserRoleDao } from "../../../identity/auth/daos/user-role.dao.js";
import {
  effectivePermissionsFromSets,
  toPermissions,
} from "../../../identity/authz/permissions.js";
import { can, currentUserId } from "../../../identity/authz/access.js";
import { CashSession } from "../entities/cash-session.entity.js";
import {
  CashMovement,
  CashMovementMethod,
  CashMovementRelatedEntityType,
  CashMovementType,
} from "../entities/cash-movement.entity.js";
import { toMoney } from "../../../core/common/utils/money.js";
import { roundCashAmount } from "../utils/round-cash-amount.js";
import { buildCashSummary, buildVarianceStats, cashMethodTotals } from "../utils/cash-summary.js";
import type { CashCutRow, CashSummary, CashVarianceStats } from "../types/cash-report.types.js";
import type { CashMovementView } from "../types/cash-movement-view.types.js";
import { runIdempotent } from "../../../core/database/run-idempotent.js";
import { lockOpenCashSession } from "../utils/lock-open-session.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";

export interface RegisterCashMovementInput {
  cashSessionId: string;
  type: CashMovementType;
  method: CashMovementMethod;
  amount: number;
  note?: string | null;
  relatedEntityType?: CashMovementRelatedEntityType;
  relatedEntityId?: string | null;
  idempotencyKey?: string | null;
}

export interface CashCut {
  cut: CashCutRow;
  summary: CashSummary;
  movements: CashMovement[];
  expectedCash: string;
}

@singleton()
export class CashService {
  constructor(
    private sessionDao: CashSessionDao,
    private movementDao: CashMovementDao,
    private localService: LocalService,
    private userDao: UserDao,
    private userRoleDao: UserRoleDao,
    private auditLogService: AuditLogService,
  ) {}

  async getAllSessions(branchId?: string | null): Promise<CashSession[]> {
    return this.sessionDao.findAllOrdered(branchId);
  }

  async getSessionById(id: string): Promise<CashSession | null> {
    return this.sessionDao.findById(id);
  }

  async getOpenSession(localId: string): Promise<CashSession | null> {
    return this.sessionDao.findOpenByLocal(localId);
  }

  // Quien abre (y quien registra un movimiento) es siempre el usuario de la sesión: el cliente
  // no puede atribuir la operación a otra persona.
  async openSession(localId: string, openingBalance: Decimal.Value): Promise<CashSession> {
    const existing = await this.sessionDao.findOpenByLocal(localId);
    if (existing) {
      throw new BusinessError("Ya hay una sesión de caja abierta para este local");
    }
    const session = await this.sessionDao
      .create({
        localId,
        openingBalance: toMoney(openingBalance),
        openedByEmployeeId: currentUserId(),
        status: "open",
      })
      .catch((error: unknown) => {
        if ((error as { code?: string }).code === "23505") {
          throw new BusinessError("Ya hay una sesión de caja abierta para este local");
        }
        throw error;
      });
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.CASH_SESSION_OPENED,
      entity: "cash-session",
      entityId: session.publicId,
      details: { localId, openingBalance: toMoney(openingBalance) },
    });
    return session;
  }

  // Arqueo ciego: el esperado se calcula aqui, en el momento del cierre,
  // nunca antes (la pantalla no debe mostrarlo mientras la sesion esta
  // abierta). Dos puertas bloquean el cierre, en este orden: diferencia sin
  // motivo, o diferencia sobre el limite del tenant sin un autorizador con
  // rol owner (SPEC-fase3-pos-dinero.md). Si cualquiera de las dos
  // truena, la sesion se queda "open" -- mismo criterio que una Sale que no
  // pasa sus compuertas nunca llega a crearse.
  async closeSession(
    id: string,
    closingBalance: Decimal.Value,
    reason?: string | null,
    authorizedByEmployeeId?: string | null,
  ): Promise<CashSession> {
    const session = await this.sessionDao.findById(id);
    if (!session) throw new BusinessError("Sesión de caja no encontrada");
    if (session.status === "closed") throw new BusinessError("La sesión ya está cerrada");

    const local = await this.localService.getConfig();
    const maxUnauthorized = new Decimal(local.maxUnauthorizedCashVariance);
    const canAuthorize = authorizedByEmployeeId
      ? await this.canAuthorizeVariance(authorizedByEmployeeId)
      : false;

    const { cutNumber, updated, variance } = await AppDataSource.transaction(async (manager) => {
      const locked = await manager.findOne(CashSession, {
        where: { id: session.id, tenantId: session.tenantId },
        lock: { mode: "pessimistic_write" },
      });
      if (locked?.status !== "open") throw new BusinessError("La sesión ya está cerrada", 409);

      const cash = cashMethodTotals(
        await manager.findBy(CashMovement, {
          tenantId: session.tenantId,
          cashSessionId: session.id,
        }),
      ).efectivo;
      const expectedCashBalance = new Decimal(session.openingBalance)
        .plus(cash.income)
        .minus(cash.expense);
      const variance = new Decimal(closingBalance).minus(expectedCashBalance);
      if (!variance.isZero() && !reason) {
        throw new BusinessError("Hay una diferencia de caja: se requiere un motivo para cerrar");
      }
      if (variance.abs().greaterThan(maxUnauthorized)) {
        if (!authorizedByEmployeeId) {
          throw new BusinessError(
            `La diferencia supera el límite sin autorizar (${maxUnauthorized.toFixed(2)}): requiere autorización`,
          );
        }
        if (!canAuthorize) {
          throw new BusinessError(
            "Quien autoriza la diferencia debe poder autorizar diferencias de caja",
          );
        }
      }

      const cutNumber = await this.localService.consumeFolio("cut", manager);
      const updated = await this.sessionDao.closeIfOpen(
        id,
        {
          status: "closed",
          cutNumber,
          closingBalance: toMoney(closingBalance),
          closedAt: new Date(),
          variance: toMoney(variance),
          varianceReason: variance.isZero() ? null : (reason ?? null),
          varianceAuthorizedByEmployeeId: authorizedByEmployeeId ?? null,
          closedByEmployeeId: currentUserId(),
        },
        manager,
      );
      if (!updated) throw new BusinessError("La sesión ya está cerrada");
      return { cutNumber, updated, variance };
    });
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.CASH_SESSION_CLOSED,
      entity: "cash-session",
      entityId: updated.publicId,
      details: {
        localId: session.localId,
        cutNumber,
        variance: toMoney(variance),
        varianceReason: variance.isZero() ? null : (reason ?? null),
        varianceAuthorizedByEmployeeId: authorizedByEmployeeId ?? null,
      },
    });
    if (!variance.isZero() && authorizedByEmployeeId) {
      await this.auditLogService.recordForCurrentActor({
        action: AUDIT_ACTIONS.CASH_VARIANCE_AUTHORIZED,
        entity: "cash-session",
        entityId: updated.publicId,
        details: {
          localId: session.localId,
          variance: toMoney(variance),
          authorizedByEmployeeId,
        },
      });
    }
    return updated;
  }

  private async canAuthorizeVariance(employeeId: string): Promise<boolean> {
    const authorizer = await this.userDao.findById(employeeId);
    const roles = authorizer?.isActive ? await this.userRoleDao.findRolesOf(authorizer.id) : [];
    const granted = roles.flatMap((role) =>
      (role.rolePermissions ?? []).map((rolePermission) => rolePermission.permission),
    );
    return effectivePermissionsFromSets([toPermissions(granted)], false).has(
      "cash.authorize-variance",
    );
  }

  // El redondeo solo se aplica en efectivo -- tarjeta/transferencia siempre
  // liquidan el monto exacto. El monto ya redondeado es lo que se persiste,
  // para que el total de la sesion siempre cuadre con la suma registrada.
  async registerMovement(input: RegisterCashMovementInput): Promise<CashMovement> {
    const session = await this.sessionDao.findById(input.cashSessionId);
    if (!session) throw new BusinessError("Sesión de caja no encontrada");
    if (session.status !== "open") {
      throw new BusinessError("No se pueden registrar movimientos en una sesión cerrada");
    }

    let amount = toMoney(input.amount);
    if (input.method === "efectivo") {
      const local = await this.localService.getConfig();
      amount = roundCashAmount(amount, local.cashRoundingUnit);
    }

    const { idempotencyKey, ...payload } = input;
    return runIdempotent(
      idempotencyKey,
      payload,
      (key) => this.movementDao.findByIdempotencyKey(key),
      (idempotencyHash) =>
        AppDataSource.transaction(async (manager) => {
          if (!(await lockOpenCashSession(manager, { id: session.id }))) {
            throw new BusinessError("No se pueden registrar movimientos en una sesión cerrada");
          }
          return manager.save(
            manager.create(CashMovement, {
              tenantId: session.tenantId,
              cashSessionId: session.id,
              type: input.type,
              method: input.method,
              amount,
              note: input.note ?? null,
              relatedEntityType: input.relatedEntityType ?? "manual",
              relatedEntityId: input.relatedEntityId ?? null,
              createdByEmployeeId: currentUserId(),
              idempotencyKey: input.idempotencyKey ?? null,
              idempotencyHash,
            }),
          );
        }),
    );
  }

  async getMovements(cashSessionId: string): Promise<CashMovementView[] | null> {
    const session = await this.sessionDao.findById(cashSessionId);
    if (!session) return null;
    const movements = await this.movementDao.findBySession(cashSessionId);
    if (!this.hidesAmounts(session)) return movements;
    return movements.map((movement): CashMovementView =>
      movement.method === "efectivo" ? { ...movement, amount: null } : movement,
    );
  }

  async getSummary(cashSessionId: string): Promise<CashSummary | null> {
    const session = await this.sessionDao.findById(cashSessionId);
    if (!session) return null;
    const [movements, local] = await Promise.all([
      this.movementDao.findBySession(cashSessionId),
      this.localService.getConfig(),
    ]);
    return buildCashSummary(movements, {
      hideAmounts: this.hidesAmounts(session),
      timeZone: local.timeZone,
    });
  }

  async getCuts(branchId: string | null, limit = 50): Promise<CashCutRow[]> {
    return this.sessionDao.findClosedCuts({ branchId, limit });
  }

  async getCutsPage(branchId: string | null, request: PageRequest): Promise<Page<CashCutRow>> {
    const [items, total] = await Promise.all([
      this.sessionDao.findClosedCuts({
        branchId,
        limit: request.pageSize,
        offset: (request.page - 1) * request.pageSize,
      }),
      this.sessionDao.countClosedCuts(branchId),
    ]);
    return { items, total, page: request.page, pageSize: request.pageSize };
  }

  async getLastCut(branchId: string | null): Promise<CashCutRow | null> {
    const [last] = await this.sessionDao.findClosedCuts({ branchId, limit: 1 });
    return last ?? null;
  }

  async getVarianceStats(branchId: string | null): Promise<CashVarianceStats> {
    const local = await this.localService.getConfig();
    const cuts = await this.sessionDao.findClosedCuts({
      branchId,
      monthOf: { timeZone: local.timeZone },
    });
    const month = new Date().toLocaleDateString("en-CA", { timeZone: local.timeZone }).slice(0, 7);
    return buildVarianceStats(cuts, month);
  }

  async getCut(sessionId: string): Promise<CashCut | null> {
    const [cut] = await this.sessionDao.findClosedCuts({ sessionId, limit: 1 });
    if (!cut) return null;
    const [movements, local] = await Promise.all([
      this.movementDao.findBySession(sessionId),
      this.localService.getConfig(),
    ]);
    const cash = cashMethodTotals(movements).efectivo;
    return {
      cut,
      movements,
      summary: buildCashSummary(movements, { hideAmounts: false, timeZone: local.timeZone }),
      expectedCash: new Decimal(cut.openingBalance)
        .plus(cash.income)
        .minus(cash.expense)
        .toFixed(2),
    };
  }

  private hidesAmounts(session: CashSession): boolean {
    return session.status === "open" && !can("cash.authorize-variance");
  }
}
