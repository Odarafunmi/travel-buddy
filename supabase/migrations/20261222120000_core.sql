-- Travel buddy: transit data, reports, requests and usage counts.
-- Rule for this schema: the public can only read published rows, and can only write
-- through the three functions at the bottom of "Public functions".

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
grant usage on schema extensions to anon, authenticated;
create schema if not exists private;

/* ------------------------------------------------------------------ admin */

-- One administrator. The unique constant makes a second row impossible.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  only_one boolean not null default true unique check (only_one),
  created_at timestamptz not null default now()
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;

/* ----------------------------------------------------------------- tables */

create table public.boarding_points (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  local_names text[] not null default '{}',
  location extensions.geography (Point, 4326) not null,
  type text not null default 'bus_stop'
    check (type in ('bus_stop', 'brt_station', 'motor_park', 'keke_park', 'train_station', 'jetty')),
  landmark text check (char_length(landmark) <= 300),
  photo_path text,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index boarding_points_location on public.boarding_points using gist (location);

-- GTFS grouping. A route is a corridor, a trip is one direction along it.
create table public.routes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  vehicle text not null check (vehicle in ('yellow_bus', 'danfo', 'korope', 'brt', 'keke', 'train', 'ferry')),
  operator text,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  unique (name, vehicle, is_test)
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes (id) on delete cascade,
  direction smallint not null check (direction in (0, 1)),
  headsign text,
  headway_minutes integer check (headway_minutes between 1 and 240),
  first_run time not null default '05:30',
  last_run time not null default '21:30',
  unique (route_id, direction)
);

-- One ride in one direction. The way back is a separate leg.
create table public.legs (
  id uuid primary key default gen_random_uuid(),
  from_point uuid not null references public.boarding_points (id),
  to_point uuid not null references public.boarding_points (id),
  vehicle text not null check (vehicle in ('yellow_bus', 'danfo', 'korope', 'brt', 'keke', 'train', 'ferry')),
  call text check (char_length(call) <= 120),
  fare_min integer not null check (fare_min >= 0),
  fare_max integer not null check (fare_max <= 100000),
  minutes integer not null check (minutes between 1 and 300),
  path extensions.geography (LineString, 4326),
  path_source text check (path_source in ('gps', 'road')),
  notes text check (char_length(notes) <= 500),
  trip_id uuid references public.trips (id) on delete set null,
  trip_order integer check (trip_order > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_point <> to_point),
  check (fare_max >= fare_min)
);
create index legs_from on public.legs (from_point);
create index legs_to on public.legs (to_point);
create index legs_trip on public.legs (trip_id);

create table public.verifications (
  id uuid primary key default gen_random_uuid(),
  leg_id uuid not null references public.legs (id) on delete cascade,
  confirmed_on date not null default current_date check (confirmed_on <= current_date + 1),
  verifier text not null check (char_length(verifier) between 2 and 80),
  -- 'rode' and 'at_stop' are on the ground. 'phone' and 'told' are kept as notes and never verify a leg.
  method text not null check (method in ('rode', 'at_stop', 'phone', 'told')),
  note text check (char_length(note) <= 300),
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);
create index verifications_leg on public.verifications (leg_id, confirmed_on desc);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  leg_id uuid references public.legs (id) on delete cascade,
  point_id uuid references public.boarding_points (id) on delete cascade,
  type text not null check (type in ('wrong_fare', 'moved_stop', 'closed_route', 'other')),
  message text check (char_length(message) <= 500),
  status text not null default 'open' check (status in ('open', 'fixed', 'dismissed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  check (num_nonnulls(leg_id, point_id) = 1)
);
create index reports_open on public.reports (created_at desc) where status = 'open';

-- Positions are rounded to about 500 m before they are stored, and nothing ties them to a person.
create table public.route_requests (
  id uuid primary key default gen_random_uuid(),
  pair text not null unique,
  origin text not null check (char_length(origin) <= 80),
  destination text not null check (char_length(destination) <= 80),
  origin_at extensions.geography (Point, 4326) not null,
  destination_at extensions.geography (Point, 4326) not null,
  count integer not null default 1,
  first_on date not null default current_date,
  last_on date not null default current_date,
  status text not null default 'open' check (status in ('open', 'done', 'dismissed'))
);

-- Counts only: a random device id, a day and what happened. No places, no movements.
create table public.usage_days (
  device uuid not null,
  day date not null default current_date,
  event text not null check (event in ('open', 'plan', 'start', 'finish')),
  n integer not null default 1,
  primary key (device, day, event)
);
create index usage_days_day on public.usage_days (day);

/* --------------------------------------------------------------- triggers */

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger touch before update on public.boarding_points for each row execute function private.touch();
create trigger touch before update on public.legs for each row execute function private.touch();

-- A confirmation is about a vehicle between two stops. If either changes, it no longer holds.
create function private.drop_stale_verifications() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.verifications where leg_id = new.id;
  return new;
end $$;
create trigger drop_stale_verifications after update on public.legs for each row
  when (old.from_point <> new.from_point or old.to_point <> new.to_point or old.vehicle <> new.vehicle)
  execute function private.drop_stale_verifications();

/* ------------------------------------------------------------- row access */

alter table public.admins enable row level security;
alter table public.boarding_points enable row level security;
alter table public.routes enable row level security;
alter table public.trips enable row level security;
alter table public.legs enable row level security;
alter table public.verifications enable row level security;
alter table public.reports enable row level security;
alter table public.route_requests enable row level security;
alter table public.usage_days enable row level security;

create policy "read own row" on public.admins for select to authenticated using (user_id = (select auth.uid()));

create policy "read published" on public.boarding_points for select to anon, authenticated using (status = 'published');
create policy "read published" on public.legs for select to anon, authenticated using (status = 'published');
create policy "read all" on public.routes for select to anon, authenticated using (true);
create policy "read all" on public.trips for select to anon, authenticated using (true);
create policy "read published" on public.verifications for select to anon, authenticated
  using (exists (select 1 from public.legs l where l.id = leg_id and l.status = 'published'));

create policy "admin" on public.boarding_points for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin" on public.legs for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin" on public.routes for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin" on public.trips for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin" on public.verifications for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin" on public.reports for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin" on public.route_requests for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin" on public.usage_days for select to authenticated using ((select public.is_admin()));

revoke all on all tables in schema public from anon, authenticated;
grant select on public.boarding_points, public.legs, public.routes, public.trips to anon;
grant select (id, leg_id, confirmed_on, method, is_test) on public.verifications to anon;
grant select, insert, update, delete on
  public.boarding_points, public.legs, public.routes, public.trips, public.verifications, public.reports, public.route_requests
  to authenticated;
grant select on public.admins, public.usage_days to authenticated;

/* ------------------------------------------------------------- confidence */

-- verified: confirmed on the ground on two different days, the last one within 90 days.
-- once, old, unconfirmed: shown to the public as "Not fully verified".
create function public.leg_confidence(leg uuid, out state text, out last_on date, out times integer)
language sql stable set search_path = '' as $$
  select
    case
      when count(distinct confirmed_on) = 0 then 'unconfirmed'
      when max(confirmed_on) < current_date - 90 then 'old'
      when count(distinct confirmed_on) = 1 then 'once'
      else 'verified'
    end,
    max(confirmed_on),
    count(distinct confirmed_on)::integer
  from public.verifications v
  where v.leg_id = leg and v.method in ('rode', 'at_stop')
$$;

/* ------------------------------------------------------- public functions */

-- Everything the planner needs, in one read. `drafts` only has an effect for the administrator.
create function public.network(drafts boolean default false) returns jsonb
language sql stable set search_path = '' as $$
  with
  p as (
    select * from public.boarding_points
    where status = 'published' or (drafts and status = 'draft')
  ),
  l as (
    select l.*, c.state, c.last_on
    from public.legs l, lateral public.leg_confidence(l.id) c
    where (l.status = 'published' or (drafts and l.status = 'draft'))
      and l.from_point in (select id from p) and l.to_point in (select id from p)
  )
  select jsonb_build_object(
    'points', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'name', name, 'local', case when local_names <> '{}' then local_names end,
        'lat', round(extensions.st_y(location::extensions.geometry)::numeric, 5),
        'lng', round(extensions.st_x(location::extensions.geometry)::numeric, 5),
        'type', type, 'landmark', landmark, 'photo', photo_path,
        'test', case when is_test then true end, 'draft', case when status = 'draft' then true end
      )) order by name, id) from p), '[]'::jsonb),
    'legs', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'from', from_point, 'to', to_point, 'vehicle', vehicle, 'call', call,
        'fare', jsonb_build_array(fare_min, fare_max), 'minutes', minutes,
        'path', extensions.st_asencodedpolyline(path::extensions.geometry, 5),
        'notes', notes, 'trip', trip_id, 'order', trip_order,
        'state', state, 'confirmed', last_on,
        'test', case when is_test then true end, 'draft', case when status = 'draft' then true end
      )) order by id) from l), '[]'::jsonb)
  )
$$;

create function public.submit_report(leg uuid default null, point uuid default null, kind text default 'other', message text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if num_nonnulls(leg, point) <> 1 then
    raise exception 'Choose the ride or the stop this is about.';
  end if;
  if not exists (select 1 from public.legs where id = leg and status = 'published')
     and not exists (select 1 from public.boarding_points where id = point and status = 'published') then
    raise exception 'That ride or stop is no longer listed.';
  end if;
  if (select count(*) from public.reports where created_at > now() - interval '10 minutes') >= 40 then
    raise exception 'Too many reports at once. Please try again in a few minutes.';
  end if;
  insert into public.reports (leg_id, point_id, type, message)
  values (leg, point, kind, nullif(left(btrim(message), 500), ''));
end $$;

create function public.request_route(origin text, destination text, o_lat float8, o_lng float8, d_lat float8, d_lng float8)
returns void language plpgsql security definer set search_path = '' as $$
declare
  cell constant numeric := 0.005;
  oy numeric := round(o_lat::numeric / cell) * cell;
  ox numeric := round(o_lng::numeric / cell) * cell;
  dy numeric := round(d_lat::numeric / cell) * cell;
  dx numeric := round(d_lng::numeric / cell) * cell;
begin
  if oy not between 6.3 and 6.8 or dy not between 6.3 and 6.8 or ox not between 2.6 and 4.5 or dx not between 2.6 and 4.5 then
    raise exception 'Both ends must be in Lagos.';
  end if;
  insert into public.route_requests as r (pair, origin, destination, origin_at, destination_at)
  values (
    concat_ws(',', oy, ox, dy, dx),
    left(btrim(origin), 80), left(btrim(destination), 80),
    extensions.st_setsrid(extensions.st_makepoint(ox::float8, oy::float8), 4326)::extensions.geography,
    extensions.st_setsrid(extensions.st_makepoint(dx::float8, dy::float8), 4326)::extensions.geography
  )
  on conflict (pair) do update set
    count = r.count + 1,
    last_on = current_date,
    status = case when r.status = 'done' then 'open' else r.status end;
end $$;

create function public.log_usage(device uuid, event text) returns void
language sql security definer set search_path = '' as $$
  insert into public.usage_days as u (device, event) values (device, event)
  on conflict (device, day, event) do update set n = least(u.n + 1, 500)
$$;

/* -------------------------------------------------------- admin functions
   These run as the caller, so row access rules decide who may use them. */

create function private.require_admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Sign in as the administrator.' using errcode = '42501';
  end if;
end $$;

create function public.admin_data() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'points', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'local', local_names,
        'lat', round(extensions.st_y(location::extensions.geometry)::numeric, 6),
        'lng', round(extensions.st_x(location::extensions.geometry)::numeric, 6),
        'type', type, 'landmark', landmark, 'photo', photo_path, 'status', status, 'test', is_test, 'updated', updated_at
      ) order by name, id) from public.boarding_points), '[]'::jsonb),
    'legs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'from', l.from_point, 'to', l.to_point, 'vehicle', l.vehicle, 'call', l.call,
        'fare', jsonb_build_array(l.fare_min, l.fare_max), 'minutes', l.minutes,
        'path', extensions.st_asencodedpolyline(l.path::extensions.geometry, 5), 'pathSource', l.path_source,
        'notes', l.notes, 'status', l.status, 'test', l.is_test, 'updated', l.updated_at,
        'state', c.state, 'confirmed', c.last_on, 'times', c.times,
        'corridor', r.name, 'operator', r.operator, 'direction', t.direction, 'order', l.trip_order,
        'headway', t.headway_minutes, 'firstRun', to_char(t.first_run, 'HH24:MI'), 'lastRun', to_char(t.last_run, 'HH24:MI'),
        'checks', coalesce((select jsonb_agg(jsonb_build_object(
            'id', v.id, 'on', v.confirmed_on, 'by', v.verifier, 'method', v.method, 'note', v.note
          ) order by v.confirmed_on desc, v.created_at desc) from public.verifications v where v.leg_id = l.id), '[]'::jsonb)
      ) order by l.updated_at desc)
      from public.legs l
      cross join lateral public.leg_confidence(l.id) c
      left join public.trips t on t.id = l.trip_id
      left join public.routes r on r.id = t.route_id), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'leg', leg_id, 'point', point_id, 'type', type, 'message', message, 'status', status, 'at', created_at
      ) order by created_at desc) from (select * from public.reports order by (status = 'open') desc, created_at desc limit 300) r), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'origin', origin, 'destination', destination, 'count', count, 'last', last_on, 'status', status,
        'from', jsonb_build_array(extensions.st_y(origin_at::extensions.geometry), extensions.st_x(origin_at::extensions.geometry)),
        'to', jsonb_build_array(extensions.st_y(destination_at::extensions.geometry), extensions.st_x(destination_at::extensions.geometry))
      ) order by (status = 'open') desc, count desc, last_on desc) from (select * from public.route_requests order by (status = 'open') desc, count desc limit 300) q), '[]'::jsonb),
    'usage', (select jsonb_build_object(
        'users', count(distinct device) filter (where day > current_date - 7),
        'usersBefore', count(distinct device) filter (where day between current_date - 13 and current_date - 7),
        'planned', coalesce(sum(n) filter (where event = 'plan' and day > current_date - 7), 0),
        'started', coalesce(sum(n) filter (where event = 'start' and day > current_date - 7), 0),
        'finished', coalesce(sum(n) filter (where event = 'finish' and day > current_date - 7), 0),
        'repeat', (select count(*) from (
            select device from public.usage_days where day > current_date - 28 group by device having count(distinct day) > 1
          ) again)
      ) from public.usage_days where day > current_date - 28)
  );
end $$;

create function public.save_point(point jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  key uuid := coalesce((point ->> 'id')::uuid, gen_random_uuid());
begin
  perform private.require_admin();
  insert into public.boarding_points as b (id, name, local_names, location, type, landmark, photo_path, status, is_test)
  values (
    key, btrim(point ->> 'name'),
    coalesce((select array_agg(btrim(n)) from jsonb_array_elements_text(coalesce(point -> 'local', '[]'::jsonb)) n where btrim(n) <> ''), '{}'),
    extensions.st_setsrid(extensions.st_makepoint((point ->> 'lng')::float8, (point ->> 'lat')::float8), 4326)::extensions.geography,
    coalesce(point ->> 'type', 'bus_stop'), nullif(btrim(point ->> 'landmark'), ''), nullif(point ->> 'photo', ''),
    coalesce(point ->> 'status', 'draft'), coalesce((point ->> 'test')::boolean, false)
  )
  on conflict (id) do update set
    name = excluded.name, local_names = excluded.local_names, location = excluded.location, type = excluded.type,
    landmark = excluded.landmark, photo_path = excluded.photo_path, status = excluded.status, is_test = excluded.is_test;
  -- A leg cannot be public if one of its stops is not.
  if coalesce(point ->> 'status', 'draft') <> 'published' then
    update public.legs set status = 'draft' where status = 'published' and key in (from_point, to_point);
  end if;
  return key;
end $$;

create function public.save_leg(leg jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  key uuid := coalesce((leg ->> 'id')::uuid, gen_random_uuid());
  corridor text := nullif(btrim(leg ->> 'corridor'), '');
  test boolean := coalesce((leg ->> 'test')::boolean, false);
  route uuid;
  trip uuid;
begin
  perform private.require_admin();
  if (leg ->> 'status') = 'published' and exists (
    select 1 from public.boarding_points
    where id in ((leg ->> 'from')::uuid, (leg ->> 'to')::uuid) and status <> 'published'
  ) then
    raise exception 'Publish both stops before publishing this leg.';
  end if;
  if corridor is not null then
    insert into public.routes as r (name, vehicle, operator, is_test)
    values (corridor, leg ->> 'vehicle', nullif(btrim(leg ->> 'operator'), ''), test)
    on conflict (name, vehicle, is_test) do update set operator = coalesce(excluded.operator, r.operator)
    returning id into route;
    insert into public.trips as t (route_id, direction, headsign, headway_minutes, first_run, last_run)
    values (
      route, coalesce((leg ->> 'direction')::smallint, 0::smallint),
      (select name from public.boarding_points where id = (leg ->> 'to')::uuid),
      (leg ->> 'headway')::integer,
      coalesce(nullif(leg ->> 'firstRun', '')::time, '05:30'), coalesce(nullif(leg ->> 'lastRun', '')::time, '21:30')
    )
    on conflict (route_id, direction) do update set
      headway_minutes = coalesce(excluded.headway_minutes, t.headway_minutes), first_run = excluded.first_run, last_run = excluded.last_run
    returning id into trip;
  end if;
  insert into public.legs (id, from_point, to_point, vehicle, call, fare_min, fare_max, minutes, path, path_source, notes, trip_id, trip_order, status, is_test)
  values (
    key, (leg ->> 'from')::uuid, (leg ->> 'to')::uuid, leg ->> 'vehicle', nullif(btrim(leg ->> 'call'), ''),
    (leg -> 'fare' ->> 0)::integer, (leg -> 'fare' ->> 1)::integer, (leg ->> 'minutes')::integer,
    case when nullif(leg ->> 'path', '') is not null
      then extensions.st_linefromencodedpolyline(leg ->> 'path', 5)::extensions.geography end,
    case when nullif(leg ->> 'path', '') is not null then coalesce(leg ->> 'pathSource', 'road') end,
    nullif(btrim(leg ->> 'notes'), ''), trip, case when trip is not null then coalesce((leg ->> 'order')::integer, 1) end,
    coalesce(leg ->> 'status', 'draft'), test
  )
  on conflict (id) do update set
    from_point = excluded.from_point, to_point = excluded.to_point, vehicle = excluded.vehicle, call = excluded.call,
    fare_min = excluded.fare_min, fare_max = excluded.fare_max, minutes = excluded.minutes,
    path = excluded.path, path_source = excluded.path_source, notes = excluded.notes,
    trip_id = excluded.trip_id, trip_order = excluded.trip_order, status = excluded.status, is_test = excluded.is_test;
  -- Corridors with nothing left on them are not kept.
  delete from public.trips t where not exists (select 1 from public.legs l where l.trip_id = t.id);
  delete from public.routes r where not exists (select 1 from public.trips t where t.route_id = r.id);
  return key;
end $$;

create function public.confirm_leg(leg uuid, confirmed_on date, verifier text, method text, note text default null) returns void
language plpgsql set search_path = '' as $$
begin
  perform private.require_admin();
  insert into public.verifications (leg_id, confirmed_on, verifier, method, note, is_test)
  select l.id, confirm_leg.confirmed_on, btrim(confirm_leg.verifier), confirm_leg.method, nullif(btrim(confirm_leg.note), ''), l.is_test
  from public.legs l where l.id = leg;
  if not found then raise exception 'That leg no longer exists.'; end if;
end $$;

create function public.remove_confirmation(confirmation uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform private.require_admin();
  delete from public.verifications where id = confirmation;
end $$;

create function public.close_item(kind text, item uuid, outcome text) returns void
language plpgsql set search_path = '' as $$
begin
  perform private.require_admin();
  if kind = 'report' then
    update public.reports set status = outcome, closed_at = case when outcome = 'open' then null else now() end where id = item;
  elsif kind = 'request' then
    update public.route_requests set status = outcome where id = item;
  else
    raise exception 'Unknown item.';
  end if;
end $$;

-- CSV import. Runs as one transaction: either every row is saved or none is.
create function public.import_rows(points jsonb default '[]', legs jsonb default '[]') returns jsonb
language plpgsql set search_path = '' as $$
declare
  item jsonb;
  n integer := 0;
begin
  perform private.require_admin();
  for item in select * from jsonb_array_elements(points) loop
    n := n + 1;
    begin
      perform public.save_point(item);
    exception when others then
      raise exception 'Stop row %: %', n, sqlerrm;
    end;
  end loop;
  n := 0;
  for item in select * from jsonb_array_elements(legs) loop
    n := n + 1;
    begin
      perform public.save_leg(item);
    exception when others then
      raise exception 'Leg row %: %', n, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('points', jsonb_array_length(points), 'legs', jsonb_array_length(legs));
end $$;

create function public.clear_test_data() returns jsonb
language plpgsql set search_path = '' as $$
declare
  legs_gone integer;
  points_gone integer;
begin
  perform private.require_admin();
  -- A real leg that uses a test stop would lose its stop, so stop here instead.
  if exists (
    select 1 from public.legs l join public.boarding_points p on p.id in (l.from_point, l.to_point)
    where p.is_test and not l.is_test
  ) then
    raise exception 'Some real legs still use test stops. Move them to real stops first.';
  end if;
  delete from public.legs where is_test;
  get diagnostics legs_gone = row_count;
  delete from public.routes where is_test;
  delete from public.boarding_points where is_test;
  get diagnostics points_gone = row_count;
  return jsonb_build_object('points', points_gone, 'legs', legs_gone);
end $$;

/* ----------------------------------------------------------------- grants */

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_admin(), public.leg_confidence(uuid), public.network(boolean),
  public.submit_report(uuid, uuid, text, text), public.request_route(text, text, float8, float8, float8, float8),
  public.log_usage(uuid, text)
  to anon, authenticated;
grant execute on function
  public.admin_data(), public.save_point(jsonb), public.save_leg(jsonb), public.confirm_leg(uuid, date, text, text, text),
  public.remove_confirmation(uuid), public.close_item(text, uuid, text), public.import_rows(jsonb, jsonb), public.clear_test_data()
  to authenticated;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.require_admin() to authenticated;
