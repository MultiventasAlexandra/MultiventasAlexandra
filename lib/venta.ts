// Reglas de peso, presentaciones, empaques y códigos. La base repite los cálculos de dinero y manda ella;
// aquí se usan para mostrar los importes antes de guardar (deben dar lo mismo que armar_items).

import type { CambioTicket, LineaTicket, Metodo, Modo, Producto, Unidad, Venta } from "./types";

type P = Pick<Producto, "modo" | "precio" | "precioBolsita" | "gramosBolsita">;

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Quita decimales de sobra: 1.250 → "1.25". */
export const num = (n: number) => String(+n.toFixed(3));
export const llano = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const plural = (n: number, uno: string) => `${num(n)} ${n === 1 ? uno : uno + (/[aeiouáéíóú]$/i.test(uno) ? "s" : "es")}`;

/** Lee lo que escribe la persona, con coma o punto; NaN si no es un número. */
export function leeN(texto: string | number): number {
  const t = String(texto).trim().replace(",", ".");
  return t ? Number(t) : NaN;
}

/** DNI, o carné de extranjería: se distinguen por el largo. La base repite la regla. */
export const documentoValido = (d: string) => /^(\d{8}|[A-Z0-9]{9,12})$/.test(d);
export const tipoDocumento = (d: string) => (d.length > 8 ? "Carné ext." : "DNI");

export const pesa = (p: { modo: Modo }) => p.modo === "kg" || p.modo === "kgbolsita";

export interface Presentacion { unidad: Unidad; precio: number; eq: number }
export function presentaciones(p: P): Presentacion[] {
  if (p.modo === "kgbolsita") return [{ unidad: "bolsita", precio: p.precioBolsita!, eq: p.gramosBolsita! }, { unidad: "kg", precio: p.precio, eq: 1000 }];
  return [{ unidad: p.modo, precio: p.precio, eq: p.modo === "kg" ? 1000 : 1 }];
}

export const porUnidad = (u: Unidad) => ({ und: "", kg: "por kilo", bolsita: "por bolsita" })[u];

export function cantidad(u: Unidad, q: number) {
  if (u === "kg") return q < 1 ? `${Math.round(q * 1000)} g` : `${num(q)} kg`;
  return u === "bolsita" ? plural(q, "bolsita") : String(q);
}

/** Cuántos gramos, unidades o bolsitas de stock gasta. */
export const gasto = (eq: number, q: number) => Math.round(q * eq);
export const importe = (precio: number, q: number) => Math.round((Math.round(precio * 100) * Math.round(q * 1000)) / 1000) / 100;
export const sumar = (montos: number[]) => montos.reduce((t, m) => t + Math.round(m * 100), 0) / 100;
export const cantidadValida = (u: Unidad, q: number) => q > 0 && q < 100000 && (u === "kg" ? Math.round(q * 1000) > 0 : Number.isInteger(q));

/** Qué se le devuelve al cliente si trae `cuanto` de cada línea: primero baja su deuda y el resto es dinero. Igual que `devolver` en la base. */
export function porDevolver(v: Pick<Venta, "items" | "total" | "subtotal" | "devuelto">, cuanto: number[], metodo: Metodo, deuda: number) {
  const acumulado = v.items.reduce((s, i, n) => s + (i.importe * ((i.devuelta ?? 0) + cuanto[n])) / i.cantidad, 0);
  const total = Math.max(0, round2(round2(v.subtotal ? +((v.total * acumulado) / v.subtotal).toPrecision(12) : 0) - v.devuelto));
  const resta = Math.min(total, deuda), dinero = round2(total - resta), centimos = (n: number) => Math.round(n * 100);
  // En efectivo se sube a 10 céntimos, sin pasar de lo que pagó.
  return { resta, dinero: metodo === "efectivo" ? Math.min(Math.ceil(centimos(dinero) / 10), Math.floor(centimos(v.total - v.devuelto - resta) / 10)) / 10 : dinero };
}

/** Unidad en la que se cuenta el stock. */
export const unidadBase = (p: { modo: Modo }) => (pesa(p) ? "kilo" : p.modo === "bolsita" ? "bolsita" : "unidad");
export const textoStock = (p: { modo: Modo }, base: number) => (pesa(p) ? `${num(base / 1000)} kg` : plural(base, unidadBase(p)));
/** De lo que escribe la persona (kilos o unidades) a stock en enteros. */
export const aBase = (p: { modo: Modo }, q: number) => Math.round(q * (pesa(p) ? 1000 : 1));
export const deBase = (p: { modo: Modo }, base: number) => base / (pesa(p) ? 1000 : 1);

export interface Emp { nombre: string; eq: number }
/** El empaque «suelto»: comprar por kilo, unidad o bolsita. */
export const empaqueSuelto = (p: { modo: Modo } | null): Emp => ({ nombre: p ? unidadBase(p) : "unidad", eq: p ? aBase(p, 1) : 1 });
export const esSuelto = (p: { modo: Modo } | null, e: Emp) => e.nombre === empaqueSuelto(p).nombre;
export const textoEmpaque = (p: { modo: Modo } | null, e: Emp) => (!p || esSuelto(p, e) ? e.nombre : `${e.nombre} de ${textoStock(p, e.eq)}`);
export const cuantosEmpaques = (p: { modo: Modo } | null, e: Emp, q: number) => plural(q, e.nombre) + (!p || esSuelto(p, e) ? "" : ` de ${textoStock(p, e.eq)}`);
export const compraValida = (p: { modo: Modo } | null, e: Emp, q: number) => q > 0 && q < 1000000 && (p && pesa(p) && esSuelto(p, e) ? Math.round(q * 1000) > 0 : Number.isInteger(q));

/** «Son 100 kg, el kilo sale a S/ 3.80». */
export function cuentaCompra(p: { modo: Modo } | null, e: Emp, q: number, costo: number) {
  if (!p || !compraValida(p, e, q)) return "";
  const base = q * e.eq;
  const partes = [];
  if (!esSuelto(p, e)) partes.push(`Son ${textoStock(p, base)}`);
  if (costo > 0) partes.push(`${pesa(p) ? "el kilo" : `cada ${unidadBase(p)}`} sale a S/ ${(costo / deBase(p, base)).toFixed(2)}`);
  const t = partes.join(", ");
  return t && t[0].toUpperCase() + t.slice(1);
}

/** ok, fa (falta), so (sobra) o "" si falta revisar. Sirve para lo que llega y para lo que se encuentra. */
export function comparar(esperado: number, texto: string, enTexto: (n: number) => string): { k: "" | "ok" | "fa" | "so"; t: string } {
  const n = leeN(texto);
  if (Number.isNaN(n)) return { k: "", t: "Por revisar" };
  const d = +(n - esperado).toFixed(3);
  if (!d) return { k: "ok", t: "Completo" };
  return d > 0 ? { k: "so", t: `De más: ${enTexto(d)}` } : { k: "fa", t: n === 0 ? "No hay" : `Falta ${enTexto(-d)}` };
}

// ───────────── Códigos de barras ─────────────

const digito = (d: string) => String((10 - ([...d].reverse().reduce((t, n, i) => t + Number(n) * (i % 2 ? 1 : 3), 0) % 10)) % 10);
export const codigoValido = (c: string) => /^(\d{8}|\d{12,14})$/.test(c) && digito(c.slice(0, -1)) === c.at(-1);
/** Un mismo UPC se lee con 12 o 13 dígitos según el lector. */
export const sinCeros = (c: string) => c.replace(/^0+/, "");
export const mismoCodigo = (a: string | null, b: string) => Boolean(a) && sinCeros(a!) === sinCeros(b);
/** Código interno (prefijo 2, reservado para uso de la tienda). */
export function generarCodigo(azar = Math.random()) { const b = "20" + String(Math.floor(azar * 1e10)).padStart(10, "0"); return b + digito(b); }

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const PARES = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const inv = (s: string) => [...s].map((b) => (b === "1" ? "0" : "1")).join("");
const ANCHOS = "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(" ");

/** Barras como texto de unos y ceros: EAN-13 si es posible, Code 128 para lo demás. */
export function barras(t: string): string {
  const c = t.length === 12 ? "0" + t : t;
  if (c.length === 13 && codigoValido(c)) {
    const izq = [...c.slice(1, 7)].map((n, i) => (PARES[+c[0]][i] === "L" ? L[+n] : [...inv(L[+n])].reverse().join(""))).join("");
    return `101${izq}01010${[...c.slice(7)].map((n) => inv(L[+n])).join("")}101`;
  }
  const v = [104, ...[...t].map((x) => x.charCodeAt(0) - 32)];
  v.push(v.reduce((a, n, i) => a + n * (i || 1), 0) % 103, 106);
  return v.map((n) => [...ANCHOS[n]].map((w, i) => (i % 2 ? "0" : "1").repeat(+w)).join("")).join("");
}

type EnLista = Omit<LineaTicket, "por">;
const misma = (a: { id: string; unidad: Unidad }, b: { id: string; unidad: Unidad }) => a.id === b.id && a.unidad === b.unidad;
/** Lo que hay que sumar o restar para pasar de `antes` a `despues`. */
export const diferencias = (antes: EnLista[], despues: EnLista[]): CambioTicket[] =>
  [...antes, ...despues.filter((l) => !antes.some((x) => misma(x, l)))]
    .map((l) => ({ id: l.id, unidad: l.unidad, d: +((despues.find((x) => misma(x, l))?.q ?? 0) - (antes.find((x) => misma(x, l))?.q ?? 0)).toFixed(3) })).filter((c) => c.d).reverse();
/** Lo mismo que hace mover_ticket en la base, para verlo antes de que responda. */
export const aplicar = (lineas: LineaTicket[], cambios: CambioTicket[], quien: string): LineaTicket[] => cambios.reduce((t, c) => {
  const l = t.find((x) => misma(x, c)), q = +((l?.q ?? 0) + c.d).toFixed(3), por = l?.por ?? [];
  const nueva: LineaTicket = { id: c.id, unidad: c.unidad, q, por: c.d > 0 && !por.includes(quien) ? [...por, quien] : por };
  if (q <= 0) return t.filter((x) => x !== l);
  return l ? t.map((x) => (x === l ? nueva : x)) : [nueva, ...t];
}, lineas);
