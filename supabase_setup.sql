-- Run this once in your Supabase project's SQL editor
-- (Project: jjyynshpgqoizexywxml) before using index.html.

-- 1. Create the storage bucket the page uploads recordings into.
--    Kept private (not public) — only readable with the right key/policy.
insert into storage.buckets (id, name, public)
values ('recordings', 'recordings', false)
on conflict (id) do nothing;

-- 2. Allow the publishable/anon key to create new recording files.
--    (Row level security is already on for storage.objects by default
--    in Supabase, and your SQL editor role can't ALTER that table —
--    only create policies on it, which is all we need here.)
create policy "anon can upload to recordings"
on storage.objects
for insert
to anon
with check (bucket_id = 'recordings');

-- 3. Allow the publishable/anon key to overwrite a recording in progress
--    (the page re-uploads the same growing file every few seconds).
create policy "anon can update recordings"
on storage.objects
for update
to anon
using (bucket_id = 'recordings')
with check (bucket_id = 'recordings');

-- 4. Optional: only add this if you also want to be able to play back
--    or download recordings using the same publishable key (e.g. from
--    a small admin page). Skip it if recordings should stay write-only
--    from the public key and only readable from the Supabase dashboard
--    or a server using the service_role key.
create policy "anon can read recordings"
on storage.objects
for select
to anon
using (bucket_id = 'recordings');
