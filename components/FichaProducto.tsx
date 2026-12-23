"use client";

import { FormEvent, useState } from "react";
import { Package, Scale, ShoppingBag, Weight, type LucideIcon } from "lucide-react";
import { deleteProducto, saveProducto, useDb, type ProductoInput } from "@/lib/db";
import type { Modo, Producto } from "@/lib/types";
import { aBase, codigoValido, deBase, generarCodigo, leeN, mismoCodigo, num, pesa, presentaciones, round2, textoStock, unidadBase } from "@/lib/venta";
import { mensajeDe } from "@/lib/utils";
import CategoriaDialogo from "./CategoriaDialogo";
import { Foto } from "./Dibujo";
import { EmpaquesDe } from "./Empaques";
import Escaner from "./Escaner";
import { useYo } from "./Sesion";
import SubirFoto from "./SubirFoto";
import { Barras, Err, Precios, useToast, useConfirmar } from "./ui";

const modos: [Modo, LucideIcon, string][] = [["und", Package, "Por unidad"], ["kg", Scale, "Por kilo"], ["bolsita", ShoppingBag, "Por bolsita"], ["kgbolsita", Weight, "Kilo y bolsita"]];
const texto = (n: number | null | undefined) => (n ? num(n) : "");

export default function FichaProducto({ producto: p, inicial = "", onCerrar, onSumar }: { producto?: Producto; inicial?: string; onCerrar: () => void; onSumar: (p: Producto) => void }) {
  const confirmar = useConfirmar();
  const db = useDb()!;
  const yo = useYo();
  const avisar = useToast();
  const esCodigo = /^\d+$/.test(inicial);
  const [f, setF] = useState({
    codigo: p?.codigo ?? (esCodigo ? inicial : ""), sinCodigo: p ? !p.codigo : Boolean(inicial) && !esCodigo, nombre: p?.nombre ?? (esCodigo ? "" : inicial), descripcion: p?.descripcion ?? "",
    categoriaId: p?.categoriaId ?? db.categorias[0]?.id ?? "", modo: p?.modo ?? ("und" as Modo), precio: texto(p?.precio), antes: texto(p?.precioAnterior), bolsita: texto(p?.precioBolsita), gramos: texto(p?.gramosBolsita) || "500",
    costo: texto(p && round2(p.costo)), stock: "", minimo: p ? num(deBase(p, p.stockMinimo)) : "5", imagen: p?.imagen ?? null, destacado: p?.destacado ?? false, activo: p?.estado !== "inactivo",
  });
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [categoria, setCategoria] = useState(false);
  const poner = (x: Partial<typeof f>) => { setF((a) => ({ ...a, ...x })); setError(""); };
  const campo = (k: "nombre" | "precio" | "antes" | "bolsita" | "gramos" | "costo" | "stock" | "minimo") => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => poner({ [k]: e.target.value }) });

  const ya = !f.sinCodigo && f.codigo ? db.productos.find((x) => x.id !== p?.id && mismoCodigo(x.codigo, f.codigo)) : undefined;
  const valido = !f.sinCodigo && codigoValido(f.codigo);
  const plata = (t: string) => { const n = leeN(t); return n > 0 ? round2(n) : 0; };
  const muestra = { modo: f.modo, precio: plata(f.precio), precioBolsita: plata(f.bolsita), gramosBolsita: Math.round(leeN(f.gramos)) || 0 };
  const medida = unidadBase({ modo: f.modo });
  const margen = muestra.precio && plata(f.costo) ? Math.round((1 - plata(f.costo) / muestra.precio) * 100) : null;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const stock = f.stock.trim() ? leeN(f.stock) : 0, minimo = f.minimo.trim() ? leeN(f.minimo) : 0, entero = !pesa(f);
    const r = !f.sinCodigo && !valido ? "Escanea un código válido o marca que no tiene" : ya ? `Ese código ya es de ${ya.nombre}` : !f.nombre.trim() ? "Escribe el nombre del producto" : !f.categoriaId ? "Crea una categoría primero"
      : presentaciones(muestra).some((v) => !v.precio) ? "Escribe un precio mayor a cero" : f.modo === "kgbolsita" && !(muestra.gramosBolsita > 0) ? "Escribe cuántos gramos trae la bolsita"
        : !(stock >= 0) || (entero && !Number.isInteger(stock)) ? "Revisa el stock inicial" : !(minimo >= 0) || (entero && !Number.isInteger(minimo)) ? "Revisa el stock mínimo" : f.costo.trim() && !(leeN(f.costo) >= 0) ? "Revisa el costo" : "";
    if (r) return setError(r);
    const doble = f.modo === "kgbolsita";
    // Si no se tocó el costo mostrado, se conserva el exacto que calculó la última compra.
    const costo = p && f.costo === texto(round2(p.costo)) ? p.costo : round2(leeN(f.costo) || 0);
    const input: ProductoInput = {
      codigo: f.sinCodigo ? null : f.codigo, nombre: f.nombre, descripcion: f.descripcion.trim(), categoriaId: f.categoriaId, modo: f.modo, precio: muestra.precio, precioAnterior: plata(f.antes) > muestra.precio ? plata(f.antes) : null,
      precioBolsita: doble ? muestra.precioBolsita : null, gramosBolsita: doble ? muestra.gramosBolsita : null, costo, stock: aBase(f, stock), stockMinimo: aBase(f, minimo), imagen: f.imagen, destacado: f.destacado, estado: f.activo ? "activo" : "inactivo",
    };
    setOcupado(true);
    try { await saveProducto(input, p); avisar(p ? `Cambios guardados en ${input.nombre}` : `${input.nombre} quedó registrado`); onCerrar(); } catch (x) { setError(mensajeDe(x)); setOcupado(false); }
  };
  const borrar = async () => {
    if (!(await confirmar({ titulo: `¿Eliminar ${p!.nombre}?`, texto: "Si ya tiene ventas o compras, solo se oculta para no perder el historial.", si: "Sí, eliminar" }))) return;
    try { avisar((await deleteProducto(p!.id)) === "eliminado" ? "Producto eliminado" : "Tiene historial, así que quedó oculto"); onCerrar(); } catch (x) { setError(mensajeDe(x)); }
  };

  const unidades = medida === "unidad" ? "unidades" : `${medida}s`;
  return <><div className="enc arriba"><h1>{p ? `Editar ${p.nombre}` : "Registrar producto"}</h1><div className="guarda"><Err>{error}</Err><button type="button" className="b" onClick={onCerrar}>Volver</button><button className="b p" form="ficha" disabled={ocupado}>{p ? "Guardar cambios" : "Guardar producto"}</button></div></div>
    <div className="bento ficha"><div className="c8 pila">
      <div className="t pila"><div className="fila entre"><h2>Código de barras</h2><label className="chk"><input type="checkbox" checked={f.sinCodigo} onChange={(e) => poner({ sinCodigo: e.target.checked })} />No tiene código</label></div>
        {!f.sinCodigo && <><div className="cod"><Escaner activo={!p && !f.codigo} placeholder="Código de barras" texto={f.codigo} onTexto={(t) => { if (t || !f.codigo) poner({ codigo: t.replace(/\D/g, "").slice(0, 14) }); }} onLeer={(t) => { poner({ codigo: t.replace(/\D/g, "").slice(0, 14) }); document.getElementById("nom")?.focus(); }} />
          {ya ? <button type="button" className="b" onClick={() => onSumar(ya)}>Sumar stock</button> : f.codigo ? <button type="button" className="b" onClick={() => setF((a) => ({ ...a, codigo: "" }))}>Borrar código</button> : <button type="button" className="b" onClick={() => { let c: string; do c = generarCodigo(); while (db.productos.some((x) => x.codigo === c)); poner({ codigo: c }); }}>Generar código</button>}</div><span className="s m" role="status">{!f.codigo ? "Pasa el lector por el empaque" : ya ? `${ya.nombre} ya está registrado. Quedan ${textoStock(ya, ya.stock)}` : valido ? (p ? "Código válido" : "Código nuevo, completa los datos") : "Revisa el código: faltan dígitos o hay uno equivocado"}</span></>}</div>
      <form className="pila" id="ficha" noValidate onSubmit={guardar}>
        <div className="t campos"><label>Nombre<input className="in" id="nom" maxLength={120} autoComplete="off" {...campo("nombre")} /></label>
          <div className="pcat"><label htmlFor="pcat">Categoría</label><div className="fila"><select className="in" id="pcat" value={f.categoriaId} onChange={(e) => poner({ categoriaId: e.target.value })}>{db.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select><button type="button" className="b" aria-label="Nueva categoría" onClick={() => setCategoria(true)}>Nueva</button></div></div>
          <label className="a">Descripción<textarea className="in" rows={2} maxLength={1000} placeholder="Opcional, se ve en la tienda" value={f.descripcion} onChange={(e) => poner({ descripcion: e.target.value })} /></label></div>
        <div className={`t campos seis ${f.modo === "kgbolsita" ? "doble" : ""}`}><h2 className="a">Precio</h2><fieldset className="modos a"><legend>¿Cómo se vende?</legend><div>{modos.map(([m, Icono, t]) => <label key={m}><input type="radio" name="modo" checked={f.modo === m} disabled={Boolean(p)} onChange={() => poner({ modo: m })} /><span><Icono aria-hidden="true" />{t}</span></label>)}</div>{p && <p className="s m">No se puede cambiar porque el stock ya se cuenta así. Si de verdad cambió, registra otro producto.</p>}</fieldset>
          <label>{f.modo === "und" ? "Precio por unidad" : f.modo === "bolsita" ? "Precio por bolsita" : "Precio por kilo"}<input className="in" inputMode="decimal" {...campo("precio")} /></label>
          {f.modo === "kgbolsita" && <><label>Precio por bolsita<input className="in" inputMode="decimal" {...campo("bolsita")} /></label><label>Gramos por bolsita<input className="in" inputMode="numeric" {...campo("gramos")} /></label></>}
          <label>Precio de antes<input className="in" inputMode="decimal" {...campo("antes")} /><span className="s m">Solo si está en oferta</span></label>
          <label>Costo por {medida}<input className="in" inputMode="decimal" {...campo("costo")} /><span className="s m">{margen === null ? "Se llena solo al recibir una compra" : margen < 0 ? "Cuidado: lo vendes por debajo del costo" : `Ganas ${margen}% de cada venta`}</span></label></div>
        <div className="t campos"><h2 className="a">Stock</h2>
          {p ? <div className="hay">Hay ahora<b>{textoStock(p, p.stock)}</b></div> : <label>Stock inicial en {unidades}<input className="in" inputMode="decimal" placeholder="0" {...campo("stock")} /></label>}
          <label>Avisar cuando queden ({unidades})<input className="in" inputMode="decimal" {...campo("minimo")} /></label></div>
      </form>
      {p && <EmpaquesDe producto={p} />}</div>
      <div className="c4 pila fija">
        <div className="t pila"><h2>Foto</h2><Foto className="dfoto" imagen={f.imagen} />
          <div className="fila"><SubirFoto imagen={f.imagen} onCambio={(imagen) => poner({ imagen })} onError={setError} onOcupado={setOcupado} /></div>
          <div><label className="chk"><input type="checkbox" checked={f.activo} onChange={(e) => poner({ activo: e.target.checked })} />Está a la venta</label><label className="chk"><input type="checkbox" checked={f.destacado} onChange={(e) => poner({ destacado: e.target.checked })} />Destacar en la tienda</label></div></div>
        <div className="t pila"><h2>Etiqueta de anaquel</h2><div className="etq lab"><span className="n">{f.nombre || "Nombre del producto"}</span><Precios p={muestra} />{valido && <><Barras codigo={f.codigo} /><span className="s">{f.codigo}</span></>}</div></div>
        {p && yo?.rol === "admin" && <button type="button" className="b borra" onClick={borrar}>Eliminar producto</button>}</div></div>
    {categoria && <CategoriaDialogo onListo={(id) => poner({ categoriaId: id })} onCerrar={() => setCategoria(false)} />}
  </>;
}
