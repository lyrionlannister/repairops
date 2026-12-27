import { useContext } from "react";
import { FieldContext } from "../contexts/field-context";

// En un grupo hay varios controles: ninguno puede llevar el id del grupo.
export const useFieldId = (ownId?: string): string | undefined => {
  const field = useContext(FieldContext);
  return ownId ?? (field && !field.isGroup ? field.id : undefined);
};
