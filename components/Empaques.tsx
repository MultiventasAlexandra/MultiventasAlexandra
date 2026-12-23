"use client";

import { FormEvent, useState } from "react";
import { deleteEmpaque, saveEmpaque, useDb } from "@/lib/db";
import type { Empaque, Producto } from "@/lib/types";
import { aBase, deBase, empaqueSuelto, esSuelto, leeN, num, pesa, textoEmpaque, unidadBase, type Emp } from "@/lib/venta";
import { mensajeDe } from "@/lib/utils";
import { Dialogo, Err } from "./ui";

const comunes = ["saco", "caja", "paquete", "bolsa", "fardo", "balde"];

/** Crea o corrige un empaque. El tipo es libre: además de los comunes se puede escribir «jaba» o «docena». */
export function EmpaqueDialogo({ producto: p, empaque, onListo, onCerrar }: { producto: Producto; empaque?: Empaque; onListo?: (e: Emp) => void; onCerrar: () => void }) {
  const db = useDb()!;
  const [nombre, setNombre] = useState(empaque?.nombre ?? "");
  const [trae, setTrae] = useState(empaque ? num(deBase(p, empaque.eq)) : "");
  const [error, setError] = useState("");
  const tipos = [...new Set([...comunes, ...db.empaques.map((e) => e.nombre)])];
  const u = unidadBase(p);

  const guardar = async (e: FormEvent) => {
    e.preventDefault(); e.stopPropagation();
    const n = leeN(trae), eq = aBase(p, n), tipo = nombre.trim().toLowerCase();
    if (!tipo) return setError("Elige el tipo o escribe uno nuevo");
    if (esSuelto(p, { nombre: tipo, eq })) return setError(`«${tipo}» ya sirve para comprar suelto. Usa otro nombre`);
    if (!(n > 0) || eq < 1 || (!pesa(p) && !Number.isInteger(n))) return setError(pesa(p) ? "Escribe cuántos kilos trae, por ejemplo 50" : "Escribe una cantidad entera, por ejemplo 12");
    try {
      if (!db.empaques.some((x) => x.productoId === p.id && x.nombre === tipo && x.eq === eq)) await saveEmpaque(p.id, tipo, eq, empaque?.id);
      onListo?.({ nombre: tipo, eq }); onCerrar();
    } catch (x) { setError(mensajeDe(x)); }
  };
  return <Dialogo titulo={`Empaque de ${p.nombre}`} onCerrar={onCerrar}><form noValidate onSubmit={guardar} onChange={() => setError("")}><h2>¿Cómo viene {p.nombre}?</h2>
    <div className="fil" role="group" aria-label="Tipos">{tipos.map((t) => <button key={t} type="button" className="b chip" aria-pressed={t === nombre.trim().toLowerCase()} onClick={() => { setNombre(t); setError(""); }}>{t}</button>)}</div>
    <label>Tipo de empaque<input className="in" maxLength={30} placeholder="Elige arriba o escribe otro, como jaba" value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
    <label>{u === "kilo" ? "¿Cuántos kilos trae?" : u === "bolsita" ? "¿Cuántas bolsitas trae?" : "¿Cuántas unidades trae?"}<input className="in" inputMode="decimal" value={trae} onChange={(e) => setTrae(e.target.value)} /></label>
    <Err>{error}</Err>
    <div className="pie"><button type="button" className="b" onClick={onCerrar}>Cancelar</button><button className="b p">Guardar empaque</button></div></form></Dialogo>;
}

const clave = (e: Emp) => `${e.nombre}|${e.eq}`;

/** Lista de empaques de un producto, con «Otro empaque» al final. */
export function ElegirEmpaque({ producto: p, valor, onChange }: { producto: Producto; valor: Emp; onChange: (e: Emp) => void }) {
  const db = useDb()!;
  const [nuevo, setNuevo] = useState(false);
  const opciones: Emp[] = [...db.empaques.filter((e) => e.productoId === p.id), empaqueSuelto(p)];
  if (!opciones.some((o) => clave(o) === clave(valor))) opciones.push(valor);
  return <><label>Empaque<select className="in" value={clave(valor)} onChange={(e) => (e.target.value === "otro" ? setNuevo(true) : onChange(opciones.find((o) => clave(o) === e.target.value)!))}>
    {opciones.map((o) => { const t = textoEmpaque(p, o).replace(/unidad(es)?$/, (x) => (esSuelto(p, o) ? x : "und")); return <option key={clave(o)} value={clave(o)}>{t[0].toUpperCase() + t.slice(1)}</option>; })}<option value="otro">Otro empaque</option></select></label>
    {nuevo && <EmpaqueDialogo producto={p} onListo={onChange} onCerrar={() => setNuevo(false)} />}</>;
}

/** Empaques guardados en la ficha del producto: agregar, corregir o quitar. */
export function EmpaquesDe({ producto: p }: { producto: Producto }) {
  const db = useDb()!;
  const [edita, setEdita] = useState<Empaque | "nuevo" | null>(null);
  const [error, setError] = useState("");
  const suyos = db.empaques.filter((e) => e.productoId === p.id);
  return <div className="t pila"><h2>Cómo lo compras</h2>
    {suyos.length ? <div className="emps">{suyos.map((e) => <div key={e.id}><span>{textoEmpaque(p, e)}</span><button type="button" className="b" aria-label={`Corregir ${textoEmpaque(p, e)}`} onClick={() => setEdita(e)}>Corregir</button><button type="button" className="b x" aria-label={`Quitar ${textoEmpaque(p, e)}`} onClick={() => deleteEmpaque(e.id).catch((x) => setError(mensajeDe(x)))}>×</button></div>)}</div>
      : <p className="m">Agrega el saco, la caja o el paquete en que llega y se convierte solo a {unidadBase(p) === "kilo" ? "kilos" : unidadBase(p) === "bolsita" ? "bolsitas" : "unidades"}</p>}
    <Err>{error}</Err><button type="button" className="b" onClick={() => setEdita("nuevo")}>Agregar empaque</button>
    {edita && <EmpaqueDialogo producto={p} empaque={edita === "nuevo" ? undefined : edita} onCerrar={() => setEdita(null)} />}</div>;
}
