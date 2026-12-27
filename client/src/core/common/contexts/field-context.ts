import { createContext } from "react";
import type { FieldContextValue } from "../types/field";

export const FieldContext = createContext<FieldContextValue | null>(null);
