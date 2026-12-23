"use client";

import { useEffect, useRef, useState } from "react";
import { Dialogo } from "./ui";

/** Lee códigos con la cámara. Si `onCodigo` devuelve un texto, sigue abierta y lo muestra; si no, se cierra. */
export default function Camara({ onCodigo, onCerrar }: { onCodigo: (codigo: string) => string | void; onCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [texto, setTexto] = useState("Apunta al código de barras");
  const [error, setError] = useState("");
  const leer = useRef(onCodigo);
  leer.current = onCodigo;
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  useEffect(() => {
    let vivo = true;
    let parar = () => {};
    let anterior = { codigo: "", hora: 0 };
    void (async () => {
      try {
        // Se carga solo al abrir la cámara: pesa más que el resto de la pantalla.
        const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
        if (!vivo) return;
        const control = await new BrowserMultiFormatOneDReader(undefined, { delayBetweenScanAttempts: 120 }).decodeFromConstraints(
          { video: { facingMode: "environment", width: { ideal: 1280 } } }, video.current!, (r) => {
            const codigo = r?.getText();
            // El mismo código sigue frente a la cámara: se ignora un momento para no sumarlo dos veces.
            if (!vivo || !codigo || (codigo === anterior.codigo && Date.now() - anterior.hora < 2000)) return;
            anterior = { codigo, hora: Date.now() };
            navigator.vibrate?.(60);
            const sigue = leer.current(codigo);
            if (sigue) setTexto(sigue); else cerrar.current();
          });
        parar = () => control.stop();
        if (!vivo) parar();
      } catch (e) {
        if (vivo) setError((e as Error)?.name === "NotAllowedError" ? "Permite el uso de la cámara en el navegador para escanear" : "No se pudo abrir la cámara de este equipo");
      }
    })();
    return () => { vivo = false; parar(); };
  }, []);

  return <Dialogo titulo="Escanear con la cámara" onCerrar={onCerrar} className="anc camara">
    <div className="visor"><video ref={video} muted playsInline /></div>
    <p role="status"><b>{error || texto}</b></p>
    <button type="button" className="b" onClick={onCerrar}>Cerrar cámara</button>
  </Dialogo>;
}
