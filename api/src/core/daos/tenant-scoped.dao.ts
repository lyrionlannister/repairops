import { ObjectLiteral, Repository, SelectQueryBuilder } from "typeorm";
import { BaseDao } from "./base.dao.js";
import {
  BranchAccessError,
  getBranchScope,
  getCurrentTenantId,
} from "../tenancy/tenant-context.js";
import type { Page, PageRequest } from "../common/types/page.types.js";

/** Una fila sin taller (`tenantId` nulo) no la ve ninguno. */
type TenantOwned = { tenantId: string | null };

const idText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" || typeof value === "bigint"
    ? String(value)
    : "";

// Unico lugar donde un repository concreto construye una query sobre un
// modelo con tenant: todo metodo propio de un Dao hijo debe partir de
// `this.scoped()`, nunca de `this.repository.find()`/`createQueryBuilder()`
// directo, asi el filtro de tenant no depende de que cada autor se acuerde
// de ponerlo. Los metodos heredados de BaseDao ya quedan cubiertos aqui.
//
// Las entidades con sucursal (columna `localId`, u otra que declare el Dao hijo) ademas se acotan a las sucursales del
// usuario cuando el contexto trae un alcance (personal que no es owner): lecturas a su
// sucursal principal, escrituras a las suyas. El owner no tiene alcance y ve todas.
export abstract class TenantScopedDao<T extends ObjectLiteral & TenantOwned> extends BaseDao<T> {
  private readonly hasBranch: boolean;

  constructor(
    repository: Repository<T>,
    private readonly branchKey = "localId",
  ) {
    super(repository);
    this.hasBranch = repository.metadata.hasColumnWithPropertyPath(branchKey);
  }

  private branchOf(data: object): unknown {
    return (data as Record<string, unknown>)[this.branchKey];
  }

  protected scoped(alias = "entity"): SelectQueryBuilder<T> {
    const tenantId = getCurrentTenantId();
    const query = this.repository
      .createQueryBuilder(alias)
      .where(`${alias}.tenantId = :tenantId`, { tenantId });
    const branch = this.hasBranch ? getBranchScope() : null;
    if (branch) {
      if (branch.readIds.length === 0) query.andWhere("1 = 0");
      else
        query.andWhere(`${alias}.${this.branchKey} IN (:...readBranchIds)`, {
          readBranchIds: branch.readIds,
        });
    }
    return query;
  }

  // Recibe un builder que ya parte de `scoped()`: este helper solo agrega el corte de pagina.
  protected async paginate(query: SelectQueryBuilder<T>, request: PageRequest): Promise<Page<T>> {
    const [items, total] = await query
      .skip((request.page - 1) * request.pageSize)
      .take(request.pageSize)
      .getManyAndCount();
    return { items, total, page: request.page, pageSize: request.pageSize };
  }

  protected currentTenantId(): string {
    return getCurrentTenantId();
  }

  private canRead(entity: T): boolean {
    const branch = this.hasBranch ? getBranchScope() : null;
    return !branch || branch.readIds.includes(idText(this.branchOf(entity)));
  }

  // tenantId sale siempre del contexto (JWT), nunca del input: un tenantId
  // en el body no mueve la fila a otro taller (mass-assignment, OWASP A1).
  // id/publicId los descarta BaseDao.
  private withoutTenant(data: Partial<T>): Partial<T> {
    const { tenantId: _tenantId, ...rest } = data;
    return rest as Partial<T>;
  }

  override async create(data: Partial<T>): Promise<T> {
    const tenantId = getCurrentTenantId();
    const branch = this.hasBranch ? getBranchScope() : null;
    const fields = this.withoutTenant(data);
    if (branch) {
      const branchId = idText(this.branchOf(data) ?? branch.primaryId);
      if (!branch.writeIds.includes(branchId)) {
        throw new BranchAccessError("No tienes acceso a esa sucursal");
      }
      return super.create({ ...fields, [this.branchKey]: branchId, tenantId });
    }
    return super.create({ ...fields, tenantId });
  }

  override async findById(id: string | number): Promise<T | null> {
    const tenantId = getCurrentTenantId();
    const entity = await super.findById(id);
    if (!entity || entity.tenantId !== tenantId || !this.canRead(entity)) return null;
    return entity;
  }

  async findByIds(ids: Array<string | number>): Promise<Map<string, T>> {
    const unique = [...new Set(ids.map(idText))].filter((id) => id !== "");
    if (unique.length === 0) return new Map();
    const rows = await this.scoped().andWhere("entity.id IN (:...ids)", { ids: unique }).getMany();
    return new Map(rows.map((row) => [idText((row as { id?: unknown }).id), row]));
  }

  override async findOne(where: Partial<T>): Promise<T | null> {
    const tenantId = getCurrentTenantId();
    const entity = await super.findOne({ ...where, tenantId });
    return entity && this.canRead(entity) ? entity : null;
  }

  protected async findByKey(idempotencyKey: string): Promise<T | null> {
    return this.scoped()
      .andWhere("entity.idempotencyKey = :idempotencyKey", { idempotencyKey })
      .getOne();
  }

  override async findAll(): Promise<T[]> {
    if (this.hasBranch) return this.scoped().getMany();
    const tenantId = getCurrentTenantId();
    return this.repository.find({ where: this.where({ tenantId }) });
  }

  override async update(id: string | number, data: Partial<T>): Promise<T | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    const branch = this.hasBranch ? getBranchScope() : null;
    const newBranch = this.branchOf(data);
    if (branch && newBranch !== undefined && !branch.writeIds.includes(idText(newBranch))) {
      throw new BranchAccessError("No tienes acceso a esa sucursal");
    }
    return super.update(id, this.withoutTenant(data));
  }

  override async delete(id: string | number): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    return super.delete(id);
  }
}
