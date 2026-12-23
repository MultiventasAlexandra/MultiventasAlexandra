"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ajustarStock, ultimosMovimientos, useDb } from "@/lib/db";
import type { MovimientoStock, Producto } from "@/lib/types";
import { aBase, leeN, mismoCodigo, pesa, plural, textoStock, unidadBase } from "@/lib/venta";
import { porReponer } from "@/lib/stats";
import { cuando, mensajeDe } from "@/lib/utils";
import CategoriaDialogo from "@/components/CategoriaDialogo";
import Categorias from "@/components/Categorias";
import { Foto } from "@/components/Dibujo";
import Escaner, { buscar } from "@/components/Escaner";
import FichaProducto from "@/components/FichaProducto";
import { Dialogo, Err, Precios, useToast, Vacio } from "@/components/ui";

export default function ProductosPage() {
  const db = useDb()!;
  const [ficha, setFicha] = useState<{ producto?: Producto; inicial?: string } | null>(null);
  const [stock, setStock] = useState<Producto | null>(null);
  const [categoria, setCategoria] = useState<string | null>(null);
  const [cat, setCat] = useState("");
  const [texto, setTexto] = useState("");
  const [ocultos, setOcultos] = useState(false);
  const [falta, setFalta] = useState("");
  const [hasta, setHasta] = useState(60);

  useEffect(() => {
    const nuevo = new URLSearchParams(location.search).get("nuevo");
    if (nuevo !== null) { setFicha({ inicial: nuevo }); history.replaceState(null, "", location.pathname); }
  }, []);
  useEffect(() => { scrollTo(0, 0); }, [ficha]);

  const dialogo = stock && <Stock producto={stock} onCerrar={() => setStock(null)} />;
  if (ficha) return <><FichaProducto key={ficha.producto?.id ?? "nuevo"} {...ficha} onCerrar={() => setFicha(null)} onSumar={(p) => { setFicha(null); setStock(p); }} />{dialogo}</>;

  const visibles = db.productos.filter((p) => (p.estado === "activo") !== ocultos);
  const lista = buscar(visibles.filter((p) => !cat || p.categoriaId === cat), texto);
  const reponer = porReponer(db).length;
  const nOcultos = db.productos.filter((p) => p.estado === "inactivo").length;

  return <><div className="enc"><h1>Productos</h1><span className="fila par2"><Link className="b" href="/dashboard/productos/importar">Cargar desde Excel</Link><button type="button" className="b p" onClick={() => setFicha({})}>Registrar producto</button></span></div>
    <div className="bento"><div className={`t ${reponer ? "c7" : "c12"} busc`}><h2 className="sr">Busca o escanea un producto</h2><Escaner placeholder="Busca o escanea un producto" texto={texto} onTexto={(t) => { setTexto(t); setFalta(""); }} onLeer={(t) => {
      const p = db.productos.find((x) => mismoCodigo(x.codigo, t));
      if (p) return setStock(p);
      setTexto(t);
      if (!buscar(visibles, t).length) setFalta(t);
    }} /></div>
      {reponer > 0 && <div className="t c5 am" id="falta"><div><b className="gde">{reponer}</b><b>{reponer === 1 ? "producto por reponer" : "productos por reponer"}</b></div><Link className="b" href="/dashboard/compras">Ver lista de compras</Link></div>}
      <Categorias className="c12" categorias={db.categorias} productos={visibles} valor={cat} onChange={setCat} onNueva={() => setCategoria("")} /></div>
    {falta && <div className="aviso" role="alert"><span>{falta} no está registrado</span><button type="button" className="b" onClick={() => { setTexto(""); setFalta(""); setFicha({ inicial: falta }); }}>Registrar producto</button></div>}
    <div className="fila entre herr"><span className="m">{plural(lista.length, "producto")}</span><span className="fila">{cat && <button type="button" className="b" onClick={() => setCategoria(cat)}>Editar categoría</button>}{(nOcultos > 0 || ocultos) && <button type="button" className="b chip" aria-pressed={ocultos} onClick={() => setOcultos(!ocultos)}>Ocultos ({nOcultos})</button>}</span></div>
    <div className="pts">{lista.slice(0, hasta).map((p) => <article key={p.id} className="pt">
      <Foto imagen={p.imagen}>{!p.stock ? <span className="pin ag">Agotado</span> : p.stock <= p.stockMinimo && <span className="pin">Por reponer</span>}</Foto>
      <div><h3>{p.nombre}</h3><p className="s m">{p.codigo || "Sin código"}</p></div>
      <div className="stk"><Precios p={p} /><span>{textoStock(p, p.stock)}</span></div>
      <div className="fila"><button type="button" className="b" aria-label={`Editar ${p.nombre}`} onClick={() => setFicha({ producto: p })}>Editar</button><button type="button" className="b" aria-label={`Stock de ${p.nombre}`} onClick={() => setStock(p)}>Stock</button></div></article>)}
      {!lista.length && <Vacio titulo="No hay productos aquí" texto="Prueba con otra categoría o registra uno nuevo" />}</div>
    {lista.length > hasta && <button type="button" className="b mas" onClick={() => setHasta(hasta + 60)}>Ver más productos ({lista.length - hasta})</button>}
    {dialogo}{categoria !== null && <CategoriaDialogo categoria={db.categorias.find((c) => c.id === categoria)} onListo={(id) => { if (!id) setCat(""); }} onCerrar={() => setCategoria(null)} />}
  </>;
}

const tipos = { entrada: ["Sumar", "Por ejemplo: estaba en el almacén"], salida: ["Quitar", "Por ejemplo: se malogró"], ajuste: ["Contar", "Conteo del anaquel"] } as const;

function Stock({ producto, onCerrar }: { producto: Producto; onCerrar: () => void }) {
  const db = useDb()!;
  const avisar = useToast();
  const p = db.productos.find((x) => x.id === producto.id) ?? producto;
  const [tipo, setTipo] = useState<keyof typeof tipos>("entrada");
  const [texto, setTexto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const n = leeN(texto), base = aBase(p, n);
  const vale = (tipo === "ajuste" ? n >= 0 : base > 0) && (pesa(p) || Number.isInteger(n));
  const quedara = !vale ? p.stock : tipo === "entrada" ? p.stock + base : tipo === "salida" ? p.stock - base : base;
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!vale) return setError(pesa(p) ? "Escribe los kilos, por ejemplo 2.5" : "Escribe una cantidad entera");
    if (quedara < 0) return setError(`Solo hay ${textoStock(p, p.stock)}`);
    setGuardando(true);
    try { await ajustarStock(p.id, tipo, base, motivo); avisar(`${p.nombre}: quedan ${textoStock(p, quedara)}`); onCerrar(); } catch (x) { setError(mensajeDe(x)); setGuardando(false); }
  };
  const [movs, setMovs] = useState<MovimientoStock[]>([]);
  useEffect(() => { let vivo = true; ultimosMovimientos(producto.id).then((m) => { if (vivo) setMovs(m); }, console.error); return () => { vivo = false; }; }, [producto.id]);
  return <Dialogo titulo={`Stock de ${p.nombre}`} onCerrar={onCerrar}><form noValidate onSubmit={guardar} onChange={() => setError("")}><div><h2>{p.nombre}</h2><p className="m">Hay {textoStock(p, p.stock)}</p></div>
    <fieldset className="seg"><legend className="sr">Movimiento</legend><div>{(Object.keys(tipos) as (keyof typeof tipos)[]).map((t) => <label key={t}><input type="radio" name="tipo" checked={t === tipo} onChange={() => setTipo(t)} /><span>{tipos[t][0]}</span></label>)}</div></fieldset>
    <label>{tipo === "ajuste" ? "Lo que contaste, en " : ""}{unidadBase(p) === "unidad" ? "unidades" : `${unidadBase(p)}s`}<input className="in" id="dq" data-foco inputMode="decimal" autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
    <label>Motivo<input className="in" maxLength={120} placeholder={tipos[tipo][1]} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
    <div className="res"><span className="m">Quedará</span><b className="gde">{textoStock(p, quedara)}</b></div>
    <Err>{error}</Err><div className="pie"><button type="button" className="b" onClick={onCerrar}>Cancelar</button><button className="b p" disabled={guardando}>Guardar stock</button></div>
    {movs.length > 0 && <div className="mvs"><h3>Últimos movimientos</h3>{movs.map((m) => <div key={m.id} className="mv dos"><div><b>{m.motivo}</b><span className="s m">{cuando(m.fecha)}, {m.usuario}</span></div><span className={`im ${m.tipo === "salida" || m.cantidad < 0 ? "sal" : ""}`}>{m.tipo === "salida" || m.cantidad < 0 ? "− " : "+ "}{textoStock(p, Math.abs(m.cantidad))}</span></div>)}</div>}
  </form></Dialogo>;
}
