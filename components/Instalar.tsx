"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Download } from "lucide-react";
import { secciones } from "./nav";
import { Dialogo } from "./ui";

// El navegador ofrece instalar una sola vez y puede ser antes de que se dibuje el botón: se guarda para cuando lo toquen.
type Oferta = Event & { prompt: () => Promise<unknown> };
let oferta: Oferta | null = null;
const oyentes = new Set<() => void>();
const cambiar = (o: Oferta | null) => { oferta = o; oyentes.forEach((f) => f()); };
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); cambiar(e as Oferta); });
  window.addEventListener("appinstalled", () => cambiar(null));
}
const yaEsApp = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const escuchar = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; };

/** Botón para tener el sistema como app. No sale si ya se abrió instalada. */
export default function Instalar({ className }: { className?: string }) {
  const lista = useSyncExternalStore(escuchar, () => oferta, () => null);
  const app = useSyncExternalStore(escuchar, yaEsApp, () => true);
  const [ayuda, setAyuda] = useState(false);
  if (app) return null;
  const iphone = /iPhone|iPad/.test(navigator.userAgent);
  return <><button type="button" className={className} onClick={() => { if (!lista) return setAyuda(true); cambiar(null); void lista.prompt(); }}><Download className="ic" aria-hidden="true" />Instalar<span> app</span></button>
    {ayuda && createPortal(<Dialogo titulo="Instalar la app" className="confirma" onCerrar={() => setAyuda(false)}><h2>Instalar la app</h2>
      <p>{iphone ? "En Safari toca el botón Compartir y elige «Agregar a inicio»." : "Abre el menú del navegador (⋮) y elige «Instalar app» o «Agregar a pantalla principal». Si no aparece, puede que ya esté instalada."}</p>
      <div className="pie"><button type="button" className="b" data-foco onClick={() => setAyuda(false)}>Entendido</button></div></Dialogo>, document.body)}</>;
}

/** Guarda las pantallas en el equipo para abrirlas sin internet: en el panel todas, en la tienda solo la portada. */
export function GuardarApp() {
  const ruta = usePathname(), panel = /^\/(dashboard|login)/.test(ruta), tienda = ruta === "/";
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || (!panel && !tienda)) return;
    const t = setTimeout(async () => {
      try {
        await navigator.serviceWorker.register("/sw.js");
        // La cámara se carga recién al usarla; se trae ahora para que también lea códigos sin internet.
        if (panel) { await import("@zxing/browser"); void navigator.storage?.persist?.(); }
        const vistos = performance.getEntriesByType("resource").map((r) => new URL(r.name));
        const archivos = vistos.map((u) => u.pathname).filter((r) => r.startsWith("/_next/static/"));
        // Las fotos que se vieron antes de que esto empezara a guardar; las demás se guardan al verlas.
        const fotos = vistos.filter((u) => u.pathname.startsWith("/fotos/") || u.pathname.includes("/object/public/productos/")).map((u) => u.href);
        (await navigator.serviceWorker.ready).active?.postMessage({ guardar: panel ? "panel" : "tienda", paginas: panel ? ["/dashboard", ...secciones.map((s) => s.href).slice(1), "/dashboard/productos/importar", "/login", "/"] : ["/"], archivos, fotos });
      } catch (e) { console.error("No se pudo guardar la app en el equipo", e); }
    }, 3000);
    return () => clearTimeout(t);
  }, [panel, tienda]);
  return null;
}
