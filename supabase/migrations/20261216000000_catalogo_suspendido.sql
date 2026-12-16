-- 20261216000000_catalogo_suspendido.sql
-- Con el mantenimiento vencido y sin pago registrado, el catalogo publico
-- tampoco funciona: no se ven las fotos y los botones no llevan a ningun lado.
-- Cuando se registra el pago vuelve solo, igual que el panel.
--
--   * catalogo_publico() trae "suspendido" (true/false). Con true la pantalla
--     deja todo el catalogo sin responder, menos el candado para entrar al
--     panel (para pagar y para que Lambda registre el pago).
--   * Las fotos las saca la base: con el servicio suspendido no viaja ninguna
--     direccion, asi que no se pueden ver ni mirando lo que llega.
--
-- Va despues de 20261214000000_mantenimiento.sql. Es catalogo_publico() de
-- 20261117000000_lista_compartir.sql con esas dos cosas agregadas. Si una
-- migracion posterior vuelve a escribir catalogo_publico(), tiene que
-- mantenerlas (npm run probar-base falla si no).
-- Se puede correr dos veces sin romper nada.

create or replace function public.catalogo_publico()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    -- true mientras el mantenimiento esta vencido: la pantalla deja el
    -- catalogo sin botones que anden.
    'suspendido', public.servicio_suspendido(),

    'cotizacion',
      (select cotizacion_dolar from public.configuracion where id = 1),

    'cuotas',
      (select jsonb_build_object('planes', cuotas_planes, 'leyenda', cuotas_leyenda, 'accesorios', cuotas_accesorios,
                            'tarjetas', tarjetas)
         from public.configuracion where id = 1),

    'lista',
      (select lista_compartir from public.configuracion where id = 1),

    'efectivo',
      (select jsonb_build_object('celulares', descuento_efectivo_celulares, 'accesorios', descuento_efectivo_accesorios)
         from public.configuracion where id = 1),

    'celulares',
      coalesce((
        select jsonb_agg(fila)
          from (
            select celular.clave,
                   (array_agg(modelo order by id))[1]    as modelo,
                   (array_agg(capacidad order by id))[1] as capacidad,
                   (array_agg(color order by id))[1]     as color,
                   (array_agg(bateria order by id))[1]   as bateria,
                   (array_agg(detalles order by id))[1]  as detalles,
                   count(*)::int   as cantidad,
                   sum(precio_usd) as suma_precio,
                   (select imagen.url from public.imagenes imagen
                     where imagen.tabla = 'celulares' and imagen.clave = celular.clave
                       and not public.servicio_suspendido()) as imagen
              from public.celulares celular
             where estado = 'disponible' and precio_usd > 0
             group by celular.clave
          ) fila
      ), '[]'::jsonb),

    'accesorios',
      coalesce((
        select jsonb_agg(fila)
          from (
            select accesorio.clave,
                   (array_agg(tipo order by id))[1]     as tipo,
                   (array_agg(modelo order by id))[1]   as modelo,
                   (array_agg(color order by id))[1]    as color,
                   (array_agg(detalles order by id))[1] as detalles,
                   count(*)::int   as cantidad,
                   sum(precio_usd) as suma_precio,
                   (select imagen.url from public.imagenes imagen
                     where imagen.tabla = 'accesorios' and imagen.clave = accesorio.clave
                       and not public.servicio_suspendido()) as imagen
              from public.accesorios accesorio
             where estado = 'disponible' and precio_usd > 0
             group by accesorio.clave
          ) fila
      ), '[]'::jsonb),

    'escalas',
      coalesce((
        select jsonb_agg(fila)
          from (
            select clave, desde, moneda, precio
              from public.escalas_precio escala
             where exists (select 1 from public.accesorios accesorio
                            where accesorio.clave = escala.clave and accesorio.estado = 'disponible')
             order by clave, desde
          ) fila
      ), '[]'::jsonb),

    'combos',
      coalesce((
        select jsonb_agg(fila order by fila.nombre)
          from (
            select 'COMBO|' || combo.id as clave,
                   combo.nombre,
                   string_agg(case when parte.cantidad > 1 then parte.cantidad || ' x ' else '' end || stock.descripcion,
                              ' + ' order by stock.descripcion) as detalle,
                   -- Cuantos combos completos se pueden armar: lo que alcanza la parte mas escasa.
                   min(stock.disponibles / parte.cantidad)::int as cantidad,
                   combo.precio_usd as precio
              from public.combos combo
              join public.combo_partes parte on parte.combo_id = combo.id
              cross join lateral (
                select count(*)::int as disponibles,
                       coalesce((array_agg(concat_ws(' ', accesorio.tipo, nullif(accesorio.modelo, '')) order by accesorio.id))[1], '') as descripcion
                  from public.accesorios accesorio
                 where accesorio.clave = parte.clave and accesorio.estado = 'disponible'
              ) stock
             group by combo.id
            having min(stock.disponibles / parte.cantidad) > 0
          ) fila
      ), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------------
-- Permisos de las funciones (ver la migracion 20261013120000_panel.sql).
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.catalogo_publico() to anon;
