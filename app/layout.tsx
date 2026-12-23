import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { GuardarApp } from "@/components/Instalar";
import { SinConexion } from "@/components/Sesion";
import { ToastProvider } from "@/components/ui";
import { nombreTienda } from "@/lib/brand";
import "./globals.css";

const archivo = localFont({ src: "./archivo.woff2", weight: "100 900", declarations: [{ prop: "font-stretch", value: "62% 125%" }], variable: "--archivo", display: "swap" });

export const metadata: Metadata = {
  title: { default: nombreTienda, template: `%s | ${nombreTienda}` },
  appleWebApp: { capable: true, title: "Alexandra" },
  icons: { icon: [{ url: "/icono.svg", type: "image/svg+xml", sizes: "any" }, { url: "/app-192.png", type: "image/png", sizes: "192x192" }], apple: "/icono-192.png" },
  description: "Compra por unidad, por bolsita o por kilo y recoge tu pedido en tienda.",
};
export const viewport: Viewport = { themeColor: "#d92b1f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es-PE" className={archivo.variable}><body><ToastProvider>{children}<SinConexion /><GuardarApp /></ToastProvider></body></html>;
}
