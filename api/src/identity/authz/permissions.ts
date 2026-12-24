import { USER_ROLES, type UserRole } from "../auth/entities/user.entity.js";

export const TENANT_PERMISSIONS = [
  "users.read",
  "users.manage",
  "roles.read",
  "roles.manage",
  "staff.list",
  "branches.read",
  "branches.manage",
  "local.manage",
  "settings.manage",
  "imports.run",
  "customers.read",
  "customers.read.own",
  "customers.write",
  "customers.delete",
  "customer-payments.register",
  "repair-notes.read",
  "repair-notes.read.own",
  "repair-notes.create",
  "repair-notes.create.own",
  "repair-notes.write",
  "repair-notes.write.own",
  "repair-notes.deliver",
  "repair-notes.deliver.own",
  "repair-notes.delete",
  "quotes.read",
  "quotes.read.own",
  "quotes.write",
  "quotes.write.own",
  "quotes.delete",
  "sales.read",
  "sales.create",
  "returns.create",
  "layaways.read",
  "layaways.write",
  "cash.read",
  "cash.operate",
  "cash.authorize-variance",
  "inventory.read",
  "inventory.lookup",
  "inventory.manage",
  "inventory.adjust",
  "inventory.count",
  "inventory.transfer",
  "suppliers.read",
  "suppliers.manage",
  "chats.read",
  "chats.read.own",
  "chats.reply",
  "chats.reply.own",
  "message-templates.read",
  "message-templates.manage",
  "notifications.own",
  "whatsapp.read",
  "whatsapp.manage",
  "dashboard.read",
  "dashboard.money",
  "reports.read",
  "billing.read",
  "billing.manage",
] as const;

export const PLATFORM_PERMISSIONS = [
  "platform.templates.manage",
  "platform.integrations.manage",
  "platform.tenants.read",
  "platform.tenants.manage",
  "platform.plans.manage",
  "platform.subscriptions.manage",
  "platform.monitoring.read",
  "platform.monitoring.manage",
] as const;

export type TenantPermission = (typeof TENANT_PERMISSIONS)[number];
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];
export type Permission = TenantPermission | PlatformPermission;

// Claves de los 4 roles del sistema que se siembran en cada tenant. El
// significado de cada clave (qué permisos da) sigue viviendo en código
// (ROLE_PERMISSIONS): un taller no puede inventar permisos, solo combinar
// los del catálogo.
export const SYSTEM_ROLE_KEYS = ["owner", "cashier", "technician", "employee"] as const;
export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[number];

export const SYSTEM_ROLE_SEED: Record<
  SystemRoleKey,
  { name: string; slug: string; description: string }
> = {
  owner: { name: "Administrador", slug: "owner", description: "Acceso total al taller" },
  cashier: { name: "Cajero", slug: "cashier", description: "Cobra, vende y opera la caja" },
  technician: {
    name: "Técnico",
    slug: "technician",
    description: "Trabaja solo las notas asignadas",
  },
  employee: { name: "Recepción", slug: "employee", description: "Atiende clientes y recibe equipos" },
};

// Etiquetas en español para el editor de roles. La API es la única fuente
// del catálogo (GET /roles/permissions): el front no vuelve a copiarlo.
export const PERMISSION_LABELS: Record<TenantPermission, string> = {
  "users.read": "Ver usuarios",
  "users.manage": "Crear y editar usuarios",
  "roles.read": "Ver roles",
  "roles.manage": "Crear y editar roles",
  "staff.list": "Ver la lista de personal",
  "branches.read": "Ver sucursales",
  "branches.manage": "Administrar sucursales",
  "local.manage": "Configurar Mi Local",
  "settings.manage": "Cambiar ajustes generales",
  "imports.run": "Importar datos",
  "customers.read": "Ver todos los clientes",
  "customers.read.own": "Ver clientes de sus notas",
  "customers.write": "Crear y editar clientes",
  "customers.delete": "Eliminar clientes",
  "customer-payments.register": "Registrar pagos de clientes",
  "repair-notes.read": "Ver todas las notas",
  "repair-notes.read.own": "Ver sus notas asignadas",
  "repair-notes.create": "Crear notas",
  "repair-notes.create.own": "Crear notas a su nombre",
  "repair-notes.write": "Editar notas",
  "repair-notes.write.own": "Editar sus notas",
  "repair-notes.deliver": "Entregar equipos",
  "repair-notes.deliver.own": "Entregar sus equipos",
  "repair-notes.delete": "Cancelar y eliminar notas",
  "quotes.read": "Ver cotizaciones",
  "quotes.read.own": "Ver cotizaciones de sus notas",
  "quotes.write": "Crear y editar cotizaciones",
  "quotes.write.own": "Cotizar sus notas",
  "quotes.delete": "Eliminar cotizaciones",
  "sales.read": "Ver ventas",
  "sales.create": "Vender",
  "returns.create": "Hacer devoluciones",
  "layaways.read": "Ver apartados",
  "layaways.write": "Crear y abonar apartados",
  "cash.read": "Ver la caja",
  "cash.operate": "Abrir, mover y cerrar caja",
  "cash.authorize-variance": "Autorizar diferencias de caja",
  "inventory.read": "Ver el catálogo completo",
  "inventory.lookup": "Consultar piezas y precios",
  "inventory.manage": "Administrar productos",
  "inventory.adjust": "Ajustar existencias",
  "inventory.count": "Hacer conteos de inventario",
  "inventory.transfer": "Transferir entre sucursales",
  "suppliers.read": "Ver proveedores",
  "suppliers.manage": "Administrar proveedores",
  "chats.read": "Ver todos los chats",
  "chats.read.own": "Ver chats de sus notas",
  "chats.reply": "Responder chats",
  "chats.reply.own": "Responder chats de sus notas",
  "message-templates.read": "Ver plantillas de mensajes",
  "message-templates.manage": "Administrar plantillas",
  "notifications.own": "Recibir sus notificaciones",
  "whatsapp.read": "Ver la conexión de WhatsApp",
  "whatsapp.manage": "Conectar WhatsApp",
  "dashboard.read": "Ver el dashboard",
  "dashboard.money": "Ver montos en el dashboard",
  "reports.read": "Ver reportes",
  "billing.read": "Ver el plan contratado",
  "billing.manage": "Cambiar el plan y comprar paquetes de WhatsApp",
};

export interface PermissionGroup {
  key: string;
  label: string;
  permissions: readonly TenantPermission[];
}

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  {
    key: "repairs",
    label: "Reparaciones",
    permissions: [
      "repair-notes.read",
      "repair-notes.read.own",
      "repair-notes.create",
      "repair-notes.create.own",
      "repair-notes.write",
      "repair-notes.write.own",
      "repair-notes.deliver",
      "repair-notes.deliver.own",
      "repair-notes.delete",
    ],
  },
  {
    key: "quotes",
    label: "Cotizaciones",
    permissions: [
      "quotes.read",
      "quotes.read.own",
      "quotes.write",
      "quotes.write.own",
      "quotes.delete",
    ],
  },
  {
    key: "customers",
    label: "Clientes",
    permissions: [
      "customers.read",
      "customers.read.own",
      "customers.write",
      "customers.delete",
      "customer-payments.register",
    ],
  },
  {
    key: "sales",
    label: "Ventas",
    permissions: ["sales.read", "sales.create", "returns.create", "layaways.read", "layaways.write"],
  },
  {
    key: "cash",
    label: "Caja",
    permissions: ["cash.read", "cash.operate", "cash.authorize-variance"],
  },
  {
    key: "inventory",
    label: "Inventario",
    permissions: [
      "inventory.read",
      "inventory.lookup",
      "inventory.manage",
      "inventory.adjust",
      "inventory.count",
      "inventory.transfer",
      "suppliers.read",
      "suppliers.manage",
    ],
  },
  {
    key: "messaging",
    label: "Mensajería",
    permissions: [
      "chats.read",
      "chats.read.own",
      "chats.reply",
      "chats.reply.own",
      "message-templates.read",
      "message-templates.manage",
      "notifications.own",
      "whatsapp.read",
      "whatsapp.manage",
    ],
  },
  {
    key: "reports",
    label: "Dashboard y reportes",
    permissions: ["dashboard.read", "dashboard.money", "reports.read"],
  },
  {
    key: "team",
    label: "Equipo",
    permissions: ["staff.list", "users.read", "users.manage", "roles.read", "roles.manage"],
  },
  {
    key: "business",
    label: "Taller",
    permissions: [
      "branches.read",
      "branches.manage",
      "local.manage",
      "settings.manage",
      "imports.run",
      "billing.read",
      "billing.manage",
    ],
  },
];

const FRONT_DESK = [
  "staff.list",
  "branches.read",
  "customers.read",
  "customers.write",
  "repair-notes.read",
  "repair-notes.create",
  "quotes.read",
  "quotes.write",
  "inventory.read",
  "suppliers.read",
  "chats.read",
  "chats.reply",
  "message-templates.read",
  "notifications.own",
  "dashboard.read",
] as const satisfies readonly TenantPermission[];

// Mapa en código de los permisos que se siembran en los 4 roles del sistema
// de cada tenant. Es la semilla, no la fuente de verdad en caliente: una
// vez sembrados, los permisos de un rol se leen de `role_permissions`.
export const ROLE_PERMISSIONS: Record<UserRole, readonly TenantPermission[]> = {
  owner: TENANT_PERMISSIONS,
  cashier: [
    ...FRONT_DESK,
    "customer-payments.register",
    "repair-notes.deliver",
    "sales.read",
    "sales.create",
    "returns.create",
    "layaways.read",
    "layaways.write",
    "cash.read",
    "cash.operate",
  ],
  technician: [
    "branches.read",
    "customers.read.own",
    "repair-notes.read.own",
    "repair-notes.create.own",
    "repair-notes.write.own",
    "repair-notes.deliver.own",
    "quotes.read.own",
    "quotes.write.own",
    "inventory.lookup",
    "chats.read.own",
    "chats.reply.own",
    "message-templates.read",
    "notifications.own",
  ],
  employee: FRONT_DESK,
};

// Los roles solo suman. El flag de plataforma es ortogonal: agrega platform.* y nada más.
export function effectivePermissions(
  roles: readonly UserRole[],
  isPlatformAdmin: boolean,
): Set<Permission> {
  const permissions = new Set<Permission>(roles.flatMap((role) => ROLE_PERMISSIONS[role]));
  if (isPlatformAdmin) PLATFORM_PERMISSIONS.forEach((permission) => permissions.add(permission));
  return permissions;
}

// Unión de conjuntos de permisos ya resueltos (roles por tenant): lo que
// usa el middleware tras leer `role_permissions` de la base.
export function effectivePermissionsFromSets(
  permissionSets: readonly (readonly Permission[])[],
  isPlatformAdmin: boolean,
): Set<Permission> {
  const permissions = new Set<Permission>(permissionSets.flat());
  if (isPlatformAdmin) PLATFORM_PERMISSIONS.forEach((permission) => permissions.add(permission));
  return permissions;
}

const PERMISSION_CATALOG: ReadonlySet<string> = new Set([
  ...TENANT_PERMISSIONS,
  ...PLATFORM_PERMISSIONS,
]);

// La base guarda permisos como texto (role_permissions.permission): al leerlos
// se descartan los que ya no estén en el catálogo en vez de confiar en el cast.
export function toPermissions(values: readonly string[]): Permission[] {
  return values.filter((value): value is Permission => PERMISSION_CATALOG.has(value));
}

export function isSystemRoleKey(value: string): value is SystemRoleKey {
  return (SYSTEM_ROLE_KEYS as readonly string[]).includes(value);
}

export interface RoleCatalogEntry {
  role: UserRole;
  permissions: readonly TenantPermission[];
}

export function roleCatalog(): RoleCatalogEntry[] {
  return USER_ROLES.map((role) => ({ role, permissions: ROLE_PERMISSIONS[role] }));
}
