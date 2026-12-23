-- La lista de cada venta en curso, para armarla entre varios y cobrarla en otro equipo.
-- El id de la lista es también la clave de la venta: aunque dos personas toquen «Cobrar», se cobra una sola vez.

create table public.tickets (
  id uuid primary key,
  -- Quien empezó la lista. En cada línea, `por` son los que escanearon ese producto.
  creo text not null,
  "clienteNombre" text not null default '',
  "clienteDocumento" text not null default '',
  -- [{id, unidad, q, por: [nombres]}], lo último agregado primero.
  lineas jsonb not null default '[]',
  "ventaId" uuid references public.ventas (id),
  -- Últimos envíos recibidos: repetir uno después de un corte no suma dos veces.
  vistos uuid[] not null default '{}',
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index on public.tickets (actualizado desc) where "ventaId" is null;
create index on public.tickets ("ventaId");
create trigger tickets_actualizado before update on public.tickets
  for each row execute function public.marcar_actualizado();

alter table public.tickets enable row level security;
revoke all on public.tickets from anon, authenticated;
grant select on public.tickets to authenticated;
grant select, insert, update, delete on public.tickets to service_role;
create policy "equipo ve las listas" on public.tickets for select to authenticated using ((select public.mi_rol()) is not null);

/** Suma o resta productos: p_cambios es [{id, unidad, d}]. Va por diferencias para que dos personas escaneando a la vez no se pisen. */
create function public.mover_ticket(p_id uuid, p_clave uuid, p_cambios jsonb, p_nombre text default null, p_documento text default null) returns public.tickets
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := public.exigir_rol('admin', 'especial', 'vendedor');
  t public.tickets; c jsonb; v_i int; v_d numeric; v_q numeric; v_por jsonb;
begin
  if p_id is null or p_clave is null or jsonb_typeof(p_cambios) is distinct from 'array' or jsonb_array_length(p_cambios) > 400 then raise exception 'La lista no es válida'; end if;
  delete from public.tickets where "ventaId" is null and actualizado < now() - interval '1 day' and id <> p_id;
  insert into public.tickets (id, creo) values (p_id, v_usuario) on conflict do nothing;
  select * into t from public.tickets where id = p_id for update;
  if t."ventaId" is not null or p_clave = any (t.vistos) then return t; end if;
  for c in select * from jsonb_array_elements(p_cambios) loop
    if coalesce(c ->> 'unidad', '') not in ('und', 'kg', 'bolsita') or coalesce(c ->> 'd', '') !~ '^-?[0-9]{1,5}([.][0-9]{1,3})?$'
       or not exists (select 1 from public.productos where id = (c ->> 'id')::uuid) then raise exception 'La lista no es válida'; end if;
    v_d := (c ->> 'd')::numeric;
    select n - 1 into v_i from jsonb_array_elements(t.lineas) with ordinality l (e, n) where e ->> 'id' = c ->> 'id' and e ->> 'unidad' = c ->> 'unidad';
    v_q := coalesce((t.lineas -> v_i ->> 'q')::numeric, 0) + v_d;
    v_por := coalesce(t.lineas -> v_i -> 'por', '[]');
    if v_d > 0 and not v_por ? v_usuario then v_por := v_por || to_jsonb(v_usuario); end if;
    if v_q <= 0 then
      if v_i is not null then t.lineas := t.lineas - v_i; end if;
    elsif v_i is null then t.lineas := jsonb_build_array(jsonb_build_object('id', c ->> 'id', 'unidad', c ->> 'unidad', 'q', trim_scale(v_q), 'por', v_por)) || t.lineas;
    else t.lineas := jsonb_set(t.lineas, array[v_i::text], (t.lineas -> v_i) || jsonb_build_object('q', trim_scale(v_q), 'por', v_por));
    end if;
  end loop;
  if jsonb_array_length(t.lineas) > 200 then raise exception 'Demasiados productos en una sola lista'; end if;
  update public.tickets set lineas = t.lineas, "clienteNombre" = coalesce(left(p_nombre, 120), "clienteNombre"), "clienteDocumento" = coalesce(left(p_documento, 8), "clienteDocumento"),
         vistos = (t.vistos || p_clave)[greatest(1, cardinality(t.vistos) - 48):]
   where id = p_id returning * into t;
  return t;
end $$;
revoke execute on function public.mover_ticket(uuid, uuid, jsonb, text, text) from public, anon;
grant execute on function public.mover_ticket(uuid, uuid, jsonb, text, text) to authenticated;

/** Al guardarse la venta, su lista queda cobrada. Si alguien la cambió en ese instante, la venta se deshace para no cobrar de menos. */
create function public.cerrar_ticket() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.tickets;
begin
  select * into t from public.tickets where id = new.clave for update;
  if not found then return new; end if;
  -- Lo cobrado sin internet ya ocurrió: se guarda como fue.
  if new.huella <> 'sin internet' and exists (
    with lista as (select l ->> 'id' as id, l ->> 'unidad' as unidad, (l ->> 'q')::numeric as q from jsonb_array_elements(t.lineas) l
                    where exists (select 1 from public.productos p where p.id = (l ->> 'id')::uuid and p.estado = 'activo')),
         vendido as (select i ->> 'productoId', i ->> 'unidad', (i ->> 'cantidad')::numeric from public.ventas v, jsonb_array_elements(v.items) i where v.id = new.resultado)
    (table lista except table vendido) union all (table vendido except table lista)
  ) then raise exception 'Alguien acaba de cambiar la lista. Revisa el total y vuelve a cobrar.'; end if;
  update public.tickets set "ventaId" = new.resultado where id = t.id;
  return new;
end $$;
revoke execute on function public.cerrar_ticket() from public, anon, authenticated;
create trigger operaciones_ticket after update of resultado on public.operaciones
  for each row when (new.resultado is not null) execute function public.cerrar_ticket();
