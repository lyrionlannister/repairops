import { useContext } from "react";
import type { FC } from "react";
import { FieldContext } from "../../../contexts/field-context";
import type { LabelProps } from "../../../props/label-props";
import { labelClassName } from "../../../utils/label-classes";

export const Label: FC<LabelProps> = ({ htmlFor, children, className }) => {
  const field = useContext(FieldContext);

  if (field?.isGroup && !htmlFor) {
    return (
      <span id={field.id} className={labelClassName(className)}>
        {children}
      </span>
    );
  }
  return (
    <label htmlFor={htmlFor ?? field?.id} className={labelClassName(className)}>
      {children}
    </label>
  );
};
