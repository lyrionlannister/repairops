import type { FC } from "react";
import type { LabelProps } from "../../../props/label-props";
import { labelClassName } from "../../../utils/label-classes";

export const Label: FC<LabelProps> = ({ htmlFor, children, className }) => {
  return (
    <label htmlFor={htmlFor} className={labelClassName(className)}>
      {children}
    </label>
  );
};
