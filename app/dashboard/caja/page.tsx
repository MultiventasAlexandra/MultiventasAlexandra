"use client";

import { FormEvent, useState } from "react";
import { abrirCaja, cerrarCaja, efectivoEn, movimientosDe, registrarEgreso, sinEfectivo, turnoAbierto, useDb } from "@/lib/db";
import type { Metodo, MovimientoCaja, Turno } from "@/lib/types";
import { leeN, round2, sumar } from "@/lib/venta";
import { cuando, formatTime, mensajeDe, soles } from "@/lib/utils";
import { useYo } from "@/components/Sesion";
import VentaDialogo from "@/components/VentaDialogo";
import { Dialogo, Err, Medios, medios, Precio, textoPagos, usePagos, useToast } from "@/components/ui";

// Lo anulado y lo devuelto restan de lo vendido, en el mismo medio. Lo fiado cuenta como vendido aunque no entre dinero.
const esVenta = (m: MovimientoCaja) => ["venta", "anulacion", "reembolso"].includes(m.tipo);
const signo = (m: MovimientoCaja) => (m.monto < 0 || m.tipo === "anulacion" || m.tipo === "reembolso" ? -1 : 1);
const valor = (m: MovimientoCaja) => signo(m) * sumar(m.pagos.map((p) => p.monto));

export default function CajaPage() {
  const db = useDb()!;
  const yo = useYo()!;
  const turno = turnoAbierto(db);
  const [abierto, setAbierto] = useState<"egreso" | "cierre" | null>(null);
  const [venta, setVenta] = useState<string | null>(null);
  const cerrados = db.turnos.filter((t) => t.cerrado).slice(0, 6);

  if (!turno) return <><div className="enc"><h1>Caja del día</h1></div><div className="bento" id="turno"><Abrir />{cerrados[0] && <Cierre t={cerrados[0]} titulo="Último cierre" clase="c5" />}</div>
    {cerrados.length > 1 && <><h2 className="sub">Cierres anteriores</h2><div className="bento">{cerrados.slice(1).map((t) => <Cierre key={t.id} t={t} titulo={cuando(t.cerrado!)} clase="c4" />)}</div></>}</>;

  const movs = movimientosDe(db, turno.id);
  const de = (tipo: string) => movs.filter((m) => m.tipo === tipo);
  const ventas = movs.filter(esVenta);
  const vendido = sumar(ventas.map(valor));
  const porMedio = (Object.keys(medios) as Metodo[]).map((k) => ({ k, n: sumar(ventas.flatMap((m) => m.pagos.filter((p) => p.metodo === k).map((p) => p.monto * signo(m)))) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const devueltos = sumar(de("devolucion").map((m) => m.efectivo));
  const cobros = sumar(de("cobro").map((m) => m.efectivo));
  const egresos = -sumar(de("egreso").map((m) => m.monto));

  return <><div className="enc"><h1>Caja del día</h1></div><div className="bento" id="turno">
    <div className="t mo c5 r2 cajon">{yo.rol === "vendedor" ? <div><p>Caja abierta</p><b className="gde">Atiende {yo.nombre.split(" ")[0]}</b><p>Al terminar, cuenta el efectivo y ciérrala</p></div> : <div><p>Debe haber en el cajón</p><Precio v={efectivoEn(db, turno)} /></div>}
      <div className="sum"><div><span>Abrió {turno.abrio}, {cuando(turno.abierto).toLowerCase()}</span><span>{soles(turno.inicial)}</span></div>{yo.rol !== "vendedor" && <><div><span>Ventas en efectivo</span><span>+ {soles(sumar(ventas.map((m) => m.efectivo)))}</span></div><div><span>Egresos en efectivo</span><span>− {soles(-sumar(de("egreso").map((m) => m.efectivo)))}</span></div>{cobros > 0 && <div><span>Pagos de fiado</span><span>+ {soles(cobros)}</span></div>}{devueltos > 0 && <div><span>Devoluciones de proveedores</span><span>+ {soles(devueltos)}</span></div>}</>}</div>
      <button type="button" className="b" onClick={() => setAbierto("cierre")}>Cerrar caja</button></div>
    <div className="t c4"><p className="m">Vendido en este turno</p><Precio v={vendido} /><div className="met">{yo.rol !== "vendedor" && porMedio.map(({ k, n }) => <div key={k}><span>{medios[k]}</span><span>{soles(n)}</span><i style={{ "--w": `${(n / vendido) * 100}%` } as React.CSSProperties} /></div>)}{!porMedio.length && <p className="m">Todavía no hay ventas</p>}</div></div>
    <div className="t am c3"><div><p>Egresos</p><Precio v={egresos} /></div>{yo.rol !== "vendedor" && <button type="button" className="b" onClick={() => setAbierto("egreso")}>Registrar egreso</button>}</div>
    <div className="t c7 mvs"><h2>Movimientos</h2>{movs.map((m) => <div key={m.id} className="mv"><time>{formatTime(m.fecha)}</time><div>{m.ventaId ? <button type="button" className="lk" onClick={() => setVenta(m.ventaId)}>{m.concepto}</button> : <b>{m.concepto}</b>}<span className="s m">{textoPagos(m.pagos)}, {m.usuario}</span></div><span className={`im ${signo(m) < 0 ? "sal" : ""}`}>{signo(m) < 0 ? "− " : ""}{soles(Math.abs(valor(m)))}</span></div>)}
      {!movs.length && <p className="m" style={{ marginTop: 12 }}>Aquí aparecen las ventas y los egresos del turno</p>}</div>
  </div>
    {abierto === "egreso" && <Egreso onCerrar={() => setAbierto(null)} />}
    {abierto === "cierre" && <Contar turno={turno} onCerrar={() => setAbierto(null)} />}
    {venta && <VentaDialogo id={venta} onCerrar={() => setVenta(null)} />}
  </>;
}

function Abrir() {
  const [error, setError] = useState("");
  const [texto, setTexto] = useState("");
  const abrir = async (e: FormEvent) => {
    e.preventDefault();
    const n = leeN(texto);
    if (!(n >= 0)) return setError("Escribe el efectivo con el que empiezas, aunque sea 0");
    try { await abrirCaja(round2(n)); } catch (x) { setError(mensajeDe(x)); }
  };
  return <form className="t mo c7 abre" noValidate onSubmit={abrir}><h2>¿Con cuánto efectivo abres la caja?</h2><input className="in" aria-label="Efectivo inicial" inputMode="decimal" placeholder="0.00" autoFocus value={texto} onChange={(e) => { setTexto(e.target.value); setError(""); }} /><Err>{error}</Err><button className="b">Abrir caja</button></form>;
}

function Cierre({ t, titulo, clase }: { t: Turno; titulo: string; clase: string }) {
  const db = useDb()!;
  const movs = movimientosDe(db, t.id);
  const dif = round2(t.contado! - t.esperado!);
  return <div className={`t pila ${clase}`}><h2>{titulo}</h2><Precio v={t.contado!} /><p>{dif ? `${dif < 0 ? "Faltaron" : "Sobraron"} ${soles(Math.abs(dif))}. Debía haber ${soles(t.esperado!)}${t.motivo ? `. ${t.motivo}` : ""}` : "El efectivo cuadró exacto"}</p>
    <p className="m">Vendido en el turno: {soles(sumar(movs.filter(esVenta).map(valor)))}<br />Egresos: {soles(-sumar(movs.filter((m) => m.tipo === "egreso").map((m) => m.monto)))}<br />Abrió {t.abrio} y cerró {t.cerro}, {cuando(t.cerrado!).toLowerCase()}</p></div>;
}

function Egreso({ onCerrar }: { onCerrar: () => void }) {
  const db = useDb()!;
  const avisar = useToast();
  const [concepto, setConcepto] = useState("");
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const monto = round2(leeN(texto) || 0);
  const pago = usePagos(monto, "efectivo");
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const r = !concepto.trim() ? "Escribe en qué se gastó" : !(monto > 0) ? "Escribe el monto" : pago.error || sinEfectivo(db, pago.pagos);
    if (r) return setError(r);
    setGuardando(true);
    try { await registrarEgreso(concepto, monto, pago.pagos); avisar("Egreso registrado"); onCerrar(); } catch (x) { setError(mensajeDe(x)); setGuardando(false); }
  };
  return <Dialogo titulo="Registrar egreso" onCerrar={onCerrar}><form noValidate onSubmit={guardar} onChange={() => setError("")}><h2>Registrar egreso</h2>
    <label>¿En qué se gastó?<input className="in" data-foco maxLength={120} value={concepto} onChange={(e) => setConcepto(e.target.value)} /></label>
    <label>Monto<input className="in" inputMode="decimal" placeholder="0.00" value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
    <Medios de={pago} /><Err>{error}</Err>
    <div className="pie"><button type="button" className="b" onClick={onCerrar}>Cancelar</button><button className="b p" disabled={guardando}>Registrar egreso</button></div></form></Dialogo>;
}

const billetes = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];
function Contar({ turno, onCerrar }: { turno: Turno; onCerrar: () => void }) {
  const db = useDb()!;
  const [cuenta, setCuenta] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [cerrando, setCerrando] = useState(false);
  const [visto, setVisto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const contado = sumar(billetes.map((b) => b * (Number(cuenta[b]) || 0)));
  const debe = efectivoEn(db, turno);
  const dif = round2(contado - debe);
  const cerrar = async (e: FormEvent) => {
    e.preventDefault(); setError("");
    // Primero se cuenta y recién después se ve cuánto debía haber.
    if (!visto) return Object.values(cuenta).some(Boolean) ? setVisto(true) : setError("Escribe cuántos billetes y monedas hay. Si no hay nada, pon 0");
    if (dif && !motivo.trim()) return setError("Escribe qué pasó para cerrar la caja");
    setCerrando(true);
    try { await cerrarCaja(turno.id, contado, motivo); onCerrar(); } catch (x) { setError(mensajeDe(x)); setCerrando(false); }
  };
  return <Dialogo titulo="Cuenta el efectivo" onCerrar={onCerrar} className="anc"><form onSubmit={cerrar}><h2>Cuenta el efectivo</h2>
    {!visto && <div className="den">{billetes.map((b) => <label key={b}>{b < 1 ? `${b * 100} cts` : `S/ ${b}`}<input className="in" inputMode="numeric" maxLength={5} aria-label={`Cantidad de ${b < 1 ? `${b * 100} céntimos` : `S/ ${b}`}`} value={cuenta[b] ?? ""} onChange={(e) => setCuenta({ ...cuenta, [b]: e.target.value.replace(/\D/g, "") })} /></label>)}</div>}
    {!visto ? <div className="res"><span className="m">Contaste</span><Precio v={contado} /></div> : <><div className="dif" role="status"><div>Contaste<Precio v={contado} /></div><div>Debe haber<Precio v={debe} /></div><div className={dif ? "malo" : "bien"}>{dif ? (dif < 0 ? "Falta" : "Sobra") : "Cuadra"}<Precio v={Math.abs(dif)} /></div></div>
      {dif !== 0 && <label>¿Qué pasó?<input className="in" maxLength={200} placeholder="Por ejemplo: di mal un vuelto" value={motivo} onChange={(e) => { setMotivo(e.target.value); setError(""); }} /></label>}</>}
    <Err>{error}</Err>
    <div className="pie">{visto ? <button type="button" className="b" onClick={() => { setVisto(false); setError(""); }}>Contar de nuevo</button> : <button type="button" className="b" onClick={onCerrar}>Seguir vendiendo</button>}<button className="b p" disabled={cerrando}>{visto ? "Cerrar caja" : "Ver si cuadra"}</button></div></form></Dialogo>;
}
