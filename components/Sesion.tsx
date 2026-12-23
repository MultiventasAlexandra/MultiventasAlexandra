"use client";

import { usePathname } from "next/navigation";
import { descartarVenta, enviarVentas, refrescar, useDb, usePorEnviar, useSinConexion } from "@/lib/db";
import { plural } from "@/lib/venta";
import { soles } from "@/lib/utils";
import { useConfirmar } from "./ui";

/** Persona con sesión iniciada. Solo decide qué se muestra: los permisos los aplica la base (RLS). */
export function useYo() {
  const db = useDb();
  return db?.usuarios.find((u) => u.id === db.usuarioId && u.estado === "activo") ?? null;
}

export function SinConexion() {
  const sinRed = useSinConexion(), porEnviar = usePorEnviar(), yo = useYo(), confirmar = useConfirmar();
  const panel = usePathname().startsWith("/dashboard") && yo;
  const mala = panel ? porEnviar.find((l) => l.rechazo) : undefined, faltan = porEnviar.filter((l) => !l.rechazo).length;
  if (sinRed) return <div role="status" className="aviso sincon"><span>{panel ? <><b>Sin internet{faltan > 0 && `, ${plural(faltan, "venta")} por enviar`}</b><span className="bl">Puedes seguir vendiendo</span></> : "Sin internet. Puede que los precios no estén al día"}</span><button type="button" className="b" onClick={() => void refrescar()}>Reintentar</button></div>;
  if (mala) return <div role="alert" className="aviso sincon"><span><b>No se pudo enviar la venta {mala.venta.codigo} de {soles(mala.venta.total)}</b><span className="bl">{mala.rechazo}</span></span><span className="fila">
    {yo?.rol === "admin" && <button type="button" className="b" onClick={async () => { if (await confirmar({ titulo: `¿Descartar la venta ${mala.venta.codigo}?`, texto: "Se borra de este equipo y no quedará en los reportes ni en la caja.", si: "Sí, descartar" })) await descartarVenta(mala.id); }}>Descartar</button>}
    <button type="button" className="b" onClick={() => void enviarVentas(true)}>Reintentar</button></span></div>;
  if (panel && porEnviar.some((l) => yo.rol !== "admin" && l.usuarioId !== yo.id)) return <div role="status" className="aviso sincon"><span>En este equipo hay ventas por enviar de {porEnviar.find((l) => l.usuarioId !== yo.id)!.venta.vendedor}. Se envían cuando entre esa persona o un administrador</span></div>;
  return null;
}
