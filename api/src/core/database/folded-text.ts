import { containsPattern } from "./like-pattern.js";

const ACCENTED = "áàäâãéèëêíìïîóòöôõúùüûñÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑ";
const PLAIN = "aaaaaeeeeiiiiooooouuuunAAAAAEEEEIIIIOOOOOUUUUN";

// La expresión debe ser idéntica a la de los índices *_plegado_trgm (migración
// 1795700000034): si cambia una sola letra, Postgres deja de usarlos.
export const foldedText = (expression: string): string =>
  `lower(translate(${expression}, '${ACCENTED}', '${PLAIN}'))`;

export const foldedPattern = (search: string): string =>
  containsPattern(
    [...search]
      .map((char) => {
        const index = ACCENTED.indexOf(char);
        return index === -1 ? char : PLAIN[index];
      })
      .join("")
      .toLowerCase(),
  );
