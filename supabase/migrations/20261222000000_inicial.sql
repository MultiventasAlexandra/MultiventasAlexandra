-- MultiventasAlexandra: esquema, permisos y operaciones.
-- Las columnas van en camelCase entre comillas para coincidir con lib/types.ts sin conversiones.
-- Stock, ventas, pedidos, compras y dinero solo cambian a través de las funciones de abajo, nunca con UPDATE directo.
-- El stock se guarda en enteros: gramos si el producto se pesa; unidades o bolsitas si no.

-- ───────────── Tablas ─────────────

create table public.usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null check (btrim(nombre) <> ''),
  email text not null unique,
  rol text not null check (rol in ('admin', 'especial', 'vendedor')),
  estado text not null default 'activo' check (estado in ('activo', 'inactivo')),
  creado timestamptz not null default now()
);

create table public.tienda (
  id int primary key default 1 check (id = 1),
  nombre text not null,
  eslogan text not null default '',
  whatsapp text not null default '',
  ruc text not null default '',
  direccion text not null default '',
  horario text not null default '',
  portada text,
  -- Tope de descuento, en %, para quien no es administrador.
  "descuentoMaximo" numeric(5,2) not null default 10 check ("descuentoMaximo" between 0 and 100),
  -- Hasta cuánto puede deber un cliente sin que intervenga un administrador.
  "fiadoMaximo" numeric(10,2) not null default 100 check ("fiadoMaximo" >= 0)
);

create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (btrim(nombre) <> ''),
  descripcion text not null default '',
  icono text not null default 'package',
  imagen text,
  estado text not null default 'activo' check (estado in ('activo', 'inactivo'))
);
create unique index categorias_nombre_unico on public.categorias (lower(nombre));

create table public.productos (
  id uuid primary key default gen_random_uuid(),
  codigo text constraint productos_codigo_unico unique constraint productos_codigo_valido check (codigo ~ '^[0-9]{8,14}$'),
  nombre text not null check (btrim(nombre) <> ''),
  descripcion text not null default '',
  "categoriaId" uuid not null constraint productos_categoria_fk references public.categorias (id),
  modo text not null check (modo in ('und', 'kg', 'bolsita', 'kgbolsita')),
  -- `precio` y `costo` son por unidad, por kilo o por bolsita según el modo; en kgbolsita, por kilo.
  precio numeric(10,2) not null constraint productos_precio_positivo check (precio > 0),
  "precioAnterior" numeric(10,2),
  "precioBolsita" numeric(10,2) constraint productos_precio_bolsita check ("precioBolsita" > 0),
  "gramosBolsita" int constraint productos_gramos_bolsita check ("gramosBolsita" > 0),
  costo numeric(12,4) not null default 0 check (costo >= 0),
  stock int not null default 0 check (stock >= 0),
  "stockMinimo" int not null default 0 check ("stockMinimo" >= 0),
  imagen text,
  destacado boolean not null default false,
  estado text not null default 'activo' check (estado in ('activo', 'inactivo')),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  constraint productos_bolsita_completa check ((modo = 'kgbolsita') = ("precioBolsita" is not null and "gramosBolsita" is not null))
);
create index on public.productos ("categoriaId");

-- Las pantallas abiertas piden cada tanto solo lo que cambió.
create function public.marcar_actualizado() returns trigger
language plpgsql set search_path = '' as $$ begin new.actualizado := now(); return new; end $$;
create trigger productos_actualizado before update on public.productos
  for each row execute function public.marcar_actualizado();

/** Cómo se compra cada producto: saco de 50 000 g, caja de 24 unidades… `nombre` es libre. */
create table public.empaques (
  id uuid primary key default gen_random_uuid(),
  "productoId" uuid not null references public.productos (id) on delete cascade,
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 30),
  eq int not null check (eq > 0)
);
create unique index empaques_unico on public.empaques ("productoId", lower(nombre), eq);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (btrim(nombre) <> ''),
  documento text not null default '',
  telefono text not null default '',
  email text not null default '',
  direccion text not null default '',
  notas text not null default '',
  -- Lo que debe; solo cambia con mover_cuenta, que deja anotado cada movimiento en `cuenta`.
  deuda numeric(10,2) not null default 0 check (deuda >= 0),
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
/** Solo dígitos y, si es un celular peruano, sin el 51: así cada número es un solo cliente. */
create function public.celular(p text) returns text
language sql immutable set search_path = '' as $$ select regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^(00)?51(9\d{8})$', '\2') $$;
create function public.limpiar_celular() returns trigger
language plpgsql security definer set search_path = '' as $$ begin new.telefono := public.celular(new.telefono); return new; end $$;
create trigger clientes_celular before insert or update of telefono on public.clientes
  for each row execute function public.limpiar_celular();
create trigger clientes_actualizado before update on public.clientes
  for each row execute function public.marcar_actualizado();
create unique index clientes_telefono_unico on public.clientes (telefono) where telefono <> '';

create table public.promociones (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  descripcion text not null default '',
  codigo text not null constraint promociones_codigo_unico unique check (codigo <> '' and codigo = upper(codigo)),
  tipo text not null check (tipo in ('porcentaje', 'monto')),
  valor numeric(10,2) not null check (valor > 0),
  "minimoCompra" numeric(10,2) not null default 0 check ("minimoCompra" >= 0),
  "fechaInicio" date not null,
  "fechaFin" date not null,
  usos int not null default 0,
  "limiteUsos" int not null default 0 check ("limiteUsos" >= 0),
  activa boolean not null default true,
  constraint promociones_porcentaje_max check (tipo <> 'porcentaje' or valor <= 100),
  constraint promociones_fechas check ("fechaFin" >= "fechaInicio")
);

-- lpad() recorta los números de más de 4 cifras, por eso el greatest().
create function public.codigo(prefijo text, n bigint) returns text
language sql immutable set search_path = '' as $$
  select prefijo || lpad(n::text, greatest(4, length(n::text)), '0')
$$;

create sequence public.pedido_seq;
create sequence public.venta_seq;
create sequence public.compra_seq;
create sequence public.ingreso_seq;

create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default public.codigo('P-', nextval('public.pedido_seq')),
  "clienteId" uuid constraint pedidos_cliente_fk references public.clientes (id),
  "clienteNombre" text not null,
  "clienteTelefono" text not null,
  -- Al quedar listo, cada línea guarda `pedida` (lo que se pidió) y `cantidad` pasa a ser lo que se encontró.
  items jsonb not null,
  subtotal numeric(10,2) not null,
  descuento numeric(10,2) not null default 0,
  total numeric(10,2) not null check (total >= 0),
  cupon text,
  notas text not null default '',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'preparando', 'listo', 'entregado', 'cancelado')),
  atiende text not null default '',
  fecha timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index on public.pedidos ("clienteId");
create index on public.pedidos (fecha desc);
create index on public.pedidos (actualizado desc);

create table public.ventas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  "clienteId" uuid constraint ventas_cliente_fk references public.clientes (id),
  "clienteNombre" text not null,
  "clienteDocumento" text not null default '',
  items jsonb not null,
  subtotal numeric(10,2) not null,
  descuento numeric(10,2) not null default 0,
  -- Céntimos que se perdonan al pagar en efectivo: no circulan monedas menores a 10.
  redondeo numeric(10,2) not null default 0,
  total numeric(10,2) not null check (total >= 0),
  pagos jsonb not null,
  -- Lo que costó la mercadería el día de la venta: si luego cambia el costo, la utilidad no se altera.
  -- `costos` es el de cada línea al vender; `costo` es la suma y baja si un producto devuelto vuelve al stock.
  costo numeric(12,2) not null default 0,
  costos jsonb not null default '[]',
  -- Dinero devuelto. Cada línea guarda `devuelta` (cantidad que trajo el cliente) y `repuesta` (la que volvió al stock).
  devuelto numeric(10,2) not null default 0 check (devuelto between 0 and total),
  vendedor text not null,
  "pedidoId" uuid unique references public.pedidos (id),
  anulada boolean not null default false,
  fecha timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create trigger ventas_actualizado before update on public.ventas
  for each row execute function public.marcar_actualizado();
create index on public.ventas (actualizado desc);
create index on public.ventas ("clienteId");
create index on public.ventas (fecha desc);

create table public.movimientos (
  id uuid primary key default gen_random_uuid(),
  "productoId" uuid not null references public.productos (id) on delete cascade,
  tipo text not null check (tipo in ('entrada', 'salida', 'ajuste')),
  cantidad int not null,
  "stockResultante" int not null,
  motivo text not null,
  usuario text not null,
  fecha timestamptz not null default now()
);
create index on public.movimientos ("productoId");
create index on public.movimientos (fecha desc);

create table public.turnos (
  id uuid primary key default gen_random_uuid(),
  inicial numeric(10,2) not null check (inicial >= 0),
  abrio text not null,
  abierto timestamptz not null default now(),
  cerro text,
  cerrado timestamptz,
  esperado numeric(10,2),
  contado numeric(10,2) check (contado >= 0),
  motivo text not null default ''
);
-- shortcut: una sola caja abierta a la vez; con dos cajas físicas, agregar la columna `caja` a este índice.
create unique index turnos_uno_abierto on public.turnos ((true)) where cerrado is null;

/** Todo el dinero que entra (+) o sale (−); en `pagos` también se lee lo fiado, que no es dinero. Sin turno solo si no hubo efectivo y la caja estaba cerrada. */
create table public.caja (
  id uuid primary key default gen_random_uuid(),
  "turnoId" uuid references public.turnos (id),
  tipo text not null check (tipo in ('venta', 'egreso', 'anulacion', 'devolucion', 'reembolso', 'cobro')),
  concepto text not null,
  monto numeric(10,2) not null,
  efectivo numeric(10,2) not null,
  pagos jsonb not null,
  "ventaId" uuid references public.ventas (id),
  usuario text not null,
  fecha timestamptz not null default now()
);
create index on public.caja ("turnoId");
create index on public.caja (fecha desc);
create index on public.caja ("ventaId");

/** El cuaderno de fiados: cada línea sube (+) o baja (−) lo que debe el cliente. */
create table public.cuenta (
  id uuid primary key default gen_random_uuid(),
  "clienteId" uuid not null constraint cuenta_cliente_fk references public.clientes (id),
  tipo text not null check (tipo in ('fiado', 'anterior', 'pago', 'devolucion', 'anulacion')),
  concepto text not null,
  monto numeric(10,2) not null,
  saldo numeric(10,2) not null,
  pagos jsonb not null default '[]',
  "ventaId" uuid references public.ventas (id),
  anulado boolean not null default false,
  usuario text not null,
  fecha timestamptz not null default now()
);
create index on public.cuenta ("clienteId", fecha desc);

/** Lo anotado sobre la lista de compras. Lo que baja del mínimo aparece solo y recién se guarda aquí al tocarlo. */
create table public.lista (
  id uuid primary key default gen_random_uuid(),
  "productoId" uuid constraint lista_producto_unico unique references public.productos (id) on delete cascade,
  nombre text not null check (btrim(nombre) <> ''),
  empaque text not null default 'unidad',
  eq int not null default 1 check (eq > 0),
  cantidad numeric(10,3) not null default 1 check (cantidad >= 0),
  costo numeric(10,2) not null default 0 check (costo >= 0),
  comprado boolean not null default false,
  oculto boolean not null default false,
  creado timestamptz not null default now()
);

/** Lo que se quitó de la lista puede volver a salir si se repuso y baja otra vez, o si se agota. */
create function public.mostrar_en_lista() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.stock > new."stockMinimo" or (new.stock = 0 and old.stock > 0) then
    delete from public.lista where "productoId" = new.id and oculto;
  end if;
  return null;
end $$;
create trigger productos_a_la_lista after update of stock, "stockMinimo" on public.productos
  for each row execute function public.mostrar_en_lista();

create table public.compras (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default public.codigo('C-', nextval('public.compra_seq')),
  items jsonb not null,
  total numeric(10,2) not null,
  pagos jsonb not null,
  usuario text not null,
  fecha timestamptz not null default now(),
  recibida timestamptz
);
create index on public.compras (fecha desc);

/** items: [{productoId, nombre, empaque, eq, comprado, cantidad, costo}]; `comprado` null = no estaba en la lista. */
create table public.ingresos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default public.codigo('I-', nextval('public.ingreso_seq')),
  "compraId" uuid unique references public.compras (id),
  proveedor text not null,
  documento text not null default '',
  items jsonb not null,
  total numeric(10,2) not null,
  usuario text not null,
  fecha timestamptz not null default now()
);
create index on public.ingresos (fecha desc);

/** Libro de Reclamaciones. Nadie lo borra ni lo edita; el administrador solo agrega la respuesta. */
create sequence public.reclamo_seq;
create table public.reclamos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default public.codigo('R-', nextval('public.reclamo_seq')),
  tipo text not null check (tipo in ('reclamo', 'queja')),
  nombre text not null,
  documento text not null,
  domicilio text not null,
  telefono text not null,
  email text not null,
  apoderado text not null default '',
  bien text not null check (bien in ('producto', 'servicio')),
  monto numeric(10,2),
  descripcion text not null,
  detalle text not null,
  pedido text not null,
  respuesta text,
  respondio text,
  respondido timestamptz,
  fecha timestamptz not null default now()
);

/** Operaciones ya hechas, por su clave: si se corta el internet y se reintenta, no se repiten. */
create table public.operaciones (
  clave uuid primary key,
  huella text not null,
  resultado uuid,
  fecha timestamptz not null default now()
);
create index on public.operaciones (fecha);

/** Envíos recientes desde la tienda pública, por conexión (cifrada). */
create table public.intentos (
  origen text not null,
  fecha timestamptz not null default now()
);
create index on public.intentos (origen, fecha);

/** Lo que se pagó en una compra y no llegó. `cantidad` y `costo` son lo que sigue pendiente. */
create table public.faltantes (
  id uuid primary key default gen_random_uuid(),
  "ingresoId" uuid not null references public.ingresos (id),
  origen text not null,
  "productoId" uuid references public.productos (id) on delete set null,
  nombre text not null,
  empaque text not null,
  eq int not null,
  cantidad numeric(12,3) not null check (cantidad >= 0),
  costo numeric(10,2) not null check (costo >= 0),
  como text check (como in ('llego', 'devolvio', 'perdido')),
  usuario text,
  resuelto timestamptz,
  fecha timestamptz not null default now()
);

-- ───────────── Quién es quién ─────────────

create function public.mi_rol() returns text
language sql stable security definer set search_path = '' as $$
  select rol from public.usuarios where id = (select auth.uid()) and estado = 'activo'
$$;

/** Nombre de quien opera; corta la operación si su rol no está permitido. */
create function public.exigir_rol(variadic p_roles text[]) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_nombre text;
begin
  select nombre into v_nombre from public.usuarios
   where id = (select auth.uid()) and estado = 'activo' and rol = any (p_roles);
  if v_nombre is null then raise exception 'Tu usuario no tiene permiso para esta acción'; end if;
  return v_nombre;
end $$;

-- ───────────── Piezas internas ─────────────

/** Null si la operación es nueva. Si ya se hizo, el id de lo que se guardó; con otros datos, avisa. */
create function public.ya_hecha(p_clave uuid, p_datos text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o public.operaciones;
begin
  if p_clave is null then return null; end if;
  delete from public.operaciones where fecha < now() - interval '7 days';
  insert into public.operaciones (clave, huella) values (p_clave, md5(p_datos)) on conflict do nothing;
  if found then return null; end if;
  select * into o from public.operaciones where clave = p_clave;
  if o.huella <> md5(p_datos) then raise exception 'El intento anterior sí se guardó. Revísalo antes de repetir.'; end if;
  return o.resultado;
end $$;

/** Limita lo que una misma conexión puede enviar por hora. Cloudflare pone cf-connecting-ip y no se puede falsificar. */
create function public.frenar(p_que text, p_max int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_cab json := nullif(current_setting('request.headers', true), '')::json;
  v_origen text := md5(p_que || coalesce(v_cab ->> 'cf-connecting-ip', split_part(v_cab ->> 'x-forwarded-for', ',', 1), ''));
begin
  perform pg_advisory_xact_lock(hashtext(v_origen));
  delete from public.intentos where fecha < now() - interval '1 hour';
  if (select count(*) from public.intentos where origen = v_origen) >= p_max then
    raise exception 'Recibimos muchos envíos desde tu conexión. Escríbenos por WhatsApp o inténtalo más tarde.';
  end if;
  insert into public.intentos (origen) values (v_origen);
end $$;

/** Gramos, unidades o bolsitas que gasta una presentación; null si el producto no se vende así. */
create function public.equivale(p public.productos, p_unidad text) returns int
language sql immutable set search_path = '' as $$
  select case
    when p_unidad = 'kg' and p.modo in ('kg', 'kgbolsita') then 1000
    when p_unidad = 'bolsita' and p.modo = 'kgbolsita' then p."gramosBolsita"
    when p_unidad = p.modo then 1 end
$$;

create function public.texto_stock(p_modo text, p_base int) returns text
language sql immutable set search_path = '' as $$
  select case when p_modo in ('kg', 'kgbolsita') then trim_scale(p_base / 1000.0) || ' kg'
    when p_modo = 'bolsita' then p_base || case when p_base = 1 then ' bolsita' else ' bolsitas' end
    else p_base || case when p_base = 1 then ' unidad' else ' unidades' end end
$$;

/** Convierte [{productoId, unidad, cantidad}] en líneas con nombre, precio e importe reales de la base. */
create function public.armar_items(p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_lineas jsonb := '[]'; r record; p public.productos; v_eq int; v_base numeric; v_precio numeric;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agrega al menos un producto';
  end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'Demasiados productos en una sola operación'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i where coalesce(i ->> 'cantidad', '') !~ '^[0-9]{1,5}([.][0-9]{1,3})?$' or (i ->> 'cantidad')::numeric = 0) then
    raise exception 'Hay una cantidad que no es válida';
  end if;
  for r in select (i ->> 'productoId')::uuid as id, i ->> 'unidad' as unidad, sum((i ->> 'cantidad')::numeric) as cantidad
             from jsonb_array_elements(p_items) i group by 1, 2 order by min(i ->> 'productoId') loop
    select * into p from public.productos where id = r.id and estado = 'activo';
    v_eq := public.equivale(p, r.unidad);
    if v_eq is null then raise exception 'Un producto ya no está disponible. Actualiza la página.'; end if;
    v_base := r.cantidad * v_eq;
    if v_base <> trunc(v_base) or (r.unidad <> 'kg' and r.cantidad <> trunc(r.cantidad)) then
      raise exception 'La cantidad de «%» debe ser entera', p.nombre;
    end if;
    v_precio := case when r.unidad = 'bolsita' and p.modo = 'kgbolsita' then p."precioBolsita" else p.precio end;
    v_lineas := v_lineas || jsonb_build_object('productoId', p.id, 'nombre', p.nombre, 'codigo', p.codigo, 'unidad', r.unidad, 'precio', v_precio,
      'cantidad', trim_scale(r.cantidad), 'base', v_base::int, 'importe', round(v_precio * r.cantidad, 2));
  end loop;
  return v_lineas;
end $$;

create function public.subtotal_de(p_items jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select sum((i ->> 'importe')::numeric) from jsonb_array_elements(p_items) i
$$;

/** Costo de hoy de cada línea, en el mismo orden. */
create function public.costos_de(p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(coalesce(round((i ->> 'base')::int * p.costo / case when p.modo in ('kg', 'kgbolsita') then 1000 else 1 end, 4), 0) order by n), '[]')
    from jsonb_array_elements(p_items) with ordinality t (i, n) left join public.productos p on p.id = (i ->> 'productoId')::uuid
$$;

create function public.costo_de(p_costos jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(round(sum(x::numeric), 2), 0) from jsonb_array_elements_text(p_costos) x
$$;

/** p_signo -1 descuenta, +1 suma. Recorre por id para que dos operaciones a la vez no se bloqueen entre sí. */
create function public.mover_stock(p_items jsonb, p_signo int, p_motivo text, p_usuario text) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; v public.productos;
begin
  for r in select (i ->> 'productoId')::uuid as id, min(i ->> 'nombre') as nombre, sum((i ->> 'base')::int)::int as base
             from jsonb_array_elements(p_items) i where i ->> 'productoId' is not null group by 1 order by 1 loop
    select * into v from public.productos where id = r.id for update;
    if not found then
      if p_signo > 0 then continue; end if;
      raise exception 'El producto «%» ya no existe', r.nombre;
    end if;
    if v.stock + p_signo * r.base < 0 then
      raise exception 'Solo hay % de «%»', public.texto_stock(v.modo, v.stock), r.nombre;
    end if;
    update public.productos set stock = v.stock + p_signo * r.base where id = r.id;
    insert into public.movimientos ("productoId", tipo, cantidad, "stockResultante", motivo, usuario)
    values (r.id, case when p_signo > 0 then 'entrada' else 'salida' end, r.base, v.stock + p_signo * r.base, p_motivo, p_usuario);
  end loop;
end $$;

/** Revisa [{metodo, monto}]: medios válidos, sin repetir, y que sumen exactamente el total. Fiar solo vale en ventas. */
create function public.revisar_pagos(p_pagos jsonb, p_total numeric, p_fiar boolean default false) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v_suma numeric;
begin
  if p_total = 0 then return '[]'; end if;
  if jsonb_typeof(p_pagos) is distinct from 'array' or jsonb_array_length(p_pagos) = 0 then raise exception 'Indica con qué se paga'; end if;
  if exists (select 1 from jsonb_array_elements(p_pagos) i
              where coalesce(i ->> 'metodo', '') not in ('efectivo', 'yape', 'plin', 'tarjeta', 'transferencia', case when p_fiar then 'fiado' else 'efectivo' end)
                 or coalesce(i ->> 'monto', '') !~ '^[0-9]{1,8}([.][0-9]{1,2})?$' or (i ->> 'monto')::numeric = 0)
     or (select count(*) <> count(distinct i ->> 'metodo') from jsonb_array_elements(p_pagos) i) then
    raise exception 'Revisa los medios de pago';
  end if;
  select sum((i ->> 'monto')::numeric) into v_suma from jsonb_array_elements(p_pagos) i;
  if v_suma <> p_total then
    raise exception 'Los pagos suman S/ % y el total es S/ %', to_char(v_suma, 'FM999999990.00'), to_char(p_total, 'FM999999990.00');
  end if;
  return (select jsonb_agg(jsonb_build_object('metodo', i ->> 'metodo', 'monto', (i ->> 'monto')::numeric)) from jsonb_array_elements(p_pagos) i);
end $$;

/** Céntimos que no se cobran porque el efectivo va en múltiplos de 0.10, siempre a favor del cliente. */
create function public.redondeo_de(p_pagos jsonb, p_total numeric) returns numeric
language plpgsql immutable set search_path = '' as $$
declare v_efectivo numeric := 0; v_suma numeric := 0; v_resto numeric;
begin
  if jsonb_typeof(p_pagos) = 'array' then
    select coalesce(sum((i ->> 'monto')::numeric), 0), coalesce(sum((i ->> 'monto')::numeric) filter (where i ->> 'metodo' = 'efectivo'), 0)
      into v_suma, v_efectivo from jsonb_array_elements(p_pagos) i;
  end if;
  if v_efectivo % 0.10 <> 0 then raise exception 'En efectivo no hay monedas menores a 10 céntimos'; end if;
  v_resto := p_total - v_suma;
  return case when v_resto > 0 and v_resto < 0.10 and (v_efectivo > 0 or v_suma = 0) then v_resto else 0 end;
end $$;

create function public.efectivo_en_caja(p_turno uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select t.inicial + coalesce((select sum(c.efectivo) from public.caja c where c."turnoId" = t.id), 0) from public.turnos t where t.id = p_turno
$$;

/** Anota el dinero en el turno abierto y devuelve ese turno (null si la caja está cerrada). */
create function public.mover_caja(p_tipo text, p_signo int, p_concepto text, p_pagos jsonb, p_usuario text, p_venta uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_turno uuid; v_efectivo numeric; v_monto numeric; v_hay numeric;
begin
  select id into v_turno from public.turnos where cerrado is null for update;
  select coalesce(sum((i ->> 'monto')::numeric) filter (where i ->> 'metodo' <> 'fiado'), 0), coalesce(sum((i ->> 'monto')::numeric) filter (where i ->> 'metodo' = 'efectivo'), 0)
    into v_monto, v_efectivo from jsonb_array_elements(p_pagos) i;
  if v_efectivo > 0 and v_turno is null then raise exception 'La caja está cerrada. Ábrela para mover efectivo.'; end if;
  if p_signo < 0 and v_efectivo > 0 then
    v_hay := public.efectivo_en_caja(v_turno);
    if v_efectivo > v_hay then raise exception 'En el cajón solo hay S/ %', to_char(v_hay, 'FM999999990.00'); end if;
  end if;
  insert into public.caja ("turnoId", tipo, concepto, monto, efectivo, pagos, "ventaId", usuario)
  values (v_turno, p_tipo, p_concepto, p_signo * v_monto, p_signo * v_efectivo, p_pagos, p_venta, p_usuario);
  return v_turno;
end $$;

/** Única forma de cambiar lo que debe un cliente. */
create function public.mover_cuenta(p_cliente uuid, p_tipo text, p_monto numeric, p_concepto text, p_usuario text, p_venta uuid default null, p_pagos jsonb default '[]') returns numeric
language plpgsql security definer set search_path = '' as $$
declare v_deuda numeric;
begin
  select deuda into v_deuda from public.clientes where id = p_cliente for update;
  if not found then raise exception 'El cliente ya no existe'; end if;
  if v_deuda + p_monto < 0 then raise exception 'Este cliente debe S/ %', to_char(v_deuda, 'FM999999990.00'); end if;
  update public.clientes set deuda = v_deuda + p_monto where id = p_cliente;
  insert into public.cuenta ("clienteId", tipo, concepto, monto, saldo, pagos, "ventaId", usuario)
  values (p_cliente, p_tipo, p_concepto, p_monto, v_deuda + p_monto, p_pagos, p_venta, p_usuario);
  return v_deuda + p_monto;
end $$;

create function public.fiado_de(p_pagos jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum((i ->> 'monto')::numeric), 0) from jsonb_array_elements(p_pagos) i where i ->> 'metodo' = 'fiado'
$$;

/** Anota lo fiado de una venta, si hubo. */
create function public.fiar(p_cliente uuid, p_pagos jsonb, p_concepto text, p_usuario text, p_venta uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_fiado numeric := public.fiado_de(p_pagos); v_debe numeric; v_tope numeric;
begin
  if v_fiado = 0 then return; end if;
  if p_cliente is null then raise exception 'Para fiar, elige un cliente registrado'; end if;
  v_debe := public.mover_cuenta(p_cliente, 'fiado', v_fiado, p_concepto, p_usuario, p_venta);
  select "fiadoMaximo" into v_tope from public.tienda;
  if public.mi_rol() <> 'admin' and v_debe > v_tope then
    raise exception 'Quedaría debiendo S/ % y el máximo es S/ %. Pídele a un administrador que lo fíe.', to_char(v_debe, 'FM999999990.00'), to_char(v_tope, 'FM999999990.00');
  end if;
end $$;

create function public.registrar_stock_inicial() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.stock > 0 then
    insert into public.movimientos ("productoId", tipo, cantidad, "stockResultante", motivo, usuario)
    values (new.id, 'entrada', new.stock, new.stock, 'Stock inicial',
            coalesce((select nombre from public.usuarios where id = (select auth.uid())), 'Sistema'));
  end if;
  return new;
end $$;
create trigger productos_stock_inicial after insert on public.productos
  for each row execute function public.registrar_stock_inicial();

-- ───────────── Operaciones ─────────────

/** Pública: la llama la tienda sin iniciar sesión. Precios, cupón y envío se calculan aquí. */
create function public.crear_pedido(
  p_nombre text, p_telefono text, p_notas text, p_cupon text, p_items jsonb, p_clave uuid default null
) returns public.pedidos
language plpgsql security definer set search_path = '' as $$
declare
  v_tel text := public.celular(p_telefono);
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_cupon text := upper(btrim(coalesce(p_cupon, '')));
  v_hoy date := (now() at time zone 'America/Lima')::date;
  v_items jsonb; v_sub numeric; v_desc numeric := 0;
  v_promo public.promociones; v_pedido public.pedidos; v_ya uuid; r record;
begin
  v_ya := public.ya_hecha(p_clave, concat_ws('|', p_nombre, p_telefono, p_notas, p_cupon, p_items));
  if v_ya is not null then select * into v_pedido from public.pedidos where id = v_ya; return v_pedido; end if;
  if v_nombre = '' then raise exception 'Escribe tu nombre'; end if;
  if length(v_tel) not between 9 and 15 then raise exception 'Escribe un número de celular válido'; end if;
  if length(v_nombre) > 120 or length(coalesce(p_notas, '')) > 500 then
    raise exception 'Uno de los textos es demasiado largo';
  end if;

  -- shortcut: freno por conexión y por celular; si aun así hay abuso, agregar captcha.
  if public.mi_rol() is null then perform public.frenar('pedido', 10); end if;
  perform pg_advisory_xact_lock(hashtext(v_tel));
  if (select count(*) from public.pedidos where "clienteTelefono" = v_tel and estado = 'pendiente') >= 5 then
    raise exception 'Ya tienes varios pedidos pendientes. Escríbenos para confirmarlos.';
  end if;

  v_items := public.armar_items(p_items);
  for r in select p.nombre, p.modo, p.stock from public.productos p
             join (select (i ->> 'productoId')::uuid as id, sum((i ->> 'base')::int) as base from jsonb_array_elements(v_items) i group by 1) x on x.id = p.id
            where p.stock < x.base loop
    raise exception 'Solo quedan % de «%»', public.texto_stock(r.modo, r.stock), r.nombre;
  end loop;
  v_sub := public.subtotal_de(v_items);

  if v_cupon <> '' then
    select * into v_promo from public.promociones where codigo = v_cupon and activa for update;
    if not found then raise exception 'El cupón no existe o no está activo'; end if;
    if v_hoy not between v_promo."fechaInicio" and v_promo."fechaFin" then raise exception 'El cupón no está vigente'; end if;
    if v_promo."limiteUsos" > 0 and v_promo.usos >= v_promo."limiteUsos" then raise exception 'El cupón ya alcanzó su límite de usos'; end if;
    if v_sub < v_promo."minimoCompra" then raise exception 'Cupón válido en compras desde S/ %', v_promo."minimoCompra"; end if;
    v_desc := least(v_sub, round(case when v_promo.tipo = 'porcentaje' then v_sub * v_promo.valor / 100 else v_promo.valor end, 2));
  end if;

  -- El cupón se aparta desde ya, para no pasar su límite; vuelve si se cancela. El cliente se registra cuando alguien toma el pedido.
  update public.promociones set usos = usos + 1 where id = v_promo.id;
  insert into public.pedidos ("clienteNombre", "clienteTelefono", items, subtotal, descuento, total, cupon, notas)
  values (v_nombre, v_tel, v_items, v_sub, v_desc, v_sub - v_desc, nullif(v_cupon, ''), btrim(coalesce(p_notas, '')))
  returning * into v_pedido;
  update public.operaciones set resultado = v_pedido.id where clave = p_clave;
  return v_pedido;
end $$;

/** Tomar (preparando), entregar y cobrar, o cancelar. Para dejarlo listo está pedido_listo. */
create function public.cambiar_estado_pedido(p_id uuid, p_estado text, p_pagos jsonb default null) returns public.pedidos
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := public.exigir_rol('admin', 'especial', 'vendedor');
  v public.pedidos; v_items jsonb; v_pagos jsonb; v_red numeric; v_venta public.ventas;
begin
  select * into v from public.pedidos where id = p_id for update;
  if not found then raise exception 'El pedido ya no existe'; end if;
  if v.estado in ('entregado', 'cancelado') then raise exception 'Este pedido ya está cerrado'; end if;
  select jsonb_agg(i) into v_items from jsonb_array_elements(v.items) i where (i ->> 'base')::int > 0;

  if p_estado = 'preparando' then
    if v.estado <> 'pendiente' then raise exception 'Este pedido ya lo tomó %', v.atiende; end if;
    v.atiende := v_usuario;
    insert into public.clientes (nombre, telefono, notas) values (v."clienteNombre", v."clienteTelefono", 'Registrado desde la tienda web')
    on conflict (telefono) where telefono <> '' do nothing;
    select id into v."clienteId" from public.clientes where telefono = v."clienteTelefono";
  elsif p_estado = 'cancelado' then
    if v.estado = 'listo' then perform public.mover_stock(v_items, 1, 'Pedido ' || v.codigo || ' cancelado', v_usuario); end if;
    update public.promociones set usos = greatest(0, usos - 1) where codigo = v.cupon;
  elsif p_estado = 'entregado' then
    if v.estado <> 'listo' then raise exception 'Primero marca el pedido como listo'; end if;
    v_red := public.redondeo_de(p_pagos, v.total);
    v_pagos := public.revisar_pagos(p_pagos, v.total - v_red, true);
    insert into public.ventas (codigo, "clienteId", "clienteNombre", items, subtotal, descuento, redondeo, total, pagos, costo, costos, vendedor, "pedidoId")
    values (public.codigo('V-', nextval('public.venta_seq')), v."clienteId", v."clienteNombre", v_items, v.subtotal, v.descuento, v_red, v.total - v_red, v_pagos, public.costo_de(public.costos_de(v_items)), public.costos_de(v_items), v_usuario, v.id)
    returning * into v_venta;
    perform public.fiar(v."clienteId", v_pagos, 'Pedido ' || v.codigo, v_usuario, v_venta.id);
    perform public.mover_caja('venta', 1, 'Pedido ' || v.codigo, v_pagos, v_usuario, v_venta.id);
  else raise exception 'Estado no válido';
  end if;

  update public.pedidos set estado = p_estado, atiende = v.atiende, "clienteId" = v."clienteId", actualizado = now() where id = p_id returning * into v;
  return v;
end $$;

/** p_hay: cuánto se encontró de cada línea, en el mismo orden. Aquí se descuenta el stock y se recalcula el total. */
create function public.pedido_listo(p_id uuid, p_hay jsonb) returns public.pedidos
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial', 'vendedor'); v public.pedidos; v_items jsonb; v_sub numeric;
begin
  select * into v from public.pedidos where id = p_id for update;
  if not found then raise exception 'El pedido ya no existe'; end if;
  if v.estado <> 'preparando' then raise exception 'Otra persona ya actualizó este pedido. Revisa su estado.'; end if;
  if jsonb_typeof(p_hay) is distinct from 'array' or jsonb_array_length(p_hay) <> jsonb_array_length(v.items)
     or exists (select 1 from jsonb_array_elements_text(p_hay) x where coalesce(x, '') !~ '^[0-9]{1,5}([.][0-9]{1,3})?$') then
    raise exception 'Revisa cuánto encontraste de cada producto';
  end if;
  if exists (select 1 from jsonb_array_elements(v.items) with ordinality as t (i, n), lateral (select (p_hay ->> (n::int - 1))::numeric as hay) h
              where hay > (i ->> 'cantidad')::numeric or (i ->> 'unidad' <> 'kg' and hay <> trunc(hay))) then
    raise exception 'No puede haber más de lo que pidió el cliente ni cantidades partidas';
  end if;
  select jsonb_agg(i || jsonb_build_object('pedida', i -> 'cantidad', 'cantidad', hay,
           'base', ((i ->> 'base')::int * hay / (i ->> 'cantidad')::numeric)::int, 'importe', round((i ->> 'precio')::numeric * hay, 2)) order by n)
    into v_items from jsonb_array_elements(v.items) with ordinality as t (i, n), lateral (select (p_hay ->> (n::int - 1))::numeric as hay) h;
  v_sub := public.subtotal_de(v_items);
  if v_sub = 0 then raise exception 'No se encontró nada. Cancela el pedido y avísale al cliente.'; end if;
  perform public.mover_stock((select jsonb_agg(i) from jsonb_array_elements(v_items) i where (i ->> 'base')::int > 0), -1, 'Pedido ' || v.codigo, v_usuario);
  -- Si faltó algo, el descuento del cupón baja en la misma proporción.
  update public.pedidos set items = v_items, estado = 'listo', atiende = v_usuario, actualizado = now(), subtotal = v_sub,
         descuento = round(v.descuento * v_sub / v.subtotal, 2), total = v_sub - round(v.descuento * v_sub / v.subtotal, 2)
   where id = p_id returning * into v;
  return v;
end $$;

/** Sin p_cliente es un cliente ocasional: nombre y DNI quedan solo en la venta. */
create function public.registrar_venta(
  p_items jsonb, p_descuento numeric, p_pagos jsonb, p_cliente uuid, p_nombre text default '', p_documento text default '', p_clave uuid default null
) returns public.ventas
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := public.exigir_rol('admin', 'especial', 'vendedor');
  v_items jsonb := public.armar_items(p_items);
  v_sub numeric := public.subtotal_de(v_items);
  v_desc numeric := round(least(greatest(coalesce(p_descuento, 0), 0), v_sub), 2);
  v_codigo text;
  v_red numeric; v_ya uuid; v_tope numeric;
  v_nombre text := left(btrim(coalesce(p_nombre, '')), 120);
  v_doc text := btrim(coalesce(p_documento, ''));
  v public.ventas;
begin
  v_ya := public.ya_hecha(p_clave, concat_ws('|', p_items, p_descuento, p_pagos, p_cliente, p_nombre, p_documento));
  if v_ya is not null then select * into v from public.ventas where id = v_ya; v.costo := 0; v.costos := '[]'; return v; end if;
  select "descuentoMaximo" into v_tope from public.tienda;
  if public.mi_rol() <> 'admin' and v_desc > round(v_sub * v_tope / 100, 2) then
    raise exception 'Tu descuento máximo es %', trim_scale(v_tope) || ' %. Pídele a un administrador que lo cobre.';
  end if;
  if p_cliente is not null then
    select nombre, documento into v_nombre, v_doc from public.clientes where id = p_cliente;
    if not found then raise exception 'El cliente seleccionado no existe'; end if;
  elsif v_doc <> '' and v_doc !~ '^\d{8}$' then raise exception 'El DNI debe tener 8 dígitos';
  elsif v_doc <> '' and v_nombre = '' then raise exception 'Escribe el nombre del cliente o búscalo por su DNI';
  end if;
  if not exists (select 1 from public.turnos where cerrado is null) then raise exception 'Abre la caja para vender'; end if;
  v_red := public.redondeo_de(p_pagos, v_sub - v_desc);
  p_pagos := public.revisar_pagos(p_pagos, v_sub - v_desc - v_red, true);
  v_codigo := public.codigo('V-', nextval('public.venta_seq'));
  insert into public.ventas (codigo, "clienteId", "clienteNombre", "clienteDocumento", items, subtotal, descuento, redondeo, total, pagos, costo, costos, vendedor)
  values (v_codigo, p_cliente, coalesce(nullif(v_nombre, ''), 'Consumidor final'), v_doc,
          v_items, v_sub, v_desc, v_red, v_sub - v_desc - v_red, p_pagos, public.costo_de(public.costos_de(v_items)), public.costos_de(v_items), v_usuario)
  returning * into v;
  perform public.mover_stock(v_items, -1, 'Venta ' || v_codigo, v_usuario);
  perform public.fiar(p_cliente, p_pagos, 'Venta ' || v_codigo, v_usuario, v.id);
  -- Si alguien cerró la caja en este instante, la venta entera se deshace.
  if public.mover_caja('venta', 1, 'Venta ' || v_codigo, p_pagos, v_usuario, v.id) is null then raise exception 'Abre la caja para vender'; end if;
  update public.operaciones set resultado = v.id where clave = p_clave;
  -- El costo no sale en la respuesta: quien vende puede no tener permiso para verlo.
  v.costo := 0; v.costos := '[]';
  return v;
end $$;

create function public.anular_venta(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin'); v public.ventas; v_fiado numeric;
begin
  select * into v from public.ventas where id = p_id for update;
  if not found then raise exception 'La venta ya no existe'; end if;
  if v.anulada then raise exception 'La venta ya está anulada'; end if;
  if exists (select 1 from jsonb_array_elements(v.items) i where i ? 'devuelta') then raise exception 'Esta venta ya tiene devoluciones. Usa «Devolver» para lo que falta.'; end if;
  v_fiado := public.fiado_de(v.pagos);
  update public.ventas set anulada = true where id = p_id;
  if v."pedidoId" is not null then
    update public.pedidos set estado = 'cancelado', actualizado = now() where id = v."pedidoId";
    update public.promociones set usos = greatest(0, usos - 1) where codigo = (select cupon from public.pedidos where id = v."pedidoId");
  end if;
  perform public.mover_stock(v.items, 1, 'Anulación ' || v.codigo, v_usuario);
  if v_fiado > 0 then
    if (select deuda from public.clientes where id = v."clienteId" for update) < v_fiado then
      raise exception 'El cliente ya pagó parte de este fiado. Usa «Devolver» para elegir cómo se le devuelve.';
    end if;
    perform public.mover_cuenta(v."clienteId", 'anulacion', -v_fiado, 'Anulación ' || v.codigo, v_usuario, v.id);
  end if;
  -- El dinero se devuelve por los mismos medios con los que se cobró.
  perform public.mover_caja('anulacion', -1, 'Anulación ' || v.codigo, v.pagos, v_usuario, v.id);
end $$;

/**
 * El cliente trae de vuelta parte de una venta. p_items: [{linea, cantidad, vuelve}], con la línea contada desde 0;
 * `vuelve` false es lo malogrado, que no regresa al stock. Si la venta fue fiada, primero baja la deuda y el resto se devuelve con p_metodo.
 */
create function public.devolver(p_venta uuid, p_items jsonb, p_metodo text, p_motivo text, p_clave uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := public.exigir_rol('admin', 'especial'); v_motivo text := left(btrim(coalesce(p_motivo, '')), 120);
  v public.ventas; r record; v_it jsonb; v_cant numeric; v_ya numeric; v_vuelven jsonb := '[]'; v_que text[] := '{}'; v_costo numeric := 0;
  v_total numeric; v_deuda numeric := 0; v_resta numeric; v_dinero numeric; v_pagos jsonb;
begin
  if public.ya_hecha(p_clave, concat_ws('|', p_venta, p_items, p_metodo, p_motivo)) is not null then return; end if;
  update public.operaciones set resultado = clave where clave = p_clave;
  if v_motivo = '' then raise exception 'Escribe por qué lo devuelve'; end if;
  select * into v from public.ventas where id = p_venta for update;
  if not found or v.anulada then raise exception 'Esta venta está anulada'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Marca qué devuelve'; end if;
  for r in select (i ->> 'linea')::int as n, (i ->> 'cantidad')::numeric as q, coalesce((i ->> 'vuelve')::boolean, true) as vuelve from jsonb_array_elements(p_items) i loop
    v_it := case when r.n >= 0 then v.items -> r.n end;
    v_cant := (v_it ->> 'cantidad')::numeric; v_ya := coalesce((v_it ->> 'devuelta')::numeric, 0);
    if v_it is null or r.q is null or r.q <= 0 or r.q <> round(r.q, 3) or v_ya + r.q > v_cant or (v_it ->> 'unidad' <> 'kg' and r.q % 1 <> 0) then
      raise exception 'Revisa cuánto devuelve: no puede ser más de lo que se vendió';
    end if;
    if r.vuelve then
      v_vuelven := v_vuelven || jsonb_build_object('productoId', v_it ->> 'productoId', 'nombre', v_it ->> 'nombre',
        'base', (round((v_it ->> 'base')::int * (v_ya + r.q) / v_cant) - round((v_it ->> 'base')::int * v_ya / v_cant))::int);
      v_costo := v_costo + coalesce((v.costos ->> r.n)::numeric, 0) * r.q / v_cant;
      v_it := v_it || jsonb_build_object('repuesta', trim_scale(coalesce((v_it ->> 'repuesta')::numeric, 0) + r.q));
    end if;
    v.items := jsonb_set(v.items, array[r.n::text], v_it || jsonb_build_object('devuelta', trim_scale(v_ya + r.q)));
    v_que := v_que || (v_it ->> 'nombre');
  end loop;

  -- Se devuelve lo que de verdad pagó, con el descuento repartido. Se calcula sobre todo lo devuelto para no perder céntimos.
  select greatest(0, round(coalesce(v.total * sum((i ->> 'importe')::numeric * coalesce((i ->> 'devuelta')::numeric, 0) / (i ->> 'cantidad')::numeric) / nullif(v.subtotal, 0), 0), 2) - v.devuelto)
    into v_total from jsonb_array_elements(v.items) i;
  perform public.mover_stock(v_vuelven, 1, 'Devolución ' || v.codigo, v_usuario);
  if public.fiado_de(v.pagos) > 0 then select deuda into v_deuda from public.clientes where id = v."clienteId" for update; end if;
  v_resta := least(v_total, v_deuda);
  v_dinero := v_total - v_resta;
  -- En efectivo se redondea a 10 céntimos a favor del cliente, sin pasar de lo que pagó.
  if p_metodo = 'efectivo' then v_dinero := round(least(ceil(v_dinero * 10) / 10, floor((v.total - v.devuelto - v_resta) * 10) / 10), 2); end if;
  v_pagos := public.revisar_pagos(jsonb_build_array(jsonb_build_object('metodo', p_metodo, 'monto', v_dinero)), v_dinero);
  if v_resta > 0 then
    perform public.mover_cuenta(v."clienteId", 'devolucion', -v_resta, 'Devolución ' || v.codigo, v_usuario, v.id);
    v_pagos := v_pagos || jsonb_build_object('metodo', 'fiado', 'monto', v_resta);
  end if;
  if v_resta + v_dinero > 0 then
    perform public.mover_caja('reembolso', -1, 'Devolución ' || v.codigo || ': ' || array_to_string(v_que, ', ') || '. ' || v_motivo, v_pagos, v_usuario, v.id);
  end if;
  update public.ventas set items = v.items, devuelto = devuelto + v_resta + v_dinero, costo = greatest(0, costo - round(v_costo, 2)) where id = p_venta;
end $$;

/** El cliente paga lo que debe, todo o una parte. En efectivo se perdonan los céntimos sueltos, igual que al vender. */
create function public.pagar_fiado(p_cliente uuid, p_monto numeric, p_pagos jsonb, p_clave uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial', 'vendedor'); v_monto numeric := round(p_monto, 2);
begin
  if public.ya_hecha(p_clave, concat_ws('|', p_cliente, p_monto, p_pagos)) is not null then return; end if;
  update public.operaciones set resultado = clave where clave = p_clave;
  if v_monto is null or v_monto <= 0 then raise exception 'Escribe cuánto paga'; end if;
  p_pagos := public.revisar_pagos(p_pagos, v_monto - public.redondeo_de(p_pagos, v_monto));
  perform public.mover_cuenta(p_cliente, 'pago', -v_monto, 'Pago', v_usuario, null, p_pagos);
  perform public.mover_caja('cobro', 1, 'Pago de fiado de ' || (select nombre from public.clientes where id = p_cliente), p_pagos, v_usuario);
end $$;

/** Lo que ya debía en el cuaderno antes de usar el sistema. No es una venta ni mueve la caja. */
create function public.anotar_deuda(p_cliente uuid, p_monto numeric, p_nota text, p_clave uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial'); v_monto numeric := round(p_monto, 2);
begin
  if public.ya_hecha(p_clave, concat_ws('|', p_cliente, p_monto, p_nota)) is not null then return; end if;
  update public.operaciones set resultado = clave where clave = p_clave;
  if v_monto is null or v_monto <= 0 then raise exception 'Escribe cuánto debe'; end if;
  perform public.mover_cuenta(p_cliente, 'anterior', v_monto, coalesce(nullif(left(btrim(p_nota), 120), ''), 'Deuda anterior'), v_usuario);
end $$;

/** Deshace un pago o una deuda anterior mal anotados. */
create function public.anular_cuenta(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin'); v public.cuenta;
begin
  update public.cuenta set anulado = true where id = p_id and not anulado and tipo in ('pago', 'anterior') returning * into v;
  if not found then raise exception 'Eso ya se deshizo'; end if;
  perform public.mover_cuenta(v."clienteId", 'anulacion', -v.monto, 'Se deshizo: ' || v.concepto, v_usuario);
  if v.tipo = 'pago' then
    perform public.mover_caja('cobro', -1, 'Se deshizo un pago de fiado de ' || (select nombre from public.clientes where id = v."clienteId"), v.pagos, v_usuario);
  end if;
end $$;

create function public.abrir_caja(p_inicial numeric) returns public.turnos
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial', 'vendedor'); v public.turnos;
begin
  if p_inicial is null or p_inicial < 0 then raise exception 'Escribe el efectivo con el que empiezas, aunque sea 0'; end if;
  insert into public.turnos (inicial, abrio) values (round(p_inicial, 2), v_usuario) returning * into v;
  return v;
end $$;

create function public.cerrar_caja(p_turno uuid, p_contado numeric, p_motivo text default '') returns public.turnos
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial', 'vendedor'); v public.turnos;
begin
  if p_contado is null or p_contado < 0 then raise exception 'Cuenta el efectivo del cajón'; end if;
  perform 1 from public.turnos where id = p_turno and cerrado is null for update;
  if not found then raise exception 'Esta caja ya se cerró'; end if;
  if round(p_contado, 2) <> public.efectivo_en_caja(p_turno) and btrim(coalesce(p_motivo, '')) = '' then
    raise exception 'La caja no cuadra. Escribe qué pasó para cerrarla.';
  end if;
  update public.turnos set cerrado = now(), cerro = v_usuario, contado = round(p_contado, 2), esperado = public.efectivo_en_caja(p_turno), motivo = left(btrim(coalesce(p_motivo, '')), 200)
   where id = p_turno returning * into v;
  return v;
end $$;

create function public.registrar_egreso(p_concepto text, p_monto numeric, p_pagos jsonb, p_clave uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial'); v_concepto text := left(btrim(coalesce(p_concepto, '')), 120);
begin
  if v_concepto = '' then raise exception 'Escribe en qué se gastó'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'Escribe el monto'; end if;
  if public.ya_hecha(p_clave, concat_ws('|', p_concepto, p_monto, p_pagos)) is not null then return; end if;
  update public.operaciones set resultado = clave where clave = p_clave;
  perform public.mover_caja('egreso', -1, v_concepto, public.revisar_pagos(p_pagos, round(p_monto, 2)), v_usuario);
end $$;

/** Cierra lo tachado de la lista: es un egreso. El stock sube recién al recibir la mercadería. */
create function public.terminar_compra(p_pagos jsonb) returns public.compras
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial'); v_items jsonb; v_total numeric; v_mal text; v public.compras;
begin
  with x as (delete from public.lista where comprado and not oculto returning *)
  select jsonb_agg(jsonb_build_object('productoId', "productoId", 'nombre', nombre, 'empaque', empaque, 'eq', eq, 'cantidad', trim_scale(cantidad), 'costo', costo) order by creado),
         sum(costo), min(nombre) filter (where costo <= 0 or cantidad * eq < 1 or cantidad * eq <> trunc(cantidad * eq))
    into v_items, v_total, v_mal from x;
  if v_items is null then raise exception 'Tacha lo que ya compraste'; end if;
  if v_mal is not null then raise exception 'Revisa la cantidad y el costo de «%»', v_mal; end if;
  p_pagos := public.revisar_pagos(p_pagos, v_total);
  insert into public.compras (items, total, pagos, usuario) values (v_items, v_total, p_pagos, v_usuario) returning * into v;
  perform public.mover_caja('egreso', -1, 'Compra ' || v.codigo, p_pagos, v_usuario);
  return v;
end $$;

/**
 * Recibe mercadería. Con p_compra, p_llego trae cuánto llegó de cada línea, en el mismo orden de la compra.
 * p_extras son productos fuera de la lista [{productoId, empaque, eq, cantidad, costo}] y se pagan con p_pagos.
 */
/** Costo promedio: mezcla lo que ya había con lo que acaba de entrar. Se llama después de sumar el stock. */
create function public.promediar_costo(p_producto uuid, p_base int, p_pagado numeric) returns void
language sql security definer set search_path = '' as $$
  update public.productos p
     -- Sin costo anotado o sin stock anterior, vale el de esta compra.
     set costo = round(case when p.costo = 0 or p.stock <= p_base then p_pagado / p_base * f.x else ((p.stock - p_base) * p.costo / f.x + p_pagado) / p.stock * f.x end, 4)
    from (select case when modo in ('kg', 'kgbolsita') then 1000 else 1 end::numeric as x from public.productos where id = p_producto) f
   where p.id = p_producto and p_base > 0;
$$;

create function public.registrar_ingreso(p_compra uuid, p_llego jsonb, p_extras jsonb, p_proveedor text, p_documento text, p_pagos jsonb, p_clave uuid default null) returns public.ingresos
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario text := public.exigir_rol('admin', 'especial');
  v_numero text := '^[0-9]{1,6}([.][0-9]{1,3})?$';
  c public.compras; v public.ingresos; r record;
  v_items jsonb := '[]'; v_extras jsonb; v_pagar numeric := 0; v_pagos jsonb; v_ya uuid;
begin
  v_ya := public.ya_hecha(p_clave, concat_ws('|', p_compra, p_llego, p_extras, p_proveedor, p_documento, p_pagos));
  if v_ya is not null then select * into v from public.ingresos where id = v_ya; return v; end if;
  p_llego := coalesce(p_llego, '[]'); p_extras := coalesce(p_extras, '[]');
  if p_compra is not null then
    select * into c from public.compras where id = p_compra for update;
    if not found then raise exception 'La compra ya no existe'; end if;
    if c.recibida is not null then raise exception 'La compra % ya se recibió', c.codigo; end if;
    if jsonb_array_length(p_llego) <> jsonb_array_length(c.items) or exists (select 1 from jsonb_array_elements_text(p_llego) x where coalesce(x, '') !~ v_numero) then
      raise exception 'Revisa cuánto llegó de cada producto. Si no llegó, pon 0';
    end if;
    select jsonb_agg(i || jsonb_build_object('comprado', i -> 'cantidad', 'cantidad', p_llego -> (n::int - 1)) order by n)
      into v_items from jsonb_array_elements(c.items) with ordinality as t (i, n);
    update public.compras set recibida = now() where id = c.id;
    p_proveedor := 'Compra ' || c.codigo;
  elsif jsonb_array_length(p_extras) = 0 then raise exception 'Agrega al menos un producto';
  elsif btrim(coalesce(p_proveedor, '')) = '' then raise exception 'Escribe quién trajo la mercadería';
  end if;

  if jsonb_array_length(p_extras) > 0 then
    if exists (select 1 from jsonb_array_elements(p_extras) i where coalesce(i ->> 'cantidad', '') !~ v_numero or (i ->> 'cantidad')::numeric = 0
        or coalesce(i ->> 'eq', '') !~ '^[1-9][0-9]{0,8}$' or coalesce(i ->> 'costo', '') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' or (i ->> 'costo')::numeric = 0) then
      raise exception 'Revisa las cantidades y los costos';
    end if;
    select jsonb_agg(jsonb_build_object('productoId', p.id, 'nombre', p.nombre, 'empaque', left(i ->> 'empaque', 30), 'eq', (i ->> 'eq')::int,
             'comprado', null, 'cantidad', (i ->> 'cantidad')::numeric, 'costo', (i ->> 'costo')::numeric)), sum((i ->> 'costo')::numeric)
      into v_extras, v_pagar from jsonb_array_elements(p_extras) i join public.productos p on p.id = (i ->> 'productoId')::uuid;
    if v_extras is null or jsonb_array_length(v_extras) <> jsonb_array_length(p_extras) then raise exception 'Un producto ya no existe'; end if;
    v_items := v_items || v_extras;
  end if;
  if exists (select 1 from jsonb_array_elements(v_items) i where (i ->> 'cantidad')::numeric * (i ->> 'eq')::int % 1 <> 0) then
    raise exception 'Hay una cantidad que no es válida';
  end if;
  select jsonb_agg(i || jsonb_build_object('base', ((i ->> 'cantidad')::numeric * (i ->> 'eq')::int)::int)) into v_items from jsonb_array_elements(v_items) i;

  insert into public.ingresos ("compraId", proveedor, documento, items, total, usuario)
  values (p_compra, left(btrim(p_proveedor), 120), left(btrim(coalesce(p_documento, '')), 60), v_items, coalesce(c.total, 0) + v_pagar, v_usuario) returning * into v;
  perform public.mover_stock((select coalesce(jsonb_agg(i), '[]') from jsonb_array_elements(v_items) i where (i ->> 'base')::int > 0), 1, 'Ingreso ' || v.codigo, v_usuario);

  -- Lo pagado corresponde a lo comprado, no a lo que llegó.
  for r in select (i ->> 'productoId')::uuid as id, sum((i ->> 'base')::int)::int as base,
                  sum((i ->> 'costo')::numeric / (coalesce((i ->> 'comprado')::numeric, (i ->> 'cantidad')::numeric) * (i ->> 'eq')::int) * (i ->> 'base')::int) as pagado
             from jsonb_array_elements(v_items) i where i ->> 'productoId' is not null and (i ->> 'base')::int > 0 group by 1 order by 1 loop
    perform public.promediar_costo(r.id, r.base, r.pagado);
    delete from public.lista where "productoId" = r.id and not comprado;
  end loop;
  insert into public.faltantes ("ingresoId", origen, "productoId", nombre, empaque, eq, cantidad, costo)
  select v.id, v.proveedor, p.id, i ->> 'nombre', i ->> 'empaque', (i ->> 'eq')::int, (i ->> 'comprado')::numeric - (i ->> 'cantidad')::numeric,
         round((i ->> 'costo')::numeric * (1 - (i ->> 'cantidad')::numeric / (i ->> 'comprado')::numeric), 2)
    from jsonb_array_elements(v_items) i left join public.productos p on p.id = (i ->> 'productoId')::uuid
   where (i ->> 'comprado')::numeric > (i ->> 'cantidad')::numeric;

  if v_pagar > 0 then
    v_pagos := public.revisar_pagos(p_pagos, v_pagar);
    perform public.mover_caja('egreso', -1, case when p_compra is null then 'Mercadería de ' || v.proveedor else 'Extra de la compra ' || c.codigo end, v_pagos, v_usuario);
  end if;
  update public.operaciones set resultado = v.id where clave = p_clave;
  return v;
end $$;

create function public.ajustar_stock(p_producto uuid, p_tipo text, p_cantidad int, p_motivo text, p_clave uuid default null) returns public.productos
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial'); v public.productos; v_nuevo int;
begin
  select * into v from public.productos where id = p_producto for update;
  if not found then raise exception 'Selecciona un producto'; end if;
  if public.ya_hecha(p_clave, concat_ws('|', p_producto, p_tipo, p_cantidad, p_motivo)) is not null then return v; end if;
  update public.operaciones set resultado = v.id where clave = p_clave;
  if p_cantidad is null or p_cantidad < 0 or (p_cantidad = 0 and p_tipo <> 'ajuste') then raise exception 'Indica una cantidad válida'; end if;
  v_nuevo := case p_tipo when 'entrada' then v.stock + p_cantidad when 'salida' then v.stock - p_cantidad when 'ajuste' then p_cantidad end;
  if v_nuevo is null then raise exception 'Tipo de movimiento no válido'; end if;
  if v_nuevo < 0 then raise exception 'Solo hay %', public.texto_stock(v.modo, v.stock); end if;
  insert into public.movimientos ("productoId", tipo, cantidad, "stockResultante", motivo, usuario)
  values (v.id, p_tipo, case when p_tipo = 'ajuste' then v_nuevo - v.stock else p_cantidad end, v_nuevo,
          coalesce(nullif(btrim(p_motivo), ''), case p_tipo when 'entrada' then 'Entrada manual' when 'salida' then 'Salida manual' else 'Conteo físico' end), v_usuario);
  update public.productos set stock = v_nuevo where id = v.id returning * into v;
  return v;
end $$;

/** Con historial no se borra: se oculta de la tienda. */
create function public.eliminar_producto(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb := jsonb_build_array(jsonb_build_object('productoId', p_id));
begin
  perform public.exigir_rol('admin');
  if exists (select 1 from public.ventas where items @> v_item) or exists (select 1 from public.pedidos where items @> v_item)
     or exists (select 1 from public.compras where items @> v_item) or exists (select 1 from public.ingresos where items @> v_item) then
    update public.productos set estado = 'inactivo' where id = p_id;
    return 'inactivado';
  end if;
  delete from public.productos where id = p_id;
  return 'eliminado';
end $$;

/** El proveedor trajo lo que faltaba, devolvió el dinero o ya no llegará. Se puede resolver por partes. */
create function public.resolver_faltante(p_id uuid, p_como text, p_cantidad numeric, p_metodo text, p_clave uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin', 'especial'); f public.faltantes; v_costo numeric; v_base numeric;
begin
  if public.ya_hecha(p_clave, concat_ws('|', p_id, p_como, p_cantidad, p_metodo)) is not null then return; end if;
  update public.operaciones set resultado = clave where clave = p_clave;
  select * into f from public.faltantes where id = p_id for update;
  if not found or f.cantidad = 0 then raise exception 'Eso ya se resolvió'; end if;
  v_base := p_cantidad * f.eq;
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > f.cantidad or v_base % 1 <> 0 then raise exception 'Revisa la cantidad'; end if;
  v_costo := round(f.costo * p_cantidad / f.cantidad, 2);
  if p_como = 'llego' then
    if f."productoId" is not null then
      perform public.mover_stock(jsonb_build_array(jsonb_build_object('productoId', f."productoId", 'nombre', f.nombre, 'base', v_base::int)), 1, 'Llegó lo que faltaba: ' || f.origen, v_usuario);
      perform public.promediar_costo(f."productoId", v_base::int, v_costo);
    end if;
  elsif p_como = 'devolvio' then
    perform public.mover_caja('devolucion', 1, 'Devolvieron el dinero de ' || f.nombre || ' (' || f.origen || ')',
      public.revisar_pagos(jsonb_build_array(jsonb_build_object('metodo', p_metodo, 'monto', v_costo)), v_costo), v_usuario);
  elsif p_como is distinct from 'perdido' then raise exception 'Indica qué pasó';
  end if;
  update public.faltantes set cantidad = cantidad - p_cantidad, costo = costo - v_costo, como = p_como, usuario = v_usuario, resuelto = now() where id = p_id;
end $$;

-- ───────────── Resúmenes ─────────────
-- Se calculan aquí para que el teléfono no tenga que descargar todo el historial.

create function public.costos_productos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_rol('admin', 'especial');
  return (select coalesce(jsonb_object_agg(id, costo), '{}') from public.productos where costo > 0);
end $$;

create function public.costos_ventas(p_desde timestamptz, p_hasta timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_rol('admin', 'especial');
  return (select coalesce(jsonb_object_agg(id, costo), '{}') from public.ventas where fecha >= p_desde and fecha < p_hasta);
end $$;

create function public.compras_de_clientes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_rol('admin', 'especial', 'vendedor');
  return (select coalesce(jsonb_object_agg(id, x), '{}') from (select "clienteId" as id, jsonb_build_object('n', count(*), 'total', sum(total - devuelto), 'ultima', max(fecha)) as x
            from public.ventas where "clienteId" is not null and not anulada group by 1) c);
end $$;

/** Reporte de [p_desde, p_hasta), con lo vendido en el periodo anterior desde p_antes. */
create function public.reporte(p_desde timestamptz, p_hasta timestamptz, p_antes timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_rol('admin', 'especial');
  return (with v as materialized (select *, total - devuelto as neto from public.ventas where not anulada and fecha >= p_desde and fecha < p_hasta),
    -- Lo que dejó cada producto: su parte del total ya con descuento y sin lo devuelto, menos lo que costó ese día.
    x as (select i ->> 'productoId' as id, min(i ->> 'nombre') as nombre,
        sum((i ->> 'base')::int * (1 - dev / cant))::int as base,
        round(sum((i ->> 'importe')::numeric * (1 - dev / cant) * coalesce(v.total / nullif(v.subtotal, 0), 0)), 2) as total,
        round(sum(coalesce((v.costos ->> (n::int - 1))::numeric, 0) * (1 - coalesce((i ->> 'repuesta')::numeric, 0) / cant)), 2) as costo,
        bool_or(coalesce((v.costos ->> (n::int - 1))::numeric, 0) = 0) as sin
      from v, jsonb_array_elements(v.items) with ordinality t (i, n), lateral (select (i ->> 'cantidad')::numeric as cant, coalesce((i ->> 'devuelta')::numeric, 0) as dev) c group by 1)
    select jsonb_build_object(
      'n', (select count(*) from v), 'total', (select coalesce(sum(neto), 0) from v), 'costo', (select coalesce(sum(costo), 0) from v),
      'descuentos', (select coalesce(sum(descuento), 0) from v), 'reembolsos', (select coalesce(sum(devuelto), 0) from v),
      'antes', (select coalesce(sum(total - devuelto), 0) from public.ventas where not anulada and fecha >= p_antes and fecha < p_desde),
      'egresos', (select coalesce(-sum(monto), 0) from public.caja where tipo = 'egreso' and fecha >= p_desde and fecha < p_hasta),
      'devueltos', (select coalesce(sum(monto), 0) from public.caja where tipo = 'devolucion' and fecha >= p_desde and fecha < p_hasta),
      'dias', (select coalesce(jsonb_object_agg(dia, d), '{}') from (select (fecha at time zone 'America/Lima')::date as dia, jsonb_build_object('n', count(*), 'total', sum(neto)) as d from v group by 1) d),
      'medios', (select coalesce(jsonb_object_agg(m, s), '{}') from (select m, sum(s) as s from (
          select i ->> 'metodo' as m, (i ->> 'monto')::numeric as s from v, jsonb_array_elements(v.pagos) i
          union all select i ->> 'metodo', -(i ->> 'monto')::numeric from public.caja c join v on v.id = c."ventaId", jsonb_array_elements(c.pagos) i where c.tipo = 'reembolso') p group by 1) d),
      'personas', (select coalesce(jsonb_agg(jsonb_build_object('nombre', vendedor, 'n', s, 'descuentos', d) order by s desc), '[]') from (select vendedor, sum(neto) as s, sum(descuento) as d from v group by 1) d),
      'top', (select coalesce(jsonb_agg(to_jsonb(d) - 'sin'), '[]') from (select * from x where total > 0 order by total desc limit 8) d),
      'ganan', (select coalesce(jsonb_agg(to_jsonb(d) - 'sin'), '[]') from (select * from x where not sin and total > costo order by total - costo desc limit 8) d),
      'pierden', (select coalesce(jsonb_agg(to_jsonb(d) - 'sin'), '[]') from (select * from x where not sin and total < costo order by total - costo limit 8) d),
      'sinCosto', (select count(*) from x where sin)));
end $$;

/** Pública: el cliente mira cómo va su pedido con el enlace que recibió. El id no se puede adivinar; aun así no sale su celular. */
create function public.ver_pedido(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('codigo', codigo, 'nombre', split_part("clienteNombre", ' ', 1), 'estado', estado, 'items', items, 'descuento', descuento, 'total', total, 'fecha', fecha, 'actualizado', actualizado)
    from public.pedidos where id = p_id and fecha > now() - interval '30 days'
$$;

-- ───────────── Libro de Reclamaciones ─────────────

/** Pública, como crear_pedido. Devuelve la hoja para que el consumidor la imprima. */
create function public.registrar_reclamo(p jsonb, p_clave uuid default null) returns public.reclamos
language plpgsql security definer set search_path = '' as $$
declare v public.reclamos; v_ya uuid; k text;
begin
  v_ya := public.ya_hecha(p_clave, p::text);
  if v_ya is not null then select * into v from public.reclamos where id = v_ya; return v; end if;
  foreach k in array array['nombre', 'documento', 'domicilio', 'telefono', 'email', 'descripcion', 'detalle', 'pedido'] loop
    if btrim(coalesce(p ->> k, '')) = '' then raise exception 'Completa todos los datos de la hoja'; end if;
  end loop;
  if exists (select 1 from jsonb_each_text(p) where length(value) > 2000) then raise exception 'Uno de los textos es demasiado largo'; end if;
  if p ->> 'email' !~ '^[^@\s]+@[^@\s]+[.][^@\s]+$' then raise exception 'Revisa tu correo'; end if;
  if coalesce(p ->> 'monto', '') !~ '^([0-9]{1,7}([.][0-9]{1,2})?)?$' then raise exception 'Revisa el monto'; end if;
  if public.mi_rol() is null then perform public.frenar('reclamo', 5); end if;
  insert into public.reclamos (tipo, nombre, documento, domicilio, telefono, email, apoderado, bien, monto, descripcion, detalle, pedido)
  values (p ->> 'tipo', btrim(p ->> 'nombre'), btrim(p ->> 'documento'), btrim(p ->> 'domicilio'), btrim(p ->> 'telefono'), btrim(p ->> 'email'), btrim(coalesce(p ->> 'apoderado', '')),
          p ->> 'bien', nullif(p ->> 'monto', '')::numeric, btrim(p ->> 'descripcion'), btrim(p ->> 'detalle'), btrim(p ->> 'pedido')) returning * into v;
  update public.operaciones set resultado = v.id where clave = p_clave;
  return v;
end $$;

create function public.responder_reclamo(p_id uuid, p_respuesta text) returns public.reclamos
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := public.exigir_rol('admin'); v public.reclamos;
begin
  if btrim(coalesce(p_respuesta, '')) = '' then raise exception 'Escribe la respuesta'; end if;
  update public.reclamos set respuesta = left(btrim(p_respuesta), 2000), respondio = v_usuario, respondido = now() where id = p_id and respondido is null returning * into v;
  if not found then raise exception 'Este reclamo ya fue respondido'; end if;
  return v;
end $$;

-- ───────────── Permisos ─────────────

alter table public.usuarios enable row level security;
alter table public.tienda enable row level security;
alter table public.categorias enable row level security;
alter table public.productos enable row level security;
alter table public.clientes enable row level security;
alter table public.promociones enable row level security;
alter table public.pedidos enable row level security;
alter table public.ventas enable row level security;
alter table public.movimientos enable row level security;
alter table public.empaques enable row level security;
alter table public.turnos enable row level security;
alter table public.caja enable row level security;
alter table public.lista enable row level security;
alter table public.compras enable row level security;
alter table public.ingresos enable row level security;
alter table public.reclamos enable row level security;
alter table public.faltantes enable row level security;
alter table public.cuenta enable row level security;
alter table public.operaciones enable row level security;
alter table public.intentos enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- El público ve el catálogo, pero nunca el costo de los productos.
grant select on public.categorias, public.promociones to anon;
grant select (id, nombre, eslogan, whatsapp, ruc, direccion, horario, portada) on public.tienda to anon;
grant select (id, codigo, nombre, descripcion, "categoriaId", modo, precio, "precioAnterior", "precioBolsita", "gramosBolsita", stock, imagen, destacado, estado, creado, actualizado)
  on public.productos to anon;

grant select on all tables in schema public to authenticated;
-- El costo no lo ve quien solo vende: se pide con costos_productos() y costos_ventas().
revoke select on public.productos, public.ventas, public.operaciones, public.intentos from authenticated;
grant select (id, codigo, nombre, descripcion, "categoriaId", modo, precio, "precioAnterior", "precioBolsita", "gramosBolsita", stock, imagen, destacado, estado, creado, actualizado, "stockMinimo")
  on public.productos to authenticated;
grant select (id, codigo, "clienteId", "clienteNombre", "clienteDocumento", items, subtotal, descuento, redondeo, total, pagos, vendedor, "pedidoId", devuelto, anulada, fecha, actualizado)
  on public.ventas to authenticated;
grant update (nombre, eslogan, whatsapp, ruc, direccion, horario, portada, "descuentoMaximo", "fiadoMaximo") on public.tienda to authenticated;
grant insert, update, delete on public.categorias, public.promociones, public.empaques, public.lista to authenticated;
-- Sin `deuda`: solo cambia con las funciones.
grant insert (nombre, documento, telefono, email, direccion, notas), update (nombre, documento, telefono, email, direccion, notas), delete on public.clientes to authenticated;
grant insert on public.productos to authenticated;
-- Sin `stock` (solo cambia con las funciones) ni `modo` (cambiaría la unidad en que está guardado el stock).
grant update (codigo, nombre, descripcion, "categoriaId", precio, "precioAnterior", "precioBolsita", "gramosBolsita", costo, "stockMinimo", imagen, destacado, estado)
  on public.productos to authenticated;

grant select, insert, update, delete on all tables in schema public to service_role;

grant execute on function public.mi_rol() to authenticated;
grant execute on function public.crear_pedido(text, text, text, text, jsonb, uuid) to anon, authenticated;
grant execute on function public.cambiar_estado_pedido(uuid, text, jsonb) to authenticated;
grant execute on function public.pedido_listo(uuid, jsonb) to authenticated;
grant execute on function public.registrar_venta(jsonb, numeric, jsonb, uuid, text, text, uuid) to authenticated;
grant execute on function public.abrir_caja(numeric) to authenticated;
grant execute on function public.cerrar_caja(uuid, numeric, text) to authenticated;
grant execute on function public.registrar_egreso(text, numeric, jsonb, uuid) to authenticated;
grant execute on function public.terminar_compra(jsonb) to authenticated;
grant execute on function public.registrar_ingreso(uuid, jsonb, jsonb, text, text, jsonb, uuid) to authenticated;
grant execute on function public.resolver_faltante(uuid, text, numeric, text, uuid) to authenticated;
grant execute on function public.anular_venta(uuid) to authenticated;
grant execute on function public.devolver(uuid, jsonb, text, text, uuid) to authenticated;
grant execute on function public.pagar_fiado(uuid, numeric, jsonb, uuid) to authenticated;
grant execute on function public.anotar_deuda(uuid, numeric, text, uuid) to authenticated;
grant execute on function public.anular_cuenta(uuid) to authenticated;
grant execute on function public.ver_pedido(uuid) to anon, authenticated;
grant execute on function public.ajustar_stock(uuid, text, int, text, uuid) to authenticated;
grant execute on function public.eliminar_producto(uuid) to authenticated;
grant execute on function public.costos_productos() to authenticated;
grant execute on function public.costos_ventas(timestamptz, timestamptz) to authenticated;
grant execute on function public.compras_de_clientes() to authenticated;
grant execute on function public.reporte(timestamptz, timestamptz, timestamptz) to authenticated;
grant execute on function public.registrar_reclamo(jsonb, uuid) to anon, authenticated;
grant execute on function public.responder_reclamo(uuid, text) to authenticated;

create policy "publico ve la tienda" on public.tienda for select to anon, authenticated using (true);
create policy "admin edita la tienda" on public.tienda for update to authenticated using ((select public.mi_rol()) = 'admin');

create policy "cada quien se ve, admin ve a todos" on public.usuarios for select to authenticated
  using (id = (select auth.uid()) or (select public.mi_rol()) = 'admin');

create policy "publico ve categorias activas" on public.categorias for select to anon using (estado = 'activo');
create policy "equipo ve categorias" on public.categorias for select to authenticated using ((select public.mi_rol()) is not null);
create policy "crear categorias" on public.categorias for insert to authenticated with check ((select public.mi_rol()) in ('admin', 'especial'));
create policy "editar categorias" on public.categorias for update to authenticated using ((select public.mi_rol()) in ('admin', 'especial'));
create policy "admin borra categorias" on public.categorias for delete to authenticated using ((select public.mi_rol()) = 'admin');

create policy "publico ve productos activos" on public.productos for select to anon using (estado = 'activo');
create policy "equipo ve productos" on public.productos for select to authenticated using ((select public.mi_rol()) is not null);
create policy "crear productos" on public.productos for insert to authenticated with check ((select public.mi_rol()) in ('admin', 'especial'));
create policy "editar productos" on public.productos for update to authenticated using ((select public.mi_rol()) in ('admin', 'especial'));

create policy "publico ve promociones vigentes" on public.promociones for select to anon
  using (activa and (now() at time zone 'America/Lima')::date between "fechaInicio" and "fechaFin" and ("limiteUsos" = 0 or usos < "limiteUsos"));
create policy "equipo ve promociones" on public.promociones for select to authenticated using ((select public.mi_rol()) is not null);
create policy "admin crea promociones" on public.promociones for insert to authenticated with check ((select public.mi_rol()) = 'admin');
create policy "admin edita promociones" on public.promociones for update to authenticated using ((select public.mi_rol()) = 'admin');
create policy "admin borra promociones" on public.promociones for delete to authenticated using ((select public.mi_rol()) = 'admin');

create policy "equipo ve clientes" on public.clientes for select to authenticated using ((select public.mi_rol()) is not null);
create policy "equipo crea clientes" on public.clientes for insert to authenticated with check ((select public.mi_rol()) is not null);
create policy "equipo edita clientes" on public.clientes for update to authenticated using ((select public.mi_rol()) is not null);
create policy "admin borra clientes" on public.clientes for delete to authenticated using ((select public.mi_rol()) = 'admin');

create policy "equipo ve pedidos" on public.pedidos for select to authenticated using ((select public.mi_rol()) is not null);
create policy "equipo ve ventas" on public.ventas for select to authenticated using ((select public.mi_rol()) is not null);
create policy "equipo ve movimientos" on public.movimientos for select to authenticated using ((select public.mi_rol()) is not null);
create policy "equipo ve turnos" on public.turnos for select to authenticated using ((select public.mi_rol()) is not null);
create policy "equipo ve la cuenta" on public.cuenta for select to authenticated using ((select public.mi_rol()) is not null);
create policy "equipo ve la caja" on public.caja for select to authenticated using ((select public.mi_rol()) is not null);
create policy "manejar empaques" on public.empaques for all to authenticated using ((select public.mi_rol()) in ('admin', 'especial'));
create policy "manejar la lista" on public.lista for all to authenticated using ((select public.mi_rol()) in ('admin', 'especial'));
create policy "ver compras" on public.compras for select to authenticated using ((select public.mi_rol()) in ('admin', 'especial'));
create policy "ver ingresos" on public.ingresos for select to authenticated using ((select public.mi_rol()) in ('admin', 'especial'));

create policy "ver faltantes" on public.faltantes for select to authenticated using ((select public.mi_rol()) in ('admin', 'especial'));
create policy "admin ve reclamos" on public.reclamos for select to authenticated using ((select public.mi_rol()) = 'admin');

-- ───────────── Fotos de productos ─────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos', 'productos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy "equipo sube fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'productos' and (select public.mi_rol()) in ('admin', 'especial'));

-- ───────────── Datos iniciales ─────────────

insert into public.tienda (nombre, eslogan)
values ('Multiventas Alexandra', 'Todo lo que buscas, en un solo lugar.');
