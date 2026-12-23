"use client";

import { FormEvent, useState } from "react";
import { saveTienda, useDb } from "@/lib/db";
import type { Tienda } from "@/lib/types";
import { portadaInicial } from "@/lib/brand";
import { mensajeDe } from "@/lib/utils";
import { leeN } from "@/lib/venta";
import { Foto } from "@/components/Dibujo";
import SubirFoto from "@/components/SubirFoto";
import { Err, useToast } from "@/components/ui";

const campos: [Exclude<keyof Tienda, "portada" | "descuentoMaximo" | "fiadoMaximo">, string, string][] = [["nombre", "Nombre", ""], ["ruc", "RUC", "Sale en la comanda"], ["whatsapp", "WhatsApp de la tienda", "Aquí escriben los clientes, por ejemplo 987654321"], ["horario", "Horario", "Lunes a sábado, 8 a.m. a 8 p.m."], ["direccion", "Dirección", "Donde se recogen los pedidos"], ["eslogan", "Frase", "Se ve al pie de la tienda"]];

export default function MarcaPage() {
  const db = useDb()!;
  const avisar = useToast();
  const [f, setF] = useState(db.tienda);
  const [tope, setTope] = useState(String(db.tienda.descuentoMaximo));
  const [fia, setFia] = useState(String(db.tienda.fiadoMaximo));
  const [error, setError] = useState("");
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const w = f.whatsapp.replace(/\D/g, "");
    if (!f.nombre.trim()) return setError("Escribe el nombre de la tienda");
    if (f.ruc.trim() && !/^\d{11}$/.test(f.ruc.trim())) return setError("El RUC tiene 11 dígitos");
    if (w && (w.length < 9 || w.length > 15)) return setError("Revisa el número de WhatsApp");
    const descuentoMaximo = leeN(tope);
    if (!(descuentoMaximo >= 0 && descuentoMaximo <= 100)) return setError("El descuento máximo va de 0 a 100");
    const fiadoMaximo = leeN(fia);
    if (!(fiadoMaximo >= 0 && fiadoMaximo < 1000000)) return setError("Escribe hasta cuánto se le puede fiar a un cliente");
    try { await saveTienda({ ...f, descuentoMaximo, fiadoMaximo, ruc: f.ruc.trim() }); avisar("Datos guardados"); setError(""); } catch (x) { setError(mensajeDe(x)); }
  };
  return <><div className="enc"><h1>Mi tienda</h1><span className="m">Sale en la comanda, en la tienda en línea y en los mensajes de WhatsApp</span></div>
    <form className="bento" noValidate onSubmit={guardar}><div className="t c8 campos">{campos.map(([k, n, ayuda]) => <label key={k} className={k === "eslogan" || k === "direccion" ? "a" : ""}>{n}<input className="in" maxLength={160} placeholder={ayuda} value={f[k]} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setError(""); }} /></label>)}<label>Descuento máximo del equipo, en %<input className="in" inputMode="decimal" value={tope} onChange={(e) => { setTope(e.target.value); setError(""); }} /><span className="s m">Un administrador puede dar más</span></label><label>Fiado máximo por cliente, en soles<input className="in" inputMode="decimal" value={fia} onChange={(e) => { setFia(e.target.value); setError(""); }} /><span className="s m">Un administrador puede fiar más</span></label><div className="a pila"><Err>{error}</Err><button className="b p">Guardar cambios</button></div></div>
      <div className="t c4 pila"><h2>Foto de portada</h2><Foto className="dfoto" imagen={f.portada || portadaInicial} /><p className="s m">Es la foto grande de la tienda en línea. Mejor si es horizontal.</p><div className="fila"><SubirFoto lado={1800} imagen={f.portada} onCambio={(portada) => setF({ ...f, portada })} onError={setError} /></div></div></form></>;
}
