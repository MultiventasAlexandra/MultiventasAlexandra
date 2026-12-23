"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ExternalLink, LogOut, Menu } from "lucide-react";
import { listaDeCompras, logout, useDb } from "@/lib/db";
import { avisarFuera, sonar } from "@/lib/aviso";
import { Logo, Marca } from "@/components/Dibujo";
import { useYo } from "@/components/Sesion";
import { grupos, puedeVer, roles, secciones } from "@/components/nav";
import { Cargando, Dialogo, useToast } from "@/components/ui";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const db = useDb();
  const yo = useYo();
  const ruta = usePathname();
  const router = useRouter();
  const avisar = useToast();
  const vistos = useRef<Set<string> | null>(null);
  const activo = useRef<HTMLAnchorElement>(null);
  const [mas, setMas] = useState(false);

  useEffect(() => { if (db && !yo) router.replace("/login"); }, [db, yo, router]);
  useEffect(() => { activo.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [ruta, yo?.id]);
  // Avisa cuando entra un pedido nuevo, esté en la pantalla que esté.
  useEffect(() => {
    if (!db || !yo) return;
    const antes = vistos.current;
    const nuevos = antes ? db.pedidos.filter((p) => p.estado === "pendiente" && !antes.has(p.id)) : [];
    vistos.current = new Set(db.pedidos.map((p) => p.id));
    if (nuevos.length) { const texto = nuevos.length === 1 ? `Pedido nuevo ${nuevos[0].codigo} de ${nuevos[0].clienteNombre}` : `${nuevos.length} pedidos nuevos`; avisar(texto); void sonar(); void avisarFuera(texto).catch(console.error); navigator.vibrate?.([80, 60, 80]); }
  }, [db, yo, avisar]);

  if (!db || !yo) return <Cargando />;
  const cuentas: Record<string, number> = {
    "/dashboard/pedidos": db.pedidos.filter((p) => p.estado === "pendiente").length,
    "/dashboard/compras": yo.rol === "vendedor" ? 0 : listaDeCompras(db).filter((l) => !l.comprado).length,
    "/dashboard/mercaderia": db.compras.filter((c) => !c.recibida).length + db.faltantes.length,
    "/dashboard/reclamos": db.reclamos.filter((r) => !r.respondido).length,
  };
  const mias = secciones.filter((s) => s.roles.includes(yo.rol));
  const esta = (href: string) => (href === "/dashboard" ? ruta === href : ruta.startsWith(href));
  // En el teléfono quedan fijas las cuatro primeras (sin Inicio); el resto va en Más.
  const fijas = mias.filter((s) => s.href !== "/dashboard").slice(0, 4), resto = mias.filter((s) => !fijas.includes(s));
  const enMas = resto.reduce((n, s) => n + (cuentas[s.href] ?? 0), 0);
  const enlace = (s: (typeof secciones)[number], extra = "") => { const on = esta(s.href); return <Link key={s.href} ref={on && !mas ? activo : undefined} href={s.href} className={`${on ? "on" : ""} ${extra}`} aria-current={on ? "page" : undefined} onClick={() => setMas(false)}><s.icono className="ic" aria-hidden="true" />{s.nombre}{cuentas[s.href] > 0 && <i>{cuentas[s.href]}</i>}</Link>; };
  const otros = (extra = "") => <><Link href="/" target="_blank" className={extra}><ExternalLink className="ic" aria-hidden="true" />Ver tienda</Link>
    <button type="button" className={extra} onClick={async () => { await logout(); router.replace("/login"); }}><LogOut className="ic" aria-hidden="true" />Salir</button></>;
  return <div className="app">
    <nav className="rail" aria-label="Secciones">
      <Link href="/dashboard" className="mk" aria-label="Inicio"><Logo alto={42} /><Marca ancho={44} /></Link>
      <div className="grs">{grupos.map((g, i) => { const suyas = mias.filter((s) => s.grupo === i); return suyas.length > 0 && <div key={g} className="gr" role="group" aria-label={g || "Atención"}>{g && <p aria-hidden="true">{g}</p>}{suyas.map((s) => enlace(s, resto.includes(s) ? "x" : ""))}</div>; })}</div>
      <div className="rpie"><div className="quien"><b>{yo.nombre}</b><span>{roles[yo.rol].nombre}</span></div>{otros("x")}</div>
      <button type="button" className={`vermas ${resto.some((s) => esta(s.href)) ? "on" : ""}`} aria-haspopup="dialog" onClick={() => setMas(true)}><Menu className="ic" aria-hidden="true" />Más{enMas > 0 && <i>{enMas}</i>}</button>
    </nav>
    {mas && <Dialogo titulo="Más secciones" className="hoja" onCerrar={() => setMas(false)}><div className="entre fila"><h2>Más</h2><button type="button" className="b" onClick={() => setMas(false)}>Cerrar</button></div><nav aria-label="Más secciones">{resto.map((s) => enlace(s))}{otros()}</nav></Dialogo>}
    <main className="cuerpo">{puedeVer(yo.rol, ruta) ? children : <div className="t vacio"><b>Tu rol no incluye esta sección</b><p className="m">Pide acceso a un administrador</p></div>}</main>
  </div>;
}
