const fecha = (iso: string | Date, opciones: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("es-PE", { hour12: false, ...opciones });

export const soles = (n: number) => `S/ ${(Number(n) || 0).toFixed(2)}`;
export const formatDate = (iso: string) => fecha(iso, { day: "2-digit", month: "2-digit", year: "numeric" });
export const formatTime = (iso: string) => fecha(iso, { hour: "2-digit", minute: "2-digit" });

/** Fecha local YYYY-MM-DD (para comparar días sin líos de zona horaria). */
export function dayKey(date: Date | string): string {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** «Hoy, 15:10», «Ayer, 09:00» o la fecha completa. */
export function cuando(iso: string) {
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
  const dia = dayKey(iso);
  return `${dia === dayKey(new Date()) ? "Hoy" : dia === dayKey(ayer) ? "Ayer" : formatDate(iso)}, ${formatTime(iso)}`;
}

export const enLista = (nombres: string[]) => new Intl.ListFormat("es").format(nombres);
export const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : "No se pudo completar");

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  // El apóstrofo evita que Excel ejecute como fórmula un texto escrito por un cliente.
  const celda = (c: string | number) => `"${(typeof c === "string" && /^[=+\-@\t\r]/.test(c) ? `'${c}` : String(c)).replace(/"/g, '""')}"`;
  const blob = new Blob(["\uFEFF" + rows.map((r) => r.map(celda).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

// Lo que se está escribiendo se guarda en la pestaña; sin almacenamiento, la pantalla funciona igual.
export const deSesion = (llave: string) => { try { return sessionStorage.getItem(llave); } catch { return null; } };
export const enSesion = (llave: string, valor: string | null) => { try { if (valor === null) sessionStorage.removeItem(llave); else sessionStorage.setItem(llave, valor); } catch { /* sin almacenamiento */ } };

/** crypto.randomUUID solo existe con HTTPS; al probar desde el celular por la red local no lo hay. */
export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const h = [...crypto.getRandomValues(new Uint8Array(16))].map((b, i) => (i === 6 ? (b & 15) | 64 : i === 8 ? (b & 63) | 128 : b).toString(16).padStart(2, "0")).join("");
  return h.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}
