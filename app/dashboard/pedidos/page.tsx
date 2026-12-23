"use client";

import { useEffect, useState } from "react";
import { MessageCircle, Printer } from "lucide-react";
import { cambiarEstadoPedido, pedidoListo, turnoAbierto, useDb } from "@/lib/db";
import { activarAvisos, puedeAvisar, sonar } from "@/lib/aviso";
import { mensajeCancelado, mensajeFalta, mensajeListo, whatsappLink } from "@/lib/brand";
import type { EstadoPedido, Pedido } from "@/lib/types";
import { cantidad, comparar, importe, leeN, llano, num, plural, sumar } from "@/lib/venta";
import { cuando, mensajeDe, soles } from "@/lib/utils";
import Comanda, { imprimir } from "@/components/Comanda";
import { Foto } from "@/components/Dibujo";
import { useGuardado } from "@/components/useGuardado";
import { Chips, Dialogo, Err, Medios, Precio, SeAnota, usePagos, useToast, Vacio, useConfirmar } from "@/components/ui";

const estados: Record<EstadoPedido, string> = { pendiente: "Nuevo", preparando: "Preparando", listo: "Listo para recoger", entregado: "Entregado", cancelado: "Cancelado" };

export default function PedidosPage() {
  const db = useDb()!;
  const [filtro, setFiltro] = useState<"activos" | "entregado" | "cancelado">("activos");
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [pedirAviso, setPedirAviso] = useState(false);
  const avisar = useToast();
  useEffect(() => { setPedirAviso(puedeAvisar() && Notification.permission === "default"); }, []);
  const activar = async () => { const si = await activarAvisos().catch(() => false); setPedirAviso(false); if (si) { avisar("Listo. Cuando entre un pedido vas a oír esto"); void sonar(); } else avisar("El navegador no dio permiso para avisar", "error"); };
  useEffect(() => { setAbierto(new URLSearchParams(location.search).get("id")); }, []);

  const activos: EstadoPedido[] = ["pendiente", "preparando", "listo"];
  const coincide = (p: Pedido) => llano(`${p.codigo} ${p.clienteNombre} ${p.clienteTelefono}`).includes(llano(texto.trim()));
  const pedido = db.pedidos.find((p) => p.id === abierto);
  const tarjeta = (p: Pedido) => <button key={p.id} type="button" className="t ped" data-e={p.estado} onClick={() => setAbierto(p.id)}><span className="fila entre"><b>{p.clienteNombre}</b><span className="es2">{estados[p.estado]}</span></span><span className="s m">{p.codigo}, {cuando(p.fecha)}{p.atiende && `. Lo tiene ${p.atiende}`}</span>
    <span className="fos">{p.items.slice(0, 5).map((i, n) => <Foto key={n} imagen={db.productos.find((x) => x.id === i.productoId)?.imagen} />)}</span><span className="fila entre"><span className="m">{plural(p.items.length, "producto")}</span><Precio v={p.total} /></span></button>;

  return <><div className="enc"><h1>Pedidos para recoger</h1><input className="in busq" type="search" aria-label="Buscar pedido" placeholder="Código, cliente o celular" value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
    {pedirAviso && <div className="aviso exito"><span>Recibe un aviso con sonido cuando entre un pedido, aunque estés en otra pestaña</span><button type="button" className="b" onClick={activar}>Activar avisos</button></div>}
    <Chips label="Estado" valor={filtro} onChange={setFiltro} opciones={[["activos", `Por atender (${db.pedidos.filter((p) => activos.includes(p.estado)).length})`], ["entregado", "Entregados"], ["cancelado", "Cancelados"]]} />
    {filtro === "activos" ? <div className="bento cols">{activos.map((e) => { const l = db.pedidos.filter((p) => p.estado === e && coincide(p)).reverse(); return <section key={e} className="c4 pila"><h2 className="fila entre">{{ pendiente: "Nuevos", preparando: "Preparando", listo: "Listos para recoger" }[e as "listo"]}<span className="m">{l.length}</span></h2>{l.map(tarjeta)}{!l.length && <p className="t m">{{ pendiente: "Los pedidos de la tienda en línea aparecen aquí", preparando: "Nadie está preparando pedidos", listo: "Nada esperando a que lo recojan" }[e as "listo"]}</p>}</section>; })}</div>
      : <div className="pts anc">{db.pedidos.filter((p) => p.estado === filtro && coincide(p)).slice(0, 60).map(tarjeta)}{!db.pedidos.some((p) => p.estado === filtro && coincide(p)) && <Vacio titulo="No hay pedidos aquí" texto="Cambia el filtro o la búsqueda" />}</div>}
    {pedido && <Detalle key={pedido.id} pedido={pedido} onCerrar={() => setAbierto(null)} />}
  </>;
}

function Detalle({ pedido: p, onCerrar }: { pedido: Pedido; onCerrar: () => void }) {
  const confirmar = useConfirmar();
  const db = useDb()!;
  const t = db.tienda;
  const avisar = useToast();
  const [hay, setHay] = useGuardado<string[]>(`pedido-${p.id}`, p.items.map(() => ""));
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const pago = usePagos(p.total, "yape", true);
  const fiado = pago.pagos.find((x) => x.metodo === "fiado")?.monto ?? 0;
  const cliente = db.clientes.find((c) => c.id === p.clienteId);
  const preparando = p.estado === "preparando";
  const est = p.items.map((i, n) => comparar(i.cantidad, hay[n], (x) => cantidad(i.unidad, x)));
  const faltan = p.items.flatMap((i, n) => (est[n].k === "fa" ? [`${i.nombre} (${leeN(hay[n]) ? `solo hay ${cantidad(i.unidad, leeN(hay[n]))}` : "no hay"})`] : []));
  const encontrado = sumar(p.items.map((i, n) => importe(i.precio, leeN(hay[n]) || 0)));
  const poner = (n: number, v: string) => { setHay((h) => h.map((x, i) => (i === n ? v : x))); setError(""); };

  /** Hace el cambio y abre WhatsApp con el mensaje escrito. La ventana se abre antes de esperar, o el navegador la bloquea. */
  const hacer = async (accion: () => Promise<Pedido>, dice: string, mensaje?: (p: Pedido) => string) => {
    const ventana = mensaje ? window.open("", "_blank") : null;
    setOcupado(true); setError("");
    try {
      const r = await accion();
      avisar(dice);
      if (mensaje && ventana) { ventana.opener = null; ventana.location.href = whatsappLink(r.clienteTelefono, mensaje(r)); }
      return true;
    } catch (x) { ventana?.close(); setError(mensajeDe(x)); return false; } finally { setOcupado(false); }
  };
  const listo = () => {
    const mal = p.items.findIndex((i, n) => { const x = leeN(hay[n]); return est[n].k === "" || est[n].k === "so" || !(x >= 0) || (i.unidad !== "kg" && !Number.isInteger(x)); });
    if (mal >= 0) return setError(est[mal].k === "so" ? `El cliente pidió ${cantidad(p.items[mal].unidad, p.items[mal].cantidad)} de ${p.items[mal].nombre}` : `Falta marcar ${p.items[mal].nombre}. Si no hay, pon 0`);
    void hacer(() => pedidoListo(p.id, hay.map(leeN)), `Pedido ${p.codigo} listo`, (r) => mensajeListo(t, r));
  };
  const entregar = async () => {
    const r = p.total > 0 ? pago.error : "";
    if (r) return setError(r);
    if (!turnoAbierto(db)) return setError("Abre la caja para cobrar este pedido");
    if (await hacer(() => cambiarEstadoPedido(p.id, "entregado", p.total > 0 ? pago.pagos : []), `Pedido ${p.codigo} entregado y cobrado`)) onCerrar();
  };
  const cancelar = async () => {
    if ((await confirmar({ titulo: `¿Cancelar el pedido ${p.codigo}?`, texto: `${p.estado === "listo" ? "Los productos vuelven al stock. " : ""}Se abrirá WhatsApp con el mensaje escrito para avisarle a ${p.clienteNombre}.`, si: "Sí, cancelar pedido" })) && (await hacer(() => cambiarEstadoPedido(p.id, "cancelado"), `Pedido ${p.codigo} cancelado`, (r) => mensajeCancelado(t, r)))) onCerrar();
  };

  return <Dialogo titulo={`Pedido ${p.codigo}`} className="anc pedi" onCerrar={onCerrar}><div className="pila">
    <div className="fila entre"><div><h2>{p.clienteNombre}</h2><p className="m">{p.codigo}, {cuando(p.fecha)}, {p.clienteTelefono}</p></div><span className="es2" data-e={p.estado}>{estados[p.estado]}</span></div>
    {p.notas && <p className="t li">{p.notas}</p>}
    {preparando && <div className="fila entre"><span className="m">Marca lo que encontraste</span><button type="button" className="b" onClick={() => { setHay(p.items.map((i) => num(i.cantidad))); setError(""); }}>Está todo</button></div>}
    <div className="lns sinm">{p.items.map((i, n) => { const falto = i.pedida !== undefined && i.cantidad < i.pedida; return <div key={n} className={`ln ${preparando ? "cmp pre" : "fin"}`} data-k={preparando ? est[n].k : falto ? "fa" : ""}><Foto imagen={db.productos.find((x) => x.id === i.productoId)?.imagen} /><div className="no"><b>{i.nombre}</b><span className="s m">{preparando ? "Pidió " : ""}{i.unidad === "und" ? plural(i.pedida ?? i.cantidad, "unidad") : cantidad(i.unidad, i.pedida ?? i.cantidad)}</span></div>
      {preparando ? <><label>Hay<input className="in" inputMode="decimal" aria-label={`Cuánto hay de ${i.nombre}`} value={hay[n]} onChange={(e) => poner(n, e.target.value)} /></label><span className="sino"><button type="button" className="b" aria-pressed={est[n].k === "ok"} onClick={() => poner(n, num(i.cantidad))}>Está</button><button type="button" className="b no2" aria-pressed={est[n].t === "No hay"} onClick={() => poner(n, "0")}>No hay</button></span></>
        : <span className="im">{falto && <span className="es">{i.cantidad ? `Solo ${cantidad(i.unidad, i.cantidad)}` : "No hay"}</span>}{soles(i.importe)}</span>}</div>; })}</div>
    <div className="res"><span className="m">{preparando ? "Con lo que encontraste" : p.descuento > 0 ? `Con descuento de ${soles(p.descuento)}` : "Total"}</span><Precio v={preparando ? encontrado : p.estado === "listo" ? pago.aPagar : p.total} /></div>
    {p.estado === "listo" && <Medios de={pago} fiar />}
    {p.estado === "listo" && fiado > 0 && (cliente ? <SeAnota a={cliente} fiado={fiado}>{llano(cliente.nombre) !== llano(p.clienteNombre) && ` El pedido está a nombre de ${p.clienteNombre}: confirma que sea la misma persona.`}</SeAnota> : <p className="t li fia">Este cliente ya no está registrado, así que no se le puede fiar.</p>)}
    <Err>{error}</Err>
    <div className="acc">
      {p.estado === "pendiente" && <button type="button" className="b p" disabled={ocupado} onClick={() => hacer(() => cambiarEstadoPedido(p.id, "preparando"), `Tomaste el pedido ${p.codigo}`)}>Tomar pedido</button>}
      {preparando && <button type="button" className="b p" disabled={ocupado} onClick={listo}><MessageCircle className="ic" aria-hidden="true" />Está listo, avisar</button>}
      {preparando && faltan.length > 0 && <a className="b" href={whatsappLink(p.clienteTelefono, mensajeFalta(t, p, faltan))} target="_blank" rel="noreferrer">Preguntar por lo que falta</a>}
      {p.estado === "listo" && <button type="button" className="b p" disabled={ocupado} onClick={entregar}>Entregar y cobrar</button>}
      {p.estado === "listo" && <a className="b" href={whatsappLink(p.clienteTelefono, mensajeListo(t, p))} target="_blank" rel="noreferrer"><MessageCircle className="ic" aria-hidden="true" />Avisar otra vez</a>}
      <button type="button" className="b" onClick={imprimir}><Printer className="ic" aria-hidden="true" />Imprimir</button>
      {!["entregado", "cancelado"].includes(p.estado) && <button type="button" className="b" disabled={ocupado} onClick={cancelar}>Cancelar pedido</button>}
      <button type="button" className="b" onClick={onCerrar}>Cerrar</button></div>
    <div hidden><Comanda de={p} /></div></div></Dialogo>;
}
