import AppDataSource from "../../src/core/config/data-source.js";
import { Local } from "../../src/app_platform/local/entities/local.entity.js";
import { LocalDao } from "../../src/app_platform/local/daos/local.dao.js";
import { LocalService } from "../../src/app_platform/local/services/local.service.js";
import { InventoryItem } from "../../src/commerce/inventory/entities/inventory-item.entity.js";
import { InventoryItemDao } from "../../src/commerce/inventory/daos/inventory-item.dao.js";
import { InventoryMovement } from "../../src/commerce/inventory/entities/inventory-movement.entity.js";
import { InventoryMovementDao } from "../../src/commerce/inventory/daos/inventory-movement.dao.js";
import { InventoryReservation } from "../../src/commerce/inventory/entities/inventory-reservation.entity.js";
import { InventoryReservationDao } from "../../src/commerce/inventory/daos/inventory-reservation.dao.js";
import { InventoryReservationService } from "../../src/commerce/inventory/services/inventory-reservation.service.js";
import { InventoryService } from "../../src/commerce/inventory/services/inventory.service.js";
import { PriceListItem } from "../../src/commerce/price-list/entities/price-list-item.entity.js";
import { PriceListDao } from "../../src/commerce/price-list/daos/price-list.dao.js";
import { RepairNote } from "../../src/commerce/repair-notes/entities/repair-note.entity.js";
import { RepairNoteDao } from "../../src/commerce/repair-notes/daos/repair-note.dao.js";
import { RepairNoteDevice } from "../../src/commerce/repair-notes/entities/repair-note-device.entity.js";
import { RepairNoteDeviceDao } from "../../src/commerce/repair-notes/daos/repair-note-device.dao.js";
import { RepairNoteItem } from "../../src/commerce/repair-notes/entities/repair-note-item.entity.js";
import { RepairNoteItemDao } from "../../src/commerce/repair-notes/daos/repair-note-item.dao.js";
import { RepairNotePayment } from "../../src/commerce/repair-notes/entities/repair-note-payment.entity.js";
import { RepairNotePaymentDao } from "../../src/commerce/repair-notes/daos/repair-note-payment.dao.js";
import { RepairNoteServiceType } from "../../src/commerce/repair-notes/entities/repair-note-service-type.entity.js";
import { RepairNoteServiceTypeDao } from "../../src/commerce/repair-notes/daos/repair-note-service-type.dao.js";
import { RepairNoteDevicesService } from "../../src/commerce/repair-notes/services/repair-note-devices.service.js";
import { RepairNotePartsService } from "../../src/commerce/repair-notes/services/repair-note-parts.service.js";
import { RepairNotePaymentService } from "../../src/commerce/repair-notes/services/repair-note-payment.service.js";
import { RepairNoteService } from "../../src/commerce/repair-notes/services/repair-note.service.js";
import { ServiceType } from "../../src/commerce/service-types/entities/service-type.entity.js";
import { ServiceTypeDao } from "../../src/commerce/service-types/daos/service-type.dao.js";
import type { WhatsappAccountService } from "../../src/messaging/whatsapp/services/whatsapp-account.service.js";
import type { WhatsappNoteStatusNotifier } from "../../src/messaging/whatsapp/services/whatsapp-note-status-notifier.service.js";

import type { AuditLogService } from "../../src/core/audit/services/audit-log.service.js";

const noWhatsapp = { getDisplayPhoneNumber: async () => null } as unknown as WhatsappAccountService;

export function buildRepairNoteServices(
  whatsappAccountService = noWhatsapp,
  auditLog?: AuditLogService,
  notifyStatusChange: WhatsappNoteStatusNotifier["notifyStatusChange"] = async () => {},
): {
  notes: RepairNoteService;
  payments: RepairNotePaymentService;
} {
  const repo = AppDataSource.getRepository.bind(AppDataSource);
  const noteDao = new RepairNoteDao(repo(RepairNote));
  const itemDao = new InventoryItemDao(repo(InventoryItem));
  const reservationDao = new InventoryReservationDao(repo(InventoryReservation));
  const serviceTypeLinkDao = new RepairNoteServiceTypeDao(repo(RepairNoteServiceType));
  const localService = new LocalService(new LocalDao(repo(Local)));
  const inventory = new InventoryService(
    itemDao,
    new InventoryMovementDao(repo(InventoryMovement)),
    reservationDao,
  );
  const payments = new RepairNotePaymentService(
    noteDao,
    localService,
    new RepairNotePaymentDao(repo(RepairNotePayment)),
  );
  const notes = new RepairNoteService(
    noteDao,
    localService,
    serviceTypeLinkDao,
    new ServiceTypeDao(repo(ServiceType)),
    whatsappAccountService,
    { notifyStatusChange } as unknown as WhatsappNoteStatusNotifier,
    new RepairNoteDevicesService(new RepairNoteDeviceDao(repo(RepairNoteDevice)), serviceTypeLinkDao),
    new RepairNotePartsService(
      new RepairNoteItemDao(repo(RepairNoteItem)),
      inventory,
      new InventoryReservationService(reservationDao, inventory),
      itemDao,
      new PriceListDao(repo(PriceListItem)),
    ),
    payments,
    auditLog,
  );
  return { notes, payments };
}
