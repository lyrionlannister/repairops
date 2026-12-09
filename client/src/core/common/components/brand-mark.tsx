import type { BrandMarkProps } from "../props/brand-mark-props";

export const BrandMark: React.FC<BrandMarkProps> = ({ className = "size-9" }) => (
  <span
    className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 ${className}`}
  >
    <svg viewBox="-64 -64 128 128" className="size-[85%]">
      <g stroke="#9cb9ff" strokeWidth="5.5" strokeLinecap="round">
        <path d="M -40 -32 H -56 M 40 -32 H 56" />
        <path d="M -40 -19 H -56 M 40 -19 H 56" />
        <path d="M -40 -6 H -56 M 40 -6 H 56" />
        <path d="M -40 6 H -56 M 40 6 H 56" />
        <path d="M -40 19 H -56 M 40 19 H 56" />
        <path d="M -40 32 H -56 M 40 32 H 56" />
        <path d="M -32 -40 V -56 M -32 40 V 56" />
        <path d="M -19 -40 V -56 M -19 40 V 56" />
        <path d="M -6 -40 V -56 M -6 40 V 56" />
        <path d="M 6 -40 V -56 M 6 40 V 56" />
        <path d="M 19 -40 V -56 M 19 40 V 56" />
        <path d="M 32 -40 V -56 M 32 40 V 56" />
      </g>
      <rect
        x="-40"
        y="-40"
        width="80"
        height="80"
        rx="10"
        fill="#1d2939"
        stroke="#9cb9ff"
        strokeWidth="7"
      />
      <rect
        x="-32"
        y="-32"
        width="64"
        height="64"
        rx="6"
        fill="none"
        stroke="#7592ff"
        strokeWidth="2"
        strokeOpacity="0.7"
      />
      <g stroke="#7592ff" strokeWidth="2.5" strokeLinecap="round" fill="none" strokeOpacity="0.9">
        <path d="M -32 -20 H -18 M -32 20 H -18 M 32 -20 H 18 M 32 20 H 18" />
        <path d="M -20 -32 V -18 M 20 -32 V -18 M -20 32 V 18 M 20 32 V 18" />
      </g>
      <rect x="-18" y="-18" width="36" height="36" rx="5" fill="#9cb9ff" />
      <g stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" fill="none">
        <path d="M -18 -9 H -26 M -18 9 H -26 M 18 -9 H 26 M 18 9 H 26 M -9 -18 V -26 M 9 -18 V -26 M -9 18 V 26 M 9 18 V 26" />
      </g>
      <g fill="#ffffff">
        <circle cx="-26" cy="-9" r="2.2" />
        <circle cx="-26" cy="9" r="2.2" />
        <circle cx="26" cy="-9" r="2.2" />
        <circle cx="26" cy="9" r="2.2" />
        <circle cx="-9" cy="-26" r="2.2" />
        <circle cx="9" cy="-26" r="2.2" />
        <circle cx="-9" cy="26" r="2.2" />
        <circle cx="9" cy="26" r="2.2" />
      </g>
    </svg>
  </span>
);
