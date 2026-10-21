import { ImageResponse } from "next/og";
import { brandMarkPaths, brandMarkViewBox } from "@/lib/brand-mark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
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
          backgroundColor: "#090D16",
        }}
      >
        <svg width="100%" height="100%" viewBox={brandMarkViewBox}>
          {brandMarkPaths.map((path) => (
            <path
              key={path}
              d={path}
              fill="none"
              stroke="#FFFFFF"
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
