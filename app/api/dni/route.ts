import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { consultarDni } from "@/lib/dni";

// Solo para el equipo: evita que cualquiera gaste las consultas del proveedor o busque datos personales.
export async function POST(req: Request) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get("authorization") ?? "" } },
  });
  const { data: rol } = await supabase.rpc("mi_rol");
  if (!rol) return NextResponse.json({ error: "Vuelve a iniciar sesión" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const r = await consultarDni(String(body?.dni ?? ""));
  return r.ok ? NextResponse.json({ nombre: r.nombre }) : NextResponse.json({ error: r.message }, { status: 400 });
}
