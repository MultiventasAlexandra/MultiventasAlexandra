"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { registrarReclamo, useDb, type ReclamoInput } from "@/lib/db";
import type { Reclamo } from "@/lib/types";
import { nombreTienda } from "@/lib/brand";
import { mensajeDe } from "@/lib/utils";
import HojaReclamo from "@/components/HojaReclamo";
import { Logo } from "@/components/Dibujo";
import { Cargando, Err } from "@/components/ui";

const vacia: ReclamoInput = { tipo: "reclamo", nombre: "", documento: "", domicilio: "", telefono: "", email: "", apoderado: "", bien: "producto", monto: "", descripcion: "", detalle: "", pedido: "" };

export default function ReclamosPage() {
  const t = useDb()?.tienda;
  const [f, setF] = useState(vacia);
  const [hoja, setHoja] = useState<Reclamo | null>(null);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  if (!t) return <Cargando />;
  const poner = (k: keyof ReclamoInput) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setError(""); };
  const campo = (k: keyof ReclamoInput, n: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label>{n}<input className="in" maxLength={200} value={f[k]} onChange={poner(k)} {...extra} /></label>;
  const largo = (k: keyof ReclamoInput, n: string) => <label className="a">{n}<textarea className="in" rows={4} maxLength={2000} value={f[k]} onChange={poner(k)} /></label>;
  const elegir = (k: "tipo" | "bien", titulo: string, ops: [string, string][]) => <fieldset className="seg a"><legend>{titulo}</legend><div>{ops.map(([v, n]) => <label key={v}><input type="radio" name={k} checked={f[k] === v} onChange={() => poner(k)({ target: { value: v } })} /><span>{n}</span></label>)}</div></fieldset>;
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (Object.entries(f).some(([k, v]) => !v.trim() && k !== "apoderado" && k !== "monto")) return setError("Completa todos los datos. Solo el monto y el apoderado son opcionales");
    setEnviando(true);
    try { setHoja(await registrarReclamo({ ...f, monto: f.monto.trim().replace(",", ".") })); scrollTo(0, 0); } catch (x) { setError(mensajeDe(x)); } finally { setEnviando(false); }
  };
  const cabeza = <Link href="/" className="noimp" aria-label="Ir a la tienda"><Logo alto={56} /></Link>;
  if (hoja) return <main className="libre">{cabeza}<div className="t pila noimp"><h1>Recibimos tu {hoja.tipo}</h1><p>Tu número es <b>{hoja.codigo}</b>. Te responderemos a {hoja.email} en un plazo máximo de 15 días hábiles. Guarda o imprime tu copia ahora: después no podrás volver a abrirla.</p><button type="button" className="b p" onClick={() => print()}>Imprimir o guardar mi copia</button></div><HojaReclamo r={hoja} tienda={t} /></main>;
  return <main className="libre">{cabeza}<form className="t campos" noValidate onSubmit={enviar}>
    <div className="a"><h1>Libro de Reclamaciones</h1><p className="m">{t.nombre || nombreTienda}{t.ruc && `, RUC ${t.ruc}`}{t.direccion && `. ${t.direccion}`}</p></div>
    {elegir("tipo", "¿Qué quieres registrar?", [["reclamo", "Reclamo"], ["queja", "Queja"]])}
    <p className="a s m">{f.tipo === "reclamo" ? "Reclamo: no estás conforme con el producto o servicio." : "Queja: no estás conforme con la atención."}</p>
    <h2 className="a">Tus datos</h2>
    {campo("nombre", "Nombre completo", { autoComplete: "name" })}{campo("documento", "DNI o carné de extranjería", { maxLength: 20 })}{campo("domicilio", "Domicilio", { autoComplete: "street-address" })}{campo("telefono", "Teléfono", { type: "tel", autoComplete: "tel", maxLength: 20 })}{campo("email", "Correo", { type: "email", autoComplete: "email" })}{campo("apoderado", "Padre, madre o apoderado", { placeholder: "Solo si eres menor de edad" })}
    <h2 className="a">Qué compraste</h2>
    {elegir("bien", "Es un", [["producto", "Producto"], ["servicio", "Servicio"]])}{campo("monto", "Monto en soles", { inputMode: "decimal", placeholder: "Opcional", maxLength: 12 })}{campo("descripcion", "Descripción", { placeholder: "Qué producto o servicio fue" })}
    <h2 className="a">Qué pasó</h2>{largo("detalle", "Detalle")}{largo("pedido", "Qué pides")}
    <p className="a s m">Presentar un reclamo aquí no impide acudir a otras vías ni es un requisito previo para denunciar ante el Indecopi. Usamos tus datos solo para atenderte: <Link href="/privacidad">privacidad</Link>.</p>
    <div className="a pila"><Err>{error}</Err><button className="b p" disabled={enviando}>{enviando ? "Enviando…" : "Enviar"}</button></div>
  </form></main>;
}
