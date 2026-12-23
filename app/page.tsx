"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, MessageCircle, Search } from "lucide-react";
import { promocionesVigentes, useDb } from "@/lib/db";
import { fotoDeCategoria, nombreTienda, pedidoReciente, portadaInicial, whatsappLink } from "@/lib/brand";
import type { Producto, Unidad } from "@/lib/types";
import { cantidad, gasto, importe, plural, presentaciones, sumar, textoStock } from "@/lib/venta";
import { soles } from "@/lib/utils";
import Cantidad from "@/components/Cantidad";
import Carrito, { type LineaWeb } from "@/components/Carrito";
import Burbuja, { lugarInicial } from "@/components/Burbuja";
import { Foto, Logo } from "@/components/Dibujo";
import { buscar } from "@/components/Escaner";
import { Precio, Precios, useToast, Vacio } from "@/components/ui";
import { letrero } from "./letrero";
import "./tienda.css";

const LLAVE = "alexandra-carrito";
type Guardada = { id: string; unidad: Unidad; q: number };

/** Reparte las categorías en 12 columnas sin dejar huecos: dos grandes arriba y el resto en filas parejas. */
function anchos(n: number) {
  if (n < 4) return Array<number>(n).fill(12 / n);
  const r = [5, 7];
  for (let quedan = n - 2, filas = Math.ceil(quedan / 4); filas; filas--) { const k = Math.ceil(quedan / filas); r.push(...Array<number>(k).fill(12 / k)); quedan -= k; }
  return r;
}

export default function Tienda() {
  const db = useDb();
  const avisar = useToast();
  const [guardado, setGuardado] = useState<Guardada[] | null>(null);
  const [cat, setCat] = useState("");
  const [texto, setTexto] = useState("");
  const [elige, setElige] = useState<Producto | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [hasta, setHasta] = useState(48);
  const [lugar, setLugar] = useState(lugarInicial);
  const [reciente, setReciente] = useState<ReturnType<typeof pedidoReciente>>(null);
  useEffect(() => { if (!abierto) setReciente(pedidoReciente()); }, [abierto]);

  useEffect(() => {
    try { const l = JSON.parse(localStorage.getItem(LLAVE) || "[]"); setGuardado(Array.isArray(l) ? l.filter((x) => typeof x?.id === "string" && x.q > 0) : []); } catch { setGuardado([]); }
  }, []);
  useEffect(() => { if (guardado) try { localStorage.setItem(LLAVE, JSON.stringify(guardado)); } catch { /* sin almacenamiento */ } }, [guardado]);

  const productos = useMemo(() => db?.productos.filter((p) => p.estado === "activo" && db.categorias.some((c) => c.id === p.categoriaId && c.estado === "activo")) ?? [], [db]);
  const categorias = db?.categorias.filter((c) => c.estado === "activo") ?? [];
  const carrito: LineaWeb[] = (guardado ?? []).flatMap((l) => {
    const p = productos.find((x) => x.id === l.id), v = p && presentaciones(p).find((x) => x.unidad === l.unidad);
    return p && v ? [{ p, v, q: l.q, importe: importe(v.precio, l.q) }] : [];
  });
  const enCarrito = sumar(carrito.map((l) => l.importe));

  /** Deja la línea en `q` (0 la quita). Devuelve el motivo si no hay stock. */
  const fijar = (p: Producto, unidad: Unidad, q: number): string => {
    const resto = (guardado ?? []).filter((l) => l.id !== p.id || l.unidad !== unidad);
    const eq = (u: Unidad) => presentaciones(p).find((v) => v.unidad === u)?.eq ?? 0;
    const usado = gasto(eq(unidad), q) + resto.filter((l) => l.id === p.id).reduce((s, l) => s + gasto(eq(l.unidad), l.q), 0);
    if (q > 0 && usado > p.stock) return p.stock ? `Solo quedan ${textoStock(p, p.stock)} de ${p.nombre}` : `${p.nombre} está agotado`;
    setGuardado((g) => { const l = g ?? [], i = l.findIndex((x) => x.id === p.id && x.unidad === unidad); return i < 0 ? [...l, { id: p.id, unidad, q }] : l.flatMap((x, j) => (j === i ? (q > 0 ? [{ ...x, q }] : []) : [x])); });
    return "";
  };
  const sumarA = (p: Producto, unidad: Unidad, q: number) => {
    const r = fijar(p, unidad, +(q + (guardado?.find((l) => l.id === p.id && l.unidad === unidad)?.q ?? 0)).toFixed(3));
    if (!r) avisar(`${p.nombre} está en tu carrito`);
    return r;
  };
  const pedir = (p: Producto) => { if (p.modo !== "und") return setElige(p); const r = sumarA(p, "und", 1); if (r) avisar(r, "error"); };

  const t = db?.tienda;
  const enOferta = (p: Producto) => p.stock > 0 && (p.precioAnterior ?? 0) > p.precio;
  const orden = (a: Producto, b: Producto) => Number(b.stock > 0) - Number(a.stock > 0) || Number(b.destacado) - Number(a.destacado) || Number(enOferta(b)) - Number(enOferta(a));
  const buscado = texto.trim();
  const lista = buscar(productos.filter((p) => !cat || p.categoriaId === cat), texto).sort(orden);
  const alPeso = productos.filter((p) => (p.modo === "kg" || p.modo === "kgbolsita") && p.stock >= 250).sort((a, b) => Number(b.modo === "kg") - Number(a.modo === "kg") || orden(a, b)).slice(0, 3);
  const secciones = categorias.map((c) => { const suyos = productos.filter((p) => p.categoriaId === c.id); return { ...c, n: suyos.length, foto: c.imagen ?? fotoDeCategoria(c.nombre) ?? suyos.find((p) => p.imagen)?.imagen }; }).filter((c) => c.n).sort((a, b) => b.n - a.n);
  const ancho = anchos(secciones.length);
  const cupones = db ? promocionesVigentes(db) : [];
  const ir = (id: string) => setTimeout(() => document.getElementById(id)?.scrollIntoView());

  return <div className={`tda ${letrero.variable}`}><link rel="manifest" href="/tienda.webmanifest" /><header className="cab"><Link href="/" aria-label="Inicio"><Logo alto={46} /></Link>
    <label className="bus"><span className="sr">Buscar producto</span><Search aria-hidden="true" /><input type="search" placeholder="Buscar en la tienda" value={texto} onChange={(e) => { setTexto(e.target.value); setCat(""); if (!buscado) ir("productos"); }} /></label></header>
    <main>
      {reciente && <Link className="suyo" href={`/pedido/${reciente.id}`}>Mira cómo va tu pedido {reciente.codigo}</Link>}
      <div className="port"><div className="ptx"><h1>Pide ahora, recógelo listo</h1><p>Lo separamos en la tienda y te avisamos por WhatsApp para que pases sin hacer cola.</p><button type="button" className="b" onClick={() => ir("productos")}>Ver productos</button></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {db ? <img src={t?.portada || portadaInicial} alt="" fetchPriority="high" /> : <span />}</div>
      <div className="dato"><span><b>Recojo gratis</b> {t?.direccion ? `en ${t.direccion}` : "en la tienda"}</span>{t?.horario && <span><b>Horario</b> {t.horario}</span>}<span><b>Pagas</b> al recoger</span></div>

      {secciones.length > 1 && <section><h2>¿Qué necesitas hoy?</h2><div className="dep">{secciones.map((c, i) => <button key={c.id} type="button" aria-pressed={c.id === cat} style={{ "--n": ancho[i] } as React.CSSProperties} onClick={() => { const sale = c.id === cat; setCat(sale ? "" : c.id); setTexto(""); if (!sale) ir("productos"); }}>
        <Foto imagen={c.foto} /><span className="dn"><b>{c.nombre}</b>{plural(c.n, "producto")}</span></button>)}</div></section>}

      {cupones.length > 0 && <section><h2>Cupones de hoy</h2><div className="cup">{cupones.map((c) => <div key={c.id}><b className="gde">{c.tipo === "porcentaje" ? `${c.valor}%` : `S/ ${c.valor}`}</b><span><b>{c.titulo}</b>{c.minimoCompra > 0 && <span className="bl">Desde {soles(c.minimoCompra)}</span>}<span className="bl">Escribe <strong>{c.codigo}</strong> en tu carrito</span></span></div>)}</div></section>}

      {alPeso.length > 0 && <section className="alp"><h2>Llévalo al peso</h2><p>Elige cuánto quieres y mira el precio al momento.</p><div className="gran">{alPeso.map((p) => <AlPeso key={p.id} p={p} onAgregar={(q) => { const r = sumarA(p, "kg", q); if (r) avisar(r, "error"); }} onOtro={() => setElige(p)} />)}</div></section>}

      <section id="productos"><div className="tit"><h2>{buscado ? `Resultados para ${buscado}` : categorias.find((c) => c.id === cat)?.nombre ?? "Todos los productos"}</h2>{(cat || buscado) && <button type="button" className="lk" onClick={() => { setCat(""); setTexto(""); }}>Ver todos</button>}</div>
        <div className="pg">{!db ? <p className="m" role="status">Cargando productos…</p> : lista.slice(0, hasta).map((p) => { const lleva = carrito.filter((l) => l.p.id === p.id); return <article key={p.id} className={p.stock ? "" : "out"}>
          <button type="button" className="fb" disabled={!p.stock} aria-label={`Ver ${p.nombre}`} onClick={() => setElige(p)}><Foto imagen={p.imagen} />{enOferta(p) && <span className="cartel">Ahorras<Precio v={p.precioAnterior! - p.precio} /></span>}</button>
          <h3>{p.nombre}</h3><div className="val"><Precios p={p} />{enOferta(p) && <s>{soles(p.precioAnterior!)}</s>}{p.modo === "und" && p.stock > 0 && p.stock <= 5 && <span className="s">{p.stock === 1 ? "Queda 1" : `Quedan ${p.stock}`}</span>}</div>
          <button type="button" className={`b ${lleva.length ? "ya" : ""}`} disabled={!p.stock} onClick={() => pedir(p)}>{!p.stock ? "Agotado" : lleva.length ? `${lleva.map((l) => cantidad(l.v.unidad, l.q)).join(" + ")} en tu carrito` : p.modo === "und" ? "Agregar" : "Elegir cantidad"}</button></article>; })}
          {db && !lista.length && <Vacio titulo={productos.length ? "No encontramos ese producto" : "Pronto verás aquí nuestros productos"} texto={productos.length ? "Prueba con otra palabra o mira todos los productos" : "Estamos preparando la tienda"} />}</div>{lista.length > hasta && <button type="button" className="b mas" onClick={() => setHasta(hasta + 48)}>Ver más productos</button>}</section>

      <section><h2>Así funciona</h2><div className="pas"><div><b>Haz tu pedido</b>Solo tu nombre y tu celular, sin crear una cuenta.</div><div><b>Lo separamos</b>Si algo no hay, te escribimos antes de que vengas.</div><div><b>Pasa por él</b>Cuando te llegue el WhatsApp, ya está listo.</div></div></section>
    </main>
    <footer className="pieweb"><div className="lema"><p className="gde">{t?.eslogan || "Todo lo que buscas, en un solo lugar."}</p>
      {t?.whatsapp && <a className="b" href={whatsappLink(t.whatsapp)} target="_blank" rel="noreferrer"><MessageCircle className="ic" aria-hidden="true" />Escríbenos por WhatsApp</a>}</div>
      {(t?.direccion || t?.horario) && <div><h2>Visítanos</h2>{t.direccion && <p>{t.direccion}</p>}{t.horario && <p>{t.horario}</p>}</div>}
      <nav aria-label="Ayuda"><h2>Ayuda</h2><Link href="/reclamos"><BookOpen className="ic" aria-hidden="true" />Libro de Reclamaciones</Link><Link href="/privacidad">Privacidad</Link></nav>
      <div className="firma"><Logo alto={44} /><span>© 2026 {t?.nombre || nombreTienda}{t?.ruc && `, RUC ${t.ruc}`}</span><span>Hecho por Panda</span><Link href="/login">Entrada del equipo</Link></div></footer>
    {carrito.length > 0 && <Burbuja cuantos={carrito.length} total={enCarrito} lugar={lugar} onLugar={setLugar} onAbrir={() => setAbierto(true)} />}
    {elige && <Cantidad producto={elige} foto boton="Agregar al carrito" onListo={(u, q) => sumarA(elige, u, q)} onCerrar={() => setElige(null)} />}
    {abierto && db && <Carrito lineas={carrito} onFijar={fijar} onVaciar={() => setGuardado([])} lado={`${lugar.izq ? "izq" : ""} ${lugar.y < 0.5 ? "alto" : ""}`} onCerrar={() => setAbierto(false)} />}
  </div>;
}

const pesos: [number, string][] = [[0.25, "¼ kg"], [0.5, "½ kg"], [1, "1 kg"], [2, "2 kg"]];

function AlPeso({ p, onAgregar, onOtro }: { p: Producto; onAgregar: (q: number) => void; onOtro: () => void }) {
  const [q, setQ] = useState(p.stock >= 1000 ? 1 : 0.25);
  return <form onSubmit={(e) => { e.preventDefault(); onAgregar(q); }}><Foto imagen={p.imagen} /><div><h3>{p.nombre}</h3><span className="m">{soles(p.precio)} el kilo</span></div>
    <fieldset><legend className="sr">Cuánto quieres de {p.nombre}</legend>{pesos.map(([n, texto]) => <label key={n}><input type="radio" name={p.id} checked={n === q} disabled={p.stock < n * 1000} onChange={() => setQ(n)} /><span>{texto}</span></label>)}</fieldset>
    <button type="button" className="lk" onClick={onOtro}>Otra cantidad</button><div className="tot"><output><Precio v={importe(p.precio, q)} /></output><button className="b p">Agregar</button></div></form>;
}
