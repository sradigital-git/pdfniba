-- STEP 3: first create your admin account in the NEW project:
--   Authentication > Users > Add user (enter email and password, tick "Auto Confirm User").
-- Then put that same email below and run this.

insert into public.admins (user_id)
select id from auth.users where email = 'YOUR_EMAIL@example.com'
on conflict do nothing;

select count(*) as admin_count from public.admins;  -- should be 1
