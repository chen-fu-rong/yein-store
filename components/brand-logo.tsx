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
        rx={isDark ? 105 : 95}
        fill={isDark ? "#090D16" : "#FFFFFF"}
        stroke={isDark ? "none" : "#000000"}
        strokeWidth={isDark ? 0 : 18}
      />
      {brandMarkPaths.map((path) => (
        <path
          key={path}
          d={path}
          fill="none"
          stroke={isDark ? "#FFFFFF" : "#000000"}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="26"
        />
      ))}
    </svg>
  );
}
