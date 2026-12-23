import { nombreTienda } from "@/lib/brand";
import { useDb } from "@/lib/db";
import type { ItemVenta, Pago, Pedido, Venta } from "@/lib/types";
import { cantidad, plural, porUnidad, tipoDocumento } from "@/lib/venta";
import { formatDate, formatTime, soles } from "@/lib/utils";
import { Logo } from "./Dibujo";
import { Barras, medios, Precio } from "./ui";

/** Ticket de 80 mm en negro. Sirve para una venta y para preparar un pedido. */
export default function Comanda({ de }: { de: Venta | Pedido }) {
  const t = useDb()!.tienda;
  const pedido = "atiende" in de;
  const pagos: Pago[] = pedido ? [] : de.pagos;
  const redondeo = pedido ? 0 : de.redondeo;
  // El cajero de una venta se ve en pantalla (VentaDialogo), no en el papel.
  const quien = pedido ? de.atiende : "";
  const items: ItemVenta[] = de.items;
  return <article className="com" id="com">
    <header><Logo alto={50} className="negro" />{t.nombre !== nombreTienda && <p className="t2">{t.nombre}</p>}{t.ruc && <p>RUC {t.ruc}</p>}{t.direccion && <p>{t.direccion}</p>}{t.whatsapp && <p>WhatsApp {t.whatsapp.replace(/^51(?=\d{9}$)/, "")}</p>}</header>
    <div className="num"><span>{pedido ? "Pedido" : "Comanda"}</span><span>{de.codigo}</span></div>
    <dl><dt>Fecha</dt><dd>{formatDate(de.fecha)} {formatTime(de.fecha)}</dd>{quien && <><dt>Atendió</dt><dd>{quien}</dd></>}<dt>Cliente</dt><dd>{de.clienteNombre}</dd>
      {pedido ? <><dt>Celular</dt><dd>{de.clienteTelefono}</dd><dt>Entrega</dt><dd>Recojo en tienda</dd></> : de.clienteDocumento && <><dt>{tipoDocumento(de.clienteDocumento)}</dt><dd>{de.clienteDocumento}</dd></>}</dl>
    <div className="its">{items.map((i, n) => <div className="it" key={n}><b>{i.nombre}</b><b>{i.importe.toFixed(2)}</b>
      <small><strong>{i.unidad === "und" ? `${i.cantidad} und` : cantidad(i.unidad, i.cantidad)}</strong> × {soles(i.precio)} {porUnidad(i.unidad) || "c/u"}</small>{i.codigo && <small>{i.codigo}</small>}{i.devuelta ? <small>Devolvió {i.unidad === "und" ? `${i.devuelta} und` : cantidad(i.unidad, i.devuelta)}</small> : null}</div>)}</div>
    <div>{plural(items.length, "producto")}</div>
    {(de.descuento > 0 || redondeo > 0) && <dl><dt>Subtotal</dt><dd>{soles(de.subtotal)}</dd>{de.descuento > 0 && <><dt>Descuento</dt><dd>− {soles(de.descuento)}</dd></>}{redondeo > 0 && <><dt>Redondeo</dt><dd>− {soles(redondeo)}</dd></>}</dl>}
    <div className="tt"><span>Total</span><Precio v={de.total} /></div>
    <dl>{pagos.length === 1 ? <><dt>Pago</dt><dd>{medios[pagos[0].metodo]}</dd></> : pagos.map((p) => <div className="cont" key={p.metodo}><dt>{p.metodo === "fiado" ? "Queda fiado" : `Pagó con ${medios[p.metodo]}`}</dt><dd>{soles(p.monto)}</dd></div>)}{!pedido && de.devuelto > 0 && <><dt>Devuelto</dt><dd>− {soles(de.devuelto)}</dd></>}</dl>
    {pedido && de.notas && <p>Nota: {de.notas}</p>}
    <div className="cb"><Barras codigo={de.codigo} /></div>
    <footer><p>{de.codigo}</p>{!pedido && <><p style={{ marginTop: 8 }}>Gracias por tu compra</p><p className="leg">Documento interno. No reemplaza boleta ni factura electrónica.</p></>}</footer>
  </article>;
}

/** Imprime la comanda que está en pantalla. @page no admite alto automático: se mide para no gastar papel de más. */
export function imprimir() {
  document.getElementById("papel")?.remove();
  const papel = document.createElement("div");
  papel.id = "papel";
  papel.append(document.getElementById("com")!.cloneNode(true));
  document.body.append(papel);
  const hoja = document.createElement("style");
  hoja.textContent = `@page{size:80mm ${Math.ceil((papel.offsetHeight * 25.4) / 96) + 8}mm;margin:3mm}`;
  papel.append(hoja);
  // Al imprimir se oculta la pantalla y el botón activo pierde el foco: se lo devolvemos para seguir con Enter o el lector.
  const activo = document.activeElement as HTMLElement | null;
  window.addEventListener("afterprint", () => { papel.remove(); activo?.focus(); }, { once: true });
  window.print();
}
