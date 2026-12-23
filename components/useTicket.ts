import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { leerTickets, moverTicket, useSinConexion } from "@/lib/db";
import type { CambioTicket, LineaTicket, Ticket } from "@/lib/types";
import { aplicar, diferencias } from "@/lib/venta";
import { uuid } from "@/lib/utils";
import { useGuardado } from "./useGuardado";

type Cliente = { dni: string; nombre: string };
/** `base` es lo último que confirmó la base; encima van el envío en camino y lo que falta enviar. */
interface Estado { id: string; creo: string; base: LineaTicket[]; envio: { clave: string; cambios: CambioTicket[]; cliente: Cliente | null } | null; cola: CambioTicket[]; cliente: Cliente; tocado: boolean }

const nuevo = (): Estado => ({ id: uuid(), creo: "", base: [], envio: null, cola: [], cliente: { dni: "", nombre: "" }, tocado: false });
const abrir = (t: Ticket): Partial<Estado> => ({ id: t.id, creo: t.creo, base: t.lineas, cliente: { dni: t.clienteDocumento, nombre: t.clienteNombre } });

/**
 * La lista de la venta en curso, compartida con los demás equipos. Se ve al instante en este y se envía detrás:
 * sin internet se sigue vendiendo igual. `onCobrada` avisa que otra persona ya la cobró.
 */
export function useTicket(yo: string, onCobrada: (ventaId: string) => void) {
  const sinRed = useSinConexion();
  const [estado, setEstado] = useGuardado<Estado>("venta", nuevo());
  const ref = useRef(estado);
  const [otras, setOtras] = useState<Ticket[]>([]);
  const enCurso = useRef<Promise<void> | null>(null);
  const cobrando = useRef(false);
  const avisar = useRef(onCobrada);
  avisar.current = onCobrada;

  const poner = (e: Partial<Estado>) => { ref.current = { ...ref.current, ...e }; setEstado(ref.current); };
  const pendientes = () => [...(ref.current.envio?.cambios ?? []), ...ref.current.cola];
  const falta = () => { const e = ref.current; return Boolean(e.envio || e.cola.length || (e.tocado && e.base.length)); };
  const ahora = () => aplicar(ref.current.base, pendientes(), yo);
  const lineas = useMemo(() => aplicar(estado.base, [...(estado.envio?.cambios ?? []), ...estado.cola], yo), [estado, yo]);

  const recibir = (t: Ticket) => {
    const e = ref.current;
    if (t.id !== e.id) return;
    const llego = !e.envio || t.vistos.includes(e.envio.clave);
    if (t.ventaId) {
      if (cobrando.current) return;
      // Lo que este equipo agregó tarde no se pierde: queda en una lista nueva.
      poner({ ...nuevo(), cola: [...(llego ? [] : e.envio!.cambios), ...e.cola] });
      avisar.current(t.ventaId);
    } else if (llego) poner({ ...abrir(t), envio: null, ...(e.tocado && { cliente: e.cliente }) });
  };
  const vuelta = async () => {
    const e = ref.current;
    if (!e.envio && falta()) poner({ envio: { clave: uuid(), cambios: e.cola, cliente: e.tocado ? e.cliente : null }, cola: [], tocado: false });
    const { id, envio } = ref.current;
    if (envio) recibir(await moverTicket(id, envio.clave, envio.cambios, envio.cliente));
    const mio = ref.current.id, todos = await leerTickets(mio), t = todos.find((x) => x.id === mio);
    if (t) recibir(t);
    // Quedó abierta más de un día y la base la borró: se vuelve a enviar entera.
    else if (ref.current.id === mio && ref.current.base.length) poner({ ...nuevo(), cola: diferencias([], ahora()), cliente: ref.current.cliente, tocado: true });
    setOtras(todos.filter((x) => x.id !== ref.current.id && !x.ventaId && x.lineas.length));
  };
  const alDia = useRef(vuelta);
  alDia.current = vuelta;
  const porMandar = useRef(falta);
  porMandar.current = falta;
  /** Envía lo pendiente y trae lo de los demás. Una a la vez, para que lo viejo no pise lo nuevo. */
  const sincronizar = useCallback(() => (enCurso.current ??= (async () => {
    try { do await alDia.current(); while (porMandar.current()); } catch (e) { console.warn("Lista sin actualizar", e); } finally { enCurso.current = null; }
  })()), []);

  // shortcut: pregunta cada 2 s con la pantalla a la vista; con muchos equipos a la vez, pasar a Supabase Realtime.
  useEffect(() => {
    if (sinRed) return;
    const ver = () => { if (document.visibilityState === "visible") void sincronizar(); };
    ver();
    const reloj = setInterval(ver, 2000);
    document.addEventListener("visibilitychange", ver);
    return () => { clearInterval(reloj); document.removeEventListener("visibilitychange", ver); };
  }, [sinRed, sincronizar]);

  /** Espera a que lo de este equipo llegue a la base, sin trabar la caja si el internet está lento. */
  const enviar = async () => {
    if (!sinRed) await Promise.race([sincronizar(), new Promise((r) => setTimeout(r, 4000))]);
    return !falta();
  };
  return {
    id: estado.id, creo: estado.creo || yo, lineas, ahora, otras, cliente: estado.cliente, enviar,
    /** Deja la lista como `t`; a la base viaja solo la diferencia. */
    cambiar: (t: Omit<LineaTicket, "por">[]) => { poner({ cola: [...ref.current.cola, ...diferencias(ahora(), t)] }); if (!sinRed) void sincronizar(); },
    setCliente: (cliente: Cliente) => poner({ cliente, tocado: true }),
    /** Pasa a otra lista, o a una vacía. La actual queda esperando para cobrarse. False si no se pudo enviar. */
    pasarA: async (t?: Ticket) => { if (falta() && !(await enviar())) return false; poner({ ...nuevo(), ...(t && abrir(t)) }); void sincronizar(); return true; },
    terminar: () => poner(nuevo()),
    /** Mientras se cobra aquí, que la lista aparezca cobrada no es noticia. */
    cobrar: (si: boolean) => { cobrando.current = si; },
  };
}
