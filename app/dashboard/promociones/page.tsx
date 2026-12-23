"use client";

import { FormEvent, useState } from "react";
import { deletePromocion, savePromocion, useDb } from "@/lib/db";
import type { Promocion } from "@/lib/types";
import { leeN, plural } from "@/lib/venta";
import { dayKey, formatDate, mensajeDe, soles } from "@/lib/utils";
import { Dialogo, Err, useToast, Vacio, useConfirmar } from "@/components/ui";

const enDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
const dia = (f: string) => formatDate(`${f}T12:00`);
const estado = (p: Promocion) => (!p.activa ? "Pausado" : p.fechaFin < enDias(0) ? "Vencido" : p.fechaInicio > enDias(0) ? "Programado" : p.limiteUsos && p.usos >= p.limiteUsos ? "Agotado" : "Vigente");

export default function PromocionesPage() {
  const db = useDb()!;
  const avisar = useToast();
  const [edita, setEdita] = useState<Promocion | "nuevo" | null>(null);
  const pausar = async (p: Promocion) => { try { await savePromocion({ ...p, activa: !p.activa }, p.id); } catch (x) { avisar(mensajeDe(x), "error"); } };
  return <><div className="enc"><h1>Cupones</h1><button type="button" className="b p" onClick={() => setEdita("nuevo")}>Crear cupón</button></div>
    <div className="pts anc">{db.promociones.map((p) => { const e = estado(p); return <article key={p.id} className={`t hi ${e === "Vigente" ? "am" : ""}`}><div className="fila entre"><b className="gde">{p.tipo === "porcentaje" ? `${p.valor}%` : `S/ ${p.valor}`}</b><span className="es2">{e}</span></div><h3>{p.titulo}</h3><p><strong>{p.codigo}</strong></p>
      <p className="s">Del {dia(p.fechaInicio)} al {dia(p.fechaFin)}<br />{p.minimoCompra ? `Desde ${soles(p.minimoCompra)}. ` : ""}{plural(p.usos, "uso")}{p.limiteUsos ? ` de ${p.limiteUsos}` : ""}</p><div className="fila acc2"><button type="button" className="b" aria-label={`Editar ${p.codigo}`} onClick={() => setEdita(p)}>Editar</button><button type="button" className="b" onClick={() => pausar(p)}>{p.activa ? "Pausar" : "Activar"}</button></div></article>; })}
      {!db.promociones.length && <Vacio titulo="No hay cupones" texto="Los vigentes se ven en la tienda en línea y se usan al pedir" />}</div>
    {edita && <Cupon promo={edita === "nuevo" ? undefined : edita} onCerrar={() => setEdita(null)} />}</>;
}

function Cupon({ promo: p, onCerrar }: { promo?: Promocion; onCerrar: () => void }) {
  const confirmar = useConfirmar();
  const [f, setF] = useState({ titulo: p?.titulo ?? "", codigo: p?.codigo ?? "", tipo: p?.tipo ?? ("porcentaje" as Promocion["tipo"]), valor: String(p?.valor ?? 10), minimo: String(p?.minimoCompra || ""), desde: p?.fechaInicio ?? enDias(0), hasta: p?.fechaFin ?? enDias(30), limite: String(p?.limiteUsos || "") });
  const [error, setError] = useState("");
  const campo = (k: Exclude<keyof typeof f, "tipo">, n: string, extra = {}) => <label>{n}<input className="in" maxLength={80} value={f[k]} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setError(""); }} {...extra} /></label>;
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const limite = f.limite ? leeN(f.limite) : 0;
    if (!f.titulo.trim()) return setError("Escribe un título");
    if (!(limite >= 0) || !Number.isInteger(limite)) return setError("Revisa el límite de usos");
    try { await savePromocion({ titulo: f.titulo.trim(), descripcion: p?.descripcion ?? "", codigo: f.codigo, tipo: f.tipo, valor: leeN(f.valor), minimoCompra: f.minimo ? leeN(f.minimo) : 0, fechaInicio: f.desde, fechaFin: f.hasta, limiteUsos: limite, activa: p?.activa ?? true }, p?.id); onCerrar(); } catch (x) { setError(mensajeDe(x)); }
  };
  const borrar = async () => { if (!(await confirmar({ titulo: `¿Eliminar el cupón ${p!.codigo}?`, texto: "Los clientes ya no podrán usarlo.", si: "Sí, eliminar" }))) return; try { await deletePromocion(p!.id); onCerrar(); } catch (x) { setError(mensajeDe(x)); } };
  return <Dialogo titulo={p ? "Editar cupón" : "Crear cupón"} className="anc" onCerrar={onCerrar}><form noValidate onSubmit={guardar}><h2>{p ? "Editar cupón" : "Crear cupón"}</h2><div className="campos">{campo("titulo", "Título", { placeholder: "Semana del hogar" })}{campo("codigo", "Código", { placeholder: "HOGAR10", style: { textTransform: "uppercase" } })}</div>
    <fieldset className="seg"><legend>Descuento</legend><div>{([["porcentaje", "Porcentaje"], ["monto", "Monto en soles"]] as const).map(([t, n]) => <label key={t}><input type="radio" name="tipo" checked={f.tipo === t} onChange={() => setF({ ...f, tipo: t })} /><span>{n}</span></label>)}</div></fieldset>
    <div className="campos">{campo("valor", f.tipo === "porcentaje" ? "Porcentaje" : "Soles", { inputMode: "decimal" })}{campo("minimo", "Compra mínima", { inputMode: "decimal", placeholder: "Sin mínimo" })}{campo("desde", "Desde", { type: "date" })}{campo("hasta", "Hasta", { type: "date" })}{campo("limite", "Límite de usos", { inputMode: "numeric", placeholder: "Sin límite" })}</div>
    <Err>{error}</Err><div className="pie">{p ? <button type="button" className="b" onClick={borrar}>Eliminar</button> : <button type="button" className="b" onClick={onCerrar}>Cancelar</button>}<button className="b p">Guardar cupón</button></div></form></Dialogo>;
}
