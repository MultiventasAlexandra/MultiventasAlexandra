import { soles } from "@/lib/utils";

/** Barras por día; la última (hoy) va resaltada. */
export default function Barra({ datos }: { datos: { nombre: string; valor: number; detalle: string }[] }) {
  const max = Math.max(1, ...datos.map((d) => d.valor));
  const cada = datos.length <= 8 ? 1 : Math.ceil(datos.length / 5);
  return <ol className="barra">{datos.map((d, i) => <li key={i} title={`${d.nombre}: ${soles(d.valor)}, ${d.detalle}`}>
    {datos.length <= 8 && <span className="s" aria-hidden="true">{d.valor ? Math.round(d.valor) : ""}</span>}<i style={{ height: `${(d.valor / max) * 150}px` }} /><span className="s m">{(datos.length - 1 - i) % cada ? "" : d.nombre}</span><span className="sr">{d.nombre} {soles(d.valor)}</span></li>)}</ol>;
}
