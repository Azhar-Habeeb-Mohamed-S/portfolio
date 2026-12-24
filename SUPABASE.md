# Shared likes with Supabase — setup guide

The tracked configuration contains a **public publishable** key and points to
the existing shared counter. `localStorage` remembers this browser's liked
state. The guide below also covers setting up a different Supabase project.

The migration in `supabase/migrations/20260705000000_idempotent_likes.sql`
passed isolated PostgreSQL 16 tests using the documented legacy setup. The
owner reported running it successfully in the live SQL Editor, and the
matching frontend is on `main`. The owner subsequently confirmed a Like saved
successfully; the cause of an earlier reported failure remains unconfirmed.

---

## 1. Create the free project

1. Go to <https://supabase.com> and click **Start your project**.
2. Sign in with GitHub or Google.
3. Click **New project** and fill in:
   - **Name:** anything, e.g. `azhar-likes`
   - **Database password:** make one up and save it somewhere safe (you won't
     need it for this site, but Supabase asks for it).
   - **Region:** pick the one closest to you (e.g. `Southeast Asia (Singapore)`).
4. Click **Create new project** and wait ~2 minutes for it to start.

## 2. Copy your two values

In the left sidebar click the **gear icon → Project Settings → API**.

Copy:

- **Project URL** — looks like `https://abcdefgh.supabase.co`
- **publishable** key (shown as "anon public" in older dashboards) — a long
  string starting with `eyJ...` or `sb_publishable_...`

This key is _designed to be public_ and is present in the generated tracked
configuration. Never use a secret or service-role key in the browser. RLS and
the function grants, not secrecy of the publishable key, protect the database.

## 3. Create the counter (one SQL query)

In the left sidebar click **SQL Editor → New query**, paste the whole block
below, then click **Run** (or press `Ctrl+Enter`).

```sql
-- One row holds the shared count.
create table if not exists public.site_likes (
  id smallint primary key,
  count integer not null default 0
);

insert into public.site_likes (id, count)
values (1, 0)
on conflict (id) do nothing;

-- Visitors may read the count, but cannot write to the table directly.
alter table public.site_likes enable row level security;
grant usage on schema public to anon, authenticated;
grant select on public.site_likes to anon, authenticated;

drop policy if exists "Anyone can read the like count" on public.site_likes;
create policy "Anyone can read the like count"
  on public.site_likes for select to anon, authenticated
  using (true);

-- The only way to change it: a function that adds +1 / -1 and returns the new
-- count. SECURITY DEFINER lets it update the row even though RLS blocks direct
-- writes, and it clamps the value at zero.
--
-- Abuse guards: only +1/-1 is accepted, and each client IP may change the count
-- at most 10 times an hour. This is best effort — a static site cannot prove
-- identity, so a hard per-account limit needs Supabase auth or a server
-- endpoint (see "Security notes" below).
create table if not exists public.like_rate (
  ip_hash text primary key,
  hits integer not null default 0,
  window_start timestamptz not null default now()
);
alter table public.like_rate enable row level security;
revoke all on table public.like_rate from anon, authenticated;

create or replace function public.adjust_site_likes(delta integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  client_ip text;
  bucket public.like_rate;
  new_count integer;
begin
  if delta not in (-1, 1) then
    return (select count from site_likes where id = 1);
  end if;

  client_ip := coalesce(
    current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for',
    'unknown'
  );

  insert into like_rate (ip_hash, hits) values (md5(client_ip), 1)
  on conflict (ip_hash) do update set
    hits = case when like_rate.window_start < now() - interval '1 hour'
                then 1 else like_rate.hits + 1 end,
    window_start = case when like_rate.window_start < now() - interval '1 hour'
                then now() else like_rate.window_start end
  returning * into bucket;

  if bucket.hits > 10 then
    return (select count from site_likes where id = 1);
  end if;

  update site_likes
     set count = greatest(0, count + delta)
   where id = 1
  returning count into new_count;

  return new_count;
end;
$$;

revoke all on function public.adjust_site_likes(integer) from public;
grant execute on function public.adjust_site_likes(integer) to anon, authenticated;
```

You should see `Success. No rows returned`. For an existing project, review
the current database configuration before rerunning setup SQL.

## 4. Apply the idempotent-operations migration

For an existing project, the original counter and rate-limit setup must already
exist; for a new project, run section 3 first. When setting up another project,
the owner should back up the database and approve the change, then run the entire
`supabase/migrations/20260705000000_idempotent_likes.sql` file in the Supabase
SQL Editor. It retains the original RPC for old deployed clients and adds a
separate rate-limited function and private operation table.

Verify the new function without mutating the counter using the publishable
credentials and a POST to `/rest/v1/rpc/adjust_site_likes_once` with
`{"p_operation_id":null,"p_delta":0}`. It must return a JSON object with
`status` equal to `read` and the current integer `count`. Confirm RLS is enabled
on `like_operations` and anonymous users have no direct table privileges.
Confirm the live Like button works before considering the setup verified.

The operation table retains IDs and outcomes so retries, including after reload,
cannot apply the same change twice. It will grow with usage; deleting entries
can make a delayed retry apply again, so do not prune it without a deliberate
retention/reconciliation design. Monitor the table's row count and storage in
Supabase. Before implementing retention, define a maximum retry age, ensure old
clients cannot submit expired IDs as new operations, and test reconciliation
and concurrent retries; review and approve any production migration separately.

**Rollback:** first roll back the frontend to a version using the legacy RPC.
Keep the new function and operation records while any new-version clients could
still retry; removing them would strand pending operations. The migration does
not change the legacy function. Do not roll back by dropping operation records.

## 5. Configure deployments

**Locally:** copy `.env.example` to `.env`, fill in the two values from step 2,
then run `npm run config`. This writes `supabase-config.js`. If values are
absent, the generator uses its existing public defaults.

```dotenv
SUPABASE_URL=https://abcdefgh.supabase.co
SUPABASE_ANON_KEY=eyJ...
```

**On Vercel:** add `SUPABASE_URL` and `SUPABASE_ANON_KEY` under the project's
**Settings → Environment Variables** for the environments you deploy. Redeploy
after saving them. The Vercel build generates the browser configuration from
these values before staging the site.

**On GitHub Pages:** the current Pages configuration publishes the tracked
branch directly; Actions secrets do not generate its configuration. The
tracked `supabase-config.js` is the configuration served there.

Changing the public key requires updating the generated tracked configuration
and deployment configuration together. Rotate credentials if they are
compromised; a publishable key's presence in source is expected.

---

## How it behaves

- The count is read from Supabase when the page loads.
- Clicking the heart calls `adjust_site_likes_once` with a persistent operation
  ID and `+1` or `-1`. Retrying the same ID returns the recorded outcome.
- `localStorage` still remembers **your** liked/unliked state, so refreshing
  the page does not let the same browser keep adding likes.
- With no configuration, the button uses a per-browser count. If configured
  Supabase is unreachable, the shared button is disabled with a retry message.
  An uncertain write is retried using the same ID, not treated as a rollback.
- If configuration disappears while a shared write is unresolved, the button
  stays disabled until that configuration is restored and the write reconciles.

## Resetting the count

In **SQL Editor** run:

```sql
update public.site_likes set count = 0 where id = 1;
```

---

## Security notes

The publishable (formerly "anon") key is designed to be sent to browsers and
is present in the repository. The security boundary is the Supabase project,
not the secrecy of that key.

Security is enforced in the Supabase project, not in this repository. To audit
it, paste the following **read-only** query into **SQL Editor → New query** and
run it. It changes nothing; it reports the live RLS, grants and RPC state.

```sql
-- 1. RLS should be enabled (rls_enabled = true).
select relrowsecurity as rls_enabled, relforcerowsecurity as rls_forced
from pg_class
where oid = 'public.site_likes'::regclass;

-- 2. There should be exactly one SELECT policy for anon/authenticated.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'site_likes';

-- 3. anon/authenticated should have SELECT only — no INSERT/UPDATE/DELETE/ALL.
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'site_likes'
  and grantee in ('anon', 'authenticated')
order by grantee, privilege_type;

-- 4. The RPC should be SECURITY DEFINER, executable by anon/authenticated,
--    accept only ±1, and clamp the value with greatest(0, count + delta).
select p.proname,
       p.prosecdef as security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_can_execute,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('adjust_site_likes', 'adjust_site_likes_once');
```

Then periodically verify the following (or compare the query output against it):

1. **RLS is enabled** on `public.site_likes` (the SQL in section 3 does this).
2. **Only SELECT is granted** to `anon` / `authenticated` on the table. There
   must be no INSERT, UPDATE or DELETE grant.
3. **The read policy exists** and only allows SELECT (`Anyone can read the like
count`).
4. **The RPCs are the only write paths.** Both functions are `SECURITY DEFINER`,
   share the 10-per-hour IP limit and clamp counts at zero. Confirm public
   EXECUTE was revoked and anonymous/authenticated execution was granted.
5. **The client only sends ±1 for writes.** The per-IP throttle is best effort:
   a client that spoofs `x-forwarded-for` can bypass it, and a static site has
   no per-account identity. A hard limit needs Supabase auth or a server
   endpoint that holds the secret.
6. Confirm RLS on `like_rate` and `like_operations`, with no direct access for
   public, anonymous or authenticated roles.

If these checks fail, investigate and correct the database configuration
before deploying related changes.
