-- Autocomprobación de las listas armadas entre varios. No deja datos: termina en ROLLBACK.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/listas.sql
begin;
create function pg_temp.falla(sql text, esperado text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm like '%' || esperado || '%' then return; end if;
    raise exception 'Se esperaba «%» y salió «%»', esperado, sqlerrm;
  end;
  raise exception 'Debió fallar: %', esperado;
end $$;
create function pg_temp.soy(id text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', id)::text, true) $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'a@lista.test'), ('00000000-0000-0000-0000-0000000000c2', 'v@lista.test');
insert into public.usuarios (id, nombre, email, rol) values ('00000000-0000-0000-0000-0000000000c1', 'Ana', 'a@lista.test', 'admin'), ('00000000-0000-0000-0000-0000000000c2', 'Luis', 'v@lista.test', 'vendedor');
update public.turnos set cerrado = now(), cerro = 'x', contado = 0, esperado = 0 where cerrado is null;
insert into public.categorias (id, nombre) values ('10000000-0000-0000-0000-0000000000c0', 'Listas');
insert into public.productos (id, nombre, "categoriaId", modo, precio, costo, stock) values
  ('20000000-0000-0000-0000-0000000000c1', 'Leche', '10000000-0000-0000-0000-0000000000c0', 'und', 4, 3, 50), ('20000000-0000-0000-0000-0000000000c2', 'Papa', '10000000-0000-0000-0000-0000000000c0', 'kg', 2, 1, 5000);

select set_config('request.jwt.claims', '', true); set local role anon;
select pg_temp.falla($q$select public.mover_ticket(gen_random_uuid(), gen_random_uuid(), '[]')$q$, 'permission denied');
select pg_temp.falla($q$select 1 from public.tickets$q$, 'permission denied');
reset role; set local role authenticated;
select pg_temp.falla($q$select public.mover_ticket(gen_random_uuid(), gen_random_uuid(), '[]')$q$, 'no tiene permiso');
select pg_temp.soy('00000000-0000-0000-0000-0000000000c2');
select pg_temp.falla($q$update public.tickets set creo = 'x'$q$, 'permission denied');
do $$ declare
  luis text := '00000000-0000-0000-0000-0000000000c2'; ana text := '00000000-0000-0000-0000-0000000000c1';
  leche text := '20000000-0000-0000-0000-0000000000c1'; papa text := '20000000-0000-0000-0000-0000000000c2';
  k uuid := gen_random_uuid(); k2 uuid := gen_random_uuid(); envio uuid := gen_random_uuid(); t public.tickets; v public.ventas; v2 public.ventas;
begin
  perform public.abrir_caja(0);
  -- Luis arma; el mismo envío dos veces suma una.
  t := public.mover_ticket(k, envio, jsonb_build_array(jsonb_build_object('id', leche, 'unidad', 'und', 'd', 2)), 'Rosa', '');
  t := public.mover_ticket(k, envio, jsonb_build_array(jsonb_build_object('id', leche, 'unidad', 'und', 'd', 2)));
  assert t.creo = 'Luis' and t."clienteNombre" = 'Rosa' and t.lineas = jsonb_build_array(jsonb_build_object('id', leche, 'unidad', 'und', 'q', 2, 'por', '["Luis"]'::jsonb)), t::text;
  -- Ana ayuda: suma a la misma línea y agrega otra.
  perform pg_temp.soy(ana);
  t := public.mover_ticket(k, gen_random_uuid(), jsonb_build_array(jsonb_build_object('id', leche, 'unidad', 'und', 'd', 1), jsonb_build_object('id', papa, 'unidad', 'kg', 'd', 0.25)));
  assert t.creo = 'Luis' and t.lineas -> 0 ->> 'q' = '0.25' and t.lineas -> 0 -> 'por' = '["Ana"]' and t.lineas -> 1 ->> 'q' = '3' and t.lineas -> 1 -> 'por' = '["Luis", "Ana"]', t::text;
  perform pg_temp.falla(format('select public.mover_ticket(%L, gen_random_uuid(), %L)', k, jsonb_build_array(jsonb_build_object('id', leche, 'unidad', 'caja', 'd', 1))), 'no es válida');
  -- Cobrar sin lo último que se agregó: no pasa.
  perform pg_temp.falla(format('select public.registrar_venta(%L, 0, %L, null, %L, %L, %L)', jsonb_build_array(jsonb_build_object('productoId', leche, 'unidad', 'und', 'cantidad', 3)), '[{"metodo":"yape","monto":12}]', '', '', k), 'acaba de cambiar la lista');
  v := public.registrar_venta(jsonb_build_array(jsonb_build_object('productoId', leche, 'unidad', 'und', 'cantidad', 3), jsonb_build_object('productoId', papa, 'unidad', 'kg', 'cantidad', 0.25)), 0, '[{"metodo":"yape","monto":12.5}]', null, '', '', k);
  assert v.vendedor = 'Ana' and (select "ventaId" from public.tickets where id = k) = v.id;
  -- Extranjero: la lista y la venta guardan su carné; uno mal escrito no pasa.
  t := public.mover_ticket(gen_random_uuid(), gen_random_uuid(), '[]', 'Marie', 'CE0012345678');
  assert t."clienteDocumento" = 'CE0012345678', t::text;
  v2 := public.registrar_venta(jsonb_build_array(jsonb_build_object('productoId', leche, 'unidad', 'und', 'cantidad', 1)), 0, '[{"metodo":"yape","monto":4}]', null, 'Marie', '001234567');
  assert v2."clienteDocumento" = '001234567';
  perform pg_temp.falla(format('select public.registrar_venta(%L, 0, %L, null, %L, %L)', jsonb_build_array(jsonb_build_object('productoId', leche, 'unidad', 'und', 'cantidad', 1)), '[{"metodo":"yape","monto":4}]', 'Marie', '4567891A'), 'carné');
  perform public.subir_venta(envio, 'S-777778', 0, jsonb_build_array(jsonb_build_object('productoId', leche, 'nombre', 'Leche', 'codigo', null, 'unidad', 'und', 'precio', 4, 'cantidad', 1, 'base', 1)), 0, '[{"metodo":"efectivo","monto":4}]', null, 'Marie', '001234567');
  assert (select "clienteDocumento" from public.ventas where id = envio) = '001234567';
  -- Ya cobrada: no se le agrega nada ni se cobra otra vez.
  perform pg_temp.soy(luis);
  t := public.mover_ticket(k, gen_random_uuid(), jsonb_build_array(jsonb_build_object('id', leche, 'unidad', 'und', 'd', 9)));
  assert t.lineas -> 1 ->> 'q' = '3', t::text;
  perform pg_temp.falla(format('select public.registrar_venta(%L, 0, %L, null, %L, %L, %L)', jsonb_build_array(jsonb_build_object('productoId', leche, 'unidad', 'und', 'cantidad', 1)), '[{"metodo":"yape","monto":4}]', '', '', k), 'sí se guardó');
  -- Cobrada sin internet: se cierra aunque la lista no coincida. Restar todo la deja vacía.
  t := public.mover_ticket(k2, gen_random_uuid(), jsonb_build_array(jsonb_build_object('id', leche, 'unidad', 'und', 'd', 2)));
  t := public.mover_ticket(k2, gen_random_uuid(), jsonb_build_array(jsonb_build_object('id', leche, 'unidad', 'und', 'd', -2)));
  assert t.lineas = '[]', t::text;
  perform public.subir_venta(k2, 'S-777777', 0, jsonb_build_array(jsonb_build_object('productoId', leche, 'nombre', 'Leche', 'codigo', null, 'unidad', 'und', 'precio', 4, 'cantidad', 1, 'base', 1)), 0, '[{"metodo":"efectivo","monto":4}]', null, '', '');
  assert (select "ventaId" from public.tickets where id = k2) = k2;
end $$;
rollback;
select 'listas: bien';
