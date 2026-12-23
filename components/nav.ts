import { BarChart3, BookOpen, ClipboardList, Home, Package, PackageOpen, ScanBarcode, ShoppingBasket, Store, Tag, UserCog, Users, Wallet, type LucideIcon } from "lucide-react";
import type { Rol } from "@/lib/types";

const todos: Rol[] = ["admin", "especial", "vendedor"], encargados: Rol[] = ["admin", "especial"], admin: Rol[] = ["admin"];

/** Títulos de los grupos del menú lateral; el primero va sin título. */
export const grupos = ["", "Almacén", "Negocio"];

export const secciones: { href: string; icono: LucideIcon; nombre: string; grupo: number; roles: Rol[] }[] = [
  { href: "/dashboard", icono: Home, nombre: "Inicio", grupo: 0, roles: todos },
  { href: "/dashboard/ventas", icono: ScanBarcode, nombre: "Vender", grupo: 0, roles: todos },
  { href: "/dashboard/pedidos", icono: ClipboardList, nombre: "Pedidos", grupo: 0, roles: todos },
  { href: "/dashboard/caja", icono: Wallet, nombre: "Caja", grupo: 0, roles: todos },
  { href: "/dashboard/productos", icono: Package, nombre: "Productos", grupo: 1, roles: encargados },
  { href: "/dashboard/mercaderia", icono: PackageOpen, nombre: "Mercadería", grupo: 1, roles: encargados },
  { href: "/dashboard/compras", icono: ShoppingBasket, nombre: "Compras", grupo: 1, roles: encargados },
  { href: "/dashboard/clientes", icono: Users, nombre: "Clientes", grupo: 0, roles: todos },
  { href: "/dashboard/reportes", icono: BarChart3, nombre: "Reportes", grupo: 2, roles: encargados },
  { href: "/dashboard/promociones", icono: Tag, nombre: "Cupones", grupo: 2, roles: admin },
  { href: "/dashboard/equipo", icono: UserCog, nombre: "Equipo", grupo: 2, roles: admin },
  { href: "/dashboard/marca", icono: Store, nombre: "Mi tienda", grupo: 2, roles: admin },
  { href: "/dashboard/reclamos", icono: BookOpen, nombre: "Reclamos", grupo: 2, roles: admin },
];

export const roles: Record<Rol, { nombre: string; resumen: string }> = {
  admin: { nombre: "Administrador", resumen: "Maneja todo el negocio" },
  especial: { nombre: "Especial", resumen: "Vende y se encarga de los productos" },
  vendedor: { nombre: "Vendedor", resumen: "Atiende y cobra" },
};

/** Lo que puede hacer cada rol, en palabras. La base aplica los permisos de verdad. */
export const permisos: [string, Rol[]][] = [
  ["Vender y cobrar", todos], ["Abrir y cerrar caja", todos], ["Preparar pedidos web", todos], ["Registrar productos y mercadería", encargados],
  ["Hacer compras y anotar egresos", encargados], ["Ver reportes", encargados], ["Anular ventas", admin], ["Manejar equipo, cupones y tienda", admin],
];

export function puedeVer(rol: Rol, ruta: string) {
  const s = secciones.filter((x) => ruta === x.href || ruta.startsWith(`${x.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  return !s || s.roles.includes(rol);
}
