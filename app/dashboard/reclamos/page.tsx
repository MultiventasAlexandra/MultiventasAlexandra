"use client";

import { FormEvent, useState } from "react";
import { responderReclamo, useDb } from "@/lib/db";
import { nombreTienda } from "@/lib/brand";
import type { Reclamo } from "@/lib/types";
import { cuando, mensajeDe } from "@/lib/utils";
import HojaReclamo from "@/components/HojaReclamo";
import { Err, useToast, Vacio } from "@/components/ui";

export default function ReclamosPanel() {
  const db = useDb()!;
  const [ver, setVer] = useState("");
  const r = db.reclamos.find((x) => x.id === ver);
  if (r) return <Hoja r={r} onVolver={() => setVer("")} />;
  return <><div className="enc"><h1>Reclamos</h1><span className="m">Se responden en un máximo de 15 días hábiles y se guardan al menos 2 años</span></div>
    <div className="pts anc">{db.reclamos.map((x) => <button key={x.id} type="button" className={`t hi ${x.respondido ? "" : "am"}`} onClick={() => setVer(x.id)}><span className="fila entre"><b>{x.codigo}</b><span className="es2">{x.respondido ? "Respondido" : "Por responder"}</span></span><b>{x.nombre}</b><span className="s">{x.tipo === "reclamo" ? "Reclamo" : "Queja"}, {cuando(x.fecha).toLowerCase()}</span></button>)}
      {!db.reclamos.length && <Vacio titulo="No hay reclamos" texto="Llegan desde el Libro de Reclamaciones, al pie de la tienda en línea" />}</div></>;
}

function Hoja({ r, onVolver }: { r: Reclamo; onVolver: () => void }) {
  const db = useDb()!;
  const avisar = useToast();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const responder = async (e: FormEvent) => {
    e.preventDefault();
    try { await responderReclamo(r.id, texto); avisar("Respuesta guardada. Ahora envíala por correo"); } catch (x) { setError(mensajeDe(x)); }
  };
  const correo = `mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(`Respuesta a tu ${r.tipo} ${r.codigo}`)}&body=${encodeURIComponent(`Hola, ${r.nombre}:\n\n${r.respuesta}\n\n${db.tienda.nombre || nombreTienda}`)}`;
  return <><div className="enc noimp"><h1>Reclamo {r.codigo}</h1><span className="fila"><button type="button" className="b" onClick={onVolver}>Volver</button><button type="button" className="b" onClick={() => print()}>Imprimir</button></span></div>
    <div className="bento"><div className="c8"><HojaReclamo r={r} tienda={db.tienda} /></div><div className="t c4 pila noimp fija">{r.respondido ? <><h2>Ya respondiste</h2><p>Abre tu correo con la respuesta escrita y envíala a {r.email}.</p><a className="b p" href={correo}>Enviar por correo</a></>
      : <form className="pila" noValidate onSubmit={responder}><h2>Responder</h2><label>Tu respuesta<textarea className="in" rows={8} maxLength={2000} value={texto} onChange={(e) => { setTexto(e.target.value); setError(""); }} /></label><p className="s m">Queda guardada en la hoja y ya no se puede cambiar.</p><Err>{error}</Err><button className="b p">Guardar respuesta</button></form>}</div></div></>;
}
