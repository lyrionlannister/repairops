const SESSION_KEY = "activeBranchId";

// sessionStorage es la elección de esta pestaña; localStorage (por usuario) la recuerda para
// pestañas nuevas, así los GET con branchId no esperan a /branches, que igual la valida.
const userKey = (): string | null => {
  try {
    const id = (JSON.parse(sessionStorage.getItem("user") ?? "null") as { id?: string } | null)?.id;
    return id ? `${SESSION_KEY}:${id}` : null;
  } catch {
    return null;
  }
};

export const readStoredBranch = (): string | null => {
  const key = userKey();
  return sessionStorage.getItem(SESSION_KEY) || (key ? localStorage.getItem(key) : null) || null;
};

export const storeBranch = (id: string): void => {
  sessionStorage.setItem(SESSION_KEY, id);
  const key = userKey();
  if (key) localStorage.setItem(key, id);
};
