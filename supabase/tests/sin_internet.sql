-- Autocomprobación de las ventas hechas sin internet. No deja datos: termina en ROLLBACK.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/sin_internet.sql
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
create function pg_temp.item(p text, precio numeric, q numeric, u text default 'und', base int default 1) returns jsonb language sql as $$
  select jsonb_build_object('productoId', p, 'nombre', 'X', 'codigo', null, 'unidad', u, 'precio', precio, 'cantidad', q, 'base', base) $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b1', 'a@sin.test'), ('00000000-0000-0000-0000-0000000000b2', 'v@sin.test');
insert into public.usuarios (id, nombre, email, rol) values ('00000000-0000-0000-0000-0000000000b1', 'Jefa', 'a@sin.test', 'admin'), ('00000000-0000-0000-0000-0000000000b2', 'Vende', 'v@sin.test', 'vendedor');
update public.turnos set cerrado = now(), cerro = 'x', contado = 0, esperado = 0 where cerrado is null;
insert into public.categorias (id, nombre) values ('10000000-0000-0000-0000-0000000000b0', 'Sin internet');
insert into public.productos (id, nombre, "categoriaId", modo, precio, costo, stock) values
  ('20000000-0000-0000-0000-0000000000b1', 'Foco', '10000000-0000-0000-0000-0000000000b0', 'und', 10, 4, 5), ('20000000-0000-0000-0000-0000000000b2', 'Haba', '10000000-0000-0000-0000-0000000000b0', 'kg', 3.50, 2, 1000);
update public.tienda set "descuentoMaximo" = 10;

select set_config('request.jwt.claims', '', true); set local role anon;
select pg_temp.falla($q$select public.subir_venta(gen_random_uuid(), 'S-000001', 0, '[]', 0, '[]')$q$, 'permission denied');
reset role; set local role authenticated;
select pg_temp.soy('00000000-0000-0000-0000-0000000000b2');
do $$ declare
  foco text := '20000000-0000-0000-0000-0000000000b1'; haba text := '20000000-0000-0000-0000-0000000000b2';
  k uuid := gen_random_uuid(); k2 uuid := gen_random_uuid(); k3 uuid := gen_random_uuid(); v record; c record; t uuid; efe jsonb;
begin
  t := (public.abrir_caja(50)).id;
  -- Precio de ese momento (9, ahora 10), dos veces la misma clave: una sola venta.
  efe := '[{"metodo":"efectivo","monto":18}]';
  perform public.subir_venta(k, 'S-123456', 0, jsonb_build_array(pg_temp.item(foco, 9, 2)), 0, efe, null, 'Ana', '');
  perform public.subir_venta(k, 'S-123456', 40, jsonb_build_array(pg_temp.item(foco, 9, 2)), 0, efe, null, 'Ana', '');
  select id, codigo, total, vendedor, "clienteNombre" into v from public.ventas where id = k;
  assert v.codigo = 'S-123456' and v.total = 18 and v.vendedor = 'Vende' and v."clienteNombre" = 'Ana', v::text;
  assert (select stock from public.productos where id = foco::uuid) = 3;
  select * into c from public.caja where "ventaId" = k;
  assert c."turnoId" = t and c.efectivo = 18 and c.concepto like '%precio distinto%', c::text;
  assert (select count(*) from public.caja where "ventaId" = k) = 1;

  -- Se vendió más de lo que quedaba, con la hora de ese momento y antes de abrir la caja.
  perform public.subir_venta(k2, 'S-123456', 7200, jsonb_build_array(pg_temp.item(foco, 10, 4), pg_temp.item(haba, 3.5, 0.5, 'kg', 1)), 0, '[{"metodo":"yape","monto":40},{"metodo":"efectivo","monto":1.7}]');
  select id, codigo, total, redondeo, fecha, items into v from public.ventas where id = k2;
  assert v.codigo like 'V-%' and v.total = 41.70 and v.redondeo = 0.05 and v.fecha < now() - interval '119 minutes', v::text;
  assert (v.items -> 1 ->> 'base')::int = 500, 'la base la calcula el servidor';
  assert (select stock from public.productos where id = foco::uuid) = 0 and (select stock from public.productos where id = haba::uuid) = 500;
  select * into c from public.caja where "ventaId" = k2;
  assert c."turnoId" is null and c.concepto like '%Faltó stock de Foco: 1 unidad%', c::text;

  -- Se cobró con internet pero no llegó la respuesta: no se repite y toma el código impreso.
  perform public.registrar_venta(jsonb_build_array(jsonb_build_object('productoId', haba, 'unidad', 'kg', 'cantidad', 0.2)), 0, '[{"metodo":"efectivo","monto":0.7}]', null, '', '', k3);
  assert public.subir_venta(k3, 'S-777777', 5, jsonb_build_array(pg_temp.item(haba, 3.5, 0.2, 'kg', 200)), 0, '[{"metodo":"efectivo","monto":0.7}]') <> k3;
  assert (select count(*) from public.ventas where codigo = 'S-777777' and total = 0.70) = 1 and (select stock from public.productos where id = haba::uuid) = 300;

  -- Lo que no se acepta.
  perform pg_temp.falla(format('select public.subir_venta(gen_random_uuid(), null, 0, %L, 0, ''[{"metodo":"fiado","monto":10}]'')', jsonb_build_array(pg_temp.item(foco, 10, 1))), 'medios de pago');
  perform pg_temp.falla(format('select public.subir_venta(gen_random_uuid(), null, 0, %L, 0, ''[{"metodo":"yape","monto":9}]'')', jsonb_build_array(pg_temp.item(foco, 10, 1))), 'Los pagos suman');
  perform pg_temp.falla(format('select public.subir_venta(gen_random_uuid(), null, 0, %L, 0, ''[]'')', jsonb_build_array(pg_temp.item(foco, 10, -1))), 'no es válido');
  perform pg_temp.falla(format('select public.subir_venta(gen_random_uuid(), null, 0, %L, 5, ''[{"metodo":"yape","monto":5}]'')', jsonb_build_array(pg_temp.item(foco, 10, 1))), 'descuento máximo');
  -- El administrador sí puede enviarla, a nombre de quien vendió. El producto ya no existe.
  perform pg_temp.soy('00000000-0000-0000-0000-0000000000b1');
  k := public.subir_venta(gen_random_uuid(), 'S-000009', 0, jsonb_build_array(pg_temp.item(gen_random_uuid()::text, 10, 1)), 5, '[{"metodo":"yape","monto":5}]', gen_random_uuid(), 'Luz', '', 'Vende');
  assert (select vendedor || "clienteNombre" from public.ventas where id = k) = 'VendeLuz';
  perform public.anular_venta(k);
end $$;
reset role;
select 'OK: ventas sin internet' as resultado;
rollback;
