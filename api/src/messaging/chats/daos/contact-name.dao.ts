import { Repository } from "typeorm";
import { inject, singleton } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { ContactName } from "../entities/contact-name.entity.js";

@singleton()
export class ContactNameDao extends TenantScopedDao<ContactName> {
  constructor(@inject(repositoryToken(ContactName)) repository: Repository<ContactName>) {
    super(repository);
  }

  async saveName(phone: string, name: string): Promise<void> {
    await this.repository.upsert({ tenantId: this.currentTenantId(), phone, name }, ["tenantId", "phone"]);
  }

  async findName(phone: string): Promise<string | null> {
    const row = await this.scoped("contact").andWhere("contact.phone = :phone", { phone }).getOne();
    return row?.name ?? null;
  }
}
