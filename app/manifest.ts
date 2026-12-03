import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Yein Studio POS",
    short_name: "Yein POS",
    start_url: "/pos",
    display: "standalone",
    background_color: "#f6f7f5",
    theme_color: "#020617",
  };
}
