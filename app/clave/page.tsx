"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cambiarClave, useDb } from "@/lib/db";
import { mensajeDe } from "@/lib/utils";
import { Logo } from "@/components/Dibujo";
import { Cargando, Err, useToast } from "@/components/ui";

/** Aquí llega el enlace del correo, que ya trae la sesión abierta. */
export default function ClavePage() {
  const db = useDb();
  const router = useRouter();
  const avisar = useToast();
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  if (!db) return <Cargando />;
  const guardar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), clave = String(f.get("clave"));
    if (clave.length < 8) return setError("Usa al menos 8 caracteres");
    if (clave !== f.get("otra")) return setError("Las dos contraseñas no son iguales");
    setGuardando(true);
    try { await cambiarClave(clave); avisar("Contraseña cambiada"); router.replace("/dashboard"); } catch (x) { setError(mensajeDe(x)); setGuardando(false); }
  };
  return <main className="centro">{db.usuarioId ? <form className="t pila" noValidate onSubmit={guardar} onChange={() => setError("")}>
    <Logo alto={60} />
    <h1>Crea tu contraseña nueva</h1>
    <label>Contraseña nueva<input className="in" name="clave" type="password" autoComplete="new-password" /></label>
    <label>Escríbela otra vez<input className="in" name="otra" type="password" autoComplete="new-password" /></label>
    <Err>{error}</Err>
    <button className="b p" disabled={guardando}>Guardar contraseña</button>
  </form> : <div className="t pila"><Logo alto={60} /><h1>El enlace venció</h1><p>Vuelve a la entrada, escribe tu correo y toca «Olvidé mi contraseña» para recibir otro.</p><Link href="/login" className="b p">Ir a la entrada</Link></div>}</main>;
}
