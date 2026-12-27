import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../src/core/config/data-source.js";
import { runWithTenant } from "../../../src/core/tenancy/tenant-context.js";
import { ensureFixtureBranch, ensureFixtureTenant } from "../../support/tenant-fixture.subscriber.js";
import { Quote } from "../../../src/commerce/quotes/entities/quote.entity.js";
import { QuoteDao } from "../../../src/commerce/quotes/daos/quote.dao.js";
import { QuoteItem } from "../../../src/commerce/quotes/entities/quote-item.entity.js";
import { QuoteItemDao } from "../../../src/commerce/quotes/daos/quote-item.dao.js";
import { QuoteServiceType } from "../../../src/commerce/quotes/entities/quote-service-type.entity.js";
import { QuoteServiceTypeDao } from "../../../src/commerce/quotes/daos/quote-service-type.dao.js";
import { ServiceType } from "../../../src/commerce/service-types/entities/service-type.entity.js";
import { ServiceTypeDao } from "../../../src/commerce/service-types/daos/service-type.dao.js";
import { Customer } from "../../../src/commerce/customers/entities/customer.entity.js";
import { CustomerDao } from "../../../src/commerce/customers/daos/customer.dao.js";
import { RepairNote } from "../../../src/commerce/repair-notes/entities/repair-note.entity.js";
import { RepairNoteDao } from "../../../src/commerce/repair-notes/daos/repair-note.dao.js";
import { RepairNotePayment } from "../../../src/commerce/repair-notes/entities/repair-note-payment.entity.js";
import { RepairNotePaymentDao } from "../../../src/commerce/repair-notes/daos/repair-note-payment.dao.js";
import { BranchDiscountCap } from "../../../src/identity/branches/entities/branch-discount-cap.entity.js";
import { BranchDiscountCapDao } from "../../../src/identity/branches/daos/branch-discount-cap.dao.js";
import { Role } from "../../../src/identity/authz/entities/role.entity.js";
import { UserRoleAssignment } from "../../../src/identity/auth/entities/user-role.entity.js";
import { UserRoleDao } from "../../../src/identity/auth/daos/user-role.dao.js";
import { User } from "../../../src/identity/auth/entities/user.entity.js";
import { MessageTemplate } from "../../../src/messaging/message-templates/entities/message-template.entity.js";
import { MessageTemplateDao } from "../../../src/messaging/message-templates/daos/message-template.dao.js";
import { Notification } from "../../../src/messaging/notifications/entities/notification.entity.js";
import { NotificationDao } from "../../../src/messaging/notifications/daos/notification.dao.js";
import { WhatsappAccount } from "../../../src/messaging/whatsapp/entities/whatsapp-account.entity.js";
import { WhatsappAccountDao } from "../../../src/messaging/whatsapp/daos/whatsapp-account.dao.js";

describe("aislamiento por taller de los DAO hijos", () => {
  const base = Date.now();
  const tenantA = `${base}1`;
  const tenantB = `${base}2`;
  const branchA = `${base}3`;
  const asA = <T>(fn: () => Promise<T>): Promise<T> => runWithTenant(tenantA, fn);
  const asB = <T>(fn: () => Promise<T>): Promise<T> => runWithTenant(tenantB, fn);
  const repo = AppDataSource.getRepository.bind(AppDataSource);

  beforeAll(async () => {
    await AppDataSource.initialize();
    await ensureFixtureTenant(AppDataSource.manager, tenantA, tenantB);
    await ensureFixtureBranch(AppDataSource.manager, tenantA, branchA);
  });

  afterAll(() => AppDataSource.destroy());

  it("QuoteItemDao y QuoteServiceTypeDao no devuelven los renglones de una cotización ajena", async () => {
    const items = new QuoteItemDao(repo(QuoteItem));
    const services = new QuoteServiceTypeDao(repo(QuoteServiceType));
    const quote = await asA(() =>
      new QuoteDao(repo(Quote)).create({ localId: branchA, customerName: "A", quoteNumber: 1, totalValue: "10.00" }),
    );
    const service = await asA(() => new ServiceTypeDao(repo(ServiceType)).create({ name: `Servicio ${base}` }));
    await asA(() => items.create({ quoteId: quote.id, description: "Pantalla", quantity: 1, unitPrice: "10.00" }));
    await asA(() => services.create({ quoteId: quote.id, serviceTypeId: service.id }));

    expect(await asA(() => items.findByQuoteId(quote.id))).toHaveLength(1);
    expect(await asB(() => items.findByQuoteId(quote.id))).toEqual([]);
    expect(await asA(() => services.findByQuoteId(quote.id))).toHaveLength(1);
    expect(await asB(() => services.findByQuoteId(quote.id))).toEqual([]);
  });

  it("RepairNotePaymentDao no suma ni lista el crédito de un cliente ajeno", async () => {
    const payments = new RepairNotePaymentDao(repo(RepairNotePayment));
    const customer = await asA(() => new CustomerDao(repo(Customer)).create({ name: "Cliente A" }));
    const note = await asA(() =>
      new RepairNoteDao(repo(RepairNote)).create({
        localId: branchA,
        customerId: customer.id,
        customerName: "Cliente A",
        contactNumber: "5550000000",
        controlNumber: 1,
        publicRef: String(base).slice(-8),
        receivedAt: new Date(),
        receivedTime: "10:00",
      } as Partial<RepairNote>),
    );
    await asA(() => payments.create({ repairNoteId: note.id, kind: "delivery", method: "credito", amount: "120.50" }));

    expect(await asA(() => payments.sumCreditoForCustomer(customer.id))).toBe("120.50");
    expect(Number(await asB(() => payments.sumCreditoForCustomer(customer.id)))).toBe(0);
    expect(await asA(() => payments.findCreditoForCustomer(customer.id))).toHaveLength(1);
    expect(await asB(() => payments.findCreditoForCustomer(customer.id))).toEqual([]);
    expect(await asB(() => payments.findByRepairNoteId(note.id))).toEqual([]);
  });

  it("UserRoleDao no lee ni reemplaza los roles de un usuario ajeno", async () => {
    const dao = new UserRoleDao(repo(UserRoleAssignment));
    const user = await repo(User).save(
      repo(User).create({
        tenantId: tenantA,
        firstName: "Ana",
        lastName: "A",
        email: `roles-${base}@test.local`,
        password: "x",
      } as Partial<User>),
    );
    const role = await repo(Role).save(
      repo(Role).create({ tenantId: tenantA, name: "Dueño", slug: `owner-${base}`, systemKey: "owner" } as Partial<Role>),
    );
    await asA(() => dao.replaceForUser(user.id, [role.id]));

    await asB(() => dao.replaceForUser(user.id, []));

    expect((await asA(() => dao.findRolesOf(user.id))).map((r) => r.id)).toEqual([role.id]);
    expect(await asA(() => dao.countActiveOwners())).toBe(1);
    expect(await asB(() => dao.findRolesOf(user.id))).toEqual([]);
    expect(await asB(() => dao.findRolePublicIdsOf(user.id))).toEqual([]);
    expect(await asB(() => dao.findUsersOfRole(role.id))).toEqual([]);
    expect(await asB(() => dao.countUsersByRole(role.id))).toBe(0);
    expect(await asB(() => dao.countActiveOwners())).toBe(0);
    expect((await asB(() => dao.findAllOfTenant())).size).toBe(0);
    expect((await asB(() => dao.findSystemRoleKeysOfTenant())).size).toBe(0);
  });

  it("BranchDiscountCapDao no lee ni borra los topes de una sucursal ajena", async () => {
    const dao = new BranchDiscountCapDao(repo(BranchDiscountCap));
    await asA(() => dao.replaceForBranch(branchA, [{ role: "cashier", maxDiscountPercent: "10.00" }]));

    await asB(() => dao.replaceForBranch(branchA, []));

    expect(await asA(() => dao.findForBranch(branchA))).toHaveLength(1);
    expect(await asB(() => dao.findForBranch(branchA))).toEqual([]);
    expect(await asB(() => dao.findForBranchAndRoles(branchA, ["cashier"]))).toEqual([]);
  });

  it("MessageTemplateDao permite la misma clave en dos talleres sin mezclarlas", async () => {
    const dao = new MessageTemplateDao(repo(MessageTemplate));
    await asA(() => dao.create({ key: "saludo", text: "Hola de A" }));
    await asB(() => dao.create({ key: "saludo", text: "Hola de B" }));

    expect((await asA(() => dao.findByKey("saludo")))?.text).toBe("Hola de A");
    expect((await asB(() => dao.findAllOrdered())).map((t) => t.text)).toEqual(["Hola de B"]);
  });

  it("NotificationDao marca como leídas solo las del propio taller", async () => {
    const dao = new NotificationDao(repo(Notification));
    await asA(() => dao.create({ type: "new_human_message", sessionId: "s", phone: "1" }));

    expect(await asB(() => dao.findAllOrdered())).toEqual([]);
    await asB(() => dao.markAllRead());
    expect(await asA(() => dao.findAllOrdered(true))).toHaveLength(1);
  });

  it("WhatsappAccountDao conecta la cuenta propia sin tocar la del otro taller", async () => {
    const dao = new WhatsappAccountDao(repo(WhatsappAccount));
    const accountA = await asA(() => dao.getOrCreateForTenant());
    const accountB = await asB(() => dao.getOrCreateForTenant());
    expect(accountA.id).not.toBe(accountB.id);

    await asB(() =>
      dao.connectOwnAccount({
        wabaId: `w${base}`,
        phoneNumberId: `p${base}`,
        accessToken: "cifrado",
        appId: null,
        appSecret: null,
        webhookVerifyTokenHash: null,
        displayPhoneNumber: null,
      }),
    );

    expect((await asA(() => dao.findByTenant()))?.ownedByPlatform).toBe(true);
    expect((await asB(() => dao.findByTenant()))?.ownedByPlatform).toBe(false);
    expect(await asB(() => dao.findById(accountA.id))).toBeNull();
  });
});
