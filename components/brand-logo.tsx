import { brandMarkPaths, brandMarkViewBox } from "@/lib/brand-mark";

type BrandLogoProps = {
  className?: string;
  variant?: "dark" | "light";
};

export function BrandLogo({ className, variant = "dark" }: BrandLogoProps) {
  const isDark = variant === "dark";

  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      focusable="false"
      viewBox={brandMarkViewBox}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect
        x={isDark ? 130 : 145}
        y={isDark ? 140 : 155}
        width={isDark ? 670 : 640}
        height={isDark ? 700 : 670}
        rx={isDark ? 80 : 75}
        fill={isDark ? "#0e2416" : "#FFFDF9"}
        stroke={isDark ? "#22c55e" : "#111827"}
        strokeWidth={isDark ? 16 : 18}
      />
      {brandMarkPaths.map((path) => (
        <path
          key={path}
          d={path}
          fill="none"
          stroke={isDark ? "#4ade80" : "#111827"}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="28"
        />
      ))}
    </svg>
  );
}
