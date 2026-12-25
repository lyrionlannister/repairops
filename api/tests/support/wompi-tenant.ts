type Queryable = { query(sql: string, params?: unknown[]): Promise<any> };

// Taller de Colombia (Wompi/COP) con suscripción al plan indicado. Nombre
// 'test-fixture' para que global-teardown lo borre (cascada a cobros y
// fuentes de pago).
export async function setupWompiTenant(
  ds: Queryable,
  tenantId: string,
  subscription: {
    planKey: string;
    billingInterval: "month" | "year";
    status: string;
    currentPeriodEnd: Date;
    extraUsers?: number;
    extraBranches?: number;
  },
): Promise<{ subscriptionId: string; planId: string }> {
  await ds.query(
    `INSERT INTO tenants (id, nombre, country, billing_provider, currency)
     VALUES ($1, 'test-fixture', 'CO', 'wompi', 'COP') ON CONFLICT (id) DO NOTHING`,
    [tenantId],
  );
  const [row] = await ds.query(
    `INSERT INTO subscriptions (tenant_id, plan_id, status, billing_interval, current_period_start,
       current_period_end, trial_started_at, extra_users, extra_branches)
     SELECT $1, id, $3, $4, $5::timestamp - interval '14 days', $5, $5::timestamp - interval '14 days', $6, $7
     FROM plans WHERE key = $2
     RETURNING id::text AS "subscriptionId", plan_id::text AS "planId"`,
    [
      tenantId,
      subscription.planKey,
      subscription.status,
      subscription.billingInterval,
      subscription.currentPeriodEnd,
      subscription.extraUsers ?? 0,
      subscription.extraBranches ?? 0,
    ],
  );
  return row;
}
