"use client";

import { FormEvent, useState } from "react";
import { deleteCategoria, saveCategoria } from "@/lib/db";
import type { Categoria } from "@/lib/types";
import { mensajeDe } from "@/lib/utils";
import { fotoDeCategoria } from "@/lib/brand";
import { Foto } from "./Dibujo";
import { useYo } from "./Sesion";
import SubirFoto from "./SubirFoto";
import { Dialogo, Err, useConfirmar } from "./ui";

export default function CategoriaDialogo({ categoria: c, onListo, onCerrar }: { categoria?: Categoria; onListo?: (id: string) => void; onCerrar: () => void }) {
  const confirmar = useConfirmar();
  const yo = useYo();
  const [nombre, setNombre] = useState(c?.nombre ?? "");
  const [imagen, setImagen] = useState(c?.imagen ?? null);
  const [visible, setVisible] = useState(c?.estado !== "inactivo");
  const [error, setError] = useState("");
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    try { const r = await saveCategoria({ nombre, descripcion: c?.descripcion ?? "", icono: c?.icono ?? "caja", imagen, estado: visible ? "activo" : "inactivo" }, c?.id); onListo?.(r.id); onCerrar(); } catch (x) { setError(mensajeDe(x)); }
  };
  const borrar = async () => {
    if (!(await confirmar({ titulo: `¿Eliminar la categoría ${c!.nombre}?`, si: "Sí, eliminar" }))) return;
    try { await deleteCategoria(c!.id); onListo?.(""); onCerrar(); } catch (x) { setError(mensajeDe(x)); }
  };
  return <Dialogo titulo={c ? "Editar categoría" : "Nueva categoría"} onCerrar={onCerrar}><form noValidate onSubmit={guardar}><h2>{c ? "Editar categoría" : "Nueva categoría"}</h2>
    <label>Nombre<input className="in" maxLength={40} data-foco value={nombre} onChange={(e) => { setNombre(e.target.value); setError(""); }} /></label>
    <div className="pila"><span>Foto</span><Foto className="dfoto" imagen={imagen ?? fotoDeCategoria(nombre)} /><div className="fila"><SubirFoto imagen={imagen} onCambio={setImagen} onError={setError} /></div></div>
    <label className="chk"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />Se ve en la tienda en línea</label>
    <Err>{error}</Err>
    <div className="pie">{c && yo?.rol === "admin" ? <button type="button" className="b" onClick={borrar}>Eliminar</button> : <button type="button" className="b" onClick={onCerrar}>Cancelar</button>}<button className="b p">{c ? "Guardar cambios" : "Crear categoría"}</button></div></form></Dialogo>;
}
