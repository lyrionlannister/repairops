import { preparedQuery } from "../database/prepared-query.js";
import { rememberTenantPublicId } from "./tenant-public-ids.js";

export async function loadTenantPublicIds(): Promise<void> {
  const rows = await preparedQuery<{ id: string; publicId: string }>(
    `SELECT id::text AS "id", public_id::text AS "publicId" FROM tenants`,
    [],
  );
  for (const row of rows) rememberTenantPublicId(row.id, row.publicId);
}
