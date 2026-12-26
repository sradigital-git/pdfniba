-- STEP 2: run this in the SQL Editor of the OLD Supabase project. It changes nothing there.
-- It returns ONE cell of text. Copy all of it, paste it into the NEW project's SQL Editor and run it.
-- Passwords are hashed here, so they never leave the old database as readable text.

with notes as (
  select format(
    'insert into public.filelinks (id, title, link, folder, created_at) values (%s, %L, %L, %L, coalesce(%L::timestamptz, now())) on conflict (id) do nothing;',
    f.id, coalesce(f.title, ''), coalesce(f.link, ''), coalesce(f.folder, ''), to_jsonb(f) ->> 'created_at'
  ) as line, f.id::bigint as n
  from public.filelinks f
),
users as (
  select format(
    'insert into public.authdata (username, password_hash) values (%L, %L) on conflict (username) do nothing;',
    trim(a.username), extensions.crypt(trim(a.password), extensions.gen_salt('bf'))
  ) as line
  from public.authdata a
  where trim(a.username) <> '' and trim(a.password) <> ''
)
select concat_ws(E'\n',
  'begin;',
  (select string_agg(line, E'\n' order by n) from notes),
  (select string_agg(line, E'\n') from users),
  'select setval(pg_get_serial_sequence(''public.filelinks'', ''id''), coalesce(max(id), 0) + 1, false) from public.filelinks;',
  'commit;',
  format('select (select count(*) from public.filelinks) as notes_now, %s as notes_in_old, (select count(*) from public.authdata) as users_now, %s as users_in_old;',
         (select count(*) from public.filelinks), (select count(*) from public.authdata))
) as import_script;
