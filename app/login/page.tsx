"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { login, pedirClave } from "@/lib/db";
import { mensajeDe } from "@/lib/utils";
import { useYo } from "@/components/Sesion";
import { Logo } from "@/components/Dibujo";
import { Err, useToast } from "@/components/ui";

export default function LoginPage() {
  const yo = useYo();
  const router = useRouter();
  const [error, setError] = useState("");
  const avisar = useToast();
  const [entrando, setEntrando] = useState(false);
  useEffect(() => { if (yo) router.replace("/dashboard"); }, [yo, router]);

  const entrar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(""); setEntrando(true);
    try { await login(String(f.get("email")), String(f.get("clave"))); } catch (x) { setError(mensajeDe(x)); setEntrando(false); }
  };
  const olvide = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const email = String(new FormData(e.currentTarget.form!).get("email")).trim();
    if (!email.includes("@")) return setError("Escribe tu correo arriba y vuelve a tocar «Olvidé mi contraseña»");
    setError(""); setEntrando(true);
    try { await pedirClave(email); avisar("Si ese correo es del equipo, en un momento llega un enlace para crear otra contraseña"); } catch (x) { setError(mensajeDe(x)); } finally { setEntrando(false); }
  };
  return <main className="centro"><form className="t pila" onSubmit={entrar}>
    <Logo alto={60} />
    <h1>Entra al sistema</h1>
    <label>Correo<input className="in" name="email" type="email" required autoComplete="username" /></label>
    <label>Contraseña<input className="in" name="clave" type="password" required autoComplete="current-password" /></label>
    <Err>{error}</Err>
    <button className="b p" disabled={entrando}>{entrando ? "Espera…" : "Entrar"}</button>
    <button type="button" className="lk s" disabled={entrando} onClick={olvide}>Olvidé mi contraseña</button>
    <Link href="/" className="s">Ver la tienda</Link>
  </form></main>;
}
