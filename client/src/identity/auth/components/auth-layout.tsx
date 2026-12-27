import { ThemeToggler } from "../../../core/common/components/menu/theme-toggler";
import { BrandMark } from "../../../core/common/components/brand-mark";
import type { AuthLayoutProps } from "../props/auth-layout-props";

export const AuthLayout: React.FC<AuthLayoutProps> = ({ children }) => {
  return (
    <main className="relative z-1 flex flex-col justify-center w-full h-dvh p-6 bg-white dark:bg-gray-900 lg:flex-row sm:p-0">
      {children}
      <div className="items-center hidden w-full h-full lg:w-1/2 bg-brand-950 dark:bg-white/5 lg:grid">
        <div className="relative flex items-center justify-center z-1">
          <div className="flex flex-col items-center max-w-xs gap-4">
            <BrandMark className="size-14 rounded-2xl" />
            <p className="whitespace-nowrap text-3xl font-bold text-white">
              Repair<span className="text-brand-300">Ops</span>
            </p>
          </div>
        </div>
      </div>
      <div className="fixed z-50 hidden bottom-6 right-6 sm:block">
        <ThemeToggler />
      </div>
    </main>
  );
};
