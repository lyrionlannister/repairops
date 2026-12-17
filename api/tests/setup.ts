// tsyringe (usado por los Dao/Service/Controller via @singleton/@inject)
// necesita este polyfill cargado antes de que cualquier modulo decorado se
// importe -- en runtime lo hace index.ts, aqui no hay index.ts.
import "reflect-metadata";

// Vitest no carga .env automaticamente. JWT_SECRET ya no tiene fallback en
// codigo (ver api/src/auth/jwt-secret.ts) asi que los tests que firman/
// verifican JWT necesitan uno propio, separado de cualquier secreto real.
process.env.JWT_SECRET ??= "test-only-jwt-secret-do-not-use-in-prod";
// DB_PASSWORD ya no tiene fallback en codigo (OWASP A2): las pruebas puras
// que importan el DataSource sin conectarse necesitan un valor de prueba.
process.env.DB_PASSWORD ??= "test-only-db-password-do-not-use-in-prod";
// El secreto TOTP se cifra con ENCRYPTION_KEY (AES-256-GCM): clave de prueba
// de 64 hex, separada de cualquier clave real.
process.env.ENCRYPTION_KEY ??= "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
// MFA obligatorio apagado en la suite general (los tests de MFA lo encienden
// por caso): sin esto, un owner de prueba quedaría llevado a enrolar.
process.env.MFA_REQUIRED_FOR_PRIVILEGED ??= "false";

// Ver tests/support/tenant-fixture.subscriber.ts: las pruebas de integracion con
// tenants inventados necesitan la fila de tenants por la FK. Si no hay variables de
// base de datos (pruebas unitarias puras) no se carga el DataSource.
if (process.env.DB_NAME) {
  const [{ default: AppDataSource }, { TenantFixtureSubscriber }] = await Promise.all([
    import("../src/core/config/data-source.js"),
    import("./support/tenant-fixture.subscriber.js"),
  ]);
  (AppDataSource.options as { subscribers?: unknown[] }).subscribers = [TenantFixtureSubscriber];
}
