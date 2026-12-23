import type { MetadataRoute } from "next";
import { nombreTienda } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: nombreTienda, short_name: "Alexandra", start_url: "/dashboard", display: "standalone", lang: "es-PE", background_color: "#ffffff", theme_color: "#d92b1f",
    icons: [{ src: "/icono-192.png", sizes: "192x192", type: "image/png" }, { src: "/icono-512.png", sizes: "512x512", type: "image/png" }, { src: "/icono-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  };
}
