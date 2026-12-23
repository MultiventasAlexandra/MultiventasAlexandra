"use client";

import Link from "next/link";
import { ScanBarcode } from "lucide-react";
import { efectivoEn, turnoAbierto, useDb } from "@/lib/db";
import { porReponer, serieDiaria, startOfDay, topProductos, totalDe, ventasEntre } from "@/lib/stats";
import { plural, textoStock } from "@/lib/venta";
import { cuando, soles } from "@/lib/utils";
import Barra from "@/components/Barra";
import { useYo } from "@/components/Sesion";
import { Precio } from "@/components/ui";

export default function InicioPage() {
  const db = useDb()!;
  const yo = useYo()!;
  const hoy = ventasEntre(db, startOfDay());
  const turno = turnoAbierto(db);
  const reponer = porReponer(db);
  const activos = db.pedidos.filter((p) => !["entregado", "cancelado"].includes(p.estado));
  const top = topProductos(db, ventasEntre(db, startOfDay(6)), 5);
  const encargado = yo.rol !== "vendedor";
  return <><div className="enc"><h1>Hola, {yo.nombre.split(" ")[0]}</h1><Link href="/dashboard/ventas" className="b p lle"><ScanBarcode className="ic" aria-hidden="true" />Nueva venta</Link></div>
    <div className="bento ini"><div className="t mo c5"><p>Vendido hoy</p><Precio v={totalDe(hoy)} className="xl" /><p>{plural(hoy.length, "venta")}</p></div>
      <Link href="/dashboard/caja" className="t c3"><p className="m">En el cajón</p>{turno ? <>{encargado ? <Precio v={efectivoEn(db, turno)} /> : <b className="gde">Abierta</b>}<p className="m">Abrió {turno.abrio}</p></> : <><b className="gde">Cerrada</b><p className="m">Ábrela para vender</p></>}</Link>
      {encargado ? <Link href="/dashboard/compras" className="t am c4"><p>Por reponer</p><b className="gde">{reponer.length}</b><p>{reponer.slice(0, 3).map((p) => `${p.nombre} (${textoStock(p, p.stock)})`).join(", ") || "No falta nada"}</p></Link> : <div className="t am c4"><p>Tus ventas de hoy</p><Precio v={totalDe(hoy.filter((v) => v.vendedor === yo.nombre))} /></div>}
      <div className="t c7"><h2>Pedidos por atender</h2>{activos.slice(0, 5).map((p) => <Link key={p.id} href={`/dashboard/pedidos?id=${p.id}`} className="mv dos"><div><b>{p.clienteNombre}</b><span className="s m">{p.codigo}, {cuando(p.fecha)}. {{ pendiente: "Nadie lo tomó aún", preparando: `Lo prepara ${p.atiende}`, listo: "Listo para recoger" }[p.estado as "listo"]}</span></div><span className="im">{soles(p.total)}</span></Link>)}{!activos.length && <p className="m vacioc">No hay pedidos pendientes</p>}</div>
      <div className="t c5"><h2>Lo más vendido en 7 días</h2>{top.map((x) => <div key={x.id} className="mv dos"><div><b>{x.nombre}</b><span className="s m">{x.producto ? textoStock(x.producto, x.base) : ""}</span></div><span className="im">{soles(x.total)}</span></div>)}{!top.length && <p className="m vacioc">Aparece con las primeras ventas</p>}</div>
      <div className="t c12"><h2>Últimos 7 días</h2><Barra datos={serieDiaria(db, 7).map((d) => ({ nombre: d.fecha.toLocaleDateString("es-PE", { weekday: "short" }), valor: d.total, detalle: plural(d.ventas, "venta") }))} /></div></div></>;
}
