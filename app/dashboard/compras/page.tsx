"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { guardarEnLista, listaDeCompras, quitarDeLista, sinEfectivo, terminarCompra, useDb } from "@/lib/db";
import type { Compra } from "@/lib/types";
import { compraValida, cuentaCompra, empaqueSuelto, leeN, llano, num, round2, sumar, textoStock } from "@/lib/venta";
import { mensajeDe, soles } from "@/lib/utils";
import { ElegirEmpaque } from "@/components/Empaques";
import { Foto } from "@/components/Dibujo";
import { Err, Medios, Precio, usePagos } from "@/components/ui";

type Linea = ReturnType<typeof listaDeCompras>[number];
const clave = (l: Linea) => l.productoId ?? l.id!;

export default function ComprasPage() {
  const db = useDb()!;
  const lista = listaDeCompras(db);
  // Lo que se está escribiendo; al salir del campo se guarda y lo ven los demás equipos.
  const [borrador, setBorrador] = useState<Record<string, { cantidad?: string; costo?: string }>>({});
  const [otro, setOtro] = useState("");
  const [error, setError] = useState("");
  const [hecha, setHecha] = useState<Compra | null>(null);
  const [terminando, setTerminando] = useState(false);
  const cola = useRef<Promise<unknown>>(Promise.resolve());
  const vigente = useRef(lista);
  vigente.current = lista;

  const producto = (l: Linea) => db.productos.find((p) => p.id === l.productoId) ?? null;
  const cant = (l: Linea) => borrador[clave(l)]?.cantidad ?? num(l.cantidad);
  const costo = (l: Linea) => borrador[clave(l)]?.costo ?? (l.costo ? l.costo.toFixed(2) : "");
  const escribir = (l: Linea, x: { cantidad?: string; costo?: string }) => { setBorrador((b) => ({ ...b, [clave(l)]: { ...b[clave(l)], ...x } })); setError(""); };
  // Los guardados van en fila y sobre la línea más reciente: al salir de un campo y tachar enseguida, ninguno pisa al otro.
  const guardar = (l: Linea, x: Partial<Linea> = {}) => {
    const c = leeN(cant(l)), t = leeN(costo(l) || "0");
    const p = cola.current.then(() => { const a = vigente.current.find((y) => clave(y) === clave(l)) ?? l; return guardarEnLista({ ...a, cantidad: c > 0 ? c : a.cantidad, costo: t >= 0 ? round2(t) : a.costo, ...x }); }).catch((e) => setError(mensajeDe(e)));
    cola.current = p;
    return p;
  };

  const tachados = lista.filter((l) => l.comprado);
  const total = sumar(tachados.map((l) => leeN(costo(l)) || 0));
  const pago = usePagos(total, "efectivo");

  const terminar = async (e: FormEvent) => {
    e.preventDefault();
    const malo = tachados.map((l) => (!compraValida(producto(l), { nombre: l.empaque, eq: l.eq }, leeN(cant(l))) ? `Revisa la cantidad de ${l.nombre}` : !(leeN(costo(l)) > 0) ? `Falta cuánto costó: ${l.nombre}` : "")).find(Boolean);
    const r = !tachados.length ? "Tacha lo que ya compraste" : malo || pago.error || sinEfectivo(db, pago.pagos);
    if (r) return setError(r);
    setTerminando(true); setError("");
    try {
      // Primero se guarda lo que quedó a medio escribir: la base arma la compra con lo guardado.
      await cola.current;
      for (const l of tachados) if (borrador[clave(l)]) await guardarEnLista({ ...l, cantidad: leeN(cant(l)), costo: round2(leeN(costo(l))) });
      setHecha(await terminarCompra(pago.pagos)); setBorrador({}); pago.limpiar(); scrollTo(0, 0);
    } catch (x) { setError(mensajeDe(x)); } finally { setTerminando(false); }
  };
  const agregar = async (e: FormEvent) => {
    e.preventDefault();
    const n = otro.trim();
    if (!n) return;
    const p = db.productos.find((x) => llano(x.nombre) === llano(n));
    const e0 = p && (db.empaques.find((x) => x.productoId === p.id) ?? empaqueSuelto(p));
    const anotado = p && db.lista.find((l) => l.productoId === p.id);
    try { await guardarEnLista({ id: anotado?.id, productoId: p?.id ?? null, nombre: p?.nombre ?? n, empaque: e0?.nombre ?? "unidad", eq: e0?.eq ?? 1, cantidad: 1, costo: 0, comprado: false, oculto: false }); setOtro(""); } catch (x) { setError(mensajeDe(x)); }
  };

  return <><div className="enc"><h1>Lista de compras</h1><span className="m">Se llena sola con lo que está por acabarse</span></div>
    {hecha && <div className="aviso exito" role="status"><span>Compra {hecha.codigo} registrada como egreso de {soles(hecha.total)}. Cuando llegue, compárala con la lista</span><Link className="b" href={`/dashboard/mercaderia?compra=${hecha.id}`}>Comparar lo que llegó</Link></div>}
    <div className="bento"><div className="c8 pila"><div className="lns sinm">{lista.map((l) => {
      const p = producto(l), e = { nombre: l.empaque, eq: l.eq };
      return <div key={clave(l)} className={`ln cpr ${l.comprado ? "ya" : ""}`}><input type="checkbox" className="ck" checked={l.comprado} aria-label={`Comprado: ${l.nombre}`} onChange={(ev) => { setError(""); void guardar(l, { comprado: ev.target.checked }); }} />
        <Foto imagen={p?.imagen} />
        <div className="no"><b>{l.nombre}</b><span className="s m">{p ? (p.stock ? `Quedan ${textoStock(p, p.stock)}` : "Agotado") : "Anotado a mano"}</span></div>
        <label className="lc">Cantidad<input className="in" inputMode="decimal" value={cant(l)} onChange={(ev) => escribir(l, { cantidad: ev.target.value })} onBlur={() => borrador[clave(l)] && guardar(l)} /></label>
        {p ? <ElegirEmpaque producto={p} valor={e} onChange={(x) => guardar(l, { empaque: x.nombre, eq: x.eq })} /> : <span className="uni">unidades</span>}
        <label className="lp">Costó en total<input className="in" inputMode="decimal" placeholder="S/ 0.00" value={costo(l)} onChange={(ev) => escribir(l, { costo: ev.target.value })} onBlur={() => borrador[clave(l)] && guardar(l)} /></label>
        <button type="button" className="x" aria-label={`Quitar ${l.nombre} de la lista`} onClick={() => (l.productoId ? guardar(l, { oculto: true, comprado: false }) : quitarDeLista(l.id!).catch((x) => setError(mensajeDe(x))))}>×</button>
        <span className="s son">{cuentaCompra(p, e, leeN(cant(l)), leeN(costo(l)))}</span></div>;
    })}{!lista.length && <div className="vacio"><b>No falta nada por comprar</b><p className="m">Cuando un producto baje de su mínimo, aparece aquí</p></div>}</div>
      <form className="fila" onSubmit={agregar}><input className="in" list="prods" maxLength={80} autoComplete="off" aria-label="Agregar otra cosa a la lista" placeholder="Agregar otra cosa, como arroz, bolsas o cinta" value={otro} onChange={(e) => setOtro(e.target.value)} /><datalist id="prods">{db.productos.filter((p) => p.estado === "activo").map((p) => <option key={p.id} value={p.nombre} />)}</datalist><button className="b">Agregar</button></form></div>
      <form className="t c4 pila fija mo" id="fcom" noValidate onSubmit={terminar}><span>{tachados.length} de {lista.length} comprados</span><Precio v={total} /><div className="prog"><i style={{ transform: `scaleX(${lista.length ? tachados.length / lista.length : 0})` }} /></div>
        <Medios de={pago} /><Err>{error}</Err><button className="b full" id="cfin" disabled={!tachados.length || terminando}>{terminando ? "Guardando…" : "Terminar compra"}</button><p className="s">Se registra como egreso. El stock sube cuando recibes la mercadería y la comparas con esta lista.</p></form></div>
  </>;
}
