"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ScanBarcode } from "lucide-react";
import dynamic from "next/dynamic";
import type { Producto } from "@/lib/types";
import { llano, mismoCodigo } from "@/lib/venta";

const Camara = dynamic(() => import("./Camara"), { ssr: false });

export const buscar = (productos: Producto[], texto: string) => {
  const q = llano(texto.trim());
  return productos.filter((p) => llano(p.nombre).includes(q) || p.codigo?.includes(q));
};

/** Código exacto o nombre; si varios se parecen, no adivina. */
export function hallar(productos: Producto[], texto: string): Producto | "varios" | null {
  const t = texto.trim();
  if (/^\d{6,}$/.test(t)) return productos.find((p) => mismoCodigo(p.codigo, t)) ?? null;
  const exacto = productos.find((p) => llano(p.nombre) === llano(t));
  if (exacto) return exacto;
  const l = buscar(productos, t);
  return l.length > 1 ? "varios" : l[0] ?? null;
}

/** Caja de lectura: sirve para el lector de barras (escribe y manda Enter), el teclado y la cámara. */
export default function Escaner({ placeholder, onLeer, onTexto, texto, activo = true }: { placeholder: string; onLeer: (texto: string) => string | void; onTexto?: (t: string) => void; texto?: string; activo?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [propio, setPropio] = useState("");
  const [camara, setCamara] = useState(false);
  const [leido, setLeido] = useState(0);
  const valor = texto ?? propio;
  const poner = onTexto ?? setPropio;

  // El lector escribe donde esté el cursor: si no hay ningún campo activo, se lo damos a este.
  useEffect(() => {
    if (!activo) return;
    if (matchMedia("(pointer: fine)").matches) ref.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey && !document.querySelector("dialog[open]") && !(e.target as HTMLElement).closest("input,textarea,select")) ref.current?.focus();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [activo]);

  const leer = (t: string) => { setLeido((n) => n + 1); return onLeer(t); };
  return <><form className="scan" onSubmit={(e) => { e.preventDefault(); if (!valor.trim()) return; poner(""); leer(valor.trim()); }}>
    <ScanBarcode className="ic" aria-hidden="true" />
    <input ref={ref} value={valor} onChange={(e) => poner(e.target.value)} aria-label={placeholder} placeholder={placeholder} autoComplete="off" enterKeyHint="search" />
    <button type="button" className="b" onClick={() => setCamara(true)}><Camera className="ic" aria-hidden="true" /><span>Cámara</span></button>
    {leido > 0 && <i key={leido} className="barrido" aria-hidden="true" />}
  </form>{camara && <Camara onCodigo={leer} onCerrar={() => setCamara(false)} />}</>;
}
