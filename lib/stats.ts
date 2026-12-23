import type { DbState, Venta } from "./types";
import { deBase, sumar } from "./venta";
import { dayKey } from "./utils";

// Cálculos del resumen y los reportes sobre los datos ya cargados.

export function startOfDay(haceDias = 0) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - haceDias); return d; }

const entre = (iso: string, desde: Date, hasta: Date) => { const t = new Date(iso).getTime(); return t >= desde.getTime() && t < hasta.getTime(); };
export const ventasEntre = (db: DbState, desde: Date, hasta = startOfDay(-1)) => db.ventas.filter((v) => !v.anulada && entre(v.fecha, desde, hasta));
export const totalDe = (ventas: Venta[]) => sumar(ventas.map((v) => v.total - v.devuelto));

/** Vendido por día en los últimos `dias` (incluye hoy). */
export function serieDiaria(db: DbState, dias: number) {
  const ventas = ventasEntre(db, startOfDay(dias - 1));
  return Array.from({ length: dias }, (_, i) => {
    const fecha = startOfDay(dias - 1 - i);
    const delDia = ventas.filter((v) => dayKey(v.fecha) === dayKey(fecha));
    return { fecha, total: totalDe(delDia), ventas: delDia.length };
  });
}

/** Lo más vendido; `base` sumada en la unidad de stock del producto. */
export function topProductos(db: DbState, ventas: Venta[], limite = 6) {
  const filas = new Map<string, { id: string; nombre: string; base: number; total: number }>();
  for (const i of ventas.flatMap((v) => v.items)) {
    const f = filas.get(i.productoId) ?? { id: i.productoId, nombre: i.nombre, base: 0, total: 0 };
    const queda = 1 - (i.devuelta ?? 0) / i.cantidad;
    f.base += Math.round(i.base * queda); f.total = sumar([f.total, i.importe * queda]);
    filas.set(i.productoId, f);
  }
  return [...filas.values()].filter((f) => f.base > 0).sort((a, b) => b.total - a.total).slice(0, limite).map((f) => ({ ...f, producto: db.productos.find((p) => p.id === f.id) }));
}

export const porReponer = (db: DbState) => db.productos.filter((p) => p.estado === "activo" && p.stock <= p.stockMinimo).sort((a, b) => deBase(a, a.stock) - deBase(b, b.stock));
