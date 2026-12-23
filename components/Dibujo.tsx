import { useState } from "react";
import { nombreTienda } from "@/lib/brand";

/** Foto del producto o la categoría; sin foto, o si no se pudo cargar, va el logo en gris. */
export function Foto({ imagen, className = "f", children }: { imagen?: string | null; className?: string; children?: React.ReactNode }) {
  const [rota, setRota] = useState("");
  const hay = imagen && imagen !== rota;
  // eslint-disable-next-line @next/next/no-img-element
  return <span className={`${className} ${hay ? "" : "sinfoto"}`}>{hay ? <img src={imagen} alt="" loading="lazy" onError={() => setRota(imagen)} /> : <svg aria-hidden="true"><use href="/dibujos.svg#marca" /></svg>}{children}</span>;
}

export const Marca = ({ ancho = 40 }: { ancho?: number }) => <svg width={ancho} height={ancho * 0.93} aria-hidden="true"><use href="/dibujos.svg#marca" /></svg>;
/** Logo con el nombre. Los colores salen de --l1, --l2 y --l3; la clase `negro` lo deja listo para la ticketera. */
export const Logo = ({ alto = 44, className }: { alto?: number; className?: string }) => <svg className={className} height={alto} width={alto * 4.476} role="img" aria-label={nombreTienda}><use href="/dibujos.svg#logo" /></svg>;
