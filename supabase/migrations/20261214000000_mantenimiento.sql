-- 20261214000000_mantenimiento.sql
-- Cobro del mantenimiento del sistema (Lambda).
--
--   * Desde unos dias antes del vencimiento, el panel muestra un aviso con los
--     datos para transferir.
--   * El dia del vencimiento todavia se puede pagar y el panel anda normal.
--   * Al dia siguiente, si no se registro el pago, el panel queda suspendido:
--     no se puede ver ni cambiar nada hasta registrarlo. No se borra ningun
--     dato y el catalogo publico sigue andando.
--
-- La suspension esta en la base y no solo en la pantalla: aunque alguien
-- toque la pagina o le cambie la fecha a la PC, la base rechaza los cambios.
--
-- Mientras la tabla "servicio" no tenga su fila no se avisa ni se suspende
-- nada. La fila se carga con supabase/datos-de-pago.sql, que NO se sube a
-- GitHub (el repositorio es publico).
--
-- Cuando el cliente paga, en el SQL Editor de Supabase:
--   select public.registrar_pago_servicio();
--
-- Se puede correr dos veces sin romper nada. Si una migracion posterior crea
-- una tabla nueva, tiene que repetir el bloque "La traba" (npm run
-- probar-base falla si alguna tabla quedo sin traba).

create table if not exists public.servicio (
  id         int     primary key default 1 check (id = 1),
  vence      date    not null,                  -- ultimo dia para pagar (el 15)
  monto      numeric check (monto > 0),         -- en pesos (vacio = no se muestra)
  dias_aviso int     not null default 5 check (dias_aviso >= 0),
  cbu        text,
  alias      text,
  cuenta     text,
  titular    text,
  cuil       text,
  banco      text,
  whatsapp   text                               -- para mandar el comprobante (solo digitos, con 549)
);

-- Nadie la lee ni la cambia desde el navegador: se lee con estado_servicio() y
-- se cambia desde el SQL Editor. RLS sin politicas = todo prohibido.
alter table public.servicio enable row level security;
revoke all on table public.servicio from public, anon, authenticated;

-- La fecha de hoy en Argentina (la base trabaja con la hora de Londres).
create or replace function public.hoy_argentina()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date;
$$;

-- true desde el dia siguiente al vencimiento hasta que se registra el pago.
create or replace function public.servicio_suspendido()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select public.hoy_argentina() > vence from public.servicio where id = 1), false);
$$;

-- Lo que necesita el panel para avisar o mostrarse suspendido. null si no hay
-- vencimiento cargado. "hoy" es la fecha de la base, no la de la PC.
create or replace function public.estado_servicio()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'No tenés permiso para hacer eso' using errcode = '42501'; end if;
  return (
    select to_jsonb(fila) - 'id' || jsonb_build_object('hoy', public.hoy_argentina(), 'suspendido', public.servicio_suspendido())
      from public.servicio fila where fila.id = 1
  );
end;
$$;

-- Registra el pago: pasa el vencimiento al mismo dia del mes siguiente y, si
-- estaba suspendido, el panel vuelve a andar. Solo desde el SQL Editor: con
-- una sesion del panel (la que sea) no se puede.
create or replace function public.registrar_pago_servicio()
returns date language plpgsql security definer set search_path = '' as $$
declare
  v_vence date;
begin
  if auth.uid() is not null then raise exception 'El pago lo registra Lambda' using errcode = '42501'; end if;
  update public.servicio set vence = (vence + interval '1 month')::date where id = 1 returning vence into v_vence;
  if v_vence is null then raise exception 'No hay ningún vencimiento cargado'; end if;
  return v_vence;
end;
$$;

-- Rechaza los cambios hechos desde el panel mientras esta suspendido. Lo que
-- se hace desde el SQL Editor no tiene sesion y pasa siempre.
create or replace function public.exigir_servicio_al_dia()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and public.servicio_suspendido() then
    raise exception 'El panel está suspendido por falta de pago del mantenimiento. Se habilita cuando se registra el pago.';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- La traba, en todas las tablas del sistema:
--   * el disparador rechaza cualquier alta, cambio o baja y dice por que;
--   * la politica "restrictiva" no da permisos nuevos: agrega, a los que ya
--     tiene cada tabla, la condicion de estar al dia para poder leerla.
-- catalogo_publico() corre con los permisos de su dueno, asi que los
-- visitantes siguen viendo el catalogo.
-- ---------------------------------------------------------------------------
do $$
declare
  v_tabla text;
begin
  for v_tabla in
    select tablename from pg_catalog.pg_tables where schemaname = 'public' and tablename <> 'servicio'
  loop
    execute format('drop trigger if exists servicio_al_dia on public.%I', v_tabla);
    execute format(
      'create trigger servicio_al_dia before insert or update or delete on public.%I
         for each statement execute function public.exigir_servicio_al_dia()', v_tabla);
    execute format('drop policy if exists servicio_al_dia on public.%I', v_tabla);
    execute format(
      'create policy servicio_al_dia on public.%I as restrictive for all to authenticated
         using ((select not public.servicio_suspendido()))', v_tabla);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de las funciones (ver la migracion 20261013120000_panel.sql).
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.catalogo_publico() to anon;
