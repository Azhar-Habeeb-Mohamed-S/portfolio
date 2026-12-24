-- Apply only after the original site_likes and like_rate setup in SUPABASE.md.
-- The original adjust_site_likes(integer) function remains available.
begin;

create table if not exists public.like_operations (
  operation_id uuid primary key,
  delta integer not null check (delta in (-1, 1)),
  accepted boolean,
  result integer
);
alter table public.like_operations enable row level security;
revoke all on table public.like_operations from public, anon, authenticated;

create or replace function public.adjust_site_likes_once(p_operation_id uuid, p_delta integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing_delta integer;
  new_count integer;
  accepted boolean;
  bucket public.like_rate;
  client_ip text;
  inserted integer;
begin
  if p_delta = 0 and p_operation_id is null then
    select count into strict new_count from public.site_likes where id = 1;
    return jsonb_build_object('status', 'read', 'count', new_count);
  end if;

  if p_operation_id is null or p_delta is null or p_delta not in (-1, 1) then
    raise exception using errcode = 'P0001', message = 'Invalid like operation';
  end if;

  insert into public.like_operations (operation_id, delta)
    values (p_operation_id, p_delta)
    on conflict (operation_id) do nothing;
  get diagnostics inserted = row_count;

  if inserted = 0 then
    select delta, result, like_operations.accepted into strict existing_delta, new_count, accepted
      from public.like_operations where operation_id = p_operation_id;
    if existing_delta <> p_delta then
      raise exception using errcode = 'P0001', message = 'Invalid like operation';
    end if;
    return jsonb_build_object(
      'status', case when accepted then 'applied' else 'rejected' end,
      'count', new_count
    );
  end if;

  client_ip := coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for',
    'unknown'
  );
  insert into public.like_rate (ip_hash, hits) values (md5(client_ip), 1)
  on conflict (ip_hash) do update set
    hits = case when like_rate.window_start < now() - interval '1 hour'
                then 1 else like_rate.hits + 1 end,
    window_start = case when like_rate.window_start < now() - interval '1 hour'
                then now() else like_rate.window_start end
  returning * into bucket;

  if bucket.hits > 10 then
    select count into strict new_count from public.site_likes where id = 1;
    update public.like_operations set accepted = false, result = new_count
      where operation_id = p_operation_id;
    return jsonb_build_object('status', 'rejected', 'count', new_count);
  end if;

  update public.site_likes set count = greatest(0, count + p_delta)
    where id = 1 returning count into strict new_count;
  update public.like_operations set accepted = true, result = new_count
    where operation_id = p_operation_id;
  return jsonb_build_object('status', 'applied', 'count', new_count);
end;
$$;

revoke all on function public.adjust_site_likes_once(uuid, integer) from public;
grant execute on function public.adjust_site_likes_once(uuid, integer) to anon, authenticated;
commit;
