import { singleton } from "tsyringe";
import { UserDao } from "../../../identity/auth/daos/user.dao.js";
import { UserRoleDao } from "../../../identity/auth/daos/user-role.dao.js";
import { sendBillingNoticeEmail } from "../../../identity/auth/clients/resend.client.js";

export interface BillingNotice {
  subject: string;
  message: string;
  action: { label: string; url: string } | null;
}

// Avisos de cobro al/los dueños del taller del tenant en contexto.
@singleton()
export class BillingNoticeService {
  constructor(
    private userDao: UserDao,
    private userRoleDao: UserRoleDao,
  ) {}

  async notifyOwners(notice: BillingNotice): Promise<void> {
    const [users, roles] = await Promise.all([
      this.userDao.findAll(),
      this.userRoleDao.findAllOfTenant(),
    ]);
    const owners = users.filter(
      (user) => user.isActive && (roles.get(String(user.id)) ?? []).includes("owner"),
    );
    await Promise.all(
      owners.map((owner) =>
        sendBillingNoticeEmail({ to: owner.email, firstName: owner.firstName, ...notice }),
      ),
    );
  }
}
