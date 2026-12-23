"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { crearPedido, evaluarCupon, useDb } from "@/lib/db";
import { mensajePedido, recordarPedido, whatsappLink } from "@/lib/brand";
import type { Pedido, Producto, Unidad } from "@/lib/types";
import { cantidad, porUnidad, round2, sumar, type Presentacion } from "@/lib/venta";
import { mensajeDe, soles } from "@/lib/utils";
import { Foto } from "./Dibujo";
import { Dialogo, Err, Precio } from "./ui";

export type LineaWeb = { p: Producto; v: Presentacion; q: number; importe: number };

/** Carrito y pedido para recoger en tienda. */
export default function Carrito({ lineas, onFijar, onVaciar, lado, onCerrar }: { lineas: LineaWeb[]; onFijar: (p: Producto, u: Unidad, q: number) => string; onVaciar: () => void; lado: string; onCerrar: () => void }) {
  const db = useDb()!;
  const [f, setF] = useState({ nombre: "", telefono: "", notas: "", cupon: "" });
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const subtotal = sumar(lineas.map((l) => l.importe));
  const cupon = evaluarCupon(db, f.cupon, subtotal);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setError(""); } });
  const fijar = (l: LineaWeb, q: number) => setError(onFijar(l.p, l.v.unidad, +q.toFixed(3)));

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const tel = f.telefono.replace(/\D/g, "");
    const r = !f.nombre.trim() ? "Escribe tu nombre" : tel.length < 9 ? "Escribe tu celular de 9 dígitos" : cupon.error;
    if (r) return setError(r);
    setEnviando(true);
    try { const p = await crearPedido({ ...f, items: lineas.map((l) => ({ productoId: l.p.id, unidad: l.v.unidad, cantidad: l.q })) }); recordarPedido(p); setPedido(p); onVaciar(); } catch (x) { setError(mensajeDe(x)); } finally { setEnviando(false); }
  };

  if (pedido) return <Dialogo titulo="Pedido enviado" className={`chat ${lado}`} onCerrar={onCerrar}><div className="entre fila cch"><h2>Pedido enviado</h2><button type="button" className="b" onClick={onCerrar}>Cerrar</button></div><div className="hecho"><div className="t pila"><h2>Recibimos tu pedido {pedido.codigo}</h2><Precio v={pedido.total} /><p>Lo vamos a preparar. Te escribimos por WhatsApp al {pedido.clienteTelefono} cuando esté listo o si no encontramos algo.</p><p>Pagas al recoger{db.tienda.direccion ? ` en ${db.tienda.direccion}` : " en la tienda"}.</p></div>
    <Link className="b full" href={`/pedido/${pedido.id}`}>Ver cómo va mi pedido</Link>
    {db.tienda.whatsapp && <a className="b full" href={whatsappLink(db.tienda.whatsapp, mensajePedido(db.tienda, pedido))} target="_blank" rel="noreferrer">Enviar resumen a la tienda</a>}
    <button type="button" className="b p full" onClick={onCerrar}>Seguir comprando</button></div></Dialogo>;

  return <Dialogo titulo="Tu carrito" className={`chat ${lado}`} onCerrar={onCerrar}><form noValidate onSubmit={enviar}><div className="entre fila cch"><h2>Tu carrito</h2><button type="button" className="b" onClick={onCerrar}>Cerrar</button></div>
    <div className="lns sinm">{lineas.map((l) => <div key={l.p.id + l.v.unidad} className="ln"><Foto imagen={l.p.imagen} /><div className="no"><b>{l.p.nombre}</b><span className="s m">{soles(l.v.precio)} {porUnidad(l.v.unidad) || "c/u"}</span></div><span className="im">{soles(l.importe)}</span>
      {(() => { const paso = l.v.unidad === "kg" ? 0.25 : 1; return <span className="ct"><span className={`cant ${l.v.unidad === "kg" ? "kg" : ""}`}><button type="button" aria-label={`Quitar ${l.p.nombre}`} onClick={() => fijar(l, Math.max(0, l.q - paso))}>−</button>{l.v.unidad === "kg" ? cantidad("kg", l.q) : l.q}<button type="button" aria-label={`Agregar ${l.p.nombre}`} onClick={() => fijar(l, l.q + paso)}>+</button></span></span>; })()}</div>)}
      {!lineas.length && <div className="vacio"><b>Tu carrito está vacío</b><p className="m">Agrega productos de la tienda para armar tu pedido</p></div>}</div>
    {lineas.length > 0 && <div className="pila"><div className="t pila datos"><h3>Recoges en tienda</h3>{(db.tienda.direccion || db.tienda.horario) && <p className="s m">{[db.tienda.direccion, db.tienda.horario].filter(Boolean).join(". ")}</p>}
      <label>Tu nombre<input className="in" autoComplete="name" maxLength={120} {...campo("nombre")} /></label><label>Celular con WhatsApp<input className="in" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="Ahí te avisamos cuando esté listo" {...campo("telefono")} /></label>
      <label>Nota<input className="in" maxLength={500} placeholder="Opcional" {...campo("notas")} /></label><label>Cupón<input className="in" maxLength={30} placeholder="Opcional" {...campo("cupon")} />{f.cupon && cupon.promo && <span className="s okt">{cupon.promo.titulo}</span>}</label></div>
      <div className="res"><span className="m">Total del pedido{cupon.descuento > 0 && <span className="bl">Descuento {soles(cupon.descuento)}</span>}</span><Precio v={round2(subtotal - cupon.descuento)} /></div>
      <Err>{error}</Err><button className="b p full" disabled={enviando}>{enviando ? "Enviando…" : "Enviar pedido"}</button><p className="s m">Usamos tu nombre y celular solo para tu pedido. <a href="/privacidad" target="_blank">Privacidad</a></p></div>}
  </form></Dialogo>;
}
