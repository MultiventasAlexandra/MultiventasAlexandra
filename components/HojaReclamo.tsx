import type { Reclamo, Tienda } from "@/lib/types";
import { nombreTienda } from "@/lib/brand";
import { formatDate, formatTime, soles } from "@/lib/utils";

/** Hoja del Libro de Reclamaciones, como se imprime. */
export default function HojaReclamo({ r, tienda }: { r: Reclamo; tienda: Tienda }) {
  const datos = (l: [string, string][]) => <dl>{l.filter((x) => x[1]).map(([n, v]) => <div key={n}><dt>{n}</dt><dd>{v}</dd></div>)}</dl>;
  return <section className="t hrec"><h2>Hoja de reclamación {r.codigo}</h2>
    {datos([["Fecha", `${formatDate(r.fecha)}, ${formatTime(r.fecha)}`], ["Proveedor", [tienda.nombre || nombreTienda, tienda.ruc && `RUC ${tienda.ruc}`, tienda.direccion].filter(Boolean).join(", ")]])}
    <h3>Consumidor</h3>{datos([["Nombre", r.nombre], ["Documento", r.documento], ["Domicilio", r.domicilio], ["Teléfono", r.telefono], ["Correo", r.email], ["Padre, madre o apoderado", r.apoderado]])}
    <h3>Bien contratado</h3>{datos([["Tipo", r.bien === "producto" ? "Producto" : "Servicio"], ["Monto", r.monto === null ? "" : soles(r.monto)], ["Descripción", r.descripcion]])}
    <h3>{r.tipo === "reclamo" ? "Reclamo" : "Queja"}</h3>{datos([["Detalle", r.detalle], ["Pedido del consumidor", r.pedido]])}
    <h3>Respuesta del proveedor</h3>{r.respondido ? datos([["Fecha", formatDate(r.respondido)], ["Respuesta", r.respuesta!]]) : <p>Pendiente. El plazo es de 15 días hábiles.</p>}
  </section>;
}
