"use client";

import { FormEvent, useState } from "react";
import { resolverFaltante, useDb } from "@/lib/db";
import type { Faltante, Metodo } from "@/lib/types";
import { compraValida, cuantosEmpaques, leeN, num, plural, round2 } from "@/lib/venta";
import { cuando, mensajeDe, soles } from "@/lib/utils";
import { Foto } from "./Dibujo";
import { Dialogo, Err, medios, Precio, reales, useToast } from "./ui";

/** Lo que se pagó y no llegó, hasta que el proveedor lo traiga o devuelva el dinero. */
export default function Faltantes() {
  const db = useDb()!;
  const [ver, setVer] = useState<Faltante | null>(null);
  if (!db.faltantes.length) return null;
  const prod = (f: Faltante) => db.productos.find((p) => p.id === f.productoId) ?? null;
  return <><h2 className="sub">Pagado y sin llegar</h2><div className="pts anc">{db.faltantes.map((f) => <article key={f.id} className="t hi falto"><div className="fila"><Foto imagen={prod(f)?.imagen} /><div><b>{f.nombre}</b><p className="s m">{cuantosEmpaques(prod(f), { nombre: f.empaque, eq: f.eq }, f.cantidad)}</p></div></div><Precio v={f.costo} /><p className="s m">{f.origen}, {cuando(f.fecha).toLowerCase()}</p><button type="button" className="b" onClick={() => setVer(f)}>Resolver</button></article>)}</div>
    {ver && <Resolver f={ver} onCerrar={() => setVer(null)} />}</>;
}

const modos = { llego: "Ya llegó", devolvio: "Devolvió el dinero", perdido: "Ya no llegará" } as const;

function Resolver({ f, onCerrar }: { f: Faltante; onCerrar: () => void }) {
  const db = useDb()!;
  const avisar = useToast();
  const [como, setComo] = useState<keyof typeof modos>("llego");
  const [texto, setTexto] = useState(num(f.cantidad));
  const [metodo, setMetodo] = useState<Metodo>("efectivo");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const n = leeN(texto), p = db.productos.find((x) => x.id === f.productoId) ?? null;
  const vale = compraValida(p, { nombre: f.empaque, eq: f.eq }, n) && n <= f.cantidad;
  const monto = vale ? round2((f.costo * n) / f.cantidad) : 0;
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!vale) return setError(`Escribe una cantidad de hasta ${plural(f.cantidad, f.empaque)}`);
    setGuardando(true);
    try { await resolverFaltante(f.id, como, n, metodo); avisar(como === "llego" ? `${f.nombre}: el stock ya subió` : como === "devolvio" ? `Se anotaron ${soles(monto)} en la caja` : "Quedó anotado"); onCerrar(); } catch (x) { setError(mensajeDe(x)); setGuardando(false); }
  };
  return <Dialogo titulo={`Resolver ${f.nombre}`} onCerrar={onCerrar}><form noValidate onSubmit={guardar} onChange={() => setError("")}><h2>{f.nombre}</h2>
    <fieldset className="seg"><legend>¿Qué pasó?</legend><div>{(Object.keys(modos) as (keyof typeof modos)[]).map((m) => <label key={m}><input type="radio" name="como" checked={m === como} onChange={() => setComo(m)} /><span>{modos[m]}</span></label>)}</div></fieldset>
    <label>Cuánto, de {plural(f.cantidad, f.empaque)}<input className="in" inputMode="decimal" value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
    {como === "devolvio" && <><fieldset className="seg"><legend>Cómo lo devolvió</legend><div>{reales.map((m) => <label key={m}><input type="radio" name="metodo" checked={m === metodo} onChange={() => setMetodo(m)} /><span>{medios[m]}</span></label>)}</div></fieldset><div className="res"><span className="m">Entra a la caja</span><Precio v={monto} /></div></>}
    <Err>{error}</Err><div className="pie"><button type="button" className="b" onClick={onCerrar}>Cancelar</button><button className="b p" disabled={guardando}>Guardar</button></div></form></Dialogo>;
}
