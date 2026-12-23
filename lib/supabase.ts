import { createClient } from "@supabase/supabase-js";

// La clave publicable puede verse en el navegador: los permisos los aplica la base (RLS).
// Sin variables configuradas la app compila igual y avisa «sin conexión» en pantalla.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "http://supabase-sin-configurar.invalid",
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sin-configurar",
);
