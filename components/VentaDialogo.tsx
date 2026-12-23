"use client";

import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { anularVenta, quienArmo, traerVentas, useDb } from "@/lib/db";
import { enLista, mensajeDe } from "@/lib/utils";
import Comanda, { imprimir } from "./Comanda";
import Devolver, { type Cambio } from "./Devolver";
import { useYo } from "./Sesion";
import { Dialogo, Err, useToast, useConfirmar } from "./ui";

/** Comanda de una venta: reimprimir o anular. Con `imprimirYa` sale al abrir (recién cobrada). */
export default function VentaDialogo({ id, imprimirYa, onCambio, onCerrar }: { id: string; imprimirYa?: boolean; onCambio?: (c: Cambio) => void; onCerrar: () => void }) {
  const confirmar = useConfirmar();
  const venta = useDb()!.ventas.find((v) => v.id === id);
  const yo = useYo();
  const avisar = useToast();
  const [error, setError] = useState("");
  const [anulando, setAnulando] = useState(false);
  const [devuelve, setDevuelve] = useState(false);
  const [armo, setArmo] = useState<Awaited<ReturnType<typeof quienArmo>>>(null);
  useEffect(() => { let sigue = true; quienArmo(id).then((a) => { if (sigue) setArmo(a); }, console.error); return () => { sigue = false; }; }, [id]);
  useEffect(() => { if (imprimirYa) { const t = setTimeout(imprimir, 150); return () => clearTimeout(t); } }, [imprimirYa]);
  // Se relee al abrir: si es antigua no está en memoria, y en otro equipo pudieron anularla o devolver algo.
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  // Sin internet se muestra la que está en este equipo.
  const tengo = useRef(Boolean(venta)), esperaRef = useRef(venta?.pendiente);
  useEffect(() => { if (!imprimirYa && !esperaRef.current) traerVentas({ id }, 1).then((r) => { if (!r.cuantas) cerrar.current(); }, (e) => { if (tengo.current) return; avisar(mensajeDe(e), "error"); cerrar.current(); }); }, [imprimirYa, id, avisar]);
  if (!venta) return null;
  if (devuelve) return <Devolver venta={venta} onCambio={onCambio} onCerrar={onCerrar} />;

  const anular = async () => {
    if (!(await confirmar({ titulo: `¿Anular la venta ${venta.codigo}?`, texto: `${venta.pedidoId ? "También se cancela su pedido web. " : ""}El stock vuelve y el dinero se devuelve por el mismo medio de pago.`, si: "Sí, anular venta" }))) return;
    setAnulando(true);
    try { await anularVenta(venta.id); avisar(`Venta ${venta.codigo} anulada`); onCerrar(); } catch (e) { setError(mensajeDe(e)); setAnulando(false); }
  };
  return <Dialogo titulo={`Venta ${venta.codigo}`} onCerrar={onCerrar} className="tick">
    {venta.anulada && <p className="aviso">Esta venta está anulada</p>}
    {venta.pendiente && <p className="aviso exito">Cobrada sin internet. Se envía sola cuando vuelva</p>}
    <Comanda de={venta} />
    <Err>{error}</Err>
    <div className="pie"><p className="m s atendio">Cajero: <b>{venta.vendedor}</b>{armo && <span className="bl">Armó la lista: <b>{armo.creo}</b></span>}{armo && armo.escanearon.length > 0 && <span className="bl">Escaneó: <b>{enLista(armo.escanearon)}</b></span>}</p>
      {yo?.rol !== "vendedor" && !venta.pendiente && !venta.anulada && venta.items.some((i) => (i.devuelta ?? 0) < i.cantidad) && <button type="button" className="b" onClick={() => setDevuelve(true)}>Devolver</button>}
      {yo?.rol === "admin" && !venta.pendiente && !venta.anulada && !venta.items.some((i) => i.devuelta) && <button type="button" className="b" disabled={anulando} onClick={anular}>Anular</button>}
      <button type="button" className="b" onClick={imprimir}><Printer className="ic" aria-hidden="true" />Imprimir</button><button type="button" className="b p" data-foco onClick={onCerrar}>{imprimirYa ? "Nueva venta" : "Cerrar"}</button></div>
  </Dialogo>;
}
