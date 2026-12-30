import "reflect-metadata";
import { logger } from "./core/logging/logger.js";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import AppDataSource from "./core/config/data-source.js";
import { corsAllowedOrigins, optionalEnvNumber } from "./core/config/env.js";
import { registerRepositories } from "./core/di/register-repositories.js";
import { registerRoutes } from "./core/http/register-routes.js";
import { globalRateLimit, webhookRateLimit } from "./core/http/rate-limit.js";
import { REQUEST_ID_HEADER, requestContextMiddleware } from "./core/http/request-context.js";
import { errorEnvelope } from "./core/http/error-envelope.js";
import { loadTenantPublicIds } from "./core/tenancy/load-tenant-public-ids.js";
import { container } from "tsyringe";
import { ChatRetentionService } from "./messaging/chats/services/chat-retention.service.js";
import { closeServer } from "./core/http/close-server.js";
import { startBilling } from "./app_platform/billing/services/billing-runtime.js";
import "./app_platform/billing/register-billing-hooks.js";
import { WhatsappInboundQueueService } from "./messaging/whatsapp/services/whatsapp-inbound-queue.service.js";
import { WhatsappPlatformAccountService } from "./messaging/whatsapp/services/whatsapp-platform-account.service.js";
import { WhatsappAutomationQueueService } from "./messaging/whatsapp/services/whatsapp-automation-queue.service.js";
import { PlatformAdminBootstrapService } from "./identity/auth/services/platform-admin-bootstrap.service.js";
import { ChatRealtimeService } from "./messaging/chats/services/chat-realtime.service.js";
import { MonitoringRealtimeService } from "./app_platform/monitoring/services/monitoring-realtime.service.js";
import { HealthController } from "./app_platform/monitoring/controllers/health.controller.js";
import { requireJwtSecret } from "./identity/auth/jwt-secret.js";

// Fortaleza de JWT_SECRET validada al arrancar (OWASP B3): si falta, es
// corta o es un placeholder en producción, el proceso no levanta.
requireJwtSecret();

const app = express();
const port = optionalEnvNumber("PORT", 3000);
// Margen para las peticiones en curso al apagar; el contenedor se mata a los 10 s.
const HTTP_DRAIN_MS = 5000;
// CORS por entorno (OWASP B2): CORS_ALLOWED_ORIGINS manda; sin ella, en
// producción solo mismo origen y en desarrollo los orígenes locales.
const allowedOrigins = corsAllowedOrigins();

// Un solo nginx delante de la API en despliegue (ver docker-compose.yaml):
// req.ip es la IP real del cliente y el rate limiting la usa como clave.
app.set("trust proxy", 1);
app.use(helmet());
// IP/user-agent en contexto para la bitácora (OWASP B4).
app.use(requestContextMiddleware);
app.use(errorEnvelope);
app.use(globalRateLimit);
// Límite generoso propio para webhooks (OWASP B6), antes de parsear el cuerpo.
app.use(
  ["/api/v1/whatsapp/webhook", "/api/v1/whatsapp-official/webhook"],
  webhookRateLimit,
);
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    exposedHeaders: [REQUEST_ID_HEADER],
  }),
);
// `verify` guarda el buffer crudo en req.rawBody -- lo necesita el webhook
// de WhatsApp (X-Hub-Signature-256 firma los bytes exactos, no el JSON
// re-serializado) sin montar un parser distinto solo para esa ruta.
// Límite explícito de 100kb: sin él, un JSON enorme se acepta por defecto
// (las subidas de archivos usan express.raw con su propio límite, no este).
app.use(
  express.json({
    limit: "100kb",
    verify: (req: express.Request, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

// Desde Node 15 una promesa rechazada sin catch (p.ej. una notificacion lanzada
// sin await) mata el proceso y con el a todos los tenants: se registra y se sigue.
process.on("unhandledRejection", (reason) => {
  logger.error("Promesa rechazada sin manejar", reason);
});

AppDataSource.initialize()
  .then(async () => {
    logger.info("Base de datos conectada exitosamente");

    registerRepositories();
    await loadTenantPublicIds();
    const platformAdmin = await container.resolve(PlatformAdminBootstrapService).ensureFromEnv();
    if (platformAdmin === "created")
      logger.info("Admin de plataforma creado desde PLATFORM_ADMIN_EMAIL");
    if (platformAdmin === "conflict") {
      logger.warn(
        "PLATFORM_ADMIN_EMAIL ya pertenece a un usuario que no es admin de plataforma: no se promueve",
      );
    }
    await container
      .resolve(WhatsappPlatformAccountService)
      .fillMissingSecretsFromEnv()
      .catch((error) => logger.error("No se pudo preparar la cuenta de WhatsApp de la plataforma", error));
    registerRoutes(app);
    const chatRetention = container.resolve(ChatRetentionService);
    chatRetention.start();
    const stopBilling = startBilling();

    const queues = [
      container.resolve(WhatsappInboundQueueService),
      container.resolve(WhatsappAutomationQueueService),
    ];
    queues.forEach((queue) => queue.start());
    // Respuesta mínima (OWASP B6): sin identificar servicio ni versión.
    app.get("/", (_req, res) => {
      res.status(200).json({ status: "ok" });
    });

    // Health real: verifica Postgres y Redis; 503 si alguna dependencia no
    // responde. Público para túnel/monitores, sin detalles internos.
    app.get("/health", container.resolve(HealthController).check);

    app.use("/api", (_req, res) => {
      res.status(404).json({ error: "No encontramos lo que buscas." });
    });

    // Handler global de errores (Express 5 reenvía aquí los rechazos de
    // handlers async): nunca devuelve el mensaje interno -- JSON inválido
    // es 400, todo lo demás 500 genérico. Los controladores siguen usando
    // sendError para los errores de negocio conocidos.
    app.use(
      (
        error: Error & { type?: string },
        _req: express.Request,
        res: express.Response,
        next: express.NextFunction,
      ) => {
        if (res.headersSent) {
          next(error);
          return;
        }
        if (error.type === "entity.parse.failed") {
          res.status(400).json({ error: "Cuerpo JSON inválido" });
          return;
        }
        if (error.type === "entity.too.large") {
          res.status(413).json({ error: "La información enviada es demasiado grande." });
          return;
        }
        logger.error("Error no controlado", error);
        res.status(500).json({ error: "Ocurrió un error inesperado. Intenta de nuevo." });
      },
    );

    const server = app.listen(port, "0.0.0.0", () => {
      logger.info(`Servidor escuchando en el puerto ${port}`);
    });
    container.resolve(ChatRealtimeService).attach(server, allowedOrigins);
    container.resolve(MonitoringRealtimeService).attach(server, allowedOrigins);

    // Se deja de atender primero y la base se cierra al final, cuando ya terminaron las
    // peticiones, las entregas de cobro, la purga de chat y los jobs en curso: sin eso un
    // deploy corta los jobs y quedan "stalled" hasta que otro worker los retome.
    const shutdown = async (signal: string) => {
      logger.info(`${signal} recibido, cerrando`);
      await Promise.allSettled([
        closeServer(server, HTTP_DRAIN_MS),
        stopBilling(),
        chatRetention.stop(),
        ...queues.map((queue) => queue.stop()),
      ]);
      await AppDataSource.destroy().catch((error) =>
        logger.error("No se pudo cerrar la base de datos", error),
      );
      process.exit(0);
    };
    process.once("SIGTERM", () => void shutdown("SIGTERM"));
    process.once("SIGINT", () => void shutdown("SIGINT"));
  })
  .catch((error) => {
    logger.error("Error al conectar la base de datos", error);
    process.exit(1);
  });
