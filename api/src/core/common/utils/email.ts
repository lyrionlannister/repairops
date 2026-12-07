// email es la identidad de login en todo el sistema (ver migración
// AddGlobalUniqueConstraintToUsersEmail): sin esto, "Foo@x.com" y "foo@x.com"
// pasan los chequeos de duplicado como cuentas distintas y el UNIQUE de DB
// las rechaza solo si coinciden carácter a carácter.
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
