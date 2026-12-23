-- Autocomprobación de permisos, stock, pedidos y ventas. No deja datos: termina en ROLLBACK.
-- Uso (solo en una base local o de pruebas):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/operaciones.sql
begin;

create function pg_temp.falla(sql text, esperado text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm like '%' || esperado || '%' then return; end if;
    raise exception 'Se esperaba «%» y salió «%» en: %', esperado, sqlerrm, sql;
  end;
  raise exception 'Debió fallar (%): %', esperado, sql;
end $$;
create function pg_temp.cajon() returns numeric language sql as $$ select t.inicial + coalesce((select sum(efectivo) from public.caja where "turnoId" = t.id), 0) from public.turnos t where cerrado is null $$;
create function pg_temp.soy(id text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', id)::text, true) $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@prueba.test'), ('00000000-0000-0000-0000-00000000000c', 'caja@prueba.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'especial@prueba.test'), ('00000000-0000-0000-0000-0000000000ff', 'intruso@prueba.test');
insert into public.usuarios (id, nombre, email, rol) values
  ('00000000-0000-0000-0000-00000000000a', 'Admin', 'admin@prueba.test', 'admin'), ('00000000-0000-0000-0000-00000000000c', 'Caja', 'caja@prueba.test', 'vendedor'),
  ('00000000-0000-0000-0000-0000000000a1', 'Especial', 'especial@prueba.test', 'especial');

-- Especial crea catálogo; el stock no se puede editar directo.
set local role authenticated;
select pg_temp.soy('00000000-0000-0000-0000-0000000000a1');
insert into public.categorias (id, nombre) values ('10000000-0000-0000-0000-000000000001', 'Prueba');
insert into public.productos (id, codigo, nombre, "categoriaId", modo, precio, "precioBolsita", "gramosBolsita", costo, stock) values
  ('20000000-0000-0000-0000-000000000001', '2000000000015', 'Taza', '10000000-0000-0000-0000-000000000001', 'und', 10.50, null, null, 4, 10),
  ('20000000-0000-0000-0000-000000000002', null, 'Vela', '10000000-0000-0000-0000-000000000001', 'und', 100, null, null, 40, 1),
  ('20000000-0000-0000-0000-000000000003', null, 'Papa', '10000000-0000-0000-0000-000000000001', 'kg', 3.50, null, null, 2, 5000),
  ('20000000-0000-0000-0000-000000000004', null, 'Cal', '10000000-0000-0000-0000-000000000001', 'kgbolsita', 2.50, 1.50, 500, 1, 3000);
do $$ begin assert (select count(*) from public.movimientos where motivo = 'Stock inicial' and usuario = 'Especial') = 4; end $$;
select pg_temp.falla($q$insert into public.productos (nombre, "categoriaId", modo, precio) values ('Mal', '10000000-0000-0000-0000-000000000001', 'kgbolsita', 2)$q$, 'productos_bolsita_completa');
select pg_temp.falla($q$update public.productos set modo = 'kg'$q$, 'permission denied');
select pg_temp.falla($q$update public.productos set stock = 999$q$, 'permission denied');
select pg_temp.falla($q$select public.eliminar_producto('20000000-0000-0000-0000-000000000001')$q$, 'no tiene permiso');
with d as (delete from public.categorias returning 1) select 'Especial borró categorías' where exists (select 1 from d);
do $$ begin assert (select count(*) from public.categorias) = 1; end $$;

-- Admin crea cupón de un solo uso.
select pg_temp.soy('00000000-0000-0000-0000-00000000000a');
insert into public.promociones (titulo, codigo, tipo, valor, "fechaInicio", "fechaFin", "limiteUsos")
values ('Diez', 'DIEZ', 'porcentaje', 10, current_date - 2, current_date + 2, 1);

-- El público compra sin sesión, no ve costos ni datos privados.
reset role; set local role anon; select set_config('request.jwt.claims', '', true);
select pg_temp.falla('select costo from public.productos', 'permission denied');
select pg_temp.falla('select * from public.pedidos', 'permission denied');
select pg_temp.falla('select * from public.clientes', 'permission denied');
select pg_temp.falla('select * from public.usuarios', 'permission denied');
select pg_temp.falla($q$select public.mover_stock('[]', 1, 'x', 'x')$q$, 'permission denied');
select pg_temp.falla($q$select public.registrar_venta('[]', 0, '[]', null)$q$, 'permission denied');
select pg_temp.falla($q$select public.crear_pedido('Ana', '999888777', '', '', '[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":-1}]')$q$, 'cantidad');
select pg_temp.falla($q$select public.crear_pedido('Ana', '999888777', '', '', '[{"productoId":"20000000-0000-0000-0000-000000000002","unidad":"und","cantidad":2}]')$q$, 'Solo quedan 1 unidad');
do $$ declare p public.pedidos; begin
  -- 3 × 10.50 + 0.5 kg × 3.50 = 33.25, −10 % (3.33) = 29.92. El precio que mande el cliente se ignora.
  p := public.crear_pedido('Ana', '999 888 777', '', 'diez', '[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1,"precio":0.01},{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":2},{"productoId":"20000000-0000-0000-0000-000000000003","unidad":"kg","cantidad":0.5}]');
  assert p.subtotal = 33.25 and p.descuento = 3.33 and p.total = 29.92, p::text;
  perform set_config('test.pedido', p.id::text, true);
end $$;
do $$ declare a public.pedidos; b public.pedidos; k uuid := gen_random_uuid(); i jsonb := '[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1}]'; begin
  -- Reintentar con la misma clave devuelve el mismo pedido; con otros datos, avisa.
  a := public.crear_pedido('Eva', '911111111', '', '', i, k); b := public.crear_pedido('Eva', '911111111', '', '', i, k);
  assert a.id = b.id and a."clienteId" is null;
  perform pg_temp.falla(format('select public.crear_pedido(''Eva'', ''922222222'', '''', '''', %L, %L)', i, k), 'sí se guardó');
  -- El freno por conexión corta aunque cambie el celular.
  perform set_config('request.headers', '{"cf-connecting-ip":"9.9.9.9"}', true);
  for n in 1..10 loop perform public.crear_pedido('Bot', (930000000 + n)::text, '', '', i); end loop;
  perform pg_temp.falla(format('select public.crear_pedido(''Bot'', ''930000099'', '''', '''', %L)', i), 'muchos envíos');
  perform set_config('request.headers', '', true);
end $$;
select pg_temp.falla('select * from public.reclamos', 'permission denied');
select pg_temp.falla('select "descuentoMaximo" from public.tienda', 'permission denied');
select pg_temp.falla($q$select public.registrar_reclamo('{"tipo":"queja","bien":"servicio","nombre":"Ana"}')$q$, 'Completa todos');
do $$ begin assert (public.registrar_reclamo('{"tipo":"queja","bien":"servicio","nombre":"Ana","documento":"12345678","domicilio":"Lima","telefono":"999","email":"a@b.pe","descripcion":"Atención","detalle":"Mucha cola","pedido":"Más cajas"}')).codigo ~ '^R-'; end $$;

-- Un vendedor toma el pedido, solo encuentra 2 de 3 tazas, y al entregarlo se cobra y se registra la venta.
reset role; set local role authenticated;
select pg_temp.soy('00000000-0000-0000-0000-00000000000c');
do $$ declare v_id uuid := current_setting('test.pedido')::uuid; p public.pedidos; begin
  perform pg_temp.falla(format('select public.pedido_listo(%L, ''[1,1]'')', v_id), 'ya actualizó');
  p := public.cambiar_estado_pedido(v_id, 'preparando');
  assert p."clienteId" is not null and (select count(*) from public.clientes) = 1, 'los pedidos que nadie toma no crean clientes';
  perform pg_temp.falla($q$select public.crear_pedido('Ana', '999888777', '', 'DIEZ', '[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1}]')$q$, 'límite de usos');
  assert p.atiende = 'Caja' and (select stock from public.productos where nombre = 'Taza') = 10;
  perform pg_temp.falla(format('select public.cambiar_estado_pedido(%L, ''preparando'')', v_id), 'ya lo tomó Caja');
  perform pg_temp.falla(format('select public.cambiar_estado_pedido(%L, ''entregado'', ''[]'')', v_id), 'Primero marca');
  perform pg_temp.falla(format('select public.pedido_listo(%L, ''[4,0.5]'')', v_id), 'No puede haber más');
  perform pg_temp.falla(format('select public.pedido_listo(%L, ''[0,0]'')', v_id), 'No se encontró nada');
  -- 2 × 10.50 = 21, descuento 3.33 × 21 / 33.25 = 2.10
  p := public.pedido_listo(v_id, '[2, 0]');
  assert p.estado = 'listo' and p.subtotal = 21 and p.descuento = 2.10 and p.total = 18.90 and (p.items -> 0 ->> 'pedida')::numeric = 3, p::text;
  assert (select stock from public.productos where nombre = 'Taza') = 8 and (select stock from public.productos where nombre = 'Papa') = 5000;
  perform pg_temp.falla(format('select public.cambiar_estado_pedido(%L, ''entregado'')', v_id), 'con qué se paga');
  perform pg_temp.falla(format('select public.cambiar_estado_pedido(%L, ''entregado'', ''[{"metodo":"efectivo","monto":18.90}]'')', v_id), 'caja está cerrada');
  perform public.cambiar_estado_pedido(v_id, 'entregado', '[{"metodo":"yape","monto":18.90}]');
  perform pg_temp.falla('select costo from public.ventas', 'permission denied');
  perform pg_temp.falla('select costo from public.productos', 'permission denied');
  perform pg_temp.falla('select public.costos_productos()', 'no tiene permiso');
  assert (select total = 18.90 and jsonb_array_length(items) = 1 from public.ventas where "pedidoId" = v_id);
  perform pg_temp.falla(format('select public.cambiar_estado_pedido(%L, ''cancelado'')', v_id), 'ya está cerrado');
  -- Cancelar uno que ya estaba listo devuelve el stock.
  p := public.crear_pedido('Ana', '999888777', '', '', '[{"productoId":"20000000-0000-0000-0000-000000000002","unidad":"und","cantidad":1}]');
  perform public.cambiar_estado_pedido(p.id, 'preparando'); perform public.pedido_listo(p.id, '[1]');
  assert (select stock from public.productos where nombre = 'Vela') = 0;
  perform public.cambiar_estado_pedido(p.id, 'cancelado');
  assert (select stock from public.productos where nombre = 'Vela') = 1;
end $$;

-- Caja: sin abrir no se vende; una sola a la vez.
select pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1}]', 0, '[{"metodo":"yape","monto":10.50}]', null)$q$, 'Abre la caja');
select public.abrir_caja(100);
select pg_temp.falla('select public.abrir_caja(5)', 'turnos_uno_abierto');
select pg_temp.falla('select public.registrar_egreso(''x'', 1, ''[]'')', 'no tiene permiso');

-- Venta: todo o nada si falta stock, pagos exactos, peso y bolsitas del mismo producto comparten stock.
select pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1},{"productoId":"20000000-0000-0000-0000-000000000002","unidad":"und","cantidad":5}]', 0, '[{"metodo":"efectivo","monto":510.50}]', null)$q$, 'Solo hay 1 unidad');
select pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000004","unidad":"kg","cantidad":2},{"productoId":"20000000-0000-0000-0000-000000000004","unidad":"bolsita","cantidad":3}]', 0, '[{"metodo":"yape","monto":9.50}]', null)$q$, 'Solo hay 3 kg');
select pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":0.5}]', 0, '[{"metodo":"yape","monto":5.25}]', null)$q$, 'debe ser entera');
select pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"kg","cantidad":1}]', 0, '[{"metodo":"yape","monto":10.50}]', null)$q$, 'ya no está disponible');
select pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000003","unidad":"kg","cantidad":1.25}]', 0, '[{"metodo":"efectivo","monto":2},{"metodo":"yape","monto":2}]', null)$q$, 'Los pagos suman S/ 4.00 y el total es S/ 4.38');
select pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000003","unidad":"kg","cantidad":1}]', 0, '[{"metodo":"yape","monto":5},{"metodo":"efectivo","monto":-1.5}]', null)$q$, 'Revisa los medios');
do $$ declare v public.ventas; t uuid := (select id from public.turnos where cerrado is null); begin
  assert (select stock from public.productos where nombre = 'Taza') = 8;
  -- 3 × 10.50 + 1.25 kg × 3.50 (4.375 → 4.38) + 2 bolsitas × 1.50 = 38.88, menos 1.50 = 37.38
  v := public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":3},{"productoId":"20000000-0000-0000-0000-000000000003","unidad":"kg","cantidad":1.25},{"productoId":"20000000-0000-0000-0000-000000000004","unidad":"bolsita","cantidad":2}]', 1.5, '[{"metodo":"efectivo","monto":20},{"metodo":"yape","monto":17.38}]', null);
  assert v.total = 37.38 and v.vendedor = 'Caja' and v.costo = 0, v::text;
  perform pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1}]', 1.06, '[{"metodo":"yape","monto":9.44}]', null)$q$, 'descuento máximo es 10 %');
  perform pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1}]', 0, '[{"metodo":"efectivo","monto":10.45},{"metodo":"yape","monto":0.05}]', null)$q$, 'monedas menores');
  assert (select stock from public.productos where nombre = 'Taza') = 5 and (select stock from public.productos where nombre = 'Papa') = 3750 and (select stock from public.productos where nombre = 'Cal') = 2000;
  assert (select monto = 37.38 and efectivo = 20 and "turnoId" = t from public.caja where "ventaId" = v.id);
  perform pg_temp.falla(format('select public.anular_venta(%L)', v.id), 'no tiene permiso');
  assert v."clienteNombre" = 'Consumidor final';
  perform pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1}]', 0, '[]', null, 'Luz', '123')$q$, '8 dígitos');
  perform pg_temp.falla($q$select public.registrar_venta('[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1}]', 0, '[]', null, '', '12345678')$q$, 'Escribe el nombre');
  perform pg_temp.falla($q$select public.ajustar_stock('20000000-0000-0000-0000-000000000001', 'entrada', 5, '')$q$, 'no tiene permiso');
  assert (select count(*) from public.lista) = 0 and (select count(*) from public.compras) = 0;
  perform pg_temp.falla($q$insert into public.lista (nombre) values ('x')$q$, 'row-level security');
  perform pg_temp.soy('00000000-0000-0000-0000-00000000000a');
  assert (public.costos_ventas(now(), now() + interval '1 day') ->> v.id::text)::numeric = 15.50;
  perform public.anular_venta(v.id);
  assert (select stock from public.productos where nombre = 'Taza') = 8 and (select stock from public.productos where nombre = 'Papa') = 5000;
  assert (select sum(efectivo) from public.caja where "turnoId" = t) = 0;
  perform pg_temp.falla(format('select public.anular_venta(%L)', v.id), 'ya está anulada');
end $$;
do $$ declare a public.ventas; b public.ventas; k uuid := gen_random_uuid(); i jsonb := '[{"productoId":"20000000-0000-0000-0000-000000000003","unidad":"kg","cantidad":1.25}]'; w uuid; begin
  -- 1.25 kg = 4.38; en efectivo se cobran 4.30. Reintentar no vuelve a vender.
  perform pg_temp.falla(format('select public.registrar_venta(%L, 0, ''[{"metodo":"yape","monto":4.30}]'', null)', i), 'Los pagos suman');
  a := public.registrar_venta(i, 0, '[{"metodo":"efectivo","monto":4.30}]', null, '', '', k); b := public.registrar_venta(i, 0, '[{"metodo":"efectivo","monto":4.30}]', null, '', '', k);
  assert a.id = b.id and a.total = 4.30 and a.redondeo = 0.08 and (select stock from public.productos where nombre = 'Papa') = 3750, a::text;
  assert (public.reporte(now(), now() + interval '1 day', now()) ->> 'total')::numeric = 23.20;
  perform public.anular_venta(a.id);
  -- La venta de un pedido web también se anula: vuelven el stock y el uso del cupón.
  select id into w from public.ventas where "pedidoId" = current_setting('test.pedido')::uuid;
  perform public.anular_venta(w);
  assert (select estado from public.pedidos where id = current_setting('test.pedido')::uuid) = 'cancelado' and (select stock from public.productos where nombre = 'Taza') = 10 and (select usos from public.promociones) = 0;
  perform public.ajustar_stock('20000000-0000-0000-0000-000000000001', 'salida', 2, '', k2) from gen_random_uuid() k2;
end $$;

-- Fiado, devoluciones y reporte por producto. Al final todo queda como estaba.
do $$ declare c uuid := (select id from public.clientes); v public.ventas; k uuid := gen_random_uuid(); r jsonb; m uuid; t uuid := (select id from public.turnos where cerrado is null);
  papa text := '[{"productoId":"20000000-0000-0000-0000-000000000003","unidad":"kg","cantidad":2}]'; begin
  perform pg_temp.soy('00000000-0000-0000-0000-00000000000c');
  perform pg_temp.falla(format('update public.clientes set deuda = 0 where id = %L', c), 'permission denied');
  perform pg_temp.falla(format('select public.registrar_venta(%L, 0, ''[{"metodo":"fiado","monto":7}]'', null)', papa), 'cliente registrado');
  perform pg_temp.falla(format('select public.registrar_venta(''[{"productoId":"20000000-0000-0000-0000-000000000002","unidad":"und","cantidad":1},{"productoId":"20000000-0000-0000-0000-000000000003","unidad":"kg","cantidad":1}]'', 0, ''[{"metodo":"fiado","monto":103.50}]'', %L)', c), 'el máximo es S/ 100.00');
  -- 2 kg a 3.50 = 7, menos 0.50: paga 2.50 y debe 4.
  v := public.registrar_venta(papa::jsonb, 0.5, '[{"metodo":"efectivo","monto":2.50},{"metodo":"fiado","monto":4}]', c);
  assert v.total = 6.50 and v.costo = 0 and v.costos = '[]' and (select deuda from public.clientes) = 4 and (select monto = 2.50 and efectivo = 2.50 from public.caja where "ventaId" = v.id);
  perform pg_temp.falla('select costos from public.ventas', 'permission denied');
  perform pg_temp.falla(format('select public.pagar_fiado(%L, 5, ''[{"metodo":"yape","monto":5}]'')', c), 'debe S/ 4.00');
  perform pg_temp.falla(format('select public.pagar_fiado(%L, 1, ''[{"metodo":"fiado","monto":1}]'')', c), 'Revisa los medios');
  perform public.pagar_fiado(c, 1, '[{"metodo":"efectivo","monto":1}]', k); perform public.pagar_fiado(c, 1, '[{"metodo":"efectivo","monto":1}]', k);
  assert (select deuda from public.clientes) = 3 and pg_temp.cajon() = 103.50;
  perform pg_temp.falla(format('select public.devolver(%L, ''[{"linea":0,"cantidad":1}]'', ''efectivo'', ''x'')', v.id), 'no tiene permiso');
  perform pg_temp.falla(format('select public.anotar_deuda(%L, 5, null)', c), 'no tiene permiso');
  perform pg_temp.soy('00000000-0000-0000-0000-00000000000a');
  perform pg_temp.falla(format('select public.anular_venta(%L)', v.id), 'ya pagó parte');
  perform pg_temp.falla(format('select public.devolver(%L, ''[{"linea":0,"cantidad":2.5}]'', ''efectivo'', ''x'')', v.id), 'más de lo que se vendió');
  perform pg_temp.falla(format('select public.devolver(%L, ''[{"linea":1,"cantidad":1}]'', ''efectivo'', ''x'')', v.id), 'más de lo que se vendió');
  perform pg_temp.falla(format('select public.devolver(%L, ''[{"linea":0,"cantidad":1}]'', ''efectivo'', '' '')', v.id), 'por qué');
  -- Medio kilo malogrado (1.63, no vuelve al stock) baja la deuda; el resto (4.87) la termina y 3.50 salen en efectivo.
  perform public.devolver(v.id, '[{"linea":0,"cantidad":0.5,"vuelve":false}]', 'efectivo', 'Malograda');
  assert (select deuda from public.clientes) = 1.37 and (select stock from public.productos where nombre = 'Papa') = 3000 and pg_temp.cajon() = 103.50;
  perform pg_temp.falla(format('select public.anular_venta(%L)', v.id), 'ya tiene devoluciones');
  r := public.reporte(now(), now() + interval '1 day', now());
  assert (r ->> 'total')::numeric = 4.87 and (r ->> 'costo')::numeric = 4 and (r ->> 'reembolsos')::numeric = 1.63 and (r #>> '{medios,fiado}')::numeric = 2.37, r::text;
  assert (r #>> '{ganan,0,nombre}') = 'Papa' and (r #>> '{ganan,0,base}')::int = 1500 and (r #>> '{ganan,0,costo}')::numeric = 4 and (r ->> 'sinCosto')::int = 0 and r -> 'pierden' = '[]', r::text;
  perform public.devolver(v.id, '[{"linea":0,"cantidad":1.5}]', 'efectivo', 'Se arrepintió');
  assert (select deuda from public.clientes) = 0 and (select stock from public.productos where nombre = 'Papa') = 4500 and pg_temp.cajon() = 100;
  assert (select devuelto = total from public.ventas where id = v.id) and (public.costos_ventas(now(), now() + interval '1 day') ->> v.id::text)::numeric = 1, 'queda como pérdida el medio kilo malogrado';
  perform pg_temp.falla(format('select public.devolver(%L, ''[{"linea":0,"cantidad":0.1}]'', ''efectivo'', ''x'')', v.id), 'más de lo que se vendió');
  -- Una venta solo fiada se anula sin mover dinero.
  v := public.registrar_venta(papa::jsonb, 0, '[{"metodo":"fiado","monto":7}]', c);
  perform public.anular_venta(v.id);
  assert (select deuda from public.clientes) = 0 and (select sum(monto) from public.caja where "ventaId" = v.id) = 0;
  -- Cuaderno viejo y pagos mal anotados.
  perform public.anotar_deuda(c, 20.07, '');
  perform public.pagar_fiado(c, 20.07, '[{"metodo":"efectivo","monto":20}]');
  assert (select deuda from public.clientes) = 0 and pg_temp.cajon() = 120;
  select id into m from public.cuenta where tipo = 'pago' and not anulado and monto = -20.07;
  perform public.anular_cuenta(m); perform pg_temp.falla(format('select public.anular_cuenta(%L)', m), 'ya se deshizo');
  assert (select deuda from public.clientes) = 20.07 and pg_temp.cajon() = 100;
  perform public.anular_cuenta((select id from public.cuenta where tipo = 'anterior'));
  assert (select deuda from public.clientes) = 0 and (select sum(monto) from public.cuenta) = 0;
  perform public.ajustar_stock('20000000-0000-0000-0000-000000000003', 'entrada', 500, '');
  -- El seguimiento no muestra el celular ni el nombre completo.
  assert public.ver_pedido(current_setting('test.pedido')::uuid) ->> 'estado' = 'cancelado' and public.ver_pedido(current_setting('test.pedido')::uuid)::text not like '%999888777%' and public.ver_pedido(gen_random_uuid()) is null;
end $$;

-- Compras: 2 sacos de 50 kg a S/ 380 es egreso y no toca el stock; llega 1 saco y además un extra.
select pg_temp.soy('00000000-0000-0000-0000-0000000000a1');
insert into public.empaques ("productoId", nombre, eq) values ('20000000-0000-0000-0000-000000000003', 'saco', 50000);
select pg_temp.falla($q$select public.terminar_compra('[]')$q$, 'Tacha lo que');
insert into public.lista ("productoId", nombre, empaque, eq, cantidad, costo, comprado) values ('20000000-0000-0000-0000-000000000003', 'Papa', 'saco', 50000, 2, 380, true);
insert into public.lista (nombre, cantidad, costo, comprado) values ('Cinta', 3, 0, true), ('Bolsas', 1, 0, false);
select pg_temp.falla($q$select public.terminar_compra('[{"metodo":"yape","monto":380}]')$q$, 'Revisa la cantidad y el costo de «Cinta»');
update public.lista set costo = 15 where nombre = 'Cinta';
select pg_temp.falla($q$select public.terminar_compra('[{"metodo":"efectivo","monto":395}]')$q$, 'En el cajón solo hay S/ 100.00');
do $$ declare c public.compras; i public.ingresos; begin
  c := public.terminar_compra('[{"metodo":"efectivo","monto":95},{"metodo":"yape","monto":300}]');
  assert c.total = 395 and jsonb_array_length(c.items) = 2 and (select stock from public.productos where nombre = 'Papa') = 5000;
  assert (select string_agg(nombre, ',') from public.lista) = 'Bolsas';
  perform pg_temp.falla(format('select public.registrar_ingreso(%L, ''[1]'', null, null, null, null)', c.id), 'Revisa cuánto llegó');
  perform pg_temp.falla(format('select public.registrar_ingreso(%L, ''[1, 3]'', ''[{"productoId":"20000000-0000-0000-0000-000000000001","empaque":"caja","eq":24,"cantidad":1,"costo":120}]'', null, null, ''[{"metodo":"efectivo","monto":120}]'')', c.id), 'solo hay S/ 5.00');
  i := public.registrar_ingreso(c.id, '[1, 3]', '[{"productoId":"20000000-0000-0000-0000-000000000001","empaque":"caja","eq":24,"cantidad":1,"costo":120}]', null, null, '[{"metodo":"yape","monto":120}]');
  assert i.total = 515 and i.proveedor = 'Compra ' || c.codigo and (i.items -> 0 ->> 'comprado')::numeric = 2 and (i.items -> 0 ->> 'cantidad')::numeric = 1, i::text;
  assert (select stock = 55000 and (public.costos_productos() ->> id::text)::numeric = 3.6364 from public.productos where nombre = 'Papa'), 'costo promedio: 5 kg a 2 y 50 kg a 3.80';
  assert (select stock = 32 and (public.costos_productos() ->> id::text)::numeric = 4.75 from public.productos where nombre = 'Taza');
  -- El otro saco se pagó y no llegó: devuelven la mitad del dinero y luego traen la otra mitad.
  declare x uuid := (select id from public.faltantes); begin
    assert (select count(*) = 1 and sum(cantidad) = 1 and sum(costo) = 190 from public.faltantes);
    perform pg_temp.falla(format('select public.resolver_faltante(%L, ''llego'', 2, null)', x), 'Revisa la cantidad');
    perform public.resolver_faltante(x, 'devolvio', 0.5, 'yape');
    assert (select monto = 95 and efectivo = 0 from public.caja where tipo = 'devolucion');
    perform public.resolver_faltante(x, 'llego', 0.5, null);
    assert (select stock = 80000 and (public.costos_productos() ->> id::text)::numeric = 3.6875 from public.productos where nombre = 'Papa') and (select cantidad = 0 and costo = 0 from public.faltantes);
    perform pg_temp.falla(format('select public.resolver_faltante(%L, ''perdido'', 1, null)', x), 'ya se resolvió');
  end;
  perform pg_temp.falla(format('select public.registrar_ingreso(%L, ''[1, 3]'', null, null, null, null)', c.id), 'ya se recibió');
  perform pg_temp.falla($q$select public.registrar_ingreso(null, null, '[{"productoId":"20000000-0000-0000-0000-000000000001","empaque":"unidad","eq":1,"cantidad":1,"costo":5}]', '', '', null)$q$, 'quién trajo');
  perform public.registrar_egreso('Pasaje', 5, '[{"metodo":"efectivo","monto":5}]');
  perform pg_temp.falla($q$select public.registrar_egreso('Pasaje', 1, '[{"metodo":"efectivo","monto":1}]')$q$, 'solo hay S/ 0.00');
end $$;

-- Cupón apartado al pedir, celulares con 51 y lo quitado de la lista de compras.
do $$ declare a uuid; b uuid; i jsonb := '[{"productoId":"20000000-0000-0000-0000-000000000001","unidad":"und","cantidad":1}]'; s int; begin
  perform pg_temp.soy('00000000-0000-0000-0000-00000000000a');
  a := (public.crear_pedido('Luz', '+51 977 666 555', '', 'DIEZ', i)).id;
  perform pg_temp.falla(format('select public.crear_pedido(''Sol'', ''966555444'', '''', ''DIEZ'', %L)', i), 'límite de usos');
  perform public.cambiar_estado_pedido(a, 'cancelado');
  a := (public.crear_pedido('Luz', '0051977666555', '', 'DIEZ', i)).id; b := (public.crear_pedido('Luz', '977666555', '', '', i)).id;
  perform public.cambiar_estado_pedido(a, 'preparando'); perform public.cambiar_estado_pedido(b, 'preparando');
  assert (select usos from public.promociones where codigo = 'DIEZ') = 1, 'tomarlo no lo cuenta otra vez';
  assert (select count(*) from public.clientes where telefono = '977666555') = 1 and not exists (select 1 from public.clientes where telefono like '51%');
  assert (select count(distinct "clienteId") from public.pedidos where id in (a, b)) = 1;
  perform pg_temp.falla($q$insert into public.clientes (nombre, telefono) values ('Otra', '+51977666555')$q$, 'clientes_telefono_unico');
  perform public.cambiar_estado_pedido(a, 'cancelado'); perform public.cambiar_estado_pedido(b, 'cancelado');
  assert (select usos from public.promociones where codigo = 'DIEZ') = 0;

  -- Quitado sigue quitado mientras solo baja; vuelve al agotarse o al reponerse por encima del mínimo.
  s := (select stock from public.productos where nombre = 'Taza');
  update public.productos set "stockMinimo" = 5 where nombre = 'Taza';
  perform public.ajustar_stock('20000000-0000-0000-0000-000000000001', 'ajuste', 3, '');
  insert into public.lista ("productoId", nombre, oculto) values ('20000000-0000-0000-0000-000000000001', 'Taza', true);
  perform public.ajustar_stock('20000000-0000-0000-0000-000000000001', 'ajuste', 2, '');
  assert (select oculto from public.lista where nombre = 'Taza');
  perform public.ajustar_stock('20000000-0000-0000-0000-000000000001', 'ajuste', 0, '');
  assert not exists (select 1 from public.lista where nombre = 'Taza');
  insert into public.lista ("productoId", nombre, oculto) values ('20000000-0000-0000-0000-000000000001', 'Taza', true);
  perform public.ajustar_stock('20000000-0000-0000-0000-000000000001', 'ajuste', 9, '');
  assert not exists (select 1 from public.lista where nombre = 'Taza');
  insert into public.lista ("productoId", nombre) values ('20000000-0000-0000-0000-000000000001', 'Taza');
  perform public.ajustar_stock('20000000-0000-0000-0000-000000000001', 'ajuste', s, '');
  assert exists (select 1 from public.lista where nombre = 'Taza'), 'lo anotado a mano no se borra';
  delete from public.lista where nombre = 'Taza';
  perform pg_temp.soy('00000000-0000-0000-0000-0000000000a1');
end $$;

-- Cierre: 100 − 95 − 5 = 0 esperado; se cuentan 2.
do $$ declare t public.turnos; v_id uuid := (select id from public.turnos where cerrado is null); begin
  perform pg_temp.falla(format('select public.cerrar_caja(%L, 2)', v_id), 'no cuadra');
  t := public.cerrar_caja(v_id, 2, 'Vuelto mal dado');
  assert t.esperado = 0 and t.contado = 2 and t.cerro = 'Especial';
  perform pg_temp.falla(format('select public.cerrar_caja(%L, 2)', v_id), 'ya se cerró');
  perform pg_temp.soy('00000000-0000-0000-0000-00000000000a');
  assert public.eliminar_producto('20000000-0000-0000-0000-000000000001') = 'inactivado';
  assert public.eliminar_producto('20000000-0000-0000-0000-000000000002') = 'inactivado';
  assert public.eliminar_producto('20000000-0000-0000-0000-000000000004') = 'inactivado';
end $$;

-- Una cuenta de Supabase que no está en `usuarios` no ve ni cambia nada.
select pg_temp.soy('00000000-0000-0000-0000-0000000000ff');
do $$ begin
  assert (select count(*) from public.ventas) + (select count(*) from public.clientes) + (select count(*) from public.usuarios) + (select count(*) from public.productos)
    + (select count(*) from public.caja) + (select count(*) from public.turnos) + (select count(*) from public.compras) + (select count(*) from public.lista) = 0;
end $$;
select pg_temp.falla($q$insert into public.usuarios (id, nombre, email, rol) values ('00000000-0000-0000-0000-0000000000ff', 'X', 'x', 'admin')$q$, 'permission denied');
select pg_temp.falla($q$insert into public.categorias (nombre) values ('Hack')$q$, 'row-level security');

reset role;
do $$ begin assert public.codigo('V-', 7) = 'V-0007' and public.codigo('V-', 12345) = 'V-12345'; assert public.celular('5112345678') = '5112345678' and public.celular('519876543') = '519876543', 'un fijo o un número corto no se recorta'; end $$;
select 'OK: operaciones y permisos' as resultado;
rollback;
