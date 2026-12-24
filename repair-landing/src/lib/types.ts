export interface IconPoint {
  icon: string;
  title: string;
  description: string;
}

export interface WorkflowStepContent {
  icon: string;
  title: string;
  description: string;
}

export interface PricingPlan {
  key: "basico" | "crecimiento" | "cadena";
  name: string;
  highlighted: boolean;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: "MXN" | "COP";
  maxUsers: number;
  maxBranches: number;
  whatsappMonthlyQuota: number;
  features: string[];
}

export interface FaqEntry {
  question: string;
  answer: string;
}

export interface NavLink {
  href: string;
  label: string;
}
