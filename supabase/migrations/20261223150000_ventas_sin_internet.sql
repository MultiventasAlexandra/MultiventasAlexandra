-- Ventas hechas sin internet. Ya ocurrieron: el cliente pagó y se llevó las cosas, así que se guardan con el
-- precio y la hora de ese momento aunque después haya cambiado el precio, el stock o la caja.

/** `p_clave` es el id de la venta en el equipo que la hizo: mandarla dos veces la guarda una sola. `p_hace`: segundos desde que se cobró, para no depender del reloj del equipo. */
create function public.subir_venta(
  p_clave uuid, p_codigo text, p_hace int, p_items jsonb, p_descuento numeric, p_pagos jsonb,
  p_cliente uuid default null, p_nombre text default '', p_documento text default '', p_vendedor text default ''
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := public.exigir_rol('admin', 'especial', 'vendedor');
  v_admin boolean := public.mi_rol() = 'admin';
  v_fecha timestamptz := now() - make_interval(secs => least(greatest(coalesce(p_hace, 0), 0), 2592000));
  v_items jsonb := '[]'; v_sub numeric; v_desc numeric; v_red numeric; v_tope numeric; v_eq int; v_base int; v_sale int;
  v_nombre text := left(btrim(coalesce(p_nombre, '')), 120);
  v_doc text := case when p_documento ~ '^\d{8}$' then p_documento else '' end;
  v_codigo text := p_codigo; v_nota text := ''; v_turno uuid; v_ya uuid; r record; p public.productos;
begin
  if p_clave is null then raise exception 'Falta la clave de la venta'; end if;
  if v_codigo is null or v_codigo !~ '^S-\d{6}$' or exists (select 1 from public.ventas where codigo = v_codigo and id <> p_clave) then v_codigo := null; end if;
  if exists (select 1 from public.ventas where id = p_clave) then return p_clave; end if;
  insert into public.operaciones (clave, huella) values (p_clave, 'sin internet') on conflict do nothing;
  if not found then
    -- Se cobró con internet pero la respuesta no llegó: ya está guardada. Toma el código que salió impreso.
    select resultado into v_ya from public.operaciones where clave = p_clave;
    update public.ventas set codigo = coalesce(v_codigo, codigo) where id = v_ya;
    return v_ya;
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 200 then raise exception 'La venta no tiene productos'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i
              where coalesce(i ->> 'cantidad', '') !~ '^[0-9]{1,5}([.][0-9]{1,3})?$' or (i ->> 'cantidad')::numeric = 0
                 or coalesce(i ->> 'precio', '') !~ '^[0-9]{1,6}([.][0-9]{1,2})?$' or (i ->> 'precio')::numeric = 0
                 or coalesce(i ->> 'base', '') !~ '^[1-9][0-9]{0,8}$' or coalesce(i ->> 'unidad', '') not in ('und', 'kg', 'bolsita') or i ->> 'productoId' is null) then
    raise exception 'Hay una cantidad o un precio que no es válido';
  end if;
  for r in select i from jsonb_array_elements(p_items) i loop
    select * into p from public.productos where id = (r.i ->> 'productoId')::uuid;
    v_eq := public.equivale(p, r.i ->> 'unidad');
    v_base := coalesce(round((r.i ->> 'cantidad')::numeric * v_eq)::int, (r.i ->> 'base')::int);
    if p.id is not null and (r.i ->> 'precio')::numeric is distinct from (case when r.i ->> 'unidad' = 'bolsita' and p.modo = 'kgbolsita' then p."precioBolsita" else p.precio end) then
      v_nota := '. Se cobró un precio distinto al de ahora';
    end if;
    v_items := v_items || jsonb_build_object('productoId', r.i ->> 'productoId', 'nombre', coalesce(p.nombre, left(r.i ->> 'nombre', 200), 'Producto eliminado'), 'codigo', coalesce(p.codigo, r.i ->> 'codigo'),
      'unidad', r.i ->> 'unidad', 'precio', (r.i ->> 'precio')::numeric, 'cantidad', trim_scale((r.i ->> 'cantidad')::numeric), 'base', v_base,
      'importe', round((r.i ->> 'precio')::numeric * (r.i ->> 'cantidad')::numeric, 2));
  end loop;
  v_sub := public.subtotal_de(v_items);
  v_desc := round(least(greatest(coalesce(p_descuento, 0), 0), v_sub), 2);
  select "descuentoMaximo" into v_tope from public.tienda;
  if not v_admin and v_desc > round(v_sub * v_tope / 100, 2) then
    raise exception 'Tu descuento máximo es %', trim_scale(v_tope) || ' %. Entra como administrador en este equipo para enviarla.';
  end if;
  v_red := public.redondeo_de(p_pagos, v_sub - v_desc);
  p_pagos := public.revisar_pagos(p_pagos, v_sub - v_desc - v_red);
  if p_cliente is not null then
    select id, nombre, documento into r from public.clientes where id = p_cliente;
    if found then v_nombre := r.nombre; v_doc := r.documento; else p_cliente := null; end if;
  end if;
  -- Un administrador puede enviar lo que vendió otra persona en ese equipo.
  if v_admin and btrim(coalesce(p_vendedor, '')) <> '' then v_usuario := left(btrim(p_vendedor), 120); end if;
  v_codigo := coalesce(v_codigo, public.codigo('V-', nextval('public.venta_seq')));

  insert into public.ventas (id, codigo, "clienteId", "clienteNombre", "clienteDocumento", items, subtotal, descuento, redondeo, total, pagos, costo, costos, vendedor, fecha)
  values (p_clave, v_codigo, p_cliente, coalesce(nullif(v_nombre, ''), 'Consumidor final'), v_doc,
          v_items, v_sub, v_desc, v_red, v_sub - v_desc - v_red, p_pagos, public.costo_de(public.costos_de(v_items)), public.costos_de(v_items), v_usuario, v_fecha);

  -- Si en el sistema quedaba menos de lo que se vendió, el producto queda en cero y se anota la diferencia.
  for r in select (i ->> 'productoId')::uuid as id, sum((i ->> 'base')::int)::int as base from jsonb_array_elements(v_items) i group by 1 order by 1 loop
    select * into p from public.productos where id = r.id for update;
    if not found then continue; end if;
    v_sale := least(p.stock, r.base);
    if v_sale < r.base then v_nota := v_nota || '. Faltó stock de ' || p.nombre || ': ' || public.texto_stock(p.modo, r.base - v_sale); end if;
    if v_sale = 0 then continue; end if;
    update public.productos set stock = p.stock - v_sale where id = r.id;
    insert into public.movimientos ("productoId", tipo, cantidad, "stockResultante", motivo, usuario)
    values (r.id, 'salida', v_sale, p.stock - v_sale, 'Venta ' || v_codigo || ' sin internet', v_usuario);
  end loop;

  -- El dinero entra a la caja que estaba abierta a esa hora. Con la caja cerrada queda sin turno: se cuenta al abrirla.
  select id into v_turno from public.turnos where abierto <= v_fecha and (cerrado is null or cerrado > v_fecha) for update;
  insert into public.caja ("turnoId", tipo, concepto, monto, efectivo, pagos, "ventaId", usuario)
  values (v_turno, 'venta', 'Venta ' || v_codigo || ' sin internet, ' || to_char(v_fecha at time zone 'America/Lima', 'DD/MM HH24:MI') || v_nota, v_sub - v_desc - v_red,
          (select coalesce(sum((i ->> 'monto')::numeric) filter (where i ->> 'metodo' = 'efectivo'), 0) from jsonb_array_elements(p_pagos) i), p_pagos, p_clave, v_usuario);
  update public.operaciones set resultado = p_clave where clave = p_clave;
  return p_clave;
end $$;
revoke execute on function public.subir_venta(uuid, text, int, jsonb, numeric, jsonb, uuid, text, text, text) from public, anon;
grant execute on function public.subir_venta(uuid, text, int, jsonb, numeric, jsonb, uuid, text, text, text) to authenticated;
