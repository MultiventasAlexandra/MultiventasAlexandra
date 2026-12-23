// Cada interfaz corresponde a una tabla de supabase/migrations (mismos nombres de columna).

export type Rol = "admin" | "especial" | "vendedor";
export type Estado = "activo" | "inactivo";

export interface Usuario { id: string; nombre: string; email: string; rol: Rol; estado: Estado; creado: string }

export interface Categoria { id: string; nombre: string; descripcion: string; icono: string; imagen: string | null; estado: Estado }

/** Cómo se vende. En `kgbolsita` hay dos precios y el stock se guarda en gramos. */
export type Modo = "und" | "kg" | "bolsita" | "kgbolsita";
export type Unidad = "und" | "kg" | "bolsita";

export interface Producto {
  id: string;
  codigo: string | null;
  nombre: string;
  descripcion: string;
  categoriaId: string;
  modo: Modo;
  /** Por unidad, por kilo o por bolsita según el modo; en `kgbolsita`, por kilo. */
  precio: number;
  precioAnterior: number | null;
  precioBolsita: number | null;
  gramosBolsita: number | null;
  /** En la misma medida que `precio`. Para quien solo vende siempre es 0. */
  costo: number;
  /** Gramos si se pesa; si no, unidades o bolsitas. */
  stock: number;
  stockMinimo: number;
  imagen: string | null;
  destacado: boolean;
  estado: Estado;
  creado: string;
  actualizado: string;
}

export interface Empaque { id: string; productoId: string; nombre: string; eq: number }

export interface Cliente { id: string; nombre: string; documento: string; telefono: string; email: string; direccion: string; notas: string; /** Lo que debe por fiado; solo la base lo cambia. */ deuda: number; creado: string }

export interface ItemVenta {
  productoId: string;
  nombre: string;
  codigo: string | null;
  unidad: Unidad;
  precio: number;
  cantidad: number;
  base: number;
  importe: number;
  /** Solo en pedidos ya listos: lo que pidió el cliente (`cantidad` es lo que se encontró). */
  pedida?: number;
  /** Solo en ventas con devoluciones: cuánto trajo de vuelta. */
  devuelta?: number;
}

export type EstadoPedido = "pendiente" | "preparando" | "listo" | "entregado" | "cancelado";

export interface Pedido {
  id: string;
  codigo: string;
  clienteId: string | null;
  clienteNombre: string;
  clienteTelefono: string;
  items: ItemVenta[];
  subtotal: number;
  descuento: number;
  total: number;
  cupon: string | null;
  notas: string;
  estado: EstadoPedido;
  atiende: string;
  fecha: string;
  actualizado: string;
}

/** «fiado» solo vale al vender: no es dinero, se anota en la cuenta del cliente. */
export type Metodo = "efectivo" | "yape" | "plin" | "tarjeta" | "transferencia" | "fiado";
export interface Pago { metodo: Metodo; monto: number }

export interface Venta {
  id: string;
  codigo: string;
  clienteId: string | null;
  clienteNombre: string;
  clienteDocumento: string;
  items: ItemVenta[];
  subtotal: number;
  descuento: number;
  /** Céntimos perdonados al pagar en efectivo; `total` ya los descuenta. */
  redondeo: number;
  total: number;
  pagos: Pago[];
  vendedor: string;
  pedidoId: string | null;
  devuelto: number;
  anulada: boolean;
  fecha: string;
  /** Se cobró sin internet y todavía no llega a la base. */
  pendiente?: boolean;
}

/** Lista de una venta en curso. `por`: quienes escanearon ese producto. */
export interface LineaTicket { id: string; unidad: Unidad; q: number; por: string[] }
export interface CambioTicket { id: string; unidad: Unidad; d: number }
export interface Ticket { id: string; creo: string; clienteNombre: string; clienteDocumento: string; lineas: LineaTicket[]; ventaId: string | null; vistos: string[] }

export interface MovimientoStock { id: string; productoId: string; tipo: "entrada" | "salida" | "ajuste"; cantidad: number; stockResultante: number; motivo: string; usuario: string; fecha: string }

export interface Turno { id: string; inicial: number; abrio: string; abierto: string; cerro: string | null; cerrado: string | null; esperado: number | null; contado: number | null; motivo: string }

/** `monto` y `efectivo` llevan signo; `pagos` siempre en positivo. */
export interface MovimientoCaja { id: string; turnoId: string | null; tipo: "venta" | "egreso" | "anulacion" | "devolucion" | "reembolso" | "cobro"; concepto: string; monto: number; efectivo: number; pagos: Pago[]; ventaId: string | null; usuario: string; fecha: string }

/** Un movimiento del cuaderno de fiados: `monto` positivo sube la deuda. */
export interface LineaCuenta { id: string; clienteId: string; tipo: "fiado" | "anterior" | "pago" | "devolucion" | "anulacion"; concepto: string; monto: number; saldo: number; pagos: Pago[]; anulado: boolean; usuario: string; fecha: string }

export interface LineaLista { id: string; productoId: string | null; nombre: string; empaque: string; eq: number; cantidad: number; costo: number; comprado: boolean; oculto: boolean; creado: string }

export interface ItemCompra { productoId: string | null; nombre: string; empaque: string; eq: number; cantidad: number; costo: number }
export interface Compra { id: string; codigo: string; items: ItemCompra[]; total: number; pagos: Pago[]; usuario: string; fecha: string; recibida: string | null }

/** `comprado` null: no estaba en la lista de compras. */
export interface Ingreso { id: string; codigo: string; compraId: string | null; proveedor: string; documento: string; items: (ItemCompra & { comprado: number | null })[]; total: number; usuario: string; fecha: string }

/** Lo pagado en una compra que no llegó; `cantidad` y `costo` son lo que sigue pendiente. */
export interface Faltante { id: string; origen: string; productoId: string | null; nombre: string; empaque: string; eq: number; cantidad: number; costo: number; fecha: string }

export interface Promocion { id: string; titulo: string; descripcion: string; codigo: string; tipo: "porcentaje" | "monto"; valor: number; minimoCompra: number; fechaInicio: string; fechaFin: string; usos: number; limiteUsos: number; activa: boolean }

export interface Tienda { nombre: string; eslogan: string; whatsapp: string; ruc: string; direccion: string; horario: string; portada: string | null; /** Tope en % para quien no es administrador; el público no lo ve. */ descuentoMaximo: number; /** Hasta cuánto puede deber un cliente sin un administrador. */ fiadoMaximo: number }

export interface Reclamo { id: string; codigo: string; tipo: "reclamo" | "queja"; nombre: string; documento: string; domicilio: string; telefono: string; email: string; apoderado: string; bien: "producto" | "servicio"; monto: number | null; descripcion: string; detalle: string; pedido: string; respuesta: string | null; respondio: string | null; respondido: string | null; fecha: string }

/** Lo que ve el cliente al seguir su pedido. */
export type PedidoVisto = Pick<Pedido, "codigo" | "estado" | "items" | "descuento" | "total" | "fecha" | "actualizado"> & { nombre: string };

export interface ProductoVendido { id: string; nombre: string; base: number; total: number; costo: number }

/** Lo que devuelve la función `reporte` de la base. */
export interface Reporte { n: number; total: number; costo: number; descuentos: number; reembolsos: number; antes: number; egresos: number; devueltos: number; dias: Record<string, { n: number; total: number }>; medios: Partial<Record<Metodo, number>>; personas: { nombre: string; n: number; descuentos: number }[]; top: ProductoVendido[]; ganan: ProductoVendido[]; pierden: ProductoVendido[]; sinCosto: number }

export interface DbState {
  /** Usuario con sesión iniciada; null en la tienda pública. */
  usuarioId: string | null;
  tienda: Tienda;
  usuarios: Usuario[];
  categorias: Categoria[];
  productos: Producto[];
  empaques: Empaque[];
  clientes: Cliente[];
  pedidos: Pedido[];
  ventas: Venta[];
  promociones: Promocion[];
  turnos: Turno[];
  caja: MovimientoCaja[];
  lista: LineaLista[];
  compras: Compra[];
  ingresos: Ingreso[];
  reclamos: Reclamo[];
  faltantes: Faltante[];
}
