// Copia de seguridad: guarda en copias/<fecha>/ toda la base (datos.sql) y las fotos.
// Uso: npm run copia. Cómo recuperarla: README, «Copias de seguridad».
// shortcut: lee tabla por tabla, no en un solo instante; hazla con la tienda cerrada.
import { mkdir, writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: clave } = process.env;
if (!url || !clave) { console.error("Faltan NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY en .env.local"); process.exit(1); }
const db = createClient(url, clave, { auth: { persistSession: false } });
const revisar = ({ data, error }, que) => { if (error) throw new Error(`${que}: ${error.message}`); return data; };

const tablas = ["usuarios", "tienda", "categorias", "productos", "empaques", "clientes", "promociones", "pedidos", "ventas", "cuenta", "movimientos", "turnos", "caja", "lista", "compras", "ingresos", "faltantes", "reclamos"];
const secuencias = { pedido_seq: "pedidos", venta_seq: "ventas", compra_seq: "compras", ingreso_seq: "ingresos", reclamo_seq: "reclamos" };
const cita = (x) => `'${JSON.stringify(x).replaceAll("'", "''")}'`;

async function todas(tabla) {
  const filas = [];
  for (;;) {
    const lote = revisar(await db.from(tabla).select("*").order("id").range(filas.length, filas.length + 999), tabla);
    filas.push(...lote);
    if (lote.length < 1000) return filas;
  }
}

const carpeta = `copias/${new Date().toLocaleString("sv-SE").replace(/[ :]/g, "-")}`;
await mkdir(`${carpeta}/fotos`, { recursive: true });

// Las cuentas van sin contraseña: al recuperar, cada persona crea otra con «Olvidé mi contraseña».
const cuentas = [];
for (let page = 1; ; page++) {
  const { users } = revisar(await db.auth.admin.listUsers({ page, perPage: 1000 }), "cuentas");
  cuentas.push(...users.map((u) => ({ id: u.id, email: u.email })));
  if (users.length < 1000) break;
}
const sql = [
  "begin;", "set local session_replication_role = replica;",
  `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '' from jsonb_to_recordset(${cita(cuentas)}) as x(id uuid, email text) on conflict do nothing;`,
  `insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id, 'email', email, 'email_verified', true), 'email', now(), now() from jsonb_to_recordset(${cita(cuentas)}) as x(id uuid, email text) on conflict do nothing;`,
];
let total = 0;
for (const t of tablas) {
  const filas = await todas(t);
  total += filas.length;
  sql.push(`delete from public.${t};`);
  for (let i = 0; i < filas.length; i += 500) sql.push(`insert into public.${t} select * from jsonb_populate_recordset(null::public.${t}, ${cita(filas.slice(i, i + 500))});`);
}
for (const [s, t] of Object.entries(secuencias)) sql.push(`select setval('public.${s}', greatest(1, (select max(substring(codigo from '[0-9]+')::bigint) from public.${t})), exists (select 1 from public.${t}));`);
sql.push("commit;", "");
await writeFile(`${carpeta}/datos.sql`, sql.join("\n"));

let fotos = 0;
for (let offset = 0; ; offset += 100) {
  const lote = revisar(await db.storage.from("productos").list("", { limit: 100, offset }), "fotos");
  for (const f of lote.filter((x) => x.id)) { await writeFile(`${carpeta}/fotos/${f.name}`, Buffer.from(await revisar(await db.storage.from("productos").download(f.name), f.name).arrayBuffer())); fotos++; }
  if (lote.length < 100) break;
}
console.log(`Copia lista en ${carpeta}: ${total} registros y ${fotos} fotos. Tiene datos de clientes: guárdala en un lugar seguro.`);
