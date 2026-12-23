"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { buscarDni, registrarVenta, saveCliente, traerVentas, turnoAbierto, useDb, useSinConexion } from "@/lib/db";
import type { LineaTicket, Producto, Ticket, Unidad } from "@/lib/types";
import { cantidad, documentoValido, gasto, importe, leeN, llano, plural, porUnidad, presentaciones, round2, sumar, textoStock } from "@/lib/venta";
import { enLista, formatTime, mensajeDe, soles } from "@/lib/utils";
import Cantidad from "@/components/Cantidad";
import Escaner, { buscar, hallar } from "@/components/Escaner";
import { Foto } from "@/components/Dibujo";
import type { Cambio } from "@/components/Devolver";
import { useYo } from "@/components/Sesion";
import VentaDialogo from "@/components/VentaDialogo";
import { useGuardado } from "@/components/useGuardado";
import { useTicket } from "@/components/useTicket";
import { Chips, Err, Medios, Precio, SeAnota, useConfirmar, usePagos } from "@/components/ui";

type Linea = Omit<LineaTicket, "por">;
const es = (a: Linea, b?: Linea) => a.id === b?.id && a.unidad === b.unidad;

export default function VentasPage() {
  const db = useDb()!;
  const yo = useYo()!;
  const router = useRouter();
  const turno = turnoAbierto(db);
  const sinRed = useSinConexion();
  const confirmar = useConfirmar();
  const lista = useTicket(yo.nombre, (id) => {
    setDescuento(""); setPide(null);
    traerVentas({ id }, 1).then(({ ventas: [v] }) => setAviso({ texto: v ? `${v.vendedor} ya cobró esta lista: ${v.codigo}, ${soles(v.total)}` : "Esta lista ya se cobró" }), () => setAviso({ texto: "Esta lista ya se cobró en otro equipo" }));
  });
  const { cliente, setCliente, otras } = lista;
  /** La lista cuyo cliente se marcó como extranjero: así la siguiente vuelve a pedir DNI. */
  const [extranjero, setExtranjero] = useState("");
  const [texto, setTexto] = useState("");
  const [cat, setCat] = useState("");
  const [aviso, setAviso] = useState<{ texto: string; codigo?: string } | null>(null);
  const [pide, setPide] = useState<{ producto: Producto; linea?: Linea } | null>(null);
  const [ver, setVer] = useState<{ id: string; imprimir?: boolean } | null>(null);
  const [ultimo, setUltimo] = useState("");
  const [descuento, setDescuento] = useGuardado("ticket-descuento", "");
  const [error, setError] = useState("");
  const [cambio, setCambio] = useGuardado<Cambio | null>("cambio", null);
  const [celular, setCelular] = useState("");
  const [cobrando, setCobrando] = useState(false);

  const activos = db.productos.filter((p) => p.estado === "activo");
  const poner = (t: Linea[]) => { lista.cambiar(t); setError(""); };
  const conPrecio = (t: LineaTicket[]) => t.flatMap((l) => {
    const p = activos.find((x) => x.id === l.id);
    const v = p && presentaciones(p).find((x) => x.unidad === l.unidad);
    return p && v ? [{ ...l, p, v, importe: importe(v.precio, l.q) }] : [];
  });
  const lineas = conPrecio(lista.lineas);
  const subtotal = sumar(lineas.map((l) => l.importe));
  const desc = Math.min(Math.max(round2(leeN(descuento) || 0), 0), subtotal);
  const total = round2(subtotal - desc);
  const pago = usePagos(total, "efectivo", true);
  const nombre = cliente.nombre.trim();
  const carne = extranjero === lista.id || cliente.dni.length > 8, documento = carne ? "Carné de extranjería" : "DNI";
  const docValido = documentoValido(cliente.dni) && carne === cliente.dni.length > 8;
  // Por documento; si nadie lo tiene, por nombre entre los que se registraron sin él.
  const conDni = db.clientes.filter((c) => cliente.dni && c.documento === cliente.dni);
  const conocidos = conDni.length ? conDni : db.clientes.filter((c) => nombre && llano(c.nombre) === llano(nombre) && (!cliente.dni || !c.documento));
  const conocido = conocidos[0];
  const fiado = total > 0 && pago.lista.includes("fiado") ? pago.pagos.find((p) => p.metodo === "fiado")?.monto ?? 0 : 0;

  /** Toda venta lleva nombre y DNI o carné. Lleva el cursor a lo que falta y devuelve el aviso. */
  const faltaCliente = () => {
    const [campo, falta] = !docValido ? [documento, carne ? "Escribe el carné del cliente, de 9 a 12 letras o números" : "Escribe el DNI del cliente, de 8 dígitos"] : !nombre ? ["Nombre del cliente", "Escribe el nombre del cliente"] : ["", ""];
    const caja = campo && document.querySelector<HTMLInputElement>(`#cobro [aria-label="${campo}"]`);
    if (caja) { caja.focus({ preventScroll: true }); caja.scrollIntoView({ block: "center" }); }
    return falta;
  };

  /** Agrega `q` o, con `linea`, la reemplaza. Devuelve el motivo si no alcanza el stock. */
  const agregar = (p: Producto, unidad: Unidad, q: number, linea?: Linea): string => {
    const t: Linea[] = lista.ahora();
    const otra = t.find((l) => l.id === p.id && l.unidad === unidad && !es(l, linea));
    const nueva: Linea = { id: p.id, unidad, q: +(q + (otra?.q ?? 0)).toFixed(3) };
    const resto = t.filter((l) => l !== otra && !es(l, linea));
    const usado = [...resto, nueva].filter((l) => l.id === p.id).reduce((s, l) => s + gasto(presentaciones(p).find((v) => v.unidad === l.unidad)?.eq ?? 0, l.q), 0);
    if (usado > p.stock) return p.stock ? `Solo hay ${textoStock(p, p.stock)} de ${p.nombre}` : `${p.nombre} está agotado`;
    // La línea se queda donde estaba; si es nueva, va arriba para verla (`aplicar`).
    poner([nueva, ...resto]);
    setUltimo(`${p.id}${unidad}${Date.now()}`);
    setAviso(null);
    return "";
  };

  const tocar = (p: Producto): string => {
    setTexto("");
    if (p.stock && p.modo !== "und") { setPide({ producto: p }); return ""; }
    const r = agregar(p, presentaciones(p)[0].unidad, 1);
    if (r) setAviso({ texto: r });
    return r || `${p.nombre} agregado`;
  };
  const leer = (t: string): string | void => {
    // V- es una venta normal y S- una hecha sin internet.
    if (/^[vs]-?\d+$/i.test(t)) {
      const serie = t[0].toUpperCase(), codigo = `${serie}-${t.replace(/\D/g, "").padStart(serie === "V" ? 4 : 6, "0")}`;
      setTexto("");
      const aqui = db.ventas.find((v) => v.codigo === codigo);
      if (aqui) { setVer({ id: aqui.id }); return; }
      traerVentas({ codigo }, 1).then(({ ventas: [v] }) => (v ? setVer({ id: v.id }) : setAviso({ texto: `No hay ninguna venta ${codigo}` })), (e) => setAviso({ texto: mensajeDe(e) }));
      return;
    }
    const p = hallar(activos, t);
    if (p === "varios") { setTexto(t); setAviso({ texto: `Hay varios productos parecidos a «${t}». Toca el correcto abajo` }); return; }
    if (p) return tocar(p) || undefined;
    setAviso({ texto: `${/^\d+$/.test(t) ? "El código" : "El producto"} ${t} no está registrado`, codigo: t });
    return `${t} no está registrado`;
  };

  const buscarNombre = async () => {
    const c = db.clientes.find((x) => x.documento && x.documento === cliente.dni);
    if (c) return setCliente({ dni: cliente.dni, nombre: c.nombre });
    if (carne) return setError("Escribe el nombre del cliente: ese carné no está registrado");
    try { setCliente({ dni: cliente.dni, nombre: await buscarDni(cliente.dni) }); setError(""); } catch (e) { setError(mensajeDe(e)); }
  };

  const cobrar = async () => {
    if (!turno && !sinRed) return router.push("/dashboard/caja");
    if (!lineas.length || cobrando) return;
    const falta = faltaCliente();
    if (falta) return setError(falta);
    if (total > 0 && pago.error) return setError(pago.error);
    const tope = db.tienda.descuentoMaximo;
    if (yo.rol !== "admin" && desc > round2((subtotal * tope) / 100)) return setError(`Tu descuento máximo es ${tope} %, o sea ${soles((subtotal * tope) / 100)}. Pídele a un administrador que lo cobre.`);
    if (fiado && sinRed) return setError("Sin internet no se puede fiar, porque no se ve cuánto debe el cliente. Cobra con otro medio");
    if (fiado && !conocido) return setError("Registra al cliente para fiarle");
    if (fiado && conocidos.length > 1) return setError(`Hay ${conocidos.length} clientes que se llaman ${nombre}. Ponle su documento al correcto en Clientes`);
    setCobrando(true); setError("");
    lista.cobrar(true);
    try {
      await lista.enviar();
      // Al fiar se ve a quién se anota: si estaba registrado sin DNI, queda con el suyo.
      if (fiado && conocido && !conocido.documento) await saveCliente({ nombre: conocido.nombre, documento: cliente.dni, telefono: conocido.telefono, email: conocido.email, direccion: conocido.direccion, notas: conocido.notas }, conocido.id);
      const v = await registrarVenta({ items: lineas.map((l) => ({ productoId: l.id, unidad: l.unidad, cantidad: l.q })), descuento: desc, pagos: total > 0 ? pago.pagos : [], clienteId: conocido && (conocido.documento || fiado) ? conocido.id : null, clienteNombre: nombre, clienteDocumento: cliente.dni }, lista.id);
      lista.terminar(); setDescuento(""); setCambio(null); pago.limpiar();
      setVer({ id: v.id, imprimir: true });
    } catch (e) { setError(mensajeDe(e)); }
    finally { lista.cobrar(false); setCobrando(false); }
  };
  const registrar = async () => {
    const falta = faltaCliente();
    if (falta) return setError(falta);
    if (celular.length < 9) return setError("Escribe su celular de 9 dígitos");
    try { await saveCliente({ nombre, documento: cliente.dni, telefono: celular, email: "", direccion: "", notas: "" }); setCelular(""); setError(""); } catch (e) { setError(mensajeDe(e)); }
  };
  const pasarA = async (t?: Ticket) => {
    // Quien solo entró a ayudar puede salir; quien la armó la deja con su cliente.
    const falta = lineas.length > 0 && lista.creo === yo.nombre ? faltaCliente() : "";
    if (falta) return setError(`${falta} antes de dejar esta lista`);
    if (await lista.pasarA(t)) { setDescuento(""); setAviso(null); setError(""); pago.limpiar(); window.scrollTo({ top: 0 }); } else setAviso({ texto: "Sin internet no se puede cambiar de lista. Cobra esta o espera a que vuelva" });
  };
  const borrar = async () => { if (await confirmar({ titulo: `¿Borrar la lista de ${lista.creo}?`, texto: "Se quitan todos sus productos, también en los otros equipos.", si: "Sí, borrar lista" })) { poner([]); setDescuento(""); } };
  const alCobrar = useRef(cobrar);
  alCobrar.current = cobrar;
  useEffect(() => {
    const f9 = (e: KeyboardEvent) => { if (e.key === "F9") { e.preventDefault(); if (!document.querySelector("dialog[open]")) void alCobrar.current(); } };
    document.addEventListener("keydown", f9);
    return () => document.removeEventListener("keydown", f9);
  }, []);

  const teclas = texto.trim() ? buscar(activos, texto) : activos.filter((p) => (cat ? p.categoriaId === cat : !p.codigo));
  return <>
    <div className="enc"><h1>Vender</h1><span className="m">{turno ? `Cajero: ${turno.abrio}. Caja abierta desde las ${formatTime(turno.abierto)}` : sinRed ? "Caja cerrada. Al abrirla, cuenta también lo que vendas ahora" : "La caja está cerrada"}</span></div>
    <div className="caja"><div>
      <Escaner placeholder="Escanea o escribe el producto" texto={texto} onTexto={setTexto} onLeer={leer} />
      {aviso && <div className="aviso" role="alert"><span>{aviso.texto}</span>{aviso.codigo && yo.rol !== "vendedor" && <Link className="b" href={`/dashboard/productos?nuevo=${encodeURIComponent(aviso.codigo)}`}>Registrar producto</Link>}</div>}
      {otras.length > 0 && <section className="sel" aria-label="Listas por cobrar"><h2>Listas por cobrar</h2><div className="pts anc">{otras.map((t) => { const ls = conPrecio(t.lineas); return <button key={t.id} type="button" className="t hi" disabled={cobrando} onClick={() => void pasarA(t)}>
        <span className="fila entre"><b>{t.clienteNombre || "Cliente sin nombre"}</b><b>{soles(sumar(ls.map((l) => l.importe)))}</b></span><span className="m bl">Armó {t.creo}, {plural(ls.length, "producto")}</span></button>; })}</div></section>}
      {lineas.length > 0 && <div className="enc sub armo"><span>Lista de <b>{lista.creo}</b></span><span className="fila"><button type="button" className="b" disabled={cobrando} onClick={borrar}>Borrar</button><button type="button" className="b" disabled={cobrando} onClick={() => void pasarA()}>Dejar por cobrar</button></span></div>}
      <div className="lns">{lineas.map((l) => <div key={l.id + l.unidad} className="ln">
        <Foto imagen={l.p.imagen} />
        <div className="no"><b>{l.p.nombre}</b><span className="s m">{soles(l.v.precio)} {porUnidad(l.unidad) || "c/u"}</span>{l.por.length > 0 && <span className="s m bl">Escaneó {enLista(l.por)}</span>}</div>
        {l.unidad === "kg" ? <span className="peso ct"><button type="button" className="b" aria-label={`Cambiar peso de ${l.p.nombre}`} onClick={() => setPide({ producto: l.p, linea: l })}>{cantidad("kg", l.q)}</button><button type="button" className="b x" aria-label={`Quitar ${l.p.nombre}`} onClick={() => poner(lista.ahora().filter((x) => !es(x, l)))}>×</button></span>
          : <span className="ct"><span className="cant"><button type="button" aria-label={`Quitar uno de ${l.p.nombre}`} onClick={() => poner(lista.ahora().flatMap((x) => (es(x, l) ? (x.q > 1 ? [{ ...x, q: x.q - 1 }] : []) : [x])))}>−</button>
            <button type="button" className="n" aria-label={`Cambiar cantidad de ${l.p.nombre}, ${l.q}`} onClick={() => setPide({ producto: l.p, linea: l })}>{l.q}</button>
            <button type="button" aria-label={`Agregar uno de ${l.p.nombre}`} onClick={() => { const r = agregar(l.p, l.unidad, 1); if (r) setAviso({ texto: r }); }}>+</button></span></span>}
        <span className="im">{soles(l.importe)}</span>
        {ultimo.startsWith(l.id + l.unidad) && <i key={ultimo} className="marca-nueva" aria-hidden="true" />}
      </div>)}
        {!lineas.length && <div className="vacio"><b>Escanea el primer producto</b><p className="m">Si no tiene código, tócalo en la lista de abajo</p></div>}</div>
      <section className="sel"><h2>{texto.trim() ? `Parecidos a «${texto.trim()}»` : "Elegir sin escanear"}</h2>
        {!texto.trim() && <Chips label="Categoría" valor={cat} onChange={setCat} opciones={[["", "Sin código"], ...db.categorias.map((c): [string, string] => [c.id, c.nombre])]} />}
        <div className="teclas">{teclas.slice(0, 60).map((p) => <button key={p.id} type="button" disabled={!p.stock} onClick={() => tocar(p)}><Foto imagen={p.imagen} /><b>{p.nombre}</b><span className="s m">{p.stock ? presentaciones(p).map((v) => <span key={v.unidad} className="bl">{soles(v.precio)} {porUnidad(v.unidad)}</span>) : "Agotado"}</span></button>)}</div>
        {!teclas.length && <p className="m">{texto.trim() ? "Ningún producto se llama así" : cat ? "Todavía no hay productos en esta categoría" : "Los productos sin código de barras aparecen aquí"}</p>}
      </section>
      {lineas.length > 0 && <div className="cobrarya"><span><span className="m">Total</span><Precio v={pago.aPagar} /></span><button type="button" className="b p" onClick={() => document.getElementById("cobro")?.scrollIntoView({ behavior: "smooth" })}>Ir a cobrar</button></div>}
    </div>
      <form className="cobro" id="cobro" aria-label="Cobro" noValidate onSubmit={(e) => { e.preventDefault(); void cobrar(); }}>
        <fieldset><legend>Cliente</legend>
          <Chips label="Documento del cliente" valor={carne ? "carne" : "dni"} onChange={(v) => { setExtranjero(v === "carne" ? lista.id : ""); setCliente({ ...cliente, dni: "" }); setError(""); }} opciones={[["dni", "DNI"], ["carne", "Carné de extranjería"]]} />
          <div className="fila"><input className="in" inputMode={carne ? "text" : "numeric"} maxLength={carne ? 12 : 8} required autoComplete="off" aria-label={documento} placeholder={documento} value={cliente.dni} onChange={(e) => { setCliente({ ...cliente, dni: e.target.value.toUpperCase().replace(carne ? /[^A-Z0-9]/g : /\D/g, "") }); setError(""); }} /><button className="b" type="button" disabled={!docValido} onClick={buscarNombre}>Buscar{!carne && " DNI"}</button></div>
          <input className="in" list="clientes" required aria-label="Nombre del cliente" placeholder="Nombre del cliente" maxLength={120} value={cliente.nombre} onChange={(e) => { setCliente({ ...cliente, nombre: e.target.value }); setError(""); }} />
          {lineas.length > 0 && error.startsWith("Escribe el ") && <Err>{error}</Err>}
          <datalist id="clientes">{db.clientes.map((c) => <option key={c.id} value={c.nombre}>{c.telefono}</option>)}</datalist></fieldset>
        <Medios de={pago} fiar />
        {pago.lista.includes("fiado") && (conocido ? <SeAnota a={conocido} fiado={fiado} />
          : nombre ? <div className="t li fia pila"><p>{nombre} no está registrado. Para fiarle hace falta su celular.</p><div className="fila"><input className="in" type="tel" inputMode="tel" maxLength={9} aria-label="Celular del cliente" placeholder="Celular" value={celular} onChange={(e) => { setCelular(e.target.value.replace(/\D/g, "")); setError(""); }} /><button type="button" className="b" onClick={registrar}>Registrar</button></div></div> : <p className="t li fia">Escribe arriba el nombre del cliente al que le fías.</p>)}
        {cambio && <div className="aviso exito cambio"><span>Cambio de {cambio.codigo}: tiene <b>{soles(cambio.monto)}</b> a favor. {lineas.length > 0 && (pago.aPagar >= cambio.monto ? <>El cliente solo pone <b>{soles(pago.aPagar - cambio.monto)}</b></> : <>Entrégale <b>{soles(cambio.monto - pago.aPagar)}</b></>)}{!lineas.length && "Agrega lo que se lleva"}</span><button type="button" className="b" onClick={() => setCambio(null)}>Quitar</button></div>}
        <label className="lin"><span>Descuento</span><input className="in" inputMode="decimal" placeholder="0.00" value={descuento} onChange={(e) => setDescuento(e.target.value)} /></label>
        <div className="total"><span className="m">{plural(lineas.length, "producto")}{desc > 0 && <span className="bl">Antes {soles(subtotal)}</span>}{pago.redondeo > 0 && <span className="bl">Redondeo − {soles(pago.redondeo)}</span>}</span><Precio v={pago.aPagar} /></div>
        <Err>{error.startsWith("Escribe el ") ? "" : error}</Err>
        <button className="b p" disabled={cobrando || ((Boolean(turno) || sinRed) && !lineas.length)}>{!turno && !sinRed ? "Abrir caja para vender" : cobrando ? "Cobrando…" : <><Printer className="ic" aria-hidden="true" />Cobrar e imprimir <kbd>F9</kbd></>}</button>
      </form></div>
    {pide && <Cantidad producto={pide.producto} unidad={pide.linea?.unidad} inicial={pide.linea?.q} boton={pide.linea ? "Guardar cambio" : "Agregar al ticket"} onListo={(u, q) => agregar(pide.producto, u, q, pide.linea)} onCerrar={() => setPide(null)} />}
    {ver && <VentaDialogo id={ver.id} imprimirYa={ver.imprimir} onCambio={setCambio} onCerrar={() => setVer(null)} />}
  </>;
}
