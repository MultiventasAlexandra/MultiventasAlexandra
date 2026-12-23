"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { refrescar, saveCategoria, saveProductos, useDb } from "@/lib/db";
import { columnas, leerExcel, type FilaExcel } from "@/lib/importar";
import { llano, plural, textoStock } from "@/lib/venta";
import { downloadCsv, mensajeDe } from "@/lib/utils";
import { Err, Precios, useToast } from "@/components/ui";

const MAXIMO = 2000;

export default function ImportarPage() {
  const db = useDb()!;
  const router = useRouter();
  const avisar = useToast();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const { filas, falla } = useMemo((): { filas: FilaExcel[]; falla: string } => {
    if (!texto.trim()) return { filas: [], falla: "" };
    try { const filas = leerExcel(texto, db.productos); return filas.length > MAXIMO ? { filas: [], falla: `Son ${filas.length} productos. Pega hasta ${MAXIMO} por vez` } : { filas, falla: "" }; } catch (x) { return { filas: [], falla: mensajeDe(x) }; }
  }, [texto, db.productos]);
  const listas = filas.filter((f) => f.producto), malas = filas.filter((f) => f.error), ya = filas.filter((f) => f.ya);
  const existe = (n: string) => db.categorias.find((c) => llano(c.nombre) === llano(n));
  const nuevas = [...new Map(listas.filter((f) => !existe(f.categoria)).map((f) => [llano(f.categoria), f.categoria])).values()];

  const cargar = async () => {
    setCargando(true); setError("");
    try {
      const ids = new Map(db.categorias.map((c) => [llano(c.nombre), c.id]));
      for (const nombre of nuevas) ids.set(llano(nombre), (await saveCategoria({ nombre, descripcion: "", icono: "caja", imagen: null, estado: "activo" })).id);
      await saveProductos(listas.map((f) => ({ ...f.producto!, categoriaId: ids.get(llano(f.categoria))! })));
      avisar(`${plural(listas.length, "producto")} en tu tienda`);
      router.push("/dashboard/productos");
    } catch (x) {
      // Si se guardaron pero no llegó la respuesta, al releer pasan a «ya registrados» y no se repiten.
      await refrescar(); setError(mensajeDe(x)); setCargando(false);
    }
  };

  return <><div className="enc"><h1>Cargar desde Excel</h1><Link className="b" href="/dashboard/productos">Volver</Link></div>
    <div className="bento"><div className="t c5 pila fija"><h2>1. Prepara tu lista</h2><p>Descarga la plantilla, llénala en Excel y guárdala. Solo son obligatorios el nombre y el precio. En «Se vende por» escribe unidad, kilo o bolsita.</p>
      <button type="button" className="b" onClick={() => downloadCsv("plantilla-productos.csv", [columnas, ["", "Papa amarilla (ejemplo)", "Verduras", "kilo", 4.5, 3, 40, 10, "", ""], ["", "Taza (ejemplo)", "Hogar", "unidad", 15, 9, 20, 5, "", ""]])}>Descargar plantilla</button>
      <h2>2. Pégala aquí</h2><label>En Excel selecciona todo con los títulos, copia y pega<textarea className="in" rows={9} spellCheck={false} placeholder="Ctrl + V" value={texto} onChange={(e) => { setTexto(e.target.value); setError(""); }} /></label><Err>{falla}</Err></div>
      <div className="c7 pila">{filas.length ? <><div className="t pila"><h2>3. Revisa y carga</h2><div className="tri"><div data-k="ok"><b className="gde">{listas.length}</b>por cargar</div><div data-k="fa"><b className="gde">{malas.length}</b>por corregir</div><div data-k="so"><b className="gde">{ya.length}</b>ya registrados</div></div>
        {nuevas.length > 0 && <p>Se crearán estas categorías: {nuevas.join(", ")}.</p>}{ya.length > 0 && <p className="s m">Los ya registrados no se tocan: conservan su precio y su stock.</p>}
        <Err>{error}</Err><button type="button" className="b p" disabled={!listas.length || cargando} onClick={cargar}>{cargando ? "Cargando…" : `Cargar ${plural(listas.length, "producto")}`}</button></div>
        {malas.length > 0 && <div className="t"><h2>Por corregir</h2>{malas.slice(0, 50).map((f) => <div key={f.fila} className="mv dos"><div><b>{f.nombre}</b><span className="s sal">{f.error}</span></div><span className="s m">Fila {f.fila}</span></div>)}{malas.length > 50 && <p className="m">Y {malas.length - 50} más</p>}</div>}
        {listas.length > 0 && <div className="t"><h2>Por cargar</h2>{listas.slice(0, 30).map((f) => <div key={f.fila} className="mv dos"><div><b>{f.nombre}</b><span className="s m">{f.categoria}, {textoStock(f.producto!, f.producto!.stock)}</span></div><Precios p={f.producto!} /></div>)}{listas.length > 30 && <p className="m">Y {listas.length - 30} más</p>}</div>}</>
        : <div className="vacio"><b>Aquí verás tus productos antes de cargarlos</b><p className="m">Nada se guarda hasta que lo confirmes</p></div>}</div></div></>;
}
