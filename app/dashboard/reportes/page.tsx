"use client";

import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { exportarVentas, leerReporte, traerVentas, useDb } from "@/lib/db";
import type { Metodo, Reporte, Venta } from "@/lib/types";
import { startOfDay } from "@/lib/stats";
import { plural, round2, textoStock } from "@/lib/venta";
import { cuando, dayKey, downloadCsv, formatDate, formatTime, mensajeDe, soles } from "@/lib/utils";
import Barra from "@/components/Barra";
import VentaDialogo from "@/components/VentaDialogo";
import { Cargando, Chips, medios, Precio, textoPagos } from "@/components/ui";

export default function ReportesPage() {
  const db = useDb()!;
  const [rango, setRango] = useState<"1" | "7" | "30" | "90" | "fechas">("30");
  const [f, setF] = useState(() => { const hoy = dayKey(new Date()); return { desde: `${hoy.slice(0, 8)}01`, hasta: hoy }; });
  const [orden, setOrden] = useState<"top" | "ganan" | "pierden">("top");
  const [texto, setTexto] = useState("");
  const [ver, setVer] = useState<string | null>(null);
  const [r, setR] = useState<Reporte | null>(null);
  const [lista, setLista] = useState<{ ventas: Venta[]; cuantas: number }>({ ventas: [], cuantas: 0 });
  const [error, setError] = useState("");
  // La caja cambia con cada venta, egreso o devolución: ahí toca volver a calcular.
  const periodo = useMemo(() => {
    void db.caja;
    if (rango !== "fechas") return { dias: Number(rango), desde: startOfDay(Number(rango) - 1), hasta: startOfDay(-1) };
    const desde = new Date(`${f.desde}T00:00`), hasta = new Date(`${f.hasta}T00:00`);
    if (!(desde <= hasta) || desde.getFullYear() < 2000) return null;
    hasta.setDate(hasta.getDate() + 1);
    return { dias: Math.round((hasta.getTime() - desde.getTime()) / 86400000), desde, hasta };
  }, [rango, f, db.caja]);
  useEffect(() => { if (!periodo) return; let vivo = true; const antes = new Date(periodo.desde); antes.setDate(antes.getDate() - periodo.dias); leerReporte(periodo.desde, periodo.hasta, antes).then((x) => { if (vivo) { setR(x); setError(""); } }, (e) => { if (vivo) setError(mensajeDe(e)); }); return () => { vivo = false; }; }, [periodo]);
  useEffect(() => { if (!periodo) return; let vivo = true; const t = setTimeout(() => traerVentas({ desde: periodo.desde, hasta: periodo.hasta, texto }, 60).then((x) => { if (vivo) setLista(x); }, (e) => { if (vivo) setError(mensajeDe(e)); }), texto ? 250 : 0); return () => { vivo = false; clearTimeout(t); }; }, [periodo, texto]);
  const { dias = 0, desde = new Date() } = periodo ?? {};
  /** Un día por barra; en periodos largos, un mes. */
  const barras = () => {
    const por = new Map<string, { nombre: string; valor: number; n: number }>(), largo = dias > 92;
    for (let i = 0; i < dias; i++) {
      const dia = new Date(desde); dia.setDate(dia.getDate() + i);
      const k = dayKey(dia).slice(0, largo ? 7 : 10), d = r!.dias[dayKey(dia)];
      const x = por.get(k) ?? { nombre: dia.toLocaleDateString("es-PE", largo ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" }), valor: 0, n: 0 };
      x.valor = round2(x.valor + (d?.total ?? 0)); x.n += d?.n ?? 0;
      por.set(k, x);
    }
    return [...por.values()].map((x) => ({ nombre: x.nombre, valor: x.valor, detalle: plural(x.n, "venta") }));
  };
  const filas = (l: { nombre: string; n: number }[]) => { const max = Math.max(1, ...l.map((x) => x.n)); return l.filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => <div key={x.nombre}><span>{x.nombre}</span><span>{soles(x.n)}</span><i style={{ "--w": `${(x.n / max) * 100}%` } as React.CSSProperties} /></div>); };
  const exportar = async () => {
    if (!periodo) return;
    try { const fin = new Date(periodo.hasta.getTime() - 1); downloadCsv(`ventas-${dayKey(desde)}-a-${dayKey(fin)}.csv`, [["Código", "Fecha", "Hora", "Cliente", "DNI o carné", "Atendió", "Pago", "Descuento", "Redondeo", "Total", "Devuelto", "Costo", "Anulada"], ...(await exportarVentas(desde, periodo.hasta, texto)).map((v) => [v.codigo, formatDate(v.fecha), formatTime(v.fecha), v.clienteNombre, v.clienteDocumento, v.vendedor, textoPagos(v.pagos), v.descuento, v.redondeo, v.total, v.devuelto, v.costo, v.anulada ? "Sí" : "No"])]); setError(""); } catch (e) { setError(mensajeDe(e)); }
  };
  const cambio = r?.antes ? Math.round((r.total / r.antes - 1) * 100) : null;

  return <><div className="enc"><h1>Reportes</h1><button type="button" className="b" onClick={exportar}><Download className="ic" aria-hidden="true" />Descargar para Excel</button></div>
    <Chips label="Periodo" valor={rango} onChange={setRango} opciones={[["1", "Hoy"], ["7", "7 días"], ["30", "30 días"], ["90", "90 días"], ["fechas", "Elegir fechas"]]} />
    {rango === "fechas" && <div className="fila fechas">{(["desde", "hasta"] as const).map((k) => <label key={k}>{k === "desde" ? "Desde" : "Hasta"}<input className="in" type="date" max={dayKey(new Date())} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}{!periodo && <p className="err" role="alert">Revisa las fechas: la primera debe ir antes que la segunda</p>}</div>}
    {error && <div className="aviso" role="alert">{error}</div>}
    {!r ? !error && <Cargando /> : <><div className="bento ini"><div className="t mo c5"><p>Vendido</p><Precio v={r.total} className="xl" /><p>{plural(r.n, "venta")}{cambio !== null && `, ${cambio >= 0 ? `${cambio}% más` : `${-cambio}% menos`} que el periodo anterior`}{r.descuentos > 0 && <span className="bl">Se dieron {soles(r.descuentos)} en descuentos</span>}{r.reembolsos > 0 && <span className="bl">Ya no cuenta {soles(r.reembolsos)} de devoluciones</span>}</p></div>
      <div className="t c4"><p className="m">Ganancia de lo vendido</p><Precio v={round2(r.total - r.costo)} /><p className="m">Precio de venta menos costo. Si un producto no tiene costo, cuenta entero como ganancia</p></div>
      <div className="t am c3"><p>Egresos</p><Precio v={r.egresos} /><p>Compras y gastos{r.devueltos > 0 && `. Los proveedores devolvieron ${soles(r.devueltos)}`}</p></div>
      {dias > 1 && <div className="t c12"><h2>{dias > 92 ? "Vendido por mes" : "Vendido por día"}</h2><Barra datos={barras()} /></div>}
      <div className="t c4"><h2>Productos</h2><Chips label="Ordenar productos" valor={orden} onChange={setOrden} opciones={[["top", "Más vendidos"], ["ganan", "Más ganancia"], ...(r.pierden.length ? [["pierden", "Con pérdida"] as ["pierden", string]] : [])]} />
        {r[orden].map((x) => { const p = db.productos.find((y) => y.id === x.id), g = round2(x.total - x.costo); return <div key={x.id} className="mv dos"><div><b>{x.nombre}</b><span className="s m">{orden === "top" ? p && textoStock(p, x.base) : `Vendido ${soles(x.total)}, costó ${soles(x.costo)}`}</span></div><span className={`im ${orden === "pierden" ? "sal" : ""}`}>{orden === "top" ? soles(x.total) : <>{g < 0 ? "− " : ""}{soles(Math.abs(g))}{x.total > 0 && <span className="s m bl">{Math.round((g / x.total) * 100)}% de la venta</span>}</>}</span></div>; })}{!r[orden].length && <p className="m vacioc">{orden === "top" ? "Sin ventas en este periodo" : "No hay productos para mostrar"}</p>}
        {orden !== "top" && r.sinCosto > 0 && <p className="s m">{r.sinCosto === 1 ? "Un producto vendido no tiene" : `${r.sinCosto} productos vendidos no tienen`} costo anotado y no sale aquí.</p>}</div>
      <div className="t c4"><h2>Con qué pagaron</h2><div className="met">{filas((Object.keys(medios) as Metodo[]).map((m) => ({ nombre: medios[m], n: r.medios[m] ?? 0 })))}</div></div>
      <div className="t c4"><h2>Quién vendió</h2><div className="met">{filas(r.personas)}{r.personas.some((p) => p.descuentos > 0) && <><h2>Descuentos dados</h2>{filas(r.personas.map((p) => ({ nombre: p.nombre, n: p.descuentos })))}</>}</div></div></div></>}
    <div className="enc sub"><h2>Ventas del periodo</h2><input className="in busq" type="search" aria-label="Buscar venta" placeholder="Código, cliente o vendedor" value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
    <div className="pts anc">{lista.ventas.map((v) => <button key={v.id} type="button" className="t hi" onClick={() => setVer(v.id)}><span className="fila entre"><b>{v.codigo}</b>{v.anulada && <span className="es2" data-e="cancelado">Anulada</span>}{!v.anulada && v.devuelto > 0 && <span className="es2">Devolvió {soles(v.devuelto)}</span>}</span><Precio v={v.total} /><span className="s m bl">{v.clienteNombre}</span><span className="s m bl">{cuando(v.fecha)}, {v.vendedor}, {textoPagos(v.pagos)}</span></button>)}</div>
    {lista.cuantas > 60 && <p className="m">Se muestran las 60 más recientes de {lista.cuantas}. Busca o descarga el archivo para ver todas.</p>}
    {ver && <VentaDialogo id={ver} onCerrar={() => setVer(null)} />}</>;
}
