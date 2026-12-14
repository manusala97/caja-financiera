-- Huella liviana para el refresco automático de Caja.
-- En vez de bajar todo movimientos_cc cada 30 s, la app pregunta por esta huella (unos pocos bytes)
-- y solo baja los datos si cambió algo (movimientos nuevos, editados o borrados, u operaciones del día).
-- Correr una vez en el SQL Editor de Supabase. Es de solo lectura: no modifica datos.

create or replace function public.caja_huella(p_dia text)
returns text
language sql
stable
as $$
  select md5(
    coalesce((
      select string_agg(concat_ws('|', id, cliente_id, monto, tipo, moneda, nota, fecha, hora, impacta_caja), ',' order by id)
      from public.movimientos_cc
    ), '')
    || '#' ||
    coalesce((
      select string_agg(concat_ws('|', id, hora, tipo, md5(datos::text)), ',' order by id)
      from public.operaciones
      where dia_id::text = p_dia
    ), '')
  );
$$;

grant execute on function public.caja_huella(text) to anon, authenticated;
