import { singleton } from "tsyringe";
import type { EntityManager } from "typeorm";
import { RepairNoteDeviceDao } from "../daos/repair-note-device.dao.js";
import { RepairNoteServiceTypeDao } from "../daos/repair-note-service-type.dao.js";
import { RepairNoteDevice } from "../entities/repair-note-device.entity.js";
import { RepairNoteServiceType } from "../entities/repair-note-service-type.entity.js";
import type { RepairNote } from "../entities/repair-note.entity.js";
import type { RepairNoteWithDevices } from "../types/repair-note-input.types.js";
import { toDeviceView, type RepairNoteDeviceView } from "../utils/devices.js";

@singleton()
export class RepairNoteDevicesService {
  constructor(
    private repairNoteDeviceDao: RepairNoteDeviceDao,
    private repairNoteServiceTypeDao: RepairNoteServiceTypeDao,
  ) {}

  async getKnownBrands(): Promise<string[]> {
    return this.repairNoteDeviceDao.distinctBrands();
  }

  async withDevices(notes: RepairNote[]): Promise<RepairNoteWithDevices[]> {
    const noteIds = notes.map((n) => n.id);
    const [devices, links] = await Promise.all([
      this.repairNoteDeviceDao.findByRepairNoteIds(noteIds),
      this.repairNoteServiceTypeDao.findByRepairNoteIds(noteIds),
    ]);
    const typesByDevice = new Map<string, string[]>();
    for (const link of links) {
      typesByDevice.set(link.repairNoteDeviceId, [
        ...(typesByDevice.get(link.repairNoteDeviceId) ?? []),
        link.serviceTypeId,
      ]);
    }
    const byNote = new Map<string, RepairNoteDeviceView[]>();
    for (const device of devices) {
      const list = byNote.get(device.repairNoteId) ?? [];
      list.push(toDeviceView(device, typesByDevice.get(device.id) ?? []));
      byNote.set(device.repairNoteId, list);
    }
    return notes.map((note) => Object.assign(note, { devices: byNote.get(note.id) ?? [] }));
  }

  async withDevicesOne(note: RepairNote | null): Promise<RepairNoteWithDevices | null> {
    if (!note) return null;
    const [withDevices] = await this.withDevices([note]);
    return withDevices ?? null;
  }

  // Reemplaza los equipos de la nota (y, por CASCADE, sus tipos de servicio) dentro de
  // la transaccion del caller; el orden del arreglo es la posicion impresa en los tickets.
  async replaceDevices(
    manager: EntityManager,
    repairNoteId: string,
    tenantId: string,
    devices: RepairNoteDeviceView[],
  ): Promise<void> {
    await manager.delete(RepairNoteDevice, { repairNoteId, tenantId });
    const saved = await manager.save(
      devices.map(({ serviceTypeIds: _types, ...device }, position) =>
        manager.create(RepairNoteDevice, { ...device, tenantId, repairNoteId, position }),
      ),
    );
    const links = saved.flatMap((device, position) =>
      (devices[position]?.serviceTypeIds ?? []).map((serviceTypeId) =>
        manager.create(RepairNoteServiceType, {
          tenantId,
          repairNoteId,
          repairNoteDeviceId: device.id,
          serviceTypeId,
        }),
      ),
    );
    if (links.length > 0) await manager.save(links);
  }
}
