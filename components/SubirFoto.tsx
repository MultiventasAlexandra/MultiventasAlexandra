"use client";

import { useState } from "react";
import { ImagePlus } from "lucide-react";
import { subirImagen } from "@/lib/db";
import { mensajeDe } from "@/lib/utils";

/** Botones para subir o quitar una foto. La foto queda guardada cuando la persona guarda el formulario. */
export default function SubirFoto({ imagen, onCambio, onError, onOcupado, lado = 1000 }: { imagen: string | null; onCambio: (url: string | null) => void; onError: (texto: string) => void; onOcupado?: (si: boolean) => void; lado?: number }) {
  const [ocupado, setOcupado] = useState(false);
  const marcar = (si: boolean) => { setOcupado(si); onOcupado?.(si); };
  const subir = async (archivo?: File) => {
    if (!archivo) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(archivo.type)) return onError("La foto debe ser JPG, PNG o WEBP");
    marcar(true);
    try { onCambio(await subirImagen(await achicar(archivo, lado))); } catch (x) { onError(mensajeDe(x)); } finally { marcar(false); }
  };
  return <><label className="b archivo"><ImagePlus className="ic" aria-hidden="true" />{ocupado ? "Espera…" : "Subir foto"}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr" disabled={ocupado} onChange={(e) => { void subir(e.target.files?.[0]); e.target.value = ""; }} /></label>{imagen && <button type="button" className="b" onClick={() => onCambio(null)}>Quitar</button>}</>;
}

/** Las fotos del celular pesan varios MB: se reducen antes de subirlas. */
async function achicar(archivo: File, lado: number) {
  const foto = await createImageBitmap(archivo);
  const e = Math.min(1, lado / Math.max(foto.width, foto.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(foto.width * e); lienzo.height = Math.round(foto.height * e);
  const c = lienzo.getContext("2d")!;
  c.fillStyle = "#fff"; c.fillRect(0, 0, lienzo.width, lienzo.height);
  c.drawImage(foto, 0, 0, lienzo.width, lienzo.height);
  const blob = await new Promise<Blob>((si, no) => lienzo.toBlob((b) => (b ? si(b) : no(new Error("No se pudo leer la foto"))), "image/jpeg", 0.85));
  return new File([blob], "foto.jpeg", { type: "image/jpeg" });
}
