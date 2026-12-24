import { ImageResponse } from "next/og";
import { brandMarkPaths, brandMarkViewBox } from "@/lib/brand-mark";

export const alt = "Yein Studio — 3D Printing & Custom Prints";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 48,
          backgroundColor: "#1B1714",
          color: "#F6F3EC",
        }}
      >
        <svg width="300" height="314" viewBox={brandMarkViewBox}>
          <rect
            x="130"
            y="140"
            width="670"
            height="700"
            rx="105"
            fill="#2E2822"
          />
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
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              fontSize: 76,
              fontWeight: 700,
              letterSpacing: "-0.04em",
            }}
          >
            Yein Studio
          </div>
          <div
            style={{
              marginTop: 16,
              color: "#CFC5B4",
              fontSize: 28,
            }}
          >
            3D Printing &amp; Custom Prints
          </div>
        </div>
      </div>
    ),
    size,
  );
}
