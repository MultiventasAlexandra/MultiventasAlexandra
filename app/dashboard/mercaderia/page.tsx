"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { registrarIngreso, sinEfectivo, useDb } from "@/lib/db";
import type { Compra, ItemCompra } from "@/lib/types";
import { comparar, compraValida, cuantosEmpaques, cuentaCompra, empaqueSuelto, leeN, num, plural, round2, sumar, textoStock, type Emp } from "@/lib/venta";
import { cuando, mensajeDe, soles } from "@/lib/utils";
import { ElegirEmpaque } from "@/components/Empaques";
import Escaner, { hallar } from "@/components/Escaner";
import { Foto } from "@/components/Dibujo";
import Faltantes from "@/components/Faltantes";
import { useGuardado } from "@/components/useGuardado";
import { Err, Medios, Precio, usePagos, useToast } from "@/components/ui";

type Extra = { productoId: string; e: Emp; q: string; c: string };
const emp = (i: ItemCompra): Emp => ({ nombre: i.empaque, eq: i.eq });

export default function MercaderiaPage() {
  const db = useDb()!;
  const avisar = useToast();
  const [compraId, setCompraId] = useState("");
  const [llego, setLlego] = useGuardado<Record<string, string[]>>("llego", {});
  const [extras, setExtras] = useGuardado<Extra[]>("llego-extras", []);
  const [proveedor, setProveedor] = useGuardado("llego-proveedor", "");
  const [documento, setDocumento] = useGuardado("llego-documento", "");
  const [aviso, setAviso] = useState<{ texto: string; codigo?: string } | null>(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { setCompraId(new URLSearchParams(location.search).get("compra") ?? ""); }, []);

  const pendientes = db.compras.filter((c) => !c.recibida);
  const compra = pendientes.find((c) => c.id === compraId);
  const prod = (id: string | null) => db.productos.find((p) => p.id === id) ?? null;
  const conteo = compra ? compra.items.map((_, i) => llego[compra.id]?.[i] ?? "") : [];
  const anotar = (c: Compra, valores: string[]) => { setLlego((l) => ({ ...l, [c.id]: valores })); setError(""); };
  const estados = compra?.items.map((it, i) => comparar(it.cantidad, conteo[i], (n) => plural(n, it.empaque))) ?? [];
  const cuantos = (k: string) => estados.filter((e) => e.k === k).length;
  const cambiar = (i: number, x: Partial<Extra>) => { setExtras((l) => l.map((e, j) => (j === i ? { ...e, ...x } : e))); setError(""); };
  const total = sumar(extras.map((e) => leeN(e.c) || 0));
  const pago = usePagos(total, "efectivo");

  const leer = (t: string): string | void => {
    setError("");
    const p = hallar(db.productos, t);
    if (p === "varios") return setAviso({ texto: `Hay varios productos parecidos a «${t}». Escribe el nombre completo` });
    if (!p) { setAviso({ texto: `${t} no está registrado`, codigo: t }); return `${t} no está registrado`; }
    setAviso(null);
    const j = compra?.items.findIndex((i) => i.productoId === p.id) ?? -1;
    if (compra && j >= 0) anotar(compra, conteo.map((v, i) => (i === j ? num((leeN(v) || 0) + 1) : v)));
    else setExtras((l) => (l.some((e) => e.productoId === p.id) ? l.map((e) => (e.productoId === p.id ? { ...e, q: num((leeN(e.q) || 0) + 1) } : e)) : [{ productoId: p.id, e: db.empaques.find((e) => e.productoId === p.id) ?? empaqueSuelto(p), q: "1", c: "" }, ...l]));
    return `${p.nombre} contado`;
  };

  const registrar = async (ev: FormEvent) => {
    ev.preventDefault();
    const sin = compra?.items.find((it, i) => { const n = leeN(conteo[i]); return !(n === 0 || compraValida(prod(it.productoId), emp(it), n)); });
    const malo = extras.map((e) => { const p = prod(e.productoId)!; return !compraValida(p, e.e, leeN(e.q)) ? `Revisa la cantidad de ${p.nombre}` : !(leeN(e.c) > 0) ? `Falta cuánto costó: ${p.nombre}` : ""; }).find(Boolean);
    const r = sin ? `Falta revisar ${sin.nombre}. Si no llegó, pon 0` : !compra && !extras.length ? "Escanea al menos un producto" : malo || (!compra && !proveedor.trim() ? "Escribe quién trajo la mercadería" : extras.length ? pago.error || sinEfectivo(db, pago.pagos) : "");
    if (r) return setError(r);
    setGuardando(true);
    try {
      const i = await registrarIngreso({ compraId: compra?.id ?? null, llego: conteo.map(leeN), extras: extras.map((e) => ({ productoId: e.productoId, empaque: e.e.nombre, eq: e.e.eq, cantidad: leeN(e.q), costo: round2(leeN(e.c)) })), proveedor, documento, pagos: extras.length ? pago.pagos : [] });
      avisar(`Ingreso ${i.codigo} registrado. El stock ya subió`);
      setExtras([]); setProveedor(""); setDocumento(""); setCompraId(""); pago.limpiar();
    } catch (x) { setError(mensajeDe(x)); } finally { setGuardando(false); }
  };

  return <><div className="enc"><h1>Llegó mercadería</h1></div>
    <div className="recs">{pendientes.map((c) => <button key={c.id} type="button" className="t rec" aria-pressed={c === compra} onClick={() => { setCompraId(c.id); setError(""); }}><b>Compra {c.codigo}</b><span className="s">{cuando(c.fecha)}, {soles(c.total)}</span><span className="fos">{c.items.slice(0, 4).map((i, n) => <Foto key={n} imagen={prod(i.productoId)?.imagen} />)}</span></button>)}
      <button type="button" className="t rec" aria-pressed={!compra} onClick={() => { setCompraId(""); setError(""); }}><b>Sin lista de compras</b><span className="s">Lo trajo un proveedor</span><span className="gde">+</span></button></div>
    <div className="bento"><div className="c8 pila"><Escaner placeholder="Escanea cada producto que llegó" onLeer={leer} />
      {aviso && <div className="aviso sinm" role="alert"><span>{aviso.texto}</span>{aviso.codigo && <Link className="b" href={`/dashboard/productos?nuevo=${encodeURIComponent(aviso.codigo)}`}>Registrar producto</Link>}</div>}
      {compra && <div className="lns sinm"><div className="fila entre"><h2>Compara con la lista</h2><button type="button" className="b" onClick={() => anotar(compra, compra.items.map((i) => num(i.cantidad)))}>Llegó todo completo</button></div>
        {compra.items.map((it, i) => <div key={i} className="ln cmp" data-k={estados[i].k}><Foto imagen={prod(it.productoId)?.imagen} /><div className="no"><b>{it.nombre}</b><span className="s m">Compraste {cuantosEmpaques(prod(it.productoId), emp(it), it.cantidad)}</span></div>
          <label>Llegó<input className="in" inputMode="decimal" aria-label={`Cuánto llegó de ${it.nombre}`} value={conteo[i]} onChange={(e) => anotar(compra, conteo.map((v, j) => (j === i ? e.target.value : v)))} /></label><span className="es">{estados[i].t === "No hay" ? "No llegó" : estados[i].t}</span></div>)}</div>}
      <div className="lns sinm">{compra && extras.length > 0 && <h2>No estaba en la lista</h2>}
        {extras.map((x, i) => { const p = prod(x.productoId); return p && <div key={p.id} className="ln edi"><Foto imagen={p.imagen} /><div className="no"><b>{p.nombre}</b><span className="s m">Hay {textoStock(p, p.stock)}</span></div>
          <label className="lc">Cantidad<input className="in" inputMode="decimal" value={x.q} onChange={(e) => cambiar(i, { q: e.target.value })} /></label><ElegirEmpaque producto={p} valor={x.e} onChange={(e) => cambiar(i, { e })} />
          <label className="lp">Costo total<input className="in" inputMode="decimal" placeholder="S/ 0.00" value={x.c} onChange={(e) => cambiar(i, { c: e.target.value })} /></label><button type="button" className="x" aria-label={`Quitar ${p.nombre}`} onClick={() => setExtras(extras.filter((_, j) => j !== i))}>×</button>
          <span className="s son">{cuentaCompra(p, x.e, leeN(x.q), leeN(x.c))}</span></div>; })}
        {!compra && !extras.length && <div className="vacio"><b>Escanea el primer producto que llegó</b><p className="m">También puedes escribir su nombre, por ejemplo papa</p></div>}</div></div>
      <form className="t c4 pila fija" id="fmer" noValidate onSubmit={registrar}><h2>{compra ? `Compra ${compra.codigo}` : "Datos del ingreso"}</h2>
        {compra ? <div><div className="tri"><div data-k="ok"><b className="gde">{cuantos("ok")}</b>completos</div><div data-k="fa"><b className="gde">{cuantos("fa")}</b>con faltante</div><div data-k="so"><b className="gde">{cuantos("so")}</b>de más</div></div><p className="s m">{cuantos("") ? `Falta revisar ${plural(cuantos(""), "producto")}` : "Todo revisado"}. Ya se pagaron {soles(compra.total)}</p></div>
          : <div id="mdat"><label>Proveedor<input className="in" list="provs" autoComplete="off" maxLength={120} value={proveedor} onChange={(e) => { setProveedor(e.target.value); setError(""); }} /></label><datalist id="provs">{[...new Set(db.ingresos.filter((i) => !i.compraId).map((i) => i.proveedor))].map((n) => <option key={n} value={n} />)}</datalist><label>Guía o factura<input className="in" autoComplete="off" maxLength={60} placeholder="Opcional" value={documento} onChange={(e) => setDocumento(e.target.value)} /></label></div>}
        {(!compra || extras.length > 0) && <><Medios de={pago} /><div className="res"><span className="m">{compra ? "Por pagar de lo extra" : plural(extras.length, "producto")}</span><Precio v={total} /></div></>}
        <Err>{error}</Err><button className="b p full" disabled={guardando}>{guardando ? "Guardando…" : "Registrar ingreso"}</button></form></div>
    <Faltantes />
    {db.ingresos.length > 0 && <h2 className="sub">Ingresos registrados</h2>}
    <div className="pts anc">{db.ingresos.slice(0, 30).map((x) => { const difs = x.items.filter((i) => i.comprado !== null && i.comprado !== i.cantidad); return <article key={x.id} className="t hi"><b>{x.proveedor}</b><p className="s m">{cuando(x.fecha)}{x.documento && `, ${x.documento}`}</p><Precio v={x.total} />
      <ul>{x.items.filter((i) => i.cantidad > 0).map((i, n) => <li key={n}>{cuantosEmpaques(prod(i.productoId), emp(i), i.cantidad)} de {i.nombre}</li>)}</ul>
      {difs.length > 0 && <p className="difs">{difs.map((i, n) => <span key={n} className="bl">{i.cantidad < i.comprado! ? "Faltó" : "Llegó de más"} {plural(+Math.abs(i.cantidad - i.comprado!).toFixed(3), i.empaque)} de {i.nombre}</span>)}</p>}<p className="s m">{x.codigo}, recibió {x.usuario}</p></article>; })}</div>
  </>;
}
