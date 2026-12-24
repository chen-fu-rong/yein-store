import { ImageResponse } from "next/og";
import { brandMarkPaths, brandMarkViewBox } from "@/lib/brand-mark";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          borderRadius: "22%",
          backgroundColor: "#1B1714",
        }}
      >
        <svg width="100%" height="100%" viewBox={brandMarkViewBox}>
          {brandMarkPaths.map((path) => (
            <path
              key={path}
              d={path}
              fill="none"
              stroke="#E8B84B"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="34"
            />
          ))}
        </svg>
      </div>
    ),
    size,
  );
}
