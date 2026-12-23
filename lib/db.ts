"use client";

// Datos de la tienda en Supabase. Las pantallas leen con useDb() y escriben con las
// funciones de abajo; precios, stock y totales se calculan en la base
// (supabase/migrations), no aquí.
// En memoria queda solo lo reciente; los reportes y el historial se piden aparte.

import { useSyncExternalStore } from "react";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { borrar, guardarEn, leer, leerTodo } from "./local";
import { supabase } from "./supabase";
import type { CambioTicket, Categoria, Cliente, Compra, DbState, EstadoPedido, Ingreso, ItemVenta, LineaCuenta, LineaLista, Metodo, MovimientoCaja, MovimientoStock, Pago, Pedido, PedidoVisto, Producto, Promocion, Reclamo, Reporte, Ticket, Tienda, Turno, Unidad, Usuario, Venta } from "./types";
import { dayKey, deSesion, enSesion, uuid } from "./utils";
import { empaqueSuelto, gasto, importe, presentaciones, round2, sumar } from "./venta";

type Tabla = Exclude<keyof DbState, "usuarioId" | "tienda">;

const vacio: DbState = {
  usuarioId: null,
  tienda: { nombre: "", eslogan: "", whatsapp: "", ruc: "", direccion: "", horario: "", portada: null, descuentoMaximo: 0, fiadoMaximo: 0 },
  usuarios: [], categorias: [], productos: [], empaques: [], clientes: [], pedidos: [], ventas: [], promociones: [], turnos: [], caja: [], lista: [], compras: [], ingresos: [], reclamos: [], faltantes: [],
};
const ordenDe: Record<Tabla, { columna: string; asc: boolean }> = {
  usuarios: { columna: "creado", asc: true }, categorias: { columna: "nombre", asc: true }, productos: { columna: "nombre", asc: true }, empaques: { columna: "eq", asc: false },
  clientes: { columna: "creado", asc: false }, pedidos: { columna: "fecha", asc: false }, ventas: { columna: "fecha", asc: false },
  promociones: { columna: "fechaFin", asc: false }, turnos: { columna: "abierto", asc: false },
  caja: { columna: "fecha", asc: false }, lista: { columna: "creado", asc: true }, compras: { columna: "fecha", asc: false }, ingresos: { columna: "fecha", asc: false }, reclamos: { columna: "fecha", asc: false }, faltantes: { columna: "fecha", asc: false },
};
const publicas: Tabla[] = ["categorias", "productos", "promociones"];
const todas = Object.keys(ordenDe) as Tabla[];
// El costo no se puede leer directo, así que en estas tablas no vale pedir "*".
const columnasPublicas = "id,codigo,nombre,descripcion,categoriaId,modo,precio,precioAnterior,precioBolsita,gramosBolsita,stock,imagen,destacado,estado,creado,actualizado";
const columnas: Partial<Record<Tabla, string>> = {
  productos: `${columnasPublicas},stockMinimo`,
  ventas: "id,codigo,clienteId,clienteNombre,clienteDocumento,items,subtotal,descuento,redondeo,total,pagos,vendedor,pedidoId,devuelto,anulada,fecha,actualizado",
};
// Después de la primera carga, de estas se pide únicamente lo que cambió.
const novedades: Partial<Record<Tabla, "fecha" | "actualizado">> = { ventas: "actualizado", caja: "fecha", pedidos: "actualizado", productos: "actualizado", clientes: "actualizado" };
/** Tablas que la próxima lectura trae enteras: lo borrado no aparece entre lo que cambió. */
const enteras = new Set<Tabla>();
/** La marca más nueva de cada tabla y desde cuándo la conocemos. */
const vistas: Partial<Record<Tabla, { ultima: string; desde: number }>> = {};
const haceDias = (n: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.toISOString(); };

let state: DbState | null = null;
let sinConexion = false;
/** Lo que se muestra: los datos de la base más lo vendido sin internet que aún no se envía. */
let vista: DbState | null = null;
/** Lo que hay en memoria salió de la copia del equipo: la próxima lectura lo trae todo de nuevo. */
let deCopia = false;
const listeners = new Set<() => void>();
const emit = () => { vista = state && conPorEnviar(state); listeners.forEach((listener) => listener()); };

// ───────────────────────── Lectura ─────────────────────────

type Fila = { id: string } & Record<string, unknown>;

async function leerTabla(tabla: Tabla, publico: boolean, previas?: Fila[]): Promise<Fila[]> {
  const { columna, asc } = ordenDe[tabla], marca = novedades[tabla];
  const entera = enteras.delete(tabla);
  const ultima = marca && !entera && previas?.length ? previas.reduce((m, f) => ((f[marca] as string) > m ? (f[marca] as string) : m), "") : "";
  const consulta = () => supabase.from(tabla).select(publico && tabla === "productos" ? columnasPublicas : columnas[tabla] ?? "*").order(columna, { ascending: asc }).order("id");
  let base = consulta;
  if (ultima) {
    if (vistas[tabla]?.ultima !== ultima) vistas[tabla] = { ultima, desde: Date.now() };
    // Un minuto de margen: otra operación pudo empezar antes y guardarse después. Pasado ese rato, ya no hace falta repetirlo.
    const reciente = Date.now() - vistas[tabla]!.desde < 90000;
    base = () => (reciente ? consulta().gte(marca!, new Date(new Date(ultima).getTime() - 60000).toISOString()) : consulta().gt(marca!, ultima));
  }
  else if (tabla === "ventas") base = () => consulta().gte("fecha", haceDias(6));
  else if (tabla === "pedidos") base = () => consulta().or(`estado.in.(pendiente,preparando,listo),actualizado.gte.${haceDias(30)}`);
  else if (tabla === "compras") base = () => consulta().or(`recibida.is.null,fecha.gte.${haceDias(60)}`);
  else if (tabla === "faltantes") base = () => consulta().gt("cantidad", 0);
  else if (tabla === "ingresos") base = () => consulta().gte("fecha", haceDias(60));
  else if (tabla === "caja") {
    // La del turno abierto y la de los seis cierres que se muestran.
    const { data, error } = await turnosRecientes("abierto");
    if (error) throw error;
    const desde = (data as unknown as { abierto: string }[]).at(-1)?.abierto ?? haceDias(6);
    base = () => consulta().gte("fecha", desde);
  }
  const filas: Fila[] = [];
  if (tabla === "turnos") {
    const { data, error } = await turnosRecientes("*");
    if (error) throw error;
    return data as unknown as Fila[];
  }
  // Supabase entrega como máximo 1000 filas por consulta.
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await base().range(desde, desde + 999);
    if (error) throw error;
    filas.push(...(data as unknown as Fila[]));
    if (data.length < 1000) break;
  }
  return ultima ? mezclar(previas!, filas, columna, asc) : filas;
}
const turnosRecientes = (que: string) => supabase.from("turnos").select(que).order("abierto", { ascending: false }).limit(7);

/** Pone lo nuevo sobre lo que ya había. Sin cambios devuelve la misma lista, para no redibujar de más. */
function mezclar(previas: Fila[], filas: Fila[], columna: string, asc: boolean) {
  const antes = new Map(previas.map((f) => [f.id, f]));
  const cambios = filas.filter((f) => { const a = antes.get(f.id); return !a || Object.keys(f).some((k) => JSON.stringify(f[k]) !== JSON.stringify(a[k])); });
  if (!cambios.length) return previas;
  cambios.forEach((f) => antes.set(f.id, { ...antes.get(f.id), ...f }));
  return [...antes.values()].sort((a, b) => String(a[columna]).localeCompare(String(b[columna]), "es") * (asc ? 1 : -1));
}

async function cargar(pedidas?: Tabla[]) {
  const { data: { session }, error } = await supabase.auth.getSession();
  // Sin internet no se puede renovar la sesión, pero sigue siendo válida: no es lo mismo que haber salido.
  if (error && isAuthRetryableFetchError(error)) throw error;
  const usuarioId = session?.user.id ?? null;
  // Si cambió la sesión hay que releer todo: cada rol ve cosas distintas.
  const base = state && !deCopia && state.usuarioId === usuarioId ? state : null;
  const permitidas = usuarioId ? todas : publicas;
  const tablas = base && pedidas ? pedidas.filter((t) => permitidas.includes(t)) : permitidas;
  const [tienda, ...listas] = await Promise.all([
    base && pedidas ? Promise.resolve(base.tienda) : leerTienda(Boolean(usuarioId)),
    ...tablas.map((t) => leerTabla(t, !usuarioId, base?.[t] as unknown as Fila[] | undefined)),
  ]);
  const nuevo: DbState = { ...(base ?? vacio), usuarioId, tienda, ...Object.fromEntries(tablas.map((t, i) => [t, listas[i]])) };
  if (nuevo.productos !== base?.productos) {
    let costos: Record<string, number> = {};
    if (["admin", "especial"].includes(nuevo.usuarios.find((u) => u.id === usuarioId && u.estado === "activo")?.rol ?? "")) {
      const { data, error } = await supabase.rpc("costos_productos");
      if (error) throw error;
      costos = data;
    }
    nuevo.productos = nuevo.productos.map((p) => ({ ...p, costo: costos[p.id] ?? 0, stockMinimo: p.stockMinimo ?? 0 }));
  }
  // Se guarda en el equipo para poder abrir y vender sin internet.
  if (!base || (["productos", "clientes", "ventas", "caja"] as const).some((t) => nuevo[t] !== base[t]) || nuevo.turnos[0]?.cerrado !== base.turnos[0]?.cerrado || nuevo.turnos[0]?.id !== base.turnos[0]?.id) void guardarEn("datos", nuevo, "copia").catch(console.error);
  state = nuevo;
  deCopia = false;
}

async function leerTienda(equipo: boolean): Promise<Tienda> {
  const { data, error } = await supabase.from("tienda").select(`nombre,eslogan,whatsapp,ruc,direccion,horario,portada${equipo ? ",descuentoMaximo,fiadoMaximo" : ""}`).single();
  if (error) throw error;
  const t = data as unknown as Tienda;
  return { ...t, descuentoMaximo: t.descuentoMaximo ?? 0, fiadoMaximo: t.fiadoMaximo ?? 0 };
}

// Las lecturas van en fila para que una lenta no pise datos más nuevos.
let cola: Promise<void> = Promise.resolve();
export function refrescar(tablas?: Tabla[]): Promise<void> {
  cola = cola.then(() => cargar(tablas)).then(() => { sinConexion = false; void enviarVentas(); }, (error) => {
    console.error("No se pudieron leer los datos", error);
    sinConexion = true;
  }).then(emit);
  return cola;
}

let reloj: ReturnType<typeof setInterval> | undefined;
let vueltas = 0;
/** Trae pedidos y stock nuevos cada 20 s con la pestaña visible (o reintenta si no hay conexión). */
function tick() {
  if (document.visibilityState !== "visible") {
    // Con el panel en segundo plano solo se buscan pedidos, para poder avisar.
    if (state?.usuarioId && !sinConexion) void refrescar(["pedidos"]);
    return;
  }
  // Cada 10 minutos se relee el catálogo completo, por si se borró u ocultó algo.
  if (++vueltas % 30 === 0) enteras.add("productos");
  void refrescar(!state || sinConexion ? undefined : state.usuarioId ? ["pedidos", "productos", "usuarios", "turnos", "caja", "ventas", "clientes", "lista", "compras", "reclamos", "faltantes"] : ["productos"]);
}

const alVolver = () => void refrescar();
const alCortarse = () => { sinConexion = true; emit(); };

/** Con sesión se muestra al instante lo último que se vio y se actualiza detrás; en la tienda, solo si no hay internet. */
async function arrancar() {
  if (state) return refrescar();
  const [copia, porMandar] = await Promise.all([leer<DbState>("datos", "copia"), leerTodo<VentaLocal>("ventas")]).catch(() => [undefined, []] as const);
  porEnviar = [...porMandar];
  const usar = () => { if (!state && copia) { state = copia; deCopia = true; emit(); } };
  if (copia?.usuarioId) usar();
  if (!navigator.onLine) alCortarse();
  await refrescar();
  if (sinConexion) usar();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void arrancar();
    reloj = setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", alVolver);
    window.addEventListener("offline", alCortarse);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { clearInterval(reloj); document.removeEventListener("visibilitychange", tick); window.removeEventListener("online", alVolver); window.removeEventListener("offline", alCortarse); }
  };
}

/** Lee los datos cargados. Devuelve null en el servidor y mientras llega la primera carga. */
export function useDb(): DbState | null {
  return useSyncExternalStore(subscribe, () => vista, () => null);
}

export function useSinConexion(): boolean {
  return useSyncExternalStore(subscribe, () => sinConexion, () => false);
}

// ───────────────────────── Escritura ─────────────────────────

const mensajes: Record<string, string> = {
  productos_codigo_unico: "Ese código de barras ya está registrado en otro producto",
  empaques_unico: "Ese empaque ya existe",
  turnos_uno_abierto: "La caja ya está abierta",
  productos_precio_positivo: "El precio debe ser mayor a cero",
  productos_categoria_fk: "No se puede eliminar: la categoría tiene productos. Muévelos a otra categoría primero.",
  categorias_nombre_unico: "Ya existe una categoría con ese nombre",
  clientes_telefono_unico: "Ya hay un cliente con ese teléfono",
  pedidos_cliente_fk: "No se puede eliminar: el cliente tiene compras registradas.",
  cuenta_cliente_fk: "No se puede eliminar: el cliente tiene fiados anotados.",
  ventas_cliente_fk: "No se puede eliminar: el cliente tiene compras registradas.",
  promociones_codigo_unico: "Ese código ya está en uso",
};

type Respuesta<T> = { data: T; error: { code?: string; message: string } | null };

/** Espera la operación, traduce el error a algo legible y refresca las tablas que cambiaron. */
async function guardar<T>(operacion: PromiseLike<Respuesta<T>>, tablas: Tabla[]): Promise<NonNullable<T>> {
  const { data, error } = await operacion;
  if (error) {
    const conocido = Object.keys(mensajes).find((clave) => error.message.includes(clave));
    if (conocido) throw new Error(mensajes[conocido]);
    if (error.code === "P0001") { void refrescar(tablas); throw new Error(error.message); }
    console.error(error);
    // Un código de la base o de su API significa que respondió y no guardó nada.
    if (!/^(PGRST\d+|[0-9A-Z]{5})$/.test(error.code ?? "")) throw new SinRespuesta("No hubo respuesta. Revisa tu conexión e inténtalo de nuevo.");
    throw new Error(error.code === "PGRST116" ? "No se guardó: ya no existe o tu usuario no tiene permiso" : "No se pudo completar. Revisa tu conexión e inténtalo de nuevo.");
  }
  await refrescar(tablas);
  return data as NonNullable<T>;
}

const fail = (message: string): never => { throw new Error(message); };

/** No llegó respuesta: la operación pudo guardarse o no. */
class SinRespuesta extends Error {}

/**
 * Manda la operación con una clave que se repite solo al reintentar después de un corte.
 * La base reconoce la clave y devuelve lo que ya guardó, en vez de guardarlo otra vez.
 */
async function unaVez<T>(que: string, operacion: (clave: string) => Promise<T>): Promise<T> {
  const llave = `clave-${que}`, clave = deSesion(llave) ?? uuid();
  enSesion(llave, clave);
  try {
    const r = await operacion(clave);
    enSesion(llave, null);
    return r;
  } catch (e) {
    if (e instanceof SinRespuesta) throw new Error("No hubo respuesta. Revisa el internet y vuelve a tocar el botón: no se guardará dos veces.");
    enSesion(llave, null);
    throw e;
  }
}

export async function login(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) fail(error.code === "invalid_credentials" ? "El correo o la contraseña no son correctos" : "No se pudo iniciar sesión. Inténtalo de nuevo en un momento.");
  await refrescar();
  const yo = state?.usuarios.find((u) => u.id === state?.usuarioId);
  if (yo?.estado === "activo") return;
  const conexion = sinConexion;
  await logout();
  fail(conexion ? "No se pudieron cargar los datos. Revisa tu conexión." : "Tu cuenta no tiene acceso al panel. Habla con el administrador.");
}

export async function logout() {
  await supabase.auth.signOut({ scope: "local" });
  try { sessionStorage.clear(); } catch { /* sin almacenamiento */ }
  // La copia tiene clientes y ventas: no se queda en el equipo. Lo que falta enviar sí.
  await borrar("datos", "copia").catch(console.error);
  state = null; vista = null; primera = true;
  await refrescar();
}

// ───────────────────────── Catálogo ─────────────────────────

export type ProductoInput = Omit<Producto, "id" | "creado" | "actualizado">;

/** Al editar se guarda solo lo que cambió respecto de `antes`, para no pisar lo que otra persona guardó mientras tanto. */
export async function saveProducto(input: ProductoInput, antes?: Producto): Promise<Producto> {
  const { stock, modo, ...resto } = { ...input, nombre: input.nombre.trim() };
  if (!antes) return guardar(supabase.from("productos").insert({ ...resto, stock, modo }).select(columnas.productos).single(), ["productos"]) as Promise<unknown> as Promise<Producto>;
  // El stock solo cambia con movimientos y el modo define en qué se cuenta: no se envían.
  const claves = (Object.keys(resto) as (keyof typeof resto)[]).filter((k) => resto[k] !== antes[k]);
  if (!claves.length) return antes;
  await refrescar(["productos"]);
  const ahora = state?.productos.find((p) => p.id === antes.id);
  if (ahora && claves.some((k) => ahora[k] !== antes[k] && ahora[k] !== resto[k])) fail(`Otra persona acaba de cambiar ${ahora.nombre}. Vuelve a abrirlo para ver los datos nuevos.`);
  return guardar(supabase.from("productos").update(Object.fromEntries(claves.map((k) => [k, resto[k]]))).eq("id", antes.id).select(columnas.productos).single(), ["productos"]) as Promise<unknown> as Promise<Producto>;
}

/** Todos o ninguno. */
export const saveProductos = (lista: ProductoInput[]) => guardar(supabase.from("productos").insert(lista).select("id"), ["productos"]);

export function deleteProducto(id: string): Promise<"eliminado" | "inactivado"> {
  enteras.add("productos");
  return guardar(supabase.rpc("eliminar_producto", { p_id: id }), ["productos"]);
}

export function saveEmpaque(productoId: string, nombre: string, eq: number, id?: string) {
  const fila = { productoId, nombre: nombre.trim().toLowerCase(), eq };
  return guardar(id ? supabase.from("empaques").update(fila).eq("id", id).select("id").single() : supabase.from("empaques").insert(fila).select("id").single(), ["empaques"]);
}

export const deleteEmpaque = (id: string) => guardar(supabase.from("empaques").delete().eq("id", id).select("id").single(), ["empaques"]);

export async function subirImagen(file: File): Promise<string> {
  const ruta = `${uuid()}.${file.type.split("/")[1]}`;
  const { error } = await supabase.storage.from("productos").upload(ruta, file, { contentType: file.type, cacheControl: "31536000" });
  if (error) { console.error(error); fail("No se pudo subir la imagen"); }
  return supabase.storage.from("productos").getPublicUrl(ruta).data.publicUrl;
}

export async function saveCategoria(input: Omit<Categoria, "id">, id?: string): Promise<Categoria> {
  const fila = { ...input, nombre: input.nombre.trim() };
  if (!fila.nombre) fail("Escribe un nombre");
  return guardar(id ? supabase.from("categorias").update(fila).eq("id", id).select().single() : supabase.from("categorias").insert(fila).select().single(), ["categorias"]);
}

export function deleteCategoria(id: string) {
  return guardar(supabase.from("categorias").delete().eq("id", id).select("id").single(), ["categorias"]);
}

// ───────────────────────── Inventario ─────────────────────────

/** `cantidad` va en unidad de stock (gramos si se pesa). */
export function ajustarStock(productoId: string, tipo: MovimientoStock["tipo"], cantidad: number, motivo: string): Promise<Producto> {
  return unaVez("stock", (p_clave) => guardar(supabase.rpc("ajustar_stock", { p_producto: productoId, p_tipo: tipo, p_cantidad: cantidad, p_motivo: motivo, p_clave }), ["productos"]));
}

export async function ultimosMovimientos(productoId: string): Promise<MovimientoStock[]> {
  const { data, error } = await supabase.from("movimientos").select("*").eq("productoId", productoId).order("fecha", { ascending: false }).limit(5);
  if (error) throw error;
  return data;
}

// ───────────────────────── Promociones / cupones ─────────────────────────

/** Vista previa del descuento en el carrito; el valor definitivo lo calcula crear_pedido. */
export function evaluarCupon(db: DbState, codigo: string, subtotal: number): { promo: Promocion | null; descuento: number; error: string } {
  const code = codigo.trim().toUpperCase();
  if (!code) return { promo: null, descuento: 0, error: "" };
  const promo = promocionesVigentes(db).find((p) => p.codigo === code);
  if (!promo) return { promo: null, descuento: 0, error: "El cupón no existe o no está vigente" };
  if (subtotal < promo.minimoCompra) return { promo: null, descuento: 0, error: `Válido en compras desde S/ ${promo.minimoCompra}` };
  const descuento = promo.tipo === "porcentaje" ? subtotal * (promo.valor / 100) : promo.valor;
  return { promo, descuento: round2(Math.min(descuento, subtotal)), error: "" };
}

export function promocionesVigentes(db: DbState) {
  const today = dayKey(new Date());
  return db.promociones.filter((p) => p.activa && p.fechaInicio <= today && p.fechaFin >= today && (p.limiteUsos === 0 || p.usos < p.limiteUsos));
}

export async function savePromocion(input: Omit<Promocion, "id" | "usos">, id?: string): Promise<Promocion> {
  const { titulo, descripcion, tipo, valor, minimoCompra, fechaInicio, fechaFin, limiteUsos, activa } = input;
  const codigo = input.codigo.trim().toUpperCase().replace(/\s+/g, "");
  if (!codigo) fail("Escribe un código de cupón");
  if (!(valor > 0)) fail("El descuento debe ser mayor a cero");
  if (tipo === "porcentaje" && valor > 100) fail("El porcentaje no puede superar 100");
  if (fechaFin < fechaInicio) fail("La fecha de fin es anterior a la de inicio");
  const fila = { titulo, descripcion, codigo, tipo, valor, minimoCompra, fechaInicio, fechaFin, limiteUsos, activa };
  return guardar(id ? supabase.from("promociones").update(fila).eq("id", id).select().single() : supabase.from("promociones").insert(fila).select().single(), ["promociones"]);
}

export function deletePromocion(id: string) {
  return guardar(supabase.from("promociones").delete().eq("id", id).select("id").single(), ["promociones"]);
}

// ───────────────────────── Clientes ─────────────────────────

export async function saveCliente(input: Omit<Cliente, "id" | "creado" | "deuda">, id?: string): Promise<Cliente> {
  const fila = { ...input, nombre: input.nombre.trim() };
  if (!fila.nombre) fail("Escribe el nombre del cliente");
  return guardar(id ? supabase.from("clientes").update(fila).eq("id", id).select().single() : supabase.from("clientes").insert(fila).select().single(), ["clientes"]);
}

export function deleteCliente(id: string) {
  enteras.add("clientes");
  return guardar(supabase.from("clientes").delete().eq("id", id).select("id").single(), ["clientes"]);
}

// ───────────────────────── Pedidos web ─────────────────────────

export interface ItemInput { productoId: string; unidad: Unidad; cantidad: number }
export interface PedidoInput { nombre: string; telefono: string; notas: string; cupon: string; items: ItemInput[] }

export function crearPedido(input: PedidoInput): Promise<Pedido> {
  return unaVez("pedido", (p_clave) => guardar(supabase.rpc("crear_pedido", { p_nombre: input.nombre, p_telefono: input.telefono, p_notas: input.notas, p_cupon: input.cupon, p_items: input.items, p_clave }), ["productos", "promociones", "pedidos"]));
}

/** Tomarlo, entregarlo (con los pagos se registra la venta) o cancelarlo. */
export function cambiarEstadoPedido(id: string, estado: EstadoPedido, pagos?: Pago[]): Promise<Pedido> {
  return guardar(supabase.rpc("cambiar_estado_pedido", { p_id: id, p_estado: estado, p_pagos: pagos ?? null }), ["pedidos", "productos", "ventas", "clientes", "promociones", "caja"]);
}

/** `hay`: cuánto se encontró de cada línea, en el orden del pedido. Aquí se descuenta el stock. */
export function pedidoListo(id: string, hay: number[]): Promise<Pedido> {
  return guardar(supabase.rpc("pedido_listo", { p_id: id, p_hay: hay }), ["pedidos", "productos"]);
}

/** Público: con el enlace del pedido. Null si no existe o ya pasaron 30 días. */
export async function verPedido(id: string): Promise<PedidoVisto | null> {
  const { data, error } = await supabase.rpc("ver_pedido", { p_id: id });
  if (error?.code === "22P02") return null;
  if (error) { console.error(error); fail("No se pudo leer tu pedido. Revisa tu conexión."); }
  return data;
}

// ───────────────────────── Punto de venta y caja ─────────────────────────

export interface VentaInput { items: ItemInput[]; descuento: number; pagos: Pago[]; clienteId: string | null; clienteNombre: string; clienteDocumento: string }

/** `clave` es el id de su lista: viaja por los dos caminos (con y sin internet) y desde cualquier equipo, así no se cobra dos veces. */
export async function registrarVenta(input: VentaInput, clave: string): Promise<Venta> {
  const fiado = input.pagos.some((p) => p.metodo === "fiado");
  if (sinConexion && !fiado) return venderSinInternet(input, clave);
  try {
    const espera = new Promise<never>((_, no) => setTimeout(() => no(new SinRespuesta()), 12000));
    return await Promise.race([guardar(supabase.rpc("registrar_venta", { p_items: input.items, p_descuento: input.descuento, p_pagos: input.pagos, p_cliente: input.clienteId, p_nombre: input.clienteNombre, p_documento: input.clienteDocumento, p_clave: clave }), ["ventas", "productos", "clientes", "caja"]), espera]);
  } catch (e) {
    if (e instanceof SinRespuesta) {
      if (fiado) fail("Sin internet no se puede fiar, porque no se ve cuánto debe el cliente. Cobra con otro medio o espera a que vuelva.");
      return venderSinInternet(input, clave);
    }
    // La pantalla siempre reparte el total exacto: si no cuadra, es que cambió un precio.
    if (e instanceof Error && e.message.startsWith("Los pagos suman")) fail("Cambió un precio mientras vendías. Revisa el nuevo total y vuelve a cobrar.");
    throw e;
  }
}

// ───────────────────────── Listas entre varios ─────────────────────────

export async function moverTicket(id: string, clave: string, cambios: CambioTicket[], cliente: { dni: string; nombre: string } | null): Promise<Ticket> {
  const { data, error } = await supabase.rpc("mover_ticket", { p_id: id, p_clave: clave, p_cambios: cambios, p_nombre: cliente?.nombre ?? null, p_documento: cliente?.dni ?? null });
  if (error) throw error;
  return data;
}

/** Las listas por cobrar de las últimas 12 horas y la de este equipo, aunque ya esté cobrada. */
export async function leerTickets(mio: string): Promise<Ticket[]> {
  const { data, error } = await supabase.from("tickets").select("id,creo,clienteNombre,clienteDocumento,lineas,ventaId,vistos")
    .or(`id.eq.${mio},and(ventaId.is.null,actualizado.gt.${new Date(Date.now() - 12 * 3600e3).toISOString()})`).order("creado", { ascending: false }).limit(50);
  if (error) throw error;
  return data;
}

/** Quién armó la lista de una venta y quiénes escanearon. Null si se vendió antes de existir las listas o sin internet. */
export async function quienArmo(ventaId: string): Promise<{ creo: string; escanearon: string[] } | null> {
  const { data } = await supabase.from("tickets").select("creo,lineas").eq("ventaId", ventaId).maybeSingle();
  return data && { creo: data.creo, escanearon: [...new Set((data.lineas as Ticket["lineas"]).flatMap((l) => l.por))] };
}

// ───────────────────────── Ventas sin internet ─────────────────────────

/** Una venta cobrada en este equipo que falta enviar. `rechazo`: por qué la base no la aceptó. */
export interface VentaLocal { id: string; venta: Venta; usuarioId: string; rechazo?: string }
let porEnviar: VentaLocal[] = [];

async function venderSinInternet(input: VentaInput, id: string): Promise<Venta> {
  const yo = state?.usuarios.find((u) => u.id === state?.usuarioId);
  if (!state || !yo) return fail("Vuelve a entrar cuando haya internet");
  const items = input.items.map((i): ItemVenta => {
    const p = state!.productos.find((x) => x.id === i.productoId)!, v = presentaciones(p).find((x) => x.unidad === i.unidad)!;
    return { productoId: p.id, nombre: p.nombre, codigo: p.codigo, unidad: i.unidad, precio: v.precio, cantidad: i.cantidad, base: gasto(v.eq, i.cantidad), importe: importe(v.precio, i.cantidad) };
  });
  const subtotal = sumar(items.map((i) => i.importe)), total = sumar(input.pagos.map((p) => p.monto));
  const venta: Venta = {
    id, codigo: `S-${String(parseInt(id.slice(0, 8), 16) % 1e6).padStart(6, "0")}`, clienteId: input.clienteId, clienteNombre: input.clienteNombre || "Consumidor final", clienteDocumento: input.clienteDocumento,
    items, subtotal, descuento: input.descuento, redondeo: round2(subtotal - input.descuento - total), total, pagos: input.pagos, vendedor: yo.nombre, pedidoId: null, devuelto: 0, anulada: false, fecha: new Date().toISOString(), pendiente: true,
  };
  const local: VentaLocal = { id, venta, usuarioId: yo.id };
  // Si no se pudo guardar en el equipo no se da por cobrada: se perdería al cerrar.
  try { await guardarEn("ventas", local); } catch (e) { console.error(e); fail("Este equipo no pudo guardar la venta. Libera espacio o espera a que vuelva el internet."); }
  sinConexion = true;
  porEnviar = [...porEnviar, local];
  emit();
  return venta;
}

/** Suma a lo leído de la base las ventas que faltan enviar: así cuadran el stock y la caja. */
function conPorEnviar(s: DbState): DbState {
  const faltan = porEnviar.filter((l) => !s.ventas.some((v) => v.id === l.id));
  if (!faltan.length || !s.usuarioId) return s;
  const gastado = new Map<string, number>();
  faltan.forEach((l) => l.venta.items.forEach((i) => gastado.set(i.productoId, (gastado.get(i.productoId) ?? 0) + i.base)));
  const turno = turnoAbierto(s);
  return {
    ...s,
    productos: s.productos.map((p) => (gastado.has(p.id) ? { ...p, stock: Math.max(0, p.stock - gastado.get(p.id)!) } : p)),
    ventas: [...faltan.map((l) => l.venta), ...s.ventas].sort((a, b) => b.fecha.localeCompare(a.fecha)),
    caja: [...faltan.map(({ id, venta: v }): MovimientoCaja => ({
      id, turnoId: turno && turno.abierto <= v.fecha ? turno.id : null, tipo: "venta", concepto: `Venta ${v.codigo}, falta enviar`, monto: v.total,
      efectivo: v.pagos.find((p) => p.metodo === "efectivo")?.monto ?? 0, pagos: v.pagos, ventaId: id, usuario: v.vendedor, fecha: v.fecha,
    })), ...s.caja].sort((a, b) => b.fecha.localeCompare(a.fecha)),
  };
}

let enviando: Promise<void> | null = null;
let primera = true;
/** Manda lo vendido sin internet, de la más antigua a la más nueva. Las rechazadas se reintentan al abrir la app o a pedido. */
export function enviarVentas(todas = primera): Promise<void> {
  const rol = state?.usuarios.find((u) => u.id === state?.usuarioId)?.rol;
  if (enviando || !rol || deCopia) return enviando ?? Promise.resolve();
  const mias = porEnviar.filter((l) => (todas || !l.rechazo) && (rol === "admin" || l.usuarioId === state!.usuarioId)).sort((a, b) => a.venta.fecha.localeCompare(b.venta.fecha));
  primera = false;
  if (!mias.length) return Promise.resolve();
  enviando = (async () => {
    const enviadas = new Set<string>();
    for (const l of mias) {
      const v = l.venta;
      const { error } = await supabase.rpc("subir_venta", {
        p_clave: l.id, p_codigo: v.codigo, p_hace: Math.max(0, Math.round((Date.now() - new Date(v.fecha).getTime()) / 1000)), p_items: v.items, p_descuento: v.descuento, p_pagos: v.pagos,
        p_cliente: v.clienteId, p_nombre: v.clienteNombre === "Consumidor final" ? "" : v.clienteNombre, p_documento: v.clienteDocumento, p_vendedor: v.vendedor,
      });
      if (!error) { await borrar("ventas", l.id); enviadas.add(l.id); continue; }
      console.error(error);
      // Solo se marca como rechazada si la base la revisó y dijo que no; un corte se reintenta solo.
      if (error.code !== "P0001") break;
      const mala = { ...l, rechazo: error.message };
      await guardarEn("ventas", mala);
      porEnviar = porEnviar.map((x) => (x.id === l.id ? mala : x));
    }
    if (enviadas.size) await refrescar(["ventas", "productos", "caja"]);
    porEnviar = porEnviar.filter((l) => !enviadas.has(l.id));
  })().catch(console.error).finally(() => { enviando = null; emit(); });
  return enviando;
}

export async function descartarVenta(id: string) {
  await borrar("ventas", id);
  porEnviar = porEnviar.filter((l) => l.id !== id);
  emit();
}

const ninguna: VentaLocal[] = [];
export const usePorEnviar = () => useSyncExternalStore(subscribe, () => porEnviar, () => ninguna);

export const anularVenta = (id: string) => guardar(supabase.rpc("anular_venta", { p_id: id }), ["ventas", "productos", "pedidos", "promociones", "clientes", "caja"]);

/** `linea` es la posición en la venta; con `vuelve` false el producto no regresa al stock. */
export const devolverVenta = (id: string, items: { linea: number; cantidad: number; vuelve: boolean }[], metodo: Metodo, motivo: string) =>
  unaVez("devolver", (p_clave) => guardar(supabase.rpc("devolver", { p_venta: id, p_items: items, p_metodo: metodo, p_motivo: motivo, p_clave }), ["ventas", "productos", "clientes", "caja"]));

// ───────────────────────── Fiado ─────────────────────────

export async function cuentaDe(clienteId: string): Promise<LineaCuenta[]> {
  const { data, error } = await supabase.from("cuenta").select("*").eq("clienteId", clienteId).order("fecha", { ascending: false }).limit(30);
  if (error) { console.error(error); fail("No se pudo leer la cuenta. Revisa tu conexión."); }
  return data!;
}
export const pagarFiado = (clienteId: string, monto: number, pagos: Pago[]) =>
  unaVez("fiado", (p_clave) => guardar(supabase.rpc("pagar_fiado", { p_cliente: clienteId, p_monto: monto, p_pagos: pagos, p_clave }), ["clientes", "caja"]));
export const anotarDeuda = (clienteId: string, monto: number, nota: string) =>
  unaVez("deuda", (p_clave) => guardar(supabase.rpc("anotar_deuda", { p_cliente: clienteId, p_monto: monto, p_nota: nota, p_clave }), ["clientes"]));
export const anularCuenta = (id: string) => guardar(supabase.rpc("anular_cuenta", { p_id: id }), ["clientes", "caja"]);

export interface Filtro { id?: string; codigo?: string; clienteId?: string; desde?: Date; hasta?: Date; texto?: string }
const consultaVentas = (f: Filtro) => {
  let q = supabase.from("ventas").select(columnas.ventas, { count: "exact" }).order("fecha", { ascending: false }).order("id");
  if (f.id) q = q.eq("id", f.id);
  if (f.codigo) q = q.eq("codigo", f.codigo);
  if (f.clienteId) q = q.eq("clienteId", f.clienteId);
  if (f.desde) q = q.gte("fecha", f.desde.toISOString());
  if (f.hasta) q = q.lt("fecha", f.hasta.toISOString());
  const t = f.texto?.replace(/[^\p{L}\p{N} .-]/gu, "").trim();
  if (t) q = q.or(`codigo.ilike.%${t}%,clienteNombre.ilike.%${t}%,vendedor.ilike.%${t}%`);
  return q;
};

/** Ventas del historial. Quedan en memoria para poder abrir su comanda. */
export async function traerVentas(f: Filtro, limite: number): Promise<{ ventas: Venta[]; cuantas: number }> {
  const { data, count, error } = await consultaVentas(f).limit(limite);
  if (error) { console.error(error); fail("No se pudo leer el historial. Revisa tu conexión."); }
  const ventas = data as unknown as Venta[];
  if (state) {
    // Sin su marca de cambio: así no adelanta la de la lista y la próxima lectura no se salta nada.
    const todas = mezclar(state.ventas as unknown as Fila[], ventas.map((v) => ({ ...v, actualizado: "" })), "fecha", false) as unknown as Venta[];
    if (todas !== state.ventas) { state = { ...state, ventas: todas }; emit(); }
  }
  return { ventas, cuantas: count ?? ventas.length };
}

/** Todas las del periodo con su costo, para el archivo de Excel. */
export async function exportarVentas(desde: Date, hasta: Date, texto: string): Promise<(Venta & { costo: number })[]> {
  const { data: costos, error } = await supabase.rpc("costos_ventas", { p_desde: desde.toISOString(), p_hasta: hasta.toISOString() });
  if (error) fail("No se pudo preparar el archivo. Revisa tu conexión.");
  const filas: Venta[] = [];
  for (;;) {
    const { data, error: e } = await consultaVentas({ desde, hasta, texto }).range(filas.length, filas.length + 999);
    if (e) fail("No se pudo preparar el archivo. Revisa tu conexión.");
    filas.push(...(data as unknown as Venta[]));
    if (data!.length < 1000) return filas.map((v) => ({ ...v, costo: costos[v.id] ?? 0 }));
  }
}

export async function leerReporte(desde: Date, hasta: Date, antes: Date): Promise<Reporte> {
  const { data, error } = await supabase.rpc("reporte", { p_desde: desde.toISOString(), p_hasta: hasta.toISOString(), p_antes: antes.toISOString() });
  if (error) { console.error(error); fail("No se pudo leer el reporte. Revisa tu conexión."); }
  return data;
}

export async function comprasDeClientes(): Promise<Record<string, { n: number; total: number; ultima: string }>> {
  const { data, error } = await supabase.rpc("compras_de_clientes");
  if (error) throw error;
  return data;
}

export const turnoAbierto = (db: DbState): Turno | undefined => db.turnos.find((t) => !t.cerrado);
export const movimientosDe = (db: DbState, turnoId: string): MovimientoCaja[] => db.caja.filter((m) => m.turnoId === turnoId);
export const efectivoEn = (db: DbState, t: Turno) => round2(movimientosDe(db, t.id).reduce((s, m) => s + m.efectivo, t.inicial));

/** Aviso temprano al pagar en efectivo; la base lo vuelve a comprobar. */
export function sinEfectivo(db: DbState, pagos: Pago[]) {
  const monto = pagos.find((p) => p.metodo === ("efectivo" satisfies Metodo))?.monto ?? 0;
  const turno = turnoAbierto(db);
  if (!monto) return "";
  if (!turno) return "Abre la caja para pagar en efectivo";
  const hay = efectivoEn(db, turno);
  return monto > hay ? `En el cajón solo hay S/ ${hay.toFixed(2)}` : "";
}

export const abrirCaja = (inicial: number): Promise<Turno> => guardar(supabase.rpc("abrir_caja", { p_inicial: inicial }), ["turnos"]);
export async function cerrarCaja(id: string, contado: number, motivo: string): Promise<Turno> {
  await enviarVentas();
  const faltan = porEnviar.filter((l) => !l.rechazo).length;
  if (faltan) fail(`${faltan === 1 ? "Falta enviar una venta hecha" : `Faltan enviar ${faltan} ventas hechas`} sin internet. Espera a que se envíen para que la caja cuadre.`);
  return guardar(supabase.rpc("cerrar_caja", { p_turno: id, p_contado: contado, p_motivo: motivo }), ["turnos", "caja"]);
}

export async function registrarEgreso(concepto: string, monto: number, pagos: Pago[]) {
  await unaVez("egreso", (p_clave) => guardar(supabase.rpc("registrar_egreso", { p_concepto: concepto, p_monto: monto, p_pagos: pagos, p_clave }), ["caja", "turnos"]));
}

// ───────────────────────── Compras y mercadería ─────────────────────────

/** Lo que está en su mínimo y no viene ya en camino, más lo anotado a mano. Los que aún no se tocaron no tienen `id`. */
export function listaDeCompras(db: DbState): (Omit<LineaLista, "id" | "creado"> & { id?: string })[] {
  const enCamino = new Set(db.compras.filter((c) => !c.recibida).flatMap((c) => c.items.map((i) => i.productoId)));
  const anotados = new Set(db.lista.map((l) => l.productoId));
  const faltan = db.productos.filter((p) => p.estado === "activo" && p.stock <= p.stockMinimo && !anotados.has(p.id) && !enCamino.has(p.id));
  return [...faltan.map((p) => {
    const e = db.empaques.find((x) => x.productoId === p.id);
    return { productoId: p.id, nombre: p.nombre, empaque: e?.nombre ?? empaqueSuelto(p).nombre, eq: e?.eq ?? empaqueSuelto(p).eq, cantidad: 1, costo: 0, comprado: false, oculto: false };
  }), ...db.lista.filter((l) => !l.oculto)].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export async function guardarEnLista(l: Omit<LineaLista, "id" | "creado"> & { id?: string }) {
  const { productoId, nombre, empaque, eq, cantidad, costo, comprado, oculto } = l;
  const fila = { productoId, nombre, empaque, eq, cantidad, costo, comprado, oculto };
  // Con producto se guarda por producto: dos personas pueden tocar la misma línea a la vez.
  const operacion = l.id ? supabase.from("lista").update(fila).eq("id", l.id) : productoId ? supabase.from("lista").upsert(fila, { onConflict: "productoId" }) : supabase.from("lista").insert(fila);
  await guardar(operacion.select("id").single(), ["lista"]);
}

export const quitarDeLista = (id: string) => guardar(supabase.from("lista").delete().eq("id", id).select("id").single(), ["lista"]);

export const terminarCompra = (pagos: Pago[]): Promise<Compra> => guardar(supabase.rpc("terminar_compra", { p_pagos: pagos }), ["lista", "compras", "caja"]);

export const resolverFaltante = (id: string, como: "llego" | "devolvio" | "perdido", cantidad: number, metodo: Metodo) =>
  unaVez("faltante", (p_clave) => guardar(supabase.rpc("resolver_faltante", { p_id: id, p_como: como, p_cantidad: cantidad, p_metodo: metodo, p_clave }), ["faltantes", "productos", "caja"]));

export interface IngresoInput { compraId: string | null; llego: number[]; extras: { productoId: string; empaque: string; eq: number; cantidad: number; costo: number }[]; proveedor: string; documento: string; pagos: Pago[] }

export function registrarIngreso(i: IngresoInput): Promise<Ingreso> {
  return unaVez("ingreso", (p_clave) => guardar(supabase.rpc("registrar_ingreso", { p_compra: i.compraId, p_llego: i.llego, p_extras: i.extras, p_proveedor: i.proveedor, p_documento: i.documento, p_pagos: i.pagos, p_clave }), ["ingresos", "faltantes", "compras", "productos", "lista", "caja"]));
}

// ───────────────────────── Equipo y tienda ─────────────────────────

export type UsuarioInput = Omit<Usuario, "id" | "creado"> & { password: string };

/** Llama a nuestro servidor (app/api) con la sesión del usuario. */
async function api(ruta: string, method: string, body: object) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(ruta, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) fail(data?.error ?? "No se pudo completar. Inténtalo de nuevo.");
  return data;
}

// Crear cuentas exige la clave secreta, por eso pasa por el servidor.
async function equipo(method: "POST" | "PATCH" | "DELETE", body: Partial<UsuarioInput> & { id?: string }) {
  await api("/api/equipo", method, body);
  await refrescar(["usuarios"]);
}

/** Nombre completo según RENIEC (si hay un proveedor configurado). */
export async function buscarDni(dni: string): Promise<string> {
  return (await api("/api/dni", "POST", { dni })).nombre;
}

export const saveUsuario = (input: UsuarioInput, id?: string) => equipo(id ? "PATCH" : "POST", { ...input, id });
export const deleteUsuario = (id: string) => equipo("DELETE", { id });

export async function saveTienda(input: Tienda) {
  await guardar(supabase.from("tienda").update({ ...input, whatsapp: input.whatsapp.replace(/\D/g, "") }).eq("id", 1).select("id").single(), []);
  await refrescar();
}

// ───────────────────────── Libro de Reclamaciones ─────────────────────────

export type ReclamoInput = Record<"tipo" | "nombre" | "documento" | "domicilio" | "telefono" | "email" | "apoderado" | "bien" | "monto" | "descripcion" | "detalle" | "pedido", string>;
export const registrarReclamo = (p: ReclamoInput): Promise<Reclamo> => unaVez("reclamo", (p_clave) => guardar(supabase.rpc("registrar_reclamo", { p, p_clave }), ["reclamos"]));
export const responderReclamo = (id: string, respuesta: string): Promise<Reclamo> => guardar(supabase.rpc("responder_reclamo", { p_id: id, p_respuesta: respuesta }), ["reclamos"]);
