import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

// Altas, cambios y bajas del equipo. Usa la clave secreta (ignora RLS), así que
// cada petición comprueba primero que quien llama sea un administrador activo.

const roles = ["admin", "especial", "vendedor"];
const error = (mensaje: string, status = 400) => NextResponse.json({ error: mensaje }, { status });

async function handler(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return error("Falta configurar SUPABASE_SECRET_KEY en el servidor", 500);
  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const { data: { user } } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!user) return error("Vuelve a iniciar sesión", 401);
  const { data: usuarios, error: lectura } = await admin.from("usuarios").select("id, email, rol, estado");
  if (lectura) { console.error(lectura); return error("No se pudo completar. Inténtalo de nuevo.", 500); }
  const esAdmin = (u: { rol: string; estado: string }) => u.rol === "admin" && u.estado === "activo";
  if (!usuarios.some((u) => u.id === user.id && esAdmin(u))) return error("Solo un administrador puede gestionar el equipo", 403);

  const body = await req.json().catch(() => null);
  const id = body?.id;
  const actual = usuarios.find((u) => u.id === id);
  if (req.method !== "POST" && !actual) return error("El usuario ya no existe", 404);

  if (req.method === "DELETE") {
    if (id === user.id) return error("No puedes eliminar tu propia cuenta");
    const { error: e } = await admin.auth.admin.deleteUser(id);
    if (e) { console.error(e); return error("No se pudo eliminar", 500); }
    return NextResponse.json({ ok: true });
  }

  const nombre = String(body?.nombre ?? "").trim();
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const { rol, estado } = body ?? {};
  if (!nombre || !email) return error("Completa nombre y email");
  if (!roles.includes(rol) || !["activo", "inactivo"].includes(estado)) return error("Rol o estado no válido");
  if ((req.method === "POST" || password) && password.length < 8) return error("La contraseña debe tener al menos 8 caracteres");
  if (usuarios.some((u) => u.email === email && u.id !== id)) return error("Ese email ya está registrado");
  const fila = { nombre, email, rol, estado };

  if (req.method === "POST") {
    const { data, error: e } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (e) { console.error(e); return error(e.code === "email_exists" ? "Ese email ya está registrado" : "No se pudo crear: revisa el email y la contraseña"); }
    const { error: e2 } = await admin.from("usuarios").insert({ id: data.user.id, ...fila });
    if (e2) { console.error(e2); await admin.auth.admin.deleteUser(data.user.id); return error("No se pudo crear el usuario", 500); }
    return NextResponse.json({ ok: true });
  }

  if (!esAdmin(fila) && !usuarios.some((u) => u.id !== id && esAdmin(u))) return error("Debe quedar al menos un administrador activo");
  if (password || email !== actual!.email) {
    const { error: e } = await admin.auth.admin.updateUserById(id, { email, email_confirm: true, ...(password ? { password } : {}) });
    if (e) { console.error(e); return error("No se pudo cambiar el email o la contraseña"); }
  }
  const { error: e } = await admin.from("usuarios").update(fila).eq("id", id);
  if (e) { console.error(e); return error("No se pudo guardar", 500); }
  return NextResponse.json({ ok: true });
}

export { handler as POST, handler as PATCH, handler as DELETE };
