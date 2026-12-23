"use client";

import { useEffect, useRef, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { plural } from "@/lib/venta";
import { soles } from "@/lib/utils";

const LLAVE = "alexandra-burbuja";
export type Lugar = { izq: boolean; y: number };
export const lugarInicial: Lugar = { izq: false, y: 0.9 };

/** Carrito flotante: se arrastra con el dedo, el mouse o las flechas y se pega al borde más cercano. */
export default function Burbuja({ cuantos, total, lugar, onLugar, onAbrir }: { cuantos: number; total: number; lugar: Lugar; onLugar: (l: Lugar) => void; onAbrir: () => void }) {
  const [mano, setMano] = useState<{ x: number; y: number } | null>(null);
  const toma = useRef<{ x: number; y: number; dx: number; dy: number; movio: boolean } | null>(null);
  const arrastro = useRef(false);

  useEffect(() => { try { const l = JSON.parse(localStorage.getItem(LLAVE) || "null"); if (typeof l?.izq === "boolean" && l.y >= 0 && l.y <= 1) onLugar({ izq: l.izq, y: l.y }); } catch { /* lugar por defecto */ } }, [onLugar]);
  const dejar = (l: Lugar) => { onLugar(l); try { localStorage.setItem(LLAVE, JSON.stringify(l)); } catch { /* sin almacenamiento */ } };

  return <button type="button" className={`burb ${lugar.izq ? "izq" : ""} ${mano ? "mano" : ""}`} aria-label={cuantos ? `Abrir carrito, ${plural(cuantos, "producto")}, ${soles(total)}` : "Abrir carrito"}
    style={mano ? { left: mano.x, top: mano.y } : { left: lugar.izq ? "16px" : "calc(100% - 80px)", top: `calc(16px + ${lugar.y} * (100% - 96px))` }}
    onPointerDown={(e) => { if (e.button) return; const r = e.currentTarget.getBoundingClientRect(); toma.current = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, movio: false }; arrastro.current = false; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={(e) => { const t = toma.current; if (!t || (!t.movio && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 8)) return; t.movio = true; arrastro.current = true;
      setMano({ x: Math.min(innerWidth - 64, Math.max(0, e.clientX - t.dx)), y: Math.min(innerHeight - 64, Math.max(0, e.clientY - t.dy)) }); }}
    onPointerUp={() => { toma.current = null; if (!mano) return; dejar({ izq: mano.x + 32 < innerWidth / 2, y: Math.min(1, Math.max(0, (mano.y - 16) / (innerHeight - 96))) }); setMano(null); }}
    onPointerCancel={() => { toma.current = null; setMano(null); }}
    onKeyDown={(e) => { const p = { ArrowUp: { y: Math.max(0, lugar.y - 0.1) }, ArrowDown: { y: Math.min(1, lugar.y + 0.1) }, ArrowLeft: { izq: true }, ArrowRight: { izq: false } }[e.key]; if (p) { e.preventDefault(); dejar({ ...lugar, ...p }); } }}
    onClick={() => { if (arrastro.current) { arrastro.current = false; return; } onAbrir(); }}>
    <ShoppingBag aria-hidden="true" />{cuantos > 0 && <><b className="cta">{cuantos}</b><span className="suma">{soles(total)}</span></>}</button>;
}
