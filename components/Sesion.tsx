"use client";

import { refrescar, useDb, useSinConexion } from "@/lib/db";

/** Persona con sesión iniciada. Solo decide qué se muestra: los permisos los aplica la base (RLS). */
export function useYo() {
  const db = useDb();
  return db?.usuarios.find((u) => u.id === db.usuarioId && u.estado === "activo") ?? null;
}

export function SinConexion() {
  if (!useSinConexion()) return null;
  return <div role="alert" className="aviso sincon"><span>No hay conexión con la tienda. Reintentando</span><button type="button" className="b" onClick={() => void refrescar()}>Reintentar ahora</button></div>;
}
