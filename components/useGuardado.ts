import { useState, type SetStateAction } from "react";
import { deSesion, enSesion } from "@/lib/utils";

/** Como useState, pero sobrevive a cambiar de sección o recargar. Se borra al salir o cerrar la pestaña. */
export function useGuardado<T>(llave: string, inicial: T): [T, (v: SetStateAction<T>) => void] {
  const [valor, setValor] = useState<T>(() => { try { return JSON.parse(deSesion(llave) ?? "") as T; } catch { return inicial; } });
  return [valor, (v) => setValor((a) => { const n = v instanceof Function ? v(a) : v; enSesion(llave, JSON.stringify(n)); return n; })];
}
