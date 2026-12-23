"use client";

import { FormEvent, useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { anotarDeuda, anularCuenta, cuentaDe, pagarFiado, useDb } from "@/lib/db";
import { mensajeDeuda, whatsappLink } from "@/lib/brand";
import type { Cliente, LineaCuenta } from "@/lib/types";
import { leeN, round2 } from "@/lib/venta";
import { cuando, mensajeDe, soles } from "@/lib/utils";
import { useYo } from "./Sesion";
import { Dialogo, Err, Medios, Precio, textoPagos, usePagos, useToast, useConfirmar } from "./ui";

/** El cuaderno de fiados de un cliente: cuánto debe, cobrarle y ver cada movimiento. */
export default function Cuenta({ cliente, onCerrar }: { cliente: Cliente; onCerrar: () => void }) {
  const confirmar = useConfirmar();
  const db = useDb()!;
  const yo = useYo()!;
  const avisar = useToast();
  const c = db.clientes.find((x) => x.id === cliente.id) ?? cliente;
  const [filas, setFilas] = useState<LineaCuenta[]>([]);
  const [anota, setAnota] = useState(c.deuda === 0);
  const [texto, setTexto] = useState(c.deuda ? c.deuda.toFixed(2) : "");
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const monto = round2(leeN(texto) || 0);
  const pago = usePagos(monto, "efectivo", true);
  // Si la deuda cambia con la ventana abierta, el formulario empieza de nuevo.
  useEffect(() => { setAnota(c.deuda === 0); setTexto(c.deuda ? c.deuda.toFixed(2) : ""); }, [c.deuda]);
  useEffect(() => { let vivo = true; cuentaDe(c.id).then((l) => { if (vivo) setFilas(l); }, (e) => setError(mensajeDe(e))); return () => { vivo = false; }; }, [c.id, c.deuda]);

  const hacer = async (accion: () => Promise<unknown>, dice: string) => {
    setGuardando(true); setError("");
    try { await accion(); avisar(dice); return true; } catch (x) { setError(mensajeDe(x)); return false; } finally { setGuardando(false); }
  };
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!(monto > 0)) return setError(anota ? "Escribe cuánto debe" : "Escribe cuánto paga");
    if (!anota && monto > c.deuda) return setError(`Solo debe ${soles(c.deuda)}`);
    if (!anota && pago.error) return setError(pago.error);
    if (await hacer(() => (anota ? anotarDeuda(c.id, monto, nota) : pagarFiado(c.id, monto, pago.pagos)), anota ? "Deuda anotada" : `Pago de ${soles(pago.aPagar)} registrado`)) onCerrar();
  };
  const encargado = yo.rol !== "vendedor";
  return <Dialogo titulo={`Cuenta de ${c.nombre}`} className="anc" onCerrar={onCerrar}><form noValidate onSubmit={guardar} onChange={() => setError("")}><h2>Cuenta de {c.nombre}</h2>
    <div className="t li debe"><span>{c.deuda ? "Debe" : "No debe nada"}</span><Precio v={c.deuda} />{c.deuda > 0 && c.telefono && <a className="b" href={whatsappLink(c.telefono, mensajeDeuda(db.tienda, c))} target="_blank" rel="noreferrer"><MessageCircle className="ic" aria-hidden="true" />Recordarle</a>}</div>
    {(anota ? encargado : true) && <><label>{anota ? "¿Cuánto debe de antes?" : "¿Cuánto paga?"}<input className="in" inputMode="decimal" placeholder="0.00" value={texto} onChange={(e) => setTexto(e.target.value)} />{anota && <span className="s m">Es lo que tenías en tu cuaderno. No mueve la caja.</span>}</label>
      {anota ? <label>Nota<input className="in" maxLength={120} placeholder="Opcional, por ejemplo: cuaderno de noviembre" value={nota} onChange={(e) => setNota(e.target.value)} /></label> : <Medios de={pago} />}</>}
    <Err>{error}</Err>
    <div className="acc">{(!anota || encargado) && <button className="b p" disabled={guardando}>{anota ? "Anotar deuda" : `Cobrar ${soles(pago.aPagar)}`}</button>}
      {encargado && c.deuda > 0 && <button type="button" className="b" onClick={() => { setAnota(!anota); setTexto(anota ? c.deuda.toFixed(2) : ""); setError(""); }}>{anota ? "Mejor cobrar" : "Anotar deuda anterior"}</button>}<button type="button" className="b" onClick={onCerrar}>Cerrar</button></div>
    {filas.length > 0 && <div className="mvs"><h3>Movimientos</h3>{filas.map((f) => <div key={f.id} className="mv dos"><div><b>{f.concepto}{f.anulado && ", deshecho"}</b><span className="s m">{cuando(f.fecha)}, {f.usuario}{f.pagos.length > 0 && `, ${textoPagos(f.pagos)}`}</span>{yo.rol === "admin" && !f.anulado && (f.tipo === "pago" || f.tipo === "anterior") && <button type="button" className="lk" disabled={guardando} onClick={async () => { if (await confirmar({ titulo: `¿Deshacer «${f.concepto}» de ${soles(Math.abs(f.monto))}?`, texto: f.tipo === "pago" ? "El dinero sale de la caja." : undefined, si: "Sí, deshacer" })) void hacer(() => anularCuenta(f.id), "Se deshizo"); }}>Deshacer</button>}</div><span className={`im ${f.monto > 0 ? "sal" : "okt"}`}>{f.monto > 0 ? "+ " : "− "}{soles(Math.abs(f.monto))}<span className="s m bl">Quedó en {soles(f.saldo)}</span></span></div>)}</div>}
  </form></Dialogo>;
}
