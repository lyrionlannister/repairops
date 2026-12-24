import { createHash } from "node:crypto";
import AppDataSource from "../config/data-source.js";

interface NamedQueryPool {
  query<T>(config: { name: string; text: string; values: unknown[] }): Promise<{ rows: T[] }>;
}

const names = new Map<string, string>();

const nameOf = (text: string): string => {
  let name = names.get(text);
  if (!name) {
    name = `q_${createHash("sha1").update(text).digest("hex").slice(0, 16)}`;
    names.set(text, name);
  }
  return name;
};

// AppDataSource.query manda sentencias sin nombre: Postgres vuelve a parsear y planificar en
// cada ejecución, y en las queries que corren en cada petición (acceso, public ids) eso costaba
// más que ejecutarlas. Con nombre, node-postgres la prepara una vez por conexión y Postgres
// reutiliza el plan. El nombre sale del texto: el mismo nombre con otro texto sería un error.
// No sirve detrás de un pooler en modo transacción (PgBouncer < 1.21) ni dentro de una
// transacción de TypeORM: usa su propia conexión del pool.
export async function preparedQuery<T>(text: string, values: unknown[]): Promise<T[]> {
  const pool = (AppDataSource.driver as unknown as { master: NamedQueryPool }).master;
  const result = await pool.query<T>({ name: nameOf(text), text, values });
  return result.rows;
}
