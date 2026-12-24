import { createContext } from "react";
import type { BranchContextType } from "../types/branch-context";

export const BranchContext = createContext<BranchContextType | undefined>(undefined);
