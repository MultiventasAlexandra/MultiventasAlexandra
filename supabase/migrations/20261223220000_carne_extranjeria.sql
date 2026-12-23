-- El documento del cliente puede ser DNI (8 dígitos) o carné de extranjería (9 a 12 letras o números).
-- Cambia solo esa regla en las tres funciones que la usan; si alguna no es la esperada, no se aplica nada.
do $$
declare r record; v_antes text; v_nueva text;
begin
  for r in select * from (values
    ('public.registrar_venta(jsonb,numeric,jsonb,uuid,text,text,uuid)', $q$v_doc !~ '^\d{8}$' then raise exception 'El DNI debe tener 8 dígitos'$q$, $q$v_doc !~ '^(\d{8}|[A-Z0-9]{9,12})$' then raise exception 'El DNI debe tener 8 dígitos, y el carné de extranjería de 9 a 12 letras o números'$q$),
    ('public.subir_venta(uuid,text,integer,jsonb,numeric,jsonb,uuid,text,text,text)', $q$p_documento ~ '^\d{8}$'$q$, $q$p_documento ~ '^(\d{8}|[A-Z0-9]{9,12})$'$q$),
    ('public.mover_ticket(uuid,uuid,jsonb,text,text)', 'left(p_documento, 8)', 'left(p_documento, 12)')
  ) x (f, antes, despues) loop
    v_antes := pg_get_functiondef(r.f::regprocedure);
    v_nueva := replace(v_antes, r.antes, r.despues);
    if v_nueva = v_antes then raise exception 'No se encontró la regla del DNI en %', r.f; end if;
    execute v_nueva;
  end loop;
end $$;
