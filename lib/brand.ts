import type { Cliente, Pedido, Tienda } from "./types";
import { cantidad, llano } from "./venta";
import { soles } from "./utils";

export const nombreTienda = "Multiventas Alexandra";

// Fotos de uso libre (public/fotos/FUENTES.txt) mientras la tienda no suba las suyas.
export const portadaInicial = "/fotos/portada.jpg";
const fotosDe: [RegExp, string][] = [[/verdura|fruta/, "verduras"], [/abarrote|menestra|grano/, "abarrotes"], [/ferreter|construc/, "ferreteria"], [/hogar|cocina|menaje/, "hogar"], [/limpieza|plastico/, "limpieza"]];
export const fotoDeCategoria = (nombre: string) => { const f = fotosDe.find(([r]) => r.test(llano(nombre))); return f ? `/fotos/${f[1]}.jpg` : null; };

/** Enlace que abre WhatsApp con el mensaje escrito; la persona solo pulsa enviar. */
export function whatsappLink(telefono: string, mensaje = "") {
  const n = telefono.replace(/\D/g, "");
  return `https://wa.me/${n.length === 9 ? `51${n}` : n}${mensaje ? `?text=${encodeURIComponent(mensaje)}` : ""}`;
}

const nombre = (p: Pedido) => p.clienteNombre.split(" ")[0];
const lineas = (p: Pedido) => p.items.filter((i) => i.cantidad > 0).map((i) => `- ${cantidad(i.unidad, i.cantidad)}${i.unidad === "und" ? " ×" : " de"} ${i.nombre}: ${soles(i.importe)}`);

const enlacePedido = (id: string) => `${location.origin}/pedido/${id}`;

// El último pedido queda en el teléfono del cliente para encontrarlo si cerró la página.
const LLAVE = "alexandra-pedido";
export const recordarPedido = (p: Pedido) => { try { localStorage.setItem(LLAVE, JSON.stringify({ id: p.id, codigo: p.codigo })); } catch { /* sin almacenamiento */ } };
export function pedidoReciente(): { id: string; codigo: string } | null { try { return JSON.parse(localStorage.getItem(LLAVE) ?? "null"); } catch { return null; } }
export const olvidarPedido = (id: string) => { if (pedidoReciente()?.id === id) localStorage.removeItem(LLAVE); };

export const mensajeDeuda = (t: Tienda, c: Cliente) => `Hola, ${c.nombre.split(" ")[0]}. Te escribimos de ${t.nombre}. Tu cuenta pendiente es de ${soles(c.deuda)}. Cuando puedas, acércate a pagarla. Gracias.`;

/** Del cliente a la tienda, al terminar de pedir. */
export const mensajePedido = (t: Tienda, p: Pedido) =>
  [`Hola, ${t.nombre}. Hice el pedido ${p.codigo} para recoger en tienda:`, ...lineas(p), ...(p.descuento ? [`Descuento: ${soles(p.descuento)}`] : []), `Total: ${soles(p.total)}`, ...(p.notas ? [`Nota: ${p.notas}`] : []), `Soy ${p.clienteNombre}.`, `Seguimiento: ${enlacePedido(p.id)}`].join("\n");

/** De la tienda al cliente, cuando ya puede pasar a recoger. */
export function mensajeListo(t: Tienda, p: Pedido) {
  const faltan = p.items.filter((i) => i.pedida !== undefined && i.cantidad < i.pedida);
  return [`Hola, ${nombre(p)}. Tu pedido ${p.codigo} ya está listo para recoger en ${t.nombre}.`, ...lineas(p),
    ...(faltan.length ? ["No encontramos completo:", ...faltan.map((i) => `- ${i.nombre} (${i.cantidad ? `solo ${cantidad(i.unidad, i.cantidad)} de ${cantidad(i.unidad, i.pedida!)}` : "no hay"})`)] : []),
    `Total a pagar: ${soles(p.total)}`, ...(t.direccion ? [`Te esperamos en ${t.direccion}.`] : []), ...(t.horario ? [`Horario: ${t.horario}`] : [])].join("\n");
}

export const mensajeFalta = (t: Tienda, p: Pedido, faltan: string[]) =>
  [`Hola, ${nombre(p)}. Te escribimos de ${t.nombre} por tu pedido ${p.codigo}. No encontramos:`, ...faltan.map((f) => `- ${f}`), "¿Lo preparamos sin eso o prefieres cambiarlo por otra cosa?"].join("\n");
export const mensajeCancelado = (t: Tienda, p: Pedido) => `Hola, ${nombre(p)}. Te escribimos de ${t.nombre}: no pudimos atender tu pedido ${p.codigo} y lo cancelamos. Disculpa la molestia.`;
