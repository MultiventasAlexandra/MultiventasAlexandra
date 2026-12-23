"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { login, useDb } from "@/lib/db";
import { nombreTienda, portadaInicial } from "@/lib/brand";
import { mensajeDe } from "@/lib/utils";
import Instalar from "@/components/Instalar";
import { useYo } from "@/components/Sesion";
import { Logo } from "@/components/Dibujo";
import { Err } from "@/components/ui";
import { letrero } from "../letrero";

export default function LoginPage() {
  const yo = useYo();
  const router = useRouter();
  const [error, setError] = useState("");
  const db = useDb();
  const [ver, setVer] = useState(false);
  const [entrando, setEntrando] = useState(false);
  useEffect(() => { if (yo) router.replace("/dashboard"); }, [yo, router]);

  const entrar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(""); setEntrando(true);
    try { await login(String(f.get("email")), String(f.get("clave"))); } catch (x) { setError(mensajeDe(x)); setEntrando(false); }
  };
  return <main className={`entra ${letrero.variable}`}><link rel="manifest" href="/panel.webmanifest" />
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <div className="efoto">{db && <img src={db.tienda.portada || portadaInicial} alt="" />}</div>
    <form className="pila" onSubmit={entrar}>
      <Logo alto={58} />
      <div><h1>Entra al sistema</h1><p className="m">Con el correo y la contraseña que te dio tu administrador.</p></div>
      <label>Correo<input className="in" name="email" type="email" required autoComplete="username" /></label>
      <label>Contraseña<span className="clave"><input className="in" name="clave" type={ver ? "text" : "password"} required autoComplete="current-password" /><button type="button" aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setVer(!ver)}>{ver ? <EyeOff className="ic" aria-hidden="true" /> : <Eye className="ic" aria-hidden="true" />}</button></span></label>
      <Err>{error}</Err>
      <button className="b p" disabled={entrando}>{entrando ? "Espera…" : "Entrar"}</button>
      <Instalar className="b" />
      <Link href="/" className="volver"><ArrowLeft className="ic" aria-hidden="true" />Volver a la tienda</Link>
      <p className="s m">© 2026 {nombreTienda}. Hecho por Panda</p>
    </form></main>;
}
