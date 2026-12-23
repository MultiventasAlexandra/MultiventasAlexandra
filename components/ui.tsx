"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Cliente, Metodo, Pago, Producto } from "@/lib/types";
import { barras, leeN, porUnidad, presentaciones, round2, sumar } from "@/lib/venta";
import { soles } from "@/lib/utils";

/** Precio al estilo de la etiqueta de anaquel, con los céntimos arriba. */
export function Precio({ v, className = "" }: { v: number; className?: string }) {
  const [a, b] = Math.abs(v).toFixed(2).split(".");
  return <span className={`pr ${className}`}><span className="sr">{v < 0 ? "−" : ""}S/ {a}.{b}</span><span aria-hidden="true"><small>{v < 0 ? "−" : ""}S/</small>{a}<sup>{b}</sup></span></span>;
}

export const Precios = ({ p }: { p: Pick<Producto, "modo" | "precio" | "precioBolsita" | "gramosBolsita"> }) =>
  <span className="pvs">{presentaciones(p).map((v) => <span key={v.unidad} className="pv"><Precio v={v.precio || 0} />{porUnidad(v.unidad) && <span className="s">{porUnidad(v.unidad)}</span>}</span>)}</span>;

export function Barras({ codigo }: { codigo: string }) {
  const bits = barras(codigo);
  return <svg viewBox={`0 0 ${bits.length + 20} 40`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`Código ${codigo}`}>
    <path fill="#fff" d={`M0 0h${bits.length + 20}v40H0z`} />
    {[...bits.matchAll(/1+/g)].map((m) => <rect key={m.index} x={m.index + 10} width={m[0].length} height="40" />)}
  </svg>;
}

export const Vacio = ({ titulo, texto }: { titulo: string; texto: string }) => <div className="t vacio c12"><b>{titulo}</b><p className="m">{texto}</p></div>;
export const Cargando = () => <p className="vacio m" role="status">Cargando…</p>;
export const Err = ({ children }: { children?: React.ReactNode }) => <p className="err" role="alert">{children}</p>;

export function Dialogo({ titulo, onCerrar, className, children }: { titulo: string; onCerrar: () => void; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // autoFocus corre antes de abrir el diálogo y no sirve: el foco se pone después, en [data-foco].
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>("[data-foco]")?.focus(); }, []);
  return <dialog ref={ref} className={className} onClose={(e) => { if (e.target === ref.current) onCerrar(); }} aria-label={titulo}>{children}</dialog>;
}

export const Chips = <T extends string>({ opciones, valor, onChange, label }: { opciones: [T, string][]; valor: T; onChange: (v: T) => void; label: string }) =>
  <div className="fil" role="group" aria-label={label}>{opciones.map(([v, t]) => <button key={v} type="button" className="b chip" aria-pressed={v === valor} onClick={() => onChange(v)}>{t}</button>)}</div>;

// ───────────── Pago con uno o varios medios ─────────────

export const medios: Record<Metodo, string> = { efectivo: "Efectivo", yape: "Yape", plin: "Plin", tarjeta: "Tarjeta", transferencia: "Transferencia", fiado: "Fiado" };
/** Con los que se mueve dinero de verdad. */
export const reales = (Object.keys(medios) as Metodo[]).filter((m) => m !== "fiado");
export const textoPagos = (pagos: Pago[]) => (pagos.length === 1 ? medios[pagos[0].metodo] : pagos.map((p) => `${medios[p.metodo]} ${soles(p.monto)}`).join(" + "));

const suelto = (n: number) => Math.round(n * 100) % 10 !== 0;

/**
 * El último medio elegido cubre el resto, así la suma siempre cuadra. Con `cobro`, el efectivo se baja a múltiplos
 * de 10 céntimos (no hay monedas menores) y se puede calcular el vuelto.
 */
export function usePagos(total: number, inicial: Metodo, cobro = false) {
  const [lista, setLista] = useState<Metodo[]>([inicial]);
  const [montos, setMontos] = useState<Partial<Record<Metodo, string>>>({});
  const [recibe, setRecibe] = useState("");
  const repartidos = lista.slice(0, -1).map((metodo) => ({ metodo, monto: round2(leeN(montos[metodo] ?? "")) }));
  const usado = sumar(repartidos.map((p) => p.monto || 0));
  const exacto = round2(total - usado);
  const resto = cobro && lista.at(-1) === "efectivo" && exacto > 0 ? Math.floor(Math.round(exacto * 100) / 10) / 10 : exacto;
  const sinMonto = repartidos.find((p) => !(p.monto > 0));
  const error = sinMonto ? `Escribe cuánto va en ${medios[sinMonto.metodo]}` : lista.length > 1 && !(resto > 0) ? `Lo repartido llega a ${soles(usado)} y el total es ${soles(total)}` : cobro && repartidos.some((p) => p.metodo === "efectivo" && suelto(p.monto)) ? "En efectivo no hay monedas menores a 10 céntimos" : "";
  const pagos = [...repartidos, { metodo: lista.at(-1)!, monto: resto }].filter((p) => p.monto > 0 || !cobro) as Pago[];
  return {
    lista, montos, resto, error, pagos, cobro, recibe, setRecibe,
    /** Lo que de verdad se cobra, sin los céntimos perdonados. */
    aPagar: round2(total - (exacto - resto)), redondeo: round2(exacto - resto),
    enEfectivo: pagos.find((p) => p.metodo === "efectivo")?.monto ?? 0,
    tocar: (m: Metodo) => {
      if (lista.includes(m) && lista.length === 1) return;
      setLista(lista.includes(m) ? lista.filter((x) => x !== m) : [...lista, m]);
      setMontos((a) => ({ ...a, [m]: "" }));
    },
    escribir: (m: Metodo, v: string) => setMontos((a) => ({ ...a, [m]: v })),
    limpiar: () => { setLista([inicial]); setMontos({}); setRecibe(""); },
  };
}

export function Medios({ de, fiar }: { de: ReturnType<typeof usePagos>; fiar?: boolean }) {
  const { lista, montos, resto } = de;
  const vuelto = round2(leeN(de.recibe) - de.enEfectivo);
  return <fieldset className="mix"><legend>Se paga con</legend>
    <div className="ops">{(fiar ? [...reales, "fiado" as const] : reales).map((m) => <button key={m} type="button" aria-pressed={lista.includes(m)} onClick={() => de.tocar(m)}>{medios[m]}</button>)}</div>
    {lista.length > 1 ? <div className="par">{lista.map((m, i) => i < lista.length - 1
      ? <label key={m}><span>{medios[m]}</span><input className="in" inputMode="decimal" placeholder="0.00" value={montos[m] ?? ""} onChange={(e) => de.escribir(m, e.target.value)} /></label>
      : <div key={m}><span>{medios[m]}</span><b>{resto > 0 ? soles(resto) : "Nada"}</b></div>)}</div> : <p className="s ay">Puedes elegir más de uno</p>}
    {de.cobro && de.enEfectivo > 0 && <div className="vto"><label><span>Te da en efectivo</span><input className="in" inputMode="decimal" placeholder="0.00" value={de.recibe} onChange={(e) => de.setRecibe(e.target.value)} /></label>
      {!Number.isNaN(vuelto) && <div role="status"><span>{vuelto < 0 ? "Todavía falta" : "Vuelto"}</span><b className="gde">{soles(Math.abs(vuelto))}</b></div>}</div>}
  </fieldset>;
}

/** A quién se le anota un fiado y en cuánto queda su cuenta. */
export const SeAnota = ({ a, fiado, children }: { a: Cliente; fiado: number; children?: React.ReactNode }) =>
  <p className="t li fia">Se anota a <b>{a.nombre}</b>{a.telefono && ` (${a.telefono})`}. {a.deuda ? `Ya debe ${soles(a.deuda)} y quedaría en` : "Quedaría debiendo"} {soles(a.deuda + fiado)}.{children}</p>;

// ───────────── Avisos y confirmaciones ─────────────

type Pregunta = { titulo: string; texto?: string; si: string };
const Confirmar = createContext<(p: Pregunta) => Promise<boolean>>(async () => false);
/** Pregunta antes de algo que no se deshace fácil. Cerrar la ventana cuenta como que no. */
export const useConfirmar = () => useContext(Confirmar);

type Aviso = { id: number; texto: string; mal: boolean };
const Contexto = createContext<(texto: string, tipo?: "error") => void>(() => {});
export const useToast = () => useContext(Contexto);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const avisar = useCallback((texto: string, tipo?: "error") => {
    const id = Math.random();
    setAvisos((l) => [...l, { id, texto, mal: tipo === "error" }]);
    setTimeout(() => setAvisos((l) => l.filter((a) => a.id !== id)), 4500);
  }, []);
  const [pregunta, setPregunta] = useState<(Pregunta & { responder: (si: boolean) => void }) | null>(null);
  const confirmar = useCallback((p: Pregunta) => new Promise<boolean>((resolve) => setPregunta({ ...p, responder: (si) => { setPregunta(null); resolve(si); } })), []);
  return <Contexto.Provider value={avisar}><Confirmar.Provider value={confirmar}>{children}</Confirmar.Provider>
    {pregunta && <Dialogo titulo={pregunta.titulo} className="confirma" onCerrar={() => pregunta.responder(false)}><h2>{pregunta.titulo}</h2>{pregunta.texto && <p>{pregunta.texto}</p>}
      <div className="pie"><button type="button" className="b" data-foco onClick={() => pregunta.responder(false)}>No, volver</button><button type="button" className="b p" onClick={() => pregunta.responder(true)}>{pregunta.si}</button></div></Dialogo>}
    <div className="toasts" aria-live="polite">{avisos.map((a) => <p key={a.id} className={a.mal ? "mal" : ""}>{a.texto}</p>)}</div></Contexto.Provider>;
}
