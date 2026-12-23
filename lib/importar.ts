import type { ProductoInput } from "./db";
import { aBase, codigoValido, llano, pesa, round2, sinCeros } from "./venta.ts";

/** Una fila pegada desde Excel, ya revisada. `producto` solo está si se puede guardar. */
export interface FilaExcel { fila: number; nombre: string; categoria: string; error: string; ya: boolean; producto?: Omit<ProductoInput, "categoriaId"> }

export const columnas = ["Código", "Nombre", "Categoría", "Se vende por", "Precio", "Costo", "Stock", "Stock mínimo", "Precio bolsita", "Gramos bolsita"];
const nombres: Record<string, string[]> = {
  codigo: ["codigo", "codigodebarras", "barras"], nombre: ["nombre", "producto", "nombredelproducto"], categoria: ["categoria"], modo: ["sevendepor", "unidad", "medida", "venta"],
  precio: ["precio", "precioventa", "preciodeventa"], costo: ["costo", "preciocompra", "preciodecompra"], stock: ["stock", "cantidad", "stockinicial"], minimo: ["stockminimo", "minimo"],
  bolsita: ["preciobolsita", "precioporbolsita"], gramos: ["gramosbolsita", "gramosporbolsita"],
};
const soloLetras = (t: string) => llano(t).replace(/[^a-z]/g, "");

/** Separa lo copiado de Excel: columnas con tabulador y celdas entre comillas si llevan saltos de línea. */
export function celdas(texto: string): string[][] {
  const filas: string[][] = [[""]];
  let dentro = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i], fila = filas.at(-1)!;
    if (dentro) { if (c !== '"') fila[fila.length - 1] += c; else if (texto[i + 1] === '"') { fila[fila.length - 1] += c; i++; } else dentro = false; }
    else if (c === '"' && !fila.at(-1)) dentro = true;
    else if (c === "\t") fila.push("");
    else if (c === "\n") filas.push([""]);
    else if (c !== "\r") fila[fila.length - 1] += c;
  }
  return filas.map((f) => f.map((c) => c.trim().replace(/\s+/g, " ")));
}

/** NaN si no se entiende. «1,250» puede ser mil o uno: no se adivina. */
function numero(t: string) {
  const n = t.replace(/^s\/\.?\s*/i, "").replace(/\s/g, "");
  if (!n) return 0;
  if (/^\d{1,3}(,\d{3})+\.\d+$/.test(n)) return Number(n.replace(/,/g, ""));
  return /^\d+([.,]\d+)?$/.test(n) && !/^[1-9]\d{0,2},\d{3}$/.test(n) ? Number(n.replace(",", ".")) : NaN;
}

const modoDe = (t: string, bolsita: boolean) => {
  const m = soloLetras(t);
  if (["kilo", "kilos", "kg", "k", "kiloybolsita"].includes(m)) return bolsita || m === "kiloybolsita" ? "kgbolsita" : "kg";
  if (["", "unidad", "unidades", "und", "un", "u", "pieza"].includes(m)) return "und";
  return ["bolsita", "bolsitas", "bolsa"].includes(m) ? "bolsita" : null;
};

/** Con qué se reconoce un producto repetido: su nombre o su código. */
const claves = (p: { nombre: string; codigo: string | null }) => [`n${llano(p.nombre)}`, ...(p.codigo ? [`c${sinCeros(p.codigo)}`] : [])];

/** Revisa lo pegado contra los productos que ya hay. Lanza un error si faltan los títulos. */
export function leerExcel(texto: string, productos: { nombre: string; codigo: string | null }[]): FilaExcel[] {
  const [titulos, ...filas] = celdas(texto);
  const donde = Object.fromEntries(Object.entries(nombres).map(([k, alias]) => [k, titulos.findIndex((t) => alias.includes(soloLetras(t)))]));
  if (donde.nombre < 0 || donde.precio < 0) throw new Error("Copia también la primera fila, la de los títulos. Hacen falta al menos Nombre y Precio");
  const registrados = new Set(productos.flatMap(claves)), vistos = new Set<string>();
  return filas.map((celda, i) => ({ celda, fila: i + 2 })).filter((x) => x.celda.some(Boolean)).map(({ celda, fila }) => {
    const de = (k: string) => (donde[k] < 0 ? "" : celda[donde[k]] ?? "");
    const nombre = de("nombre"), categoria = de("categoria") || "General", codigo = de("codigo").replace(/^'/, "").replace(/[\s-]/g, "") || null;
    const [precio, costo, stock, minimo, bolsita, gramos] = ["precio", "costo", "stock", "minimo", "bolsita", "gramos"].map((k) => numero(de(k)));
    const modo = modoDe(de("modo"), bolsita > 0), entero = modo && !pesa({ modo });
    const suyas = claves({ nombre, codigo });
    const base = { fila, nombre: nombre || "Sin nombre", categoria, error: "", ya: false };
    if (nombre && suyas.some((k) => registrados.has(k))) return { ...base, ya: true };
    const error = !nombre ? "Falta el nombre" : nombre.length > 120 ? "El nombre es muy largo" : categoria.length > 40 ? "El nombre de la categoría es muy largo"
      : codigo && /e\+/i.test(codigo) ? "Excel cortó el código. Pon esa columna como Texto y escríbelo de nuevo" : codigo && !codigoValido(codigo) ? `El código ${codigo} no es válido`
        : suyas.some((k) => vistos.has(k)) ? "Está repetido en lo que pegaste" : !modo ? `«${de("modo")}» no se entiende. Escribe unidad, kilo o bolsita`
          : [precio, costo, stock, minimo, bolsita, gramos].some(Number.isNaN) ? "Hay un número que no se entiende. Escríbelo sin separar los miles" : round2(precio) <= 0 ? "Falta el precio"
            : modo === "kgbolsita" && (round2(bolsita) <= 0 || !Number.isInteger(gramos) || gramos <= 0) ? "Para vender por kilo y bolsita hacen falta el precio y los gramos de la bolsita"
              : entero && !(Number.isInteger(stock) && Number.isInteger(minimo)) ? "El stock debe ser un número entero" : Math.max(precio, costo, stock, minimo, bolsita) > 1000000 ? "Hay un número demasiado grande" : "";
    if (error) return { ...base, error };
    suyas.forEach((k) => vistos.add(k));
    const doble = modo === "kgbolsita";
    return { ...base, producto: { codigo, nombre, descripcion: "", modo: modo!, precio: round2(precio), precioAnterior: null, precioBolsita: doble ? round2(bolsita) : null, gramosBolsita: doble ? gramos : null, costo: round2(costo), stock: aBase({ modo: modo! }, stock), stockMinimo: aBase({ modo: modo! }, minimo), imagen: null, destacado: false, estado: "activo" } };
  });
}
