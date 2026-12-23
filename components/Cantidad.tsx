"use client";

import { useState } from "react";
import type { Producto, Unidad } from "@/lib/types";
import { cantidad, cantidadValida, importe, leeN, num, porUnidad, presentaciones } from "@/lib/venta";
import { soles } from "@/lib/utils";
import { Dialogo, Err, Precio } from "./ui";
import { Foto } from "./Dibujo";

const rapidas = { kg: [[0.25, "¼ kg"], [0.5, "½ kg"], [1, "1 kg"], [2, "2 kg"]], und: [1, 2, 5, 10].map((n) => [n, n]), bolsita: [1, 2, 5, 10].map((n) => [n, n]) } as Record<Unidad, [number, string | number][]>;

/** Pide peso o cantidad. `onListo` devuelve el motivo si no se pudo agregar. */
export default function Cantidad({ producto: p, unidad, inicial = 1, boton, foto, onListo, onCerrar }: { producto: Producto; unidad?: Unidad; inicial?: number; boton: string; foto?: boolean; onListo: (unidad: Unidad, q: number) => string; onCerrar: () => void }) {
  const opciones = presentaciones(p);
  const [u, setU] = useState<Unidad>(unidad ?? opciones[0].unidad);
  const [texto, setTexto] = useState(num(inicial));
  const [error, setError] = useState("");
  const v = opciones.find((o) => o.unidad === u)!;
  const q = leeN(texto);
  const vale = cantidadValida(u, q);

  return <Dialogo titulo={p.nombre} onCerrar={onCerrar}><form noValidate onSubmit={(e) => {
    e.preventDefault();
    const r = vale ? onListo(u, +q.toFixed(3)) : u === "kg" ? "Escribe el peso, por ejemplo 1.25" : "Escribe una cantidad entera";
    if (r) setError(r); else onCerrar();
  }}>
    {foto && <Foto className="dfoto" imagen={p.imagen} />}
    <div><h2>{p.nombre}</h2>{foto && p.descripcion && <p className="m">{p.descripcion}</p>}</div>
    {opciones.length > 1 && <fieldset className="seg"><legend className="sr">Presentación</legend><div>{opciones.map((o) => <label key={o.unidad}><input type="radio" name="pres" checked={o.unidad === u} onChange={() => { setU(o.unidad); setTexto("1"); setError(""); }} /><span>{o.unidad === "kg" ? "Por kilo" : "Por bolsita"}</span></label>)}</div></fieldset>}
    <label><span>{{ kg: "Peso en kilos", bolsita: "Bolsitas", und: "Unidades" }[u]}</span><input className="in" id="dq" data-foco onFocus={(e) => e.target.select()} inputMode="decimal" autoComplete="off" value={texto} onChange={(e) => { setTexto(e.target.value); setError(""); }} /></label>
    <div id="dqs">{rapidas[u].map(([n, t]) => <button key={n} type="button" className="b" aria-pressed={n === q} onClick={() => { setTexto(String(n)); setError(""); }}>{t}</button>)}</div>
    <div className="res"><span className="m">{vale ? `${cantidad(u, q)} × ` : ""}{soles(v.precio)} {!vale && porUnidad(u)}</span><Precio v={vale ? importe(v.precio, q) : 0} /></div>
    <Err>{error}</Err>
    <div className="pie"><button type="button" className="b" onClick={onCerrar}>Cancelar</button><button className="b p">{boton}</button></div>
  </form></Dialogo>;
}
