import { singleton } from "tsyringe";
import type { EntityManager } from "typeorm";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { toMoney } from "../../../core/common/utils/money.js";
import { InventoryItemDao } from "../../inventory/daos/inventory-item.dao.js";
import { InventoryReservationService } from "../../inventory/services/inventory-reservation.service.js";
import { InventoryService } from "../../inventory/services/inventory.service.js";
import { lockInventoryItems } from "../../inventory/utils/lock-inventory-items.js";
import { PriceListDao } from "../../price-list/daos/price-list.dao.js";
import { assertInventoryPrices } from "../../pricing/assert-inventory-prices.js";
import { RepairNoteItemDao } from "../daos/repair-note-item.dao.js";
import { RepairNoteItem } from "../entities/repair-note-item.entity.js";
import type { RepairNoteItemInput } from "../types/repair-note-input.types.js";

// Refacciones de una nota: reservan stock mientras está abierta y lo descuentan de verdad
// cuando queda comprometida (ver isCommitted). Todo corre en la transacción del caller.
@singleton()
export class RepairNotePartsService {
  constructor(
    private repairNoteItemDao: RepairNoteItemDao,
    private inventoryService: InventoryService,
    private inventoryReservationService: InventoryReservationService,
    private itemDao: InventoryItemDao,
    private priceListDao: PriceListDao,
  ) {}

  async validatePrices(items: RepairNoteItemInput[]): Promise<void> {
    await assertInventoryPrices(this.itemDao, this.priceListDao, items);
  }

  async findByNote(
    repairNoteId: string,
  ): Promise<Array<RepairNoteItem & { itemName: string | null }>> {
    const items = await this.repairNoteItemDao.findByRepairNoteId(repairNoteId);
    const labels = await this.itemDao.findLabels(items.map((item) => item.inventoryItemId));
    return items.map((item) =>
      Object.assign(item, { itemName: labels.get(String(item.inventoryItemId))?.name ?? null }),
    );
  }

  async add(
    manager: EntityManager,
    repairNoteId: string,
    items: RepairNoteItemInput[],
    committed: boolean,
  ): Promise<void> {
    await lockInventoryItems(
      manager,
      items.map((item) => item.inventoryItemId),
    );
    for (const item of items) {
      if (committed) {
        await this.inventoryService.applyMovement(manager, {
          inventoryItemId: item.inventoryItemId,
          type: "out",
          quantity: item.quantity,
          relatedEntityType: "repair_note",
          relatedEntityId: repairNoteId,
        });
      }
      const saved = await manager.save(
        manager.create(RepairNoteItem, {
          tenantId: getCurrentTenantId(),
          repairNoteId,
          inventoryItemId: item.inventoryItemId,
          quantity: item.quantity,
          unitPrice: toMoney(item.unitPrice),
        }),
      );
      if (!committed) {
        await this.inventoryReservationService.reserve(manager, {
          relatedEntityType: "repair_note_item",
          relatedEntityId: saved.id,
          inventoryItemId: item.inventoryItemId,
          quantity: item.quantity,
        });
      }
    }
  }

  // Devuelve el stock ya descontado o suelta la reserva; no borra los renglones.
  async giveBack(
    manager: EntityManager,
    repairNoteId: string,
    committed: boolean,
    reason: string,
  ): Promise<void> {
    const items = await this.itemsOf(manager, repairNoteId);
    await lockInventoryItems(
      manager,
      items.map((item) => item.inventoryItemId),
    );
    for (const item of items) {
      if (committed) {
        await this.inventoryService.applyMovement(manager, {
          inventoryItemId: item.inventoryItemId,
          type: "in",
          quantity: item.quantity,
          relatedEntityType: "repair_note",
          relatedEntityId: repairNoteId,
          reason,
        });
      } else {
        await this.inventoryReservationService.release(manager, "repair_note_item", item.id);
      }
    }
  }

  async clear(manager: EntityManager, repairNoteId: string, committed: boolean): Promise<void> {
    await this.giveBack(
      manager,
      repairNoteId,
      committed,
      "Edición de nota: reverso de item anterior",
    );
    await manager.delete(RepairNoteItem, { repairNoteId, tenantId: getCurrentTenantId() });
  }

  // Mismo punto exacto donde se dispara el aviso de WhatsApp: la nota cruza a
  // "done"/"delivered" por primera vez.
  async consumeReserved(manager: EntityManager, repairNoteId: string): Promise<void> {
    const items = await this.itemsOf(manager, repairNoteId);
    await lockInventoryItems(
      manager,
      items.map((item) => item.inventoryItemId),
    );
    for (const item of items) {
      await this.inventoryReservationService.consume(
        manager,
        "repair_note_item",
        item.id,
        repairNoteId,
      );
    }
  }

  private itemsOf(manager: EntityManager, repairNoteId: string): Promise<RepairNoteItem[]> {
    return manager.find(RepairNoteItem, {
      where: { repairNoteId, tenantId: getCurrentTenantId() },
    });
  }
}
