-- The administrator's account is created once, on /admin, with a one-time setup code.
-- Every other sign-up is refused here, in the database, whatever the client sends.

create table private.setup_code (
  hash text primary key,          -- sha256 of the code: capitals and digits only
  created_at timestamptz not null default now()
);

create function private.guard_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  given text := upper(regexp_replace(coalesce(new.raw_user_meta_data ->> 'setup_code', ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if exists (select 1 from public.admins) then
    raise exception 'This app already has an administrator.';
  end if;
  if not exists (select 1 from private.setup_code where hash = encode(sha256(convert_to(given, 'UTF8')), 'hex')) then
    raise exception 'That setup code is not right.';
  end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'setup_code';
  return new;
end $$;

create function private.make_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admins (user_id) values (new.id);
  delete from private.setup_code;
  return new;
end $$;

create trigger guard_signup before insert on auth.users for each row execute function private.guard_signup();
create trigger make_admin after insert on auth.users for each row execute function private.make_admin();

revoke execute on function private.guard_signup(), private.make_admin() from public, anon, authenticated;

-- Lets the sign-in page know whether to offer the one-time setup.
create function public.admin_exists() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins) $$;
revoke execute on function public.admin_exists() from public;
grant execute on function public.admin_exists() to anon, authenticated;
