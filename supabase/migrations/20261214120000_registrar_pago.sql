-- 20261214120000_registrar_pago.sql
-- Registrar el pago del mantenimiento desde el panel, con un boton que solo
-- le aparece al usuario de Lambda.
--
-- Va despues de 20261214000000_mantenimiento.sql. Se puede correr dos veces
-- sin romper nada. Desde el SQL Editor se puede seguir registrando con:
--   select public.registrar_pago_servicio();

-- true solo para el usuario de Lambda, con el correo confirmado. Los demas
-- administradores del panel no pueden registrar pagos.
create or replace function public.es_lambda()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.es_admin() and exists (
    select 1 from auth.users usuario
     where usuario.id = (select auth.uid())
       and lower(usuario.email) = 'lautarorodriguezsquicciarini@gmail.com'
  );
$$;

-- Igual que antes, mas "puede_cobrar": si hay que mostrarle el boton.
create or replace function public.estado_servicio()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'No tenés permiso para hacer eso' using errcode = '42501'; end if;
  return (
    select to_jsonb(fila) - 'id' || jsonb_build_object(
             'hoy', public.hoy_argentina(),
             'suspendido', public.servicio_suspendido(),
             'puede_cobrar', public.es_lambda())
      from public.servicio fila where fila.id = 1
  );
end;
$$;

-- Registra un mes pagado: el vencimiento pasa al mismo dia del mes siguiente.
-- "p_vence" es el vencimiento que se esta cobrando (el que se ve en pantalla):
-- si ya no es ese, el pago ya se registro y no se suma otro mes sin querer.
-- Devuelve lo mismo que estado_servicio(), ya actualizado.
create or replace function public.confirmar_pago_servicio(p_vence date)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_lambda() then raise exception 'El pago lo registra Lambda' using errcode = '42501'; end if;
  update public.servicio set vence = (vence + interval '1 month')::date
   where id = 1 and vence = p_vence;
  if not found then raise exception 'Ese pago ya estaba registrado. Recargá la página.'; end if;
  return public.estado_servicio();
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de las funciones (ver la migracion 20261013120000_panel.sql).
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.catalogo_publico() to anon;
