"use client";

import { FormEvent, useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { comprasDeClientes, deleteCliente, saveCliente, traerVentas, useDb } from "@/lib/db";
import { whatsappLink } from "@/lib/brand";
import type { Cliente, Venta } from "@/lib/types";
import { llano, plural, sumar, documentoValido, tipoDocumento } from "@/lib/venta";
import { cuando, mensajeDe, soles } from "@/lib/utils";
import Cuenta from "@/components/Cuenta";
import { useYo } from "@/components/Sesion";
import { Chips, Dialogo, Err, Precio, useConfirmar, useToast, Vacio } from "@/components/ui";

export default function ClientesPage() {
  const db = useDb()!;
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "deben">("todos");
  const [cuenta, setCuenta] = useState<Cliente | null>(null);
  const [edita, setEdita] = useState<Cliente | "nuevo" | null>(null);
  const [compras, setCompras] = useState<Awaited<ReturnType<typeof comprasDeClientes>>>({});
  useEffect(() => { comprasDeClientes().then(setCompras, console.error); }, [db.caja]);
  const deben = db.clientes.filter((c) => c.deuda > 0);
  const lista = (filtro === "deben" ? deben : db.clientes).filter((c) => llano(`${c.nombre} ${c.telefono} ${c.documento}`).includes(llano(texto.trim()))).map((c) => ({ c, v: compras[c.id] })).sort((a, b) => (filtro === "deben" ? b.c.deuda - a.c.deuda : (b.v?.total ?? 0) - (a.v?.total ?? 0)));
  return <><div className="enc"><h1>Clientes</h1><div className="fila"><input className="in busq" type="search" aria-label="Buscar cliente" placeholder="Nombre, celular, DNI o carné" value={texto} onChange={(e) => setTexto(e.target.value)} /><button type="button" className="b p" onClick={() => setEdita("nuevo")}>Nuevo cliente</button></div></div>
    <Chips label="Clientes" valor={filtro} onChange={setFiltro} opciones={[["todos", "Todos"], ["deben", `Deben (${deben.length})`]]} />
    {filtro === "deben" && deben.length > 0 && <div className="t mo debe suman"><span>Te deben en total</span><Precio v={sumar(deben.map((c) => c.deuda))} /></div>}
    <div className="pts anc">{lista.slice(0, 90).map(({ c, v }) => <article key={c.id} className="t hi"><div className="per"><div className="q"><span className="av2" aria-hidden="true">{c.nombre[0]}</span><div className="no"><b>{c.nombre}</b><p className="s m">{[c.telefono, c.documento && `${tipoDocumento(c.documento)} ${c.documento}`].filter(Boolean).join(", ") || "Sin datos de contacto"}</p></div></div></div>
      {c.deuda > 0 ? <p className="deu">Debe <Precio v={c.deuda} /></p> : <Precio v={v?.total ?? 0} />}<p className="s m">{v ? `${plural(v.n, "compra")}, la última ${cuando(v.ultima).toLowerCase()}` : "Todavía no compra"}</p>
      <div className="fila acc2"><button type="button" className="b" aria-label={`Ver a ${c.nombre}`} onClick={() => setEdita(c)}>Ver ficha</button><button type="button" className="b" aria-label={`Cuenta de ${c.nombre}`} onClick={() => setCuenta(c)}>{c.deuda > 0 ? "Cobrar" : "Fiado"}</button>{c.telefono && <a className="b" href={whatsappLink(c.telefono)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${c.nombre}`}><MessageCircle className="ic" aria-hidden="true" />WhatsApp</a>}</div></article>)}
      {!lista.length && <Vacio titulo={filtro === "deben" ? "Nadie te debe" : "No hay clientes aquí"} texto={filtro === "deben" ? "Al vender, elige Fiado para anotar lo que queda debiendo un cliente" : "Quien pide por la tienda en línea se registra solo"} />}</div>
    {cuenta && <Cuenta cliente={cuenta} onCerrar={() => setCuenta(null)} />}
    {edita && <Ficha cliente={edita === "nuevo" ? undefined : edita} onCerrar={() => setEdita(null)} />}</>;
}

function Ficha({ cliente: c, onCerrar }: { cliente?: Cliente; onCerrar: () => void }) {
  const confirmar = useConfirmar();
  const yo = useYo();
  const avisar = useToast();
  const [f, setF] = useState({ nombre: c?.nombre ?? "", documento: c?.documento ?? "", telefono: c?.telefono ?? "", email: c?.email ?? "", direccion: c?.direccion ?? "", notas: c?.notas ?? "" });
  const [error, setError] = useState("");
  const campo = (k: keyof typeof f, n: string, extra = {}) => <label>{n}<input className="in" maxLength={200} value={f[k]} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setError(""); }} {...extra} /></label>;
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const documento = f.documento.trim().toUpperCase();
    if (documento && !documentoValido(documento)) return setError("El DNI debe tener 8 dígitos, y el carné de extranjería de 9 a 12 letras o números");
    try { await saveCliente({ ...f, documento }, c?.id); avisar("Cliente guardado"); onCerrar(); } catch (x) { setError(mensajeDe(x)); }
  };
  const [compras, setCompras] = useState<Venta[]>([]);
  useEffect(() => { if (c) traerVentas({ clienteId: c.id }, 8).then((r) => setCompras(r.ventas), console.error); }, [c]);
  return <Dialogo titulo={c?.nombre ?? "Nuevo cliente"} className="anc" onCerrar={onCerrar}><form noValidate onSubmit={guardar}><h2>{c?.nombre ?? "Nuevo cliente"}</h2>
    {campo("nombre", "Nombre")}<div className="campos">{campo("documento", "DNI o carné de extranjería", { maxLength: 12 })}{campo("telefono", "Celular", { inputMode: "tel", maxLength: 20 })}{campo("email", "Correo", { type: "email" })}{campo("direccion", "Dirección")}</div>{campo("notas", "Notas")}
    {compras.length > 0 && <div className="mvs"><h3>Sus compras</h3>{compras.map((v) => <div key={v.id} className="mv dos"><div><b>{v.codigo}{v.anulada && ", anulada"}</b><span className="s m">{cuando(v.fecha)}, {plural(v.items.length, "producto")}</span></div><span className="im">{soles(v.total - v.devuelto)}</span></div>)}</div>}
    <Err>{error}</Err><div className="pie">{c && yo?.rol === "admin" ? <button type="button" className="b" onClick={async () => { if (!(await confirmar({ titulo: `¿Eliminar a ${c.nombre}?`, si: "Sí, eliminar" }))) return; try { await deleteCliente(c.id); onCerrar(); } catch (x) { setError(mensajeDe(x)); } }}>Eliminar</button> : <button type="button" className="b" onClick={onCerrar}>Cancelar</button>}<button className="b p">Guardar cliente</button></div></form></Dialogo>;
}
