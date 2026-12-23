const ENDPOINT_POR_DEFECTO = "https://api.apis.net.pe/v2/reniec/dni";
const TOKEN = process.env.DNI_API_TOKEN?.trim() || "";
const ENDPOINT = process.env.DNI_API_URL?.trim() || "";

export type DniResult =
  | { ok: true; nombre: string; documento: string }
  | { ok: false; message: string };

const cache = new Map<string, { nombre: string; at: number }>();
const CACHE_TTL = 1000 * 60 * 60 * 24;

function extraerNombre(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;

  const raiz = payload as Record<string, unknown>;
  const data = (raiz.data ?? raiz.result ?? raiz.persona ?? raiz) as Record<
    string,
    unknown
  >;
  if (!data || typeof data !== "object") return null;

  const valor = (clave: string) => {
    const v = data[clave];
    return typeof v === "string" ? v.trim() : "";
  };

  const armado = [
    valor("nombres") || valor("nombresCompletos"),
    valor("apellidoPaterno") ||
      valor("apellido_paterno") ||
      valor("apePaterno"),
    valor("apellidoMaterno") ||
      valor("apellido_materno") ||
      valor("apeMaterno"),
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  return (
    armado ||
    valor("nombreCompleto") ||
    valor("nombre_completo") ||
    valor("razonSocial") ||
    null
  );
}

function construirUrl(dni: string) {
  const plantilla = ENDPOINT || ENDPOINT_POR_DEFECTO;

  if (plantilla.includes("{dni}")) {
    return plantilla.replace("{dni}", encodeURIComponent(dni));
  }

  const url = new URL(plantilla);
  const yaTieneDni =
    url.searchParams.has("numero") ||
    url.searchParams.has("dni") ||
    /\/dni\/\d+/.test(url.pathname);

  if (!yaTieneDni) url.searchParams.set("numero", dni);
  return url.toString();
}

export async function consultarDni(dni: string): Promise<DniResult> {
  const limpio = dni.replace(/\D/g, "");

  if (!/^\d{8}$/.test(limpio)) {
    return { ok: false, message: "El DNI debe tener exactamente 8 dígitos." };
  }

  const guardado = cache.get(limpio);
  if (guardado && Date.now() - guardado.at < CACHE_TTL) {
    return { ok: true, nombre: guardado.nombre, documento: limpio };
  }

  if (!ENDPOINT && !TOKEN) {
    return {
      ok: false,
      message:
        "La consulta automática de DNI no está configurada. Escribe el nombre manualmente.",
    };
  }

  const headers: Record<string, string> = { accept: "application/json" };
  if (TOKEN) headers.authorization = `Bearer ${TOKEN}`;

  try {
    const res = await fetch(construirUrl(limpio), {
      headers,
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    if (res.status === 404) {
      return { ok: false, message: "No se encontraron datos para ese DNI." };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message:
          "La consulta de DNI no está autorizada. Revisa el token de la API o escribe el nombre manualmente.",
      };
    }
    if (res.status === 429) {
      return {
        ok: false,
        message: "Demasiadas consultas de DNI. Intenta de nuevo en un momento.",
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        message: "No se pudo consultar el DNI. Escribe el nombre manualmente.",
      };
    }

    const payload = await res.json();
    const nombre = extraerNombre(payload);

    if (!nombre) {
      return { ok: false, message: "No se encontraron datos para ese DNI." };
    }

    cache.set(limpio, { nombre, at: Date.now() });
    return { ok: true, nombre, documento: limpio };
  } catch {
    return {
      ok: false,
      message:
        "No se pudo conectar con el servicio de DNI. Escribe el nombre manualmente.",
    };
  }
}
