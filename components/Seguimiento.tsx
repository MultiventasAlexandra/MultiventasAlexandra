"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useDb, verPedido } from "@/lib/db";
import { olvidarPedido, whatsappLink } from "@/lib/brand";
import type { EstadoPedido, PedidoVisto } from "@/lib/types";
import { cantidad, plural } from "@/lib/venta";
import { cuando, mensajeDe, soles } from "@/lib/utils";
import { Foto, Logo } from "./Dibujo";
import { Cargando, Precio } from "./ui";

const pasos: [EstadoPedido, string][] = [["pendiente", "Recibido"], ["preparando", "Preparando"], ["listo", "Listo para recoger"], ["entregado", "Entregado"]];
const titulos: Record<EstadoPedido, string> = { pendiente: "recibimos tu pedido", preparando: "estamos preparando tu pedido", listo: "ya puedes recoger tu pedido", entregado: "ya tienes tu pedido", cancelado: "tu pedido se canceló" };

/** Lo que ve el cliente con el enlace de su pedido. Se actualiza solo mientras lo tenga abierto. */
export default function Seguimiento({ id }: { id: string }) {
  const db = useDb();
  const [p, setP] = useState<PedidoVisto | null | undefined>();
  const [error, setError] = useState("");
  const fin = p === null || p?.estado === "entregado" || p?.estado === "cancelado";
  useEffect(() => {
    if (fin) return olvidarPedido(id);
    const leer = () => { if (document.visibilityState === "visible") verPedido(id).then((x) => { setP(x); setError(""); }, (e) => setError(mensajeDe(e))); };
    leer();
    const reloj = setInterval(leer, 20000);
    document.addEventListener("visibilitychange", leer);
    return () => { clearInterval(reloj); document.removeEventListener("visibilitychange", leer); };
  }, [id, fin]);
  const t = db?.tienda, voy = pasos.findIndex(([e]) => e === p?.estado);
  const escribe = t?.whatsapp && <a className="b" href={whatsappLink(t.whatsapp, p ? `Hola, te escribo por mi pedido ${p.codigo}.` : "Hola, quiero consultar por mi pedido.")} target="_blank" rel="noreferrer">Escribir a la tienda</a>;
  return <main className="libre"><Link href="/" aria-label="Ir a la tienda"><Logo alto={56} /></Link>
    {error && <p className="aviso" role="alert">{error}</p>}
    {p === undefined || !db ? !error && <Cargando /> : !p ? <div className="t pila"><h1>No encontramos ese pedido</h1><p>Revisa que el enlace esté completo. Los pedidos se pueden ver aquí durante 30 días.</p><div className="fila">{escribe}</div></div>
      : <><div className="t pila" role="status"><h1>{p.nombre}, {titulos[p.estado]}</h1><p className="m">{p.codigo}, actualizado {cuando(p.actualizado).toLowerCase()}</p>
        {voy >= 0 && <ol className="segui">{pasos.map(([e, n], i) => <li key={e} data-ya={i <= voy} aria-current={i === voy ? "step" : undefined}>{n}</li>)}</ol>}
        {p.estado === "cancelado" ? <p>Si no sabes por qué, escríbenos y lo vemos.</p> : p.estado !== "entregado" && <p>{p.estado === "listo" ? "Te esperamos" : "Lo recoges"}{t?.direccion ? ` en ${t.direccion}` : " en la tienda"}.{t?.horario && ` ${t.horario.replace(/\.$/, "")}.`} Pagas al recoger.</p>}<div className="fila">{escribe}</div></div>
        <div className="t"><h2>Lo que pediste</h2>{p.items.map((i, n) => { const falto = i.pedida !== undefined && i.cantidad < i.pedida, dice = (q: number) => (i.unidad === "und" ? plural(q, "unidad") : cantidad(i.unidad, q)); return <div key={n} className="mv segl"><Foto imagen={db.productos.find((x) => x.id === i.productoId)?.imagen} /><div><b>{i.nombre}</b><span className={`s ${falto ? "sal" : "m"}`}>{!falto ? dice(i.cantidad) : i.cantidad ? `Solo hay ${dice(i.cantidad)} de ${dice(i.pedida!)}` : "No hay"}</span></div><span className="im">{soles(i.importe)}</span></div>; })}
          <div className="res"><span className="m">Total{p.descuento > 0 && <span className="bl">Descuento {soles(p.descuento)}</span>}</span><Precio v={p.total} /></div></div></>}
  </main>;
}
