"use client";

import { FormEvent, useState } from "react";
import { Check, X } from "lucide-react";
import { deleteUsuario, saveUsuario, useDb } from "@/lib/db";
import type { Rol, Usuario } from "@/lib/types";
import { mensajeDe } from "@/lib/utils";
import { permisos, roles } from "@/components/nav";
import { useYo } from "@/components/Sesion";
import { Dialogo, Err, useToast, useConfirmar } from "@/components/ui";

const todos = Object.keys(roles) as Rol[];

export default function EquipoPage() {
  const confirmar = useConfirmar();
  const db = useDb()!;
  const avisar = useToast();
  const yo = useYo()!;
  const [edita, setEdita] = useState<Usuario | "nuevo" | null>(null);
  const [error, setError] = useState("");
  const cambiar = async (u: Usuario, rol: Rol) => {
    // Quitarse a uno mismo el rol de administrador cierra esta pantalla: mejor confirmarlo.
    if (u.id === yo.id && !(await confirmar({ titulo: "¿Dejar de ser administrador?", texto: "No podrás volver a esta sección. Otro administrador tendría que devolverte el permiso.", si: "Sí, cambiar mi rol" }))) return;
    setError("");
    try { await saveUsuario({ ...u, rol, password: "" }, u.id); avisar(`${u.nombre} ahora es ${roles[rol].nombre.toLowerCase()}`); } catch (x) { setError(mensajeDe(x)); }
  };
  return <><div className="enc"><h1>Equipo y roles</h1><button type="button" className="b p" onClick={() => setEdita("nuevo")}>Agregar persona</button></div>
    {error && <div className="aviso" role="alert">{error}</div>}
    <div className="bento">{db.usuarios.map((u) => <article key={u.id} className="t c4 per" data-r={u.rol}><div className="q"><span className="av2" aria-hidden="true">{u.nombre[0]}</span><div className="no"><b>{u.nombre}</b><p className="s m">{u.email}{u.estado === "inactivo" && ". Sin acceso"}</p></div><button type="button" className="b" aria-label={`Editar a ${u.nombre}`} onClick={() => setEdita(u)}>Editar</button></div>
      <fieldset className="seg"><legend className="sr">Rol de {u.nombre}</legend><div>{todos.map((r) => <label key={r}><input type="radio" name={`rol-${u.id}`} checked={u.rol === r} onChange={() => cambiar(u, r)} /><span>{roles[r].nombre}</span></label>)}</div></fieldset></article>)}</div>
    <h2 className="sub">Qué puede hacer cada rol</h2><div className="bento">{todos.map((r, i) => <article key={r} className={`t c4 rt ${["mo", "am", ""][i]}`}><div><h3>{roles[r].nombre}</h3><p>{roles[r].resumen}</p></div><ul>{permisos.map(([que, quienes]) => { const si = quienes.includes(r); return <li key={que} className={si ? "" : "no"}>{si ? <Check className="ic" aria-label="Sí:" /> : <X className="ic" aria-label="No:" />}{que}</li>; })}</ul></article>)}</div>
    {edita && <Persona usuario={edita === "nuevo" ? undefined : edita} onCerrar={() => setEdita(null)} />}</>;
}

function Persona({ usuario: u, onCerrar }: { usuario?: Usuario; onCerrar: () => void }) {
  const confirmar = useConfirmar();
  const avisar = useToast();
  const yo = useYo()!;
  const [f, setF] = useState({ nombre: u?.nombre ?? "", email: u?.email ?? "", password: "", rol: u?.rol ?? ("vendedor" as Rol), estado: u?.estado ?? ("activo" as Usuario["estado"]) });
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const correr = async (accion: () => Promise<unknown>, dice: string) => { setOcupado(true); try { await accion(); avisar(dice); onCerrar(); } catch (x) { setError(mensajeDe(x)); setOcupado(false); } };
  const guardar = (e: FormEvent) => { e.preventDefault(); setError(""); void correr(() => saveUsuario(f, u?.id), u ? "Cambios guardados" : `${f.nombre} ya puede entrar con su correo y contraseña`); };
  return <Dialogo titulo={u ? "Editar persona" : "Agregar persona"} className="anc" onCerrar={onCerrar}><form onSubmit={guardar}><h2>{u ? `Editar a ${u.nombre}` : "Agregar persona"}</h2>
    <label>Nombre<input className="in" required maxLength={60} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label><label>Correo para entrar<input className="in" type="email" required autoComplete="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
    <label>{u ? "Contraseña nueva" : "Contraseña"}<input className="in" type="password" required={!u} minLength={8} autoComplete="new-password" placeholder={u ? "Déjala vacía para no cambiarla" : "Mínimo 8 caracteres"} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
    <fieldset className="modos rol"><legend>Rol</legend><div>{todos.map((r) => <label key={r}><input type="radio" name="nrol" checked={f.rol === r} onChange={() => setF({ ...f, rol: r })} /><span>{roles[r].nombre}<small>{roles[r].resumen}</small></span></label>)}</div></fieldset>
    {u && <label className="chk"><input type="checkbox" checked={f.estado === "activo"} onChange={(e) => setF({ ...f, estado: e.target.checked ? "activo" : "inactivo" })} />Puede entrar al sistema</label>}
    <Err>{error}</Err><div className="pie">{u && u.id !== yo.id ? <button type="button" className="b" disabled={ocupado} onClick={async () => (await confirmar({ titulo: `¿Eliminar el acceso de ${u.nombre}?`, texto: "Ya no podrá entrar al sistema. Sus ventas se conservan.", si: "Sí, eliminar" })) && correr(() => deleteUsuario(u.id), "Persona eliminada")}>Eliminar</button> : <button type="button" className="b" onClick={onCerrar}>Cancelar</button>}<button className="b p" disabled={ocupado}>{u ? "Guardar cambios" : "Agregar al equipo"}</button></div></form></Dialogo>;
}
