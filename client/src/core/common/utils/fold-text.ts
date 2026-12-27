export const foldText = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const matchesSearch = (search: string, ...fields: Array<string | null | undefined>): boolean => {
  const term = foldText(search.trim());
  return !term || fields.some((field) => field && foldText(field).includes(term));
};
