import { useId, useMemo } from "react";
import type { FC } from "react";
import { FieldContext } from "../../../contexts/field-context";
import type { FieldProps } from "../../../props/field-props";

// Une el Label con su control sin repartir ids a mano (y sin repetirlos en listas).
// `group` es para una etiqueta que nombra varios controles.
export const Field: FC<FieldProps> = ({ children, className, group = false }) => {
  const id = useId();
  const value = useMemo(() => ({ id, isGroup: group }), [id, group]);

  return (
    <FieldContext.Provider value={value}>
      <div className={className} {...(group ? { role: "group", "aria-labelledby": id } : {})}>
        {children}
      </div>
    </FieldContext.Provider>
  );
};
