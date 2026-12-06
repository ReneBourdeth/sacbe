-- ── ADMIN MODE AND AUDIT FIXES ───────────────────────────────
-- Run in Supabase → SQL Editor after cancelaciones.sql. Then run pruebas.sql again.

-- 1) Unpaid reservations expire: 24 hours after booking, or when the bus leaves.
--    The seat goes back on sale. Without this a reserved seat stayed taken forever, and
--    guests (a new anonymous login per purchase) could hold every seat of a bus.
create or replace function expirar_reservas() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with vencidos as (
    update boletos b set estado = 'expirado'
      from viajes v
     where v.id = b.viaje_id and b.estado = 'reservado'
       and (b.created_at < now() - interval '24 hours' or v.salida <= now())
    returning b.asiento_id
  ), libres as (
    update asientos a set estado = 'disponible'
      from vencidos x where a.id = x.asiento_id
    returning a.viaje_id
  )
  update viajes v set asientos_disp = v.asientos_disp + c.n
    from (select viaje_id, count(*) n from libres group by viaje_id) c
   where v.id = c.viaje_id;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function expirar_reservas() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('expirar-reservas', '*/15 * * * *', 'select public.expirar_reservas()');

-- 2) Booking: the 6-seats-per-trip check and the insert run under one lock per person and
--    trip, so parallel requests can't slip past the limit. Signed-in users and guests
--    (anonymous logins) both book here; unpaid seats now expire (above).
create or replace function reservar_asiento(
  p_viaje_id        uuid,
  p_asiento_id      uuid,
  p_codigo_qr       text,
  p_nombre_pasajero text,
  p_identidad_pas   text,
  p_es_menor        boolean default false,
  p_tutor_nombre    text    default null,
  p_tutor_identidad text    default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_precio numeric(8,2);
  v_boleto uuid;
begin
  if auth.uid() is null then
    raise exception 'LOGIN_REQUERIDO';
  end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || p_viaje_id::text));
  if (select count(*) from boletos
      where usuario_id = auth.uid() and viaje_id = p_viaje_id
        and estado in ('reservado', 'pagado')) >= 6 then
    raise exception 'LIMITE_ASIENTOS';
  end if;

  if coalesce(trim(p_nombre_pasajero), '') = '' or coalesce(trim(p_identidad_pas), '') = '' then
    raise exception 'DATOS_INCOMPLETOS';
  end if;

  -- Price comes from the DB, never from the browser
  select precio into v_precio
  from viajes
  where id = p_viaje_id and estado = 'programado' and salida > now();
  if v_precio is null then
    raise exception 'VIAJE_NO_DISPONIBLE';
  end if;

  -- Take the seat only if it is still free: one statement, so two buyers never get the same seat
  update asientos
     set estado = 'reservado'
   where id = p_asiento_id
     and viaje_id = p_viaje_id
     and estado = 'disponible';
  if not found then
    raise exception 'ASIENTO_OCUPADO';
  end if;

  update viajes
     set asientos_disp = asientos_disp - 1
   where id = p_viaje_id;

  insert into boletos (
    usuario_id, viaje_id, asiento_id, codigo_qr,
    nombre_pasajero, identidad_pas, es_menor,
    tutor_nombre, tutor_identidad, precio_final, estado
  ) values (
    auth.uid(),
    p_viaje_id, p_asiento_id, p_codigo_qr,
    trim(p_nombre_pasajero), trim(p_identidad_pas), p_es_menor,
    p_tutor_nombre, p_tutor_identidad, v_precio, 'reservado'
  )
  returning id into v_boleto;

  return v_boleto;
end;
$$;

-- 3) Boarding check only on the day of the trip: a ticket scanned on another day (by
--    mistake, or for another bus) is no longer burned as "usado".
create or replace function validar_boleto(p_codigo text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_boleto boletos%rowtype;
  v_salida timestamptz;
begin
  select b.* into v_boleto
  from boletos b join viajes v on v.id = b.viaje_id join rutas r on r.id = v.ruta_id
  where b.codigo_qr = trim(p_codigo) and r.empresa_id = mi_empresa()
  for update of b;

  if not found then raise exception 'NO_ENCONTRADO'; end if;
  if v_boleto.estado = 'usado' then raise exception 'YA_USADO'; end if;
  if v_boleto.estado = 'reservado' then raise exception 'NO_PAGADO'; end if;
  if v_boleto.estado <> 'pagado' then raise exception 'NO_VALIDO'; end if;
  select salida into v_salida from viajes where id = v_boleto.viaje_id;
  if (v_salida at time zone 'America/Tegucigalpa')::date <> (now() at time zone 'America/Tegucigalpa')::date then
    raise exception 'OTRO_DIA';
  end if;

  update boletos set estado = 'usado' where id = v_boleto.id;

  return (
    select json_build_object(
      'nombre', v_boleto.nombre_pasajero,
      'asiento', a.numero,
      'salida', v.salida,
      'origen', o.codigo,
      'destino', d.codigo)
    from viajes v
    join rutas r on r.id = v.ruta_id
    join terminales o on o.id = r.origen_id
    join terminales d on d.id = r.destino_id
    join asientos a on a.id = v_boleto.asiento_id
    where v.id = v_boleto.viaje_id
  );
end;
$$;

-- 4) Admin mode. An admin picks a company and the panel works as that company's staff:
--    every staff rule goes through mi_empresa(), so it now returns the admin's chosen
--    company first, then the staff member's own. resumen_empresas() lists all companies.
create table if not exists admins (
  usuario_id     uuid primary key references auth.users(id) on delete cascade,
  empresa_activa uuid references empresas(id)
);
alter table admins enable row level security;
drop policy if exists "admin lee su fila" on admins;
create policy "admin lee su fila" on admins for select using (auth.uid() = usuario_id);

create or replace function mi_empresa() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select empresa_activa from admins where usuario_id = auth.uid()),
    (select empresa_id from empresa_usuarios where usuario_id = auth.uid()))
$$;

create or replace function soy_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where usuario_id = auth.uid())
$$;
revoke execute on function soy_admin() from public, anon;
grant execute on function soy_admin() to authenticated;

create or replace function elegir_empresa(p_empresa_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update admins set empresa_activa = p_empresa_id where usuario_id = auth.uid();
  if not found then raise exception 'NO_PERMITIDO'; end if;
end;
$$;
revoke execute on function elegir_empresa(uuid) from public, anon;
grant execute on function elegir_empresa(uuid) to authenticated;

-- Every company at a glance: routes, trips still to leave, tickets sold and money taken
create or replace function resumen_empresas()
returns table (empresa_id uuid, nombre text, rutas bigint, viajes_proximos bigint, boletos_vendidos bigint, ingresos numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not soy_admin() then raise exception 'NO_PERMITIDO'; end if;
  return query
    select e.id, e.nombre::text,
      (select count(*) from rutas r where r.empresa_id = e.id),
      (select count(*) from viajes v join rutas r on r.id = v.ruta_id where r.empresa_id = e.id and v.salida > now()),
      (select count(*) from boletos b join viajes v on v.id = b.viaje_id join rutas r on r.id = v.ruta_id
        where r.empresa_id = e.id and b.estado in ('pagado', 'usado')),
      (select coalesce(sum(b.precio_final), 0) from boletos b join viajes v on v.id = b.viaje_id join rutas r on r.id = v.ruta_id
        where r.empresa_id = e.id and b.estado in ('pagado', 'usado'))
    from empresas e order by e.nombre;
end;
$$;
revoke execute on function resumen_empresas() from public, anon;
grant execute on function resumen_empresas() to authenticated;

-- Who is admin: run once with your own login's email (Supabase → Authentication → Users).
-- insert into admins (usuario_id) select id from auth.users where email = 'you@example.com';
