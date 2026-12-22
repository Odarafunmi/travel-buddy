-- Voluntary, anonymous route observations for careful manual curation.
-- We deliberately store no tester identity, trip date, device ID, or coordinates.
create table public.field_observations (
  id uuid primary key default gen_random_uuid(),
  segments jsonb not null check (jsonb_typeof(segments) = 'array'),
  context_note text not null default '' check (char_length(context_note) <= 300),
  status text not null default 'submitted' check (status in ('submitted', 'reviewed', 'accepted', 'dismissed')),
  admin_note text check (char_length(admin_note) <= 300),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index field_observations_created on public.field_observations (created_at desc);
alter table public.field_observations enable row level security;
grant select on public.field_observations to authenticated;
create policy "admin can read field observations" on public.field_observations
  for select to authenticated using ((select public.is_admin()));

create function public.submit_field_observation(p_segments jsonb, p_context_note text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  key uuid;
begin
  if p_segments is null or jsonb_typeof(p_segments) <> 'array' then
    raise exception 'Submit between one and eight route segments.';
  end if;
  if jsonb_array_length(p_segments) not between 1 and 8 then
    raise exception 'Submit between one and eight route segments.';
  end if;
  if char_length(coalesce(p_context_note, '')) > 300 then
    raise exception 'The overall note must be 300 characters or fewer.';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_segments) as s("from" text, "to" text, vehicle text, "farePaid" integer, minutes integer, call text, notes text)
    where char_length(btrim(coalesce(s."from", ''))) not between 2 and 100
      or char_length(btrim(coalesce(s."to", ''))) not between 2 and 100
      or lower(btrim(s."from")) = lower(btrim(s."to"))
      or s.vehicle is null or s.vehicle not in ('yellow_bus', 'danfo', 'korope', 'brt', 'keke', 'train', 'ferry')
      or s."farePaid" is null or s."farePaid" not between 0 and 100000
      or (s.minutes is not null and s.minutes not between 1 and 300)
      or char_length(coalesce(s.call, '')) > 120
      or char_length(coalesce(s.notes, '')) > 300
  ) then
    raise exception 'A route segment has invalid places, vehicle, fare, duration, or notes.';
  end if;
  insert into public.field_observations (segments, context_note)
  values (p_segments, btrim(coalesce(p_context_note, '')))
  returning id into key;
  return key;
end $$;

create function public.admin_field_observations() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'segments', segments,
        'contextNote', context_note,
        'status', status,
        'adminNote', admin_note,
        'createdAt', created_at
      ) order by created_at desc)
      from (select * from public.field_observations order by created_at desc limit 500) observations
    ), '[]'::jsonb)
  );
end $$;

create function public.review_field_observation(observation uuid, outcome text, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if outcome is null or outcome not in ('reviewed', 'accepted', 'dismissed') then
    raise exception 'Choose reviewed, accepted, or dismissed.';
  end if;
  update public.field_observations
  set status = outcome, admin_note = nullif(btrim(coalesce(note, '')), ''), reviewed_at = now()
  where id = observation;
  if not found then raise exception 'That field observation no longer exists.'; end if;
end $$;

revoke all on table public.field_observations from public, anon, authenticated;
grant select on table public.field_observations to authenticated;
revoke execute on function public.submit_field_observation(jsonb, text) from public;
grant execute on function public.submit_field_observation(jsonb, text) to anon, authenticated;
revoke execute on function public.admin_field_observations() from public, anon, authenticated;
revoke execute on function public.review_field_observation(uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_field_observations(), public.review_field_observation(uuid, text, text) to authenticated;
