"use client";

import Link from "next/link";
import { useDb } from "@/lib/db";
import { nombreTienda, whatsappLink } from "@/lib/brand";
import { Logo } from "@/components/Dibujo";
import { Cargando } from "@/components/ui";

export default function PrivacidadPage() {
  const t = useDb()?.tienda;
  if (!t) return <Cargando />;
  const contacto = t.whatsapp ? <a href={whatsappLink(t.whatsapp, "Hola, quiero consultar por mis datos personales.")} target="_blank" rel="noreferrer">escríbenos por WhatsApp</a> : "acércate a la tienda";
  return <main className="libre"><Link href="/" aria-label="Ir a la tienda"><Logo alto={56} /></Link><article className="t">
    <h1>Privacidad</h1>
    <h2>Quién guarda tus datos</h2><p>{t.nombre || nombreTienda}{t.ruc && `, RUC ${t.ruc}`}{t.direccion && `, ${t.direccion}`}.</p>
    <h2>Qué guardamos y para qué</h2>
    <p>Cuando haces un pedido guardamos tu nombre, tu celular, lo que pediste y la nota que escribas. Lo usamos para preparar tu pedido, avisarte por WhatsApp y llevar el registro de la venta.</p>
    <p>Si en la tienda pides que la comanda salga a tu nombre, guardamos también tu DNI. Si te fiamos, guardamos cuánto debes y tus pagos. Si usas el Libro de Reclamaciones, guardamos lo que escribes en la hoja para poder responderte.</p>
    <p>No te mandamos publicidad ni vendemos tus datos.</p>
    <h2>Quién más interviene</h2><p>Los datos están en los servidores de los proveedores que hacen funcionar esta página, que pueden estar fuera del Perú. Los avisos se envían por WhatsApp. Si nos das tu DNI, consultamos tu nombre en un servicio externo.</p>
    <h2>Cuánto tiempo</h2><p>Mientras hagan falta para atenderte y por el plazo que exigen las normas de ventas y de reclamos.</p>
    <h2>Tus derechos</h2><p>Puedes pedir ver, corregir o borrar tus datos, u oponerte a que los usemos: {contacto}. Si no te respondemos, puedes reclamar ante la Autoridad Nacional de Protección de Datos Personales.</p>
    <h2>En tu teléfono</h2><p>Esta página recuerda tu carrito y tu último pedido en tu propio navegador. No usamos cookies de publicidad.</p>
  </article></main>;
}
