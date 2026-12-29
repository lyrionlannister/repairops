# RepairOps

Sistema POS multi-tenant para talleres de reparación. Monorepo con API REST (Node/TypeScript) y cliente web (React/Vite), orquestado con Docker/Podman Compose.

## Stack

**api/**
- Node 26, TypeScript 7, ESM (`type: module`)
- Express 5
- TypeORM 0.3 + PostgreSQL 17, migraciones versionadas (`synchronize` apagado)
- `tsyringe` para inyección de dependencias, `reflect-metadata`
- `class-validator` / `class-transformer` para DTOs
- `jsonwebtoken` + `bcryptjs` para auth
- `decimal.js` para cálculos monetarios
- `ioredis`
- `@react-pdf/renderer` + `sharp` para generación de PDFs/imágenes
- `vitest` (unit/integration), `dependency-cruiser` (arquitectura), `tsc --noEmit` (type-check)

**client/**
- React 19, Vite 6, TypeScript
- Tailwind CSS 4
- `react-router` 7
- `apexcharts` / `react-apexcharts` para gráficos
- `react-barcode` (código de barras del ticket térmico), `qrcode.react` (dependencia presente, aún sin integrar: QR de deep-link a WhatsApp en el ticket)
- ESLint, `vitest`

**Infraestructura** (`docker-compose.yaml`)
- `postgres` (18-alpine), `redis` (7-alpine)
- `automation` (n8n, automatizaciones, comparte Postgres con la API)
- `nginx` (reverse proxy, enrutamiento por dominio)
- `api` y `client` (builds propios vía Dockerfile)
- Todas las imágenes están fijadas por versión + digest y los builds usan
  `pnpm install --frozen-lockfile` con pnpm fijado (OWASP M9): subir una
  versión es un cambio revisado. La API corre como usuario `node` y el
  cliente con nginx sin privilegios escuchando en el puerto 8080 (el nginx
  de borde debe hacer proxy a `client:8080`).

## Estructura

```
api/src/
  app_platform/   automation, human-mode, import-staging, integrations, local
  commerce/       cash, customers, inventory, payments, price-list, pricing,
                  quotes, repair-notes, revenue-attribution, service-types, suppliers
  core/           common, config, daos, database, di, http, security, tenancy, types
  identity/       auth, branches, settings
  messaging/      chats, message-templates, n8n, notifications,
                  whatsapp
  reporting/      pdf, reports

client/src/
  app_platform/, commerce/, core/, identity/, messaging/, reporting/
  App.tsx, router.tsx, main.tsx
```

Cada bounded context de `api/src` se organiza internamente en `entities/`, `daos/`, `services/`, `controllers/`, `routes/`, `middlewares/` según aplique.

## Multi-tenancy

Aislamiento por `tenant_id` propagado con `AsyncLocalStorage` (`core/tenancy`): el JWT trae `tenantId`, un middleware hace `runWithTenant` y el resto del request lee el tenant actual con `getCurrentTenantId()`. Los Daos de entidades tenant-owned extienden `TenantScopedDao`, que filtra toda lectura/escritura por tenant automáticamente. Excepción documentada: filas de alcance plataforma con `tenant_id` nullable (p. ej. catálogo de plantillas de sistema), resueltas con métodos explícitos que nunca pasan por el filtro de tenant.

## Esquema de base de datos

Versionado por migraciones TypeORM en `api/src/core/database/migrations/`, sin `synchronize`. Scripts relevantes (`api/package.json`):

```bash
pnpm migration:generate   # genera diff entre entidades y última migración
pnpm migration:run        # aplica migraciones pendientes
pnpm schema:log           # muestra diff pendiente sin aplicar
pnpm schema:check         # falla si el esquema diverge de las entidades (gate de CI)
```

## Variables de entorno

- Raíz (`.env.example`): puertos publicados al host (`APP_PORT`, `N8N_PORT`, `NGINX_HTTP_PORT`, `NGINX_HTTPS_PORT`); Compose no puede leerlos del `.env` de cada servicio para sustituir `${...}`). Solo nginx se expone a la red: n8n y la API quedan atados a `127.0.0.1` (dev local o túnel SSH al servidor). Postgres y Redis no publican puertos: solo son accesibles desde la red de Compose.
- `api/.env.example`: credenciales de Postgres/Redis, `JWT_SECRET`, el token interno de n8n por tenant (tabla `tenant_n8n_tokens`; `N8N_INTERNAL_TOKEN`/`N8N_LEGACY_GLOBAL_TOKEN` solo para la ventana de migración de workflows viejos), `ENCRYPTION_KEY` (AES-256-GCM, cifrado de credenciales de WhatsApp), variables de la cuenta piloto de WhatsApp, `WHATSAPP_APP_SECRET`/`WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
- Cada servicio (`automation/`, `infra/database/`, `infra/redis/`, `infra/cloudflared/`) trae su propio `.env` inyectado vía `env_file`.
- `client/.env.production.example`: `VITE_API_BASE_URL` que `vite build` hornea en la imagen; `client/.env` es solo para `pnpm dev`.
- Registro y captcha (OWASP M7): `REGISTRATION_MODE` (`open`/`invite`/`closed`) y `TURNSTILE_SECRET_KEY` en la API, `VITE_TURNSTILE_SITE_KEY` en el cliente (pareja de la secret, horneada en el build). Con claves, registro y login exigen token Turnstile verificado server-side (fail-closed en producción si siteverify no responde). Sin `REGISTRATION_MODE` explícita: `open` en desarrollo, y en producción `open` solo con captcha — sin claves cae a `invite` para que el registro abierto no quede desprotegido.

## Cobro

RepairOps no habla con las pasarelas: cobra a través de un servicio de pagos, pide las facturas a un servicio de facturación y lee planes y precios de un catálogo central. La API publica sus solicitudes por RabbitMQ desde la tabla `billing_outbox` y aplica las respuestas cuando llegan.

### Variables (`api/.env`)

| Variable | Para qué |
|---|---|
| `PAYMENTS_API_URL`, `PAYMENTS_API_KEY` | API del servicio de pagos |
| `PAYMENTS_RABBITMQ_URL` | solicitudes y resultados de pagos (vhost `payments`) |
| `INVOICING_RABBITMQ_URL` | solicitudes y resultados de facturación (vhost `invoicing`) |
| `CATALOG_API_URL`, `CATALOG_API_KEY` | foto completa del catálogo |
| `CATALOG_RABBITMQ_URL` | cambios del catálogo (vhost `catalog`) |
| `CATALOG_SNAPSHOT_MINUTES` | minutos entre fotos; opcional, 15 por defecto, máximo 1440 |

Las URL de RabbitMQ incluyen usuario, clave y vhost. Todas las variables son obligatorias salvo la última: si falta alguna, la API arranca, avisa en el registro (`Cobro deshabilitado`, con el nombre de la variable) y las rutas que cobran responden 503 `BILLING_UNAVAILABLE`.

### Usuario del broker

Cada uno de los tres vhosts necesita un usuario `repairops` con estos permisos. Las colas las declara el servicio dueño de cada vhost; la API solo comprueba que existen.

| vhost | configure | write | read |
|---|---|---|---|
| `payments` | `^$` | `^payments\.requests$` | `^payments\.results\.repairops$` |
| `invoicing` | `^$` | `^invoicing\.requests$` | `^invoicing\.results\.repairops$` |
| `catalog` | `^$` | `^$` | `^catalog\.events\.repairops$` |

### Alta en el catálogo

- Aplicación `repairops` de `kind` `product`, con `issuerByCountry` para `CO` (el emisor de las facturas, que debe figurar en `allowedIssuers`) y `MX` en `countriesWithoutInvoicing`.
- Planes (`kind` `plan`): `itemCode` `<planKey>-<month|year>`, con `planKey` `basico`, `crecimiento` o `cadena`, y `period` igual al sufijo del `itemCode`. Sus `limits` son `maxUsers`, `maxBranches`, `maxRoles` y `whatsappMonthlyQuota`; una clave ausente significa ilimitado.
- Extras (`kind` `package`): `extra-user` y `extra-branch`.
- Paquetes de mensajes (`kind` `package`): `whatsapp-500`, `whatsapp-1000` y `whatsapp-2500`.
- Cada artículo lleva sus precios por país, con moneda, impuesto y unidad de medida. Un artículo sin precio vigente en un país no se vende allí.

### Despliegue

- Reconstruir la imagen de Redis, cuyo ACL permite la clave `billing_outbox_lock`: `podman compose up -d --build redis api client`.
- Las migraciones pendientes corren al arrancar el contenedor de la API.
- El ingreso (`revenue`) del panel de plataforma suma todos los cobros aprobados: planes, extras y paquetes.

### Trasladar un taller existente a pagos

Para un taller con un periodo ya pagado en la base local: lo da de alta como cliente y pide su suscripción como prueba que termina cuando vence ese periodo. Se corre dentro del contenedor de la API, con el id público del taller.

1. Correr el modo de solo lectura.
2. Si indica `Cobro recurrente en la pasarela anterior: sí`, cancelar la suscripción recurrente en la pasarela anterior antes de `--apply`. El script no la cancela, y si sigue viva el taller paga dos veces.
3. Correr con `--apply`.

```bash
# Solo lectura: estado, plan, vencimiento, perfil fiscal, cuenta y mensajes
podman exec repairops-api node dist/app_platform/billing/scripts/migrate-tenant-to-payments.js --tenant <publicId>
# Escribe
podman exec repairops-api node dist/app_platform/billing/scripts/migrate-tenant-to-payments.js --tenant <publicId> --apply
```

- Sin perfil fiscal solo crea la cuenta de cobro: el dueño guarda el perfil en la pantalla y después se repite `--apply`, antes de que venza el periodo pagado (`current_period_end`).
- No encola nada si el periodo ya venció, si la suscripción no está activa ni en prueba, o si el taller canceló la renovación. Repetirlo no duplica nada.
- Para verificar, correrlo de nuevo sin `--apply` pasados unos segundos: `customer.create` y `subscription.create` deben figurar `sent` y resueltos, sin error. Un `failed` muestra el código del rechazo.

### Solicitud de suscripción sin respuesta

Mientras un `subscription.create` enviado no tenga respuesta, el taller no puede pedir otra; pasados 15 minutos, el siguiente intento deja en el registro `Alta de suscripción sin respuesta de pagos` con su `message_id`. Para republicarla con la misma clave, devolver esa fila a `pending`:

```sql
UPDATE billing_outbox SET status = 'pending'
WHERE message_id = '<messageId>' AND type = 'subscription.create' AND resolved_at IS NULL;
```

Si su `trialEndsAt` ya pasó, pagos la rechaza y el dueño vuelve a elegir plan.

## Desarrollo local

```bash
cp .env.example .env
cp api/.env.example api/.env
cp automation/.env.example automation/.env
cp infra/database/.env.example infra/database/.env
cp infra/redis/.env.example infra/redis/.env
cp infra/cloudflared/.env.example infra/cloudflared/.env
cp client/.env.example client/.env
cp client/.env.production.example client/.env.production
docker compose up --build -d   # o: podman compose up --build -d
```

El `api` corre siempre `dist/` compilado dentro del contenedor (`NODE_ENV=production` fijo en el servicio), nunca `src/` con `tsx`/`ts-node`. `nginx` enruta por dominio (ver `nginx/conf.d`), no por puerto.

Scripts de cada paquete:

```bash
# api/
pnpm dev          # tsc --watch + node --watch
pnpm test         # tsc --noEmit
pnpm test:unit    # vitest
pnpm test:arch    # dependency-cruiser contra .dependency-cruiser.cjs
# test:unit, migration:* y schema:* necesitan un Postgres de pruebas aparte, con la
# extensión uuid-ossp y las variables DB_* apuntando a él; nunca la base del compose.

# client/
pnpm dev          # vite
pnpm lint         # eslint
pnpm test         # vitest
```

## CI

`.github/workflows/ci.yml`, dos jobs sobre Node 26 + pnpm:

- **api**: `pnpm audit --audit-level=high`, type-check, build, `test:arch`, `schema:check`, `test:unit`, contra un Postgres de servicio.
- **client**: `pnpm audit --audit-level=high`, lint, test, build.
