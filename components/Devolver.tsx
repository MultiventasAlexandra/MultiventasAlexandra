"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { devolverVenta, sinEfectivo, useDb } from "@/lib/db";
import type { Metodo, Venta } from "@/lib/types";
import { cantidad, leeN, num, plural, porDevolver } from "@/lib/venta";
import { enSesion, mensajeDe, soles } from "@/lib/utils";
import { Foto } from "./Dibujo";
import { Dialogo, Err, medios, Precio, reales, useToast } from "./ui";

export interface Cambio { codigo: string; monto: number }

/** El cliente trae de vuelta parte de una venta, por el dinero o para llevarse otra cosa. */
export default function Devolver({ venta: v, onCambio, onCerrar }: { venta: Venta; onCambio?: (c: Cambio) => void; onCerrar: () => void }) {
  const db = useDb()!;
  const router = useRouter();
  const avisar = useToast();
  const [texto, setTexto] = useState<string[]>(v.items.map(() => ""));
  const [vuelve, setVuelve] = useState(true);
  const [motivo, setMotivo] = useState("");
  const [metodo, setMetodo] = useState<Metodo>(v.pagos.find((p) => p.metodo !== "fiado")?.metodo ?? "efectivo");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const cuanto = texto.map((t) => leeN(t || "0"));
  const queda = v.items.map((i) => +(i.cantidad - (i.devuelta ?? 0)).toFixed(3));
  const mal = v.items.findIndex((i, n) => !(cuanto[n] >= 0 && cuanto[n] <= queda[n] && (i.unidad === "kg" || Number.isInteger(cuanto[n]))));
  const deuda = v.pagos.some((p) => p.metodo === "fiado") ? db.clientes.find((c) => c.id === v.clienteId)?.deuda ?? 0 : 0;
  const r = mal < 0 ? porDevolver(v, cuanto, metodo, deuda) : { resta: 0, dinero: 0 };
  const dice = (n: number) => (v.items[n].unidad === "und" ? plural(queda[n], "unidad") : cantidad(v.items[n].unidad, queda[n]));

  const guardar = async (e: FormEvent, cambia: boolean) => {
    e.preventDefault();
    const falta = mal >= 0 ? `De ${v.items[mal].nombre} puede devolver hasta ${dice(mal)}` : !cuanto.some((n) => n > 0) ? "Escribe cuánto devuelve de cada producto" : !motivo.trim() ? "Escribe por qué lo devuelve" : sinEfectivo(db, [{ metodo, monto: r.dinero }]);
    if (falta) return setError(falta);
    setGuardando(true);
    try {
      await devolverVenta(v.id, cuanto.flatMap((n, linea) => (n > 0 ? [{ linea, cantidad: n, vuelve }] : [])), metodo, motivo.trim());
      avisar(r.dinero && !cambia ? `Entrégale ${soles(r.dinero)}${metodo === "efectivo" ? "" : ` por ${medios[metodo]}`}` : "Devolución guardada");
      onCerrar();
      if (!cambia) return;
      const c = { codigo: v.codigo, monto: r.dinero };
      if (onCambio) onCambio(c); else { enSesion("cambio", JSON.stringify(c)); router.push("/dashboard/ventas"); }
    } catch (x) { setError(mensajeDe(x)); setGuardando(false); }
  };
  return <Dialogo titulo={`Devolver de la venta ${v.codigo}`} className="anc" onCerrar={onCerrar}><form noValidate onSubmit={(e) => guardar(e, false)} onChange={() => setError("")}><h2>¿Qué devuelve de {v.codigo}?</h2>
    <div className="lns sinm">{v.items.map((i, n) => queda[n] > 0 && <div key={n} className="ln devo"><Foto imagen={db.productos.find((p) => p.id === i.productoId)?.imagen} /><div className="no"><b>{i.nombre}</b><span className="s m">{i.devuelta ? "Le quedan" : "Llevó"} {dice(n)}</span></div>
      <input className="in" inputMode="decimal" placeholder="0" aria-label={`Cuánto devuelve de ${i.nombre}`} value={texto[n]} onChange={(e) => setTexto(texto.map((t, x) => (x === n ? e.target.value : t)))} /><button type="button" className="b" onClick={() => { setTexto(texto.map((t, x) => (x === n ? num(queda[n]) : t))); setError(""); }}>Todo</button></div>)}</div>
    <fieldset className="seg"><legend>¿Cómo está?</legend><div>{([[true, "Bien, vuelve al stock"], [false, "Malogrado"]] as const).map(([k, t]) => <label key={t}><input type="radio" name="vuelve" checked={vuelve === k} onChange={() => setVuelve(k)} /><span>{t}</span></label>)}</div></fieldset>
    <label>¿Por qué lo devuelve?<input className="in" maxLength={120} placeholder="Por ejemplo: vino roto" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
    {(r.dinero > 0 || !r.resta) && <fieldset className="seg"><legend>El dinero se devuelve con</legend><div>{reales.map((m) => <label key={m}><input type="radio" name="metodo" checked={m === metodo} onChange={() => setMetodo(m)} /><span>{medios[m]}</span></label>)}</div></fieldset>}
    <div className="res"><span className="m">Le entregas{r.resta > 0 && <span className="bl">Además su deuda baja {soles(r.resta)}</span>}</span><Precio v={r.dinero} /></div>
    <Err>{error}</Err><div className="acc"><button className="b p" disabled={guardando}>Devolver</button><button type="button" className="b" disabled={guardando} onClick={(e) => guardar(e, true)}>Devolver y llevar otra cosa</button><button type="button" className="b" onClick={onCerrar}>Cancelar</button></div></form></Dialogo>;
}
