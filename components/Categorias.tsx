import { fotoDeCategoria } from "@/lib/brand";
import type { Categoria, Producto } from "@/lib/types";
import { plural } from "@/lib/venta";
import { Foto } from "./Dibujo";

export default function Categorias({ categorias, productos, valor, onChange, onNueva, className = "" }: { categorias: Categoria[]; productos: Producto[]; valor: string; onChange: (id: string) => void; onNueva: () => void; className?: string }) {
  const boton = (id: string, nombre: string, n: number, foto?: React.ReactNode) => <button key={id} type="button" aria-pressed={id === valor} onClick={() => onChange(id)}>{foto}<span>{nombre}<small>{plural(n, "producto")}</small></span></button>;
  return <div className={`cats ${className}`} role="group" aria-label="Categorías">
    {boton("", "Todos", productos.length)}
    {categorias.map((c) => { const suyos = productos.filter((p) => p.categoriaId === c.id); return boton(c.id, c.nombre, suyos.length, <Foto imagen={c.imagen ?? fotoDeCategoria(c.nombre) ?? suyos.find((p) => p.imagen)?.imagen} />); })}
    <button type="button" onClick={onNueva}><b className="mas" aria-hidden="true">+</b><span>Nueva categoría</span></button>
  </div>;
}
