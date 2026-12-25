-- Jacket reservation schema.
-- Run this once in the Supabase SQL editor.
-- The unique indexes are the real safety net: they stop a 4th sale and a second paid offer.

create extension if not exists pgcrypto;

create table if not exists jackets (
  id integer primary key,
  status text not null check (status in ('available', 'held', 'sold')),
  held_by uuid,
  sold_to uuid
);

create table if not exists waitlist (
  id uuid primary key default gen_random_uuid(),
  position integer not null unique,
  name text not null,
  email text not null unique,
  status text not null check (status in ('waiting', 'offered', 'paid', 'expired'))
);

create table if not exists offers (
  id uuid primary key default gen_random_uuid(),
  jacket_id integer not null references jackets (id),
  waitlist_id uuid not null references waitlist (id),
  token text not null unique,
  expires_at timestamptz not null,
  status text not null check (status in ('active', 'paid', 'expired', 'refunded')),
  stripe_checkout_session_id text unique,
  stripe_checkout_url text,
  stripe_payment_intent_id text unique,
  created_at timestamptz not null default now()
);

create unique index if not exists one_active_offer_per_jacket
  on offers (jacket_id)
  where status = 'active';

create unique index if not exists one_paid_offer_per_jacket
  on offers (jacket_id)
  where status = 'paid';

create unique index if not exists one_open_offer_per_person
  on offers (waitlist_id)
  where status in ('active', 'paid');

create table if not exists stripe_events (
  event_id text primary key,
  event_type text not null,
  received_at timestamptz not null default now()
);

alter table jackets enable row level security;
alter table waitlist enable row level security;
alter table offers enable row level security;
alter table stripe_events enable row level security;

insert into jackets (id, status)
values (1, 'available'), (2, 'available'), (3, 'available')
on conflict (id) do nothing;

insert into waitlist (position, name, email, status)
select g, 'Person ' || g, 'person' || g || '@example.com', 'waiting'
from generate_series(1, 50) as g
on conflict (position) do nothing;

create or replace function release_jackets(p_hold_minutes integer default 30)
returns setof offers
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_jacket jackets%rowtype;
  v_person waitlist%rowtype;
  v_offer offers%rowtype;
begin
  -- If a drop already happened, return the current active offers and do not create more.
  if exists (select 1 from offers) then
    return query
      select *
      from offers
      where status = 'active'
      order by jacket_id;
    return;
  end if;

  for v_jacket in
    select *
    from jackets
    where status = 'available'
    order by id
    for update
  loop
    select *
    into v_person
    from waitlist
    where status = 'waiting'
    order by position
    limit 1
    for update;

    if not found then
      exit;
    end if;

    insert into offers (jacket_id, waitlist_id, token, expires_at, status)
    values (
      v_jacket.id,
      v_person.id,
      encode(gen_random_bytes(32), 'hex'),
      now() + make_interval(mins => p_hold_minutes),
      'active'
    )
    returning * into v_offer;

    update jackets
    set status = 'held', held_by = v_person.id
    where id = v_jacket.id;

    update waitlist
    set status = 'offered'
    where id = v_person.id;

    return next v_offer;
  end loop;
end;
$$;

create or replace function attach_checkout_session(
  p_offer_id uuid,
  p_session_id text,
  p_checkout_url text
)
returns offers
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_offer offers%rowtype;
begin
  select * into v_offer from offers where id = p_offer_id for update;
  if not found then
    raise exception 'offer not found';
  end if;

  if v_offer.stripe_checkout_session_id is not null then
    return v_offer;
  end if;

  update offers
  set
    stripe_checkout_session_id = p_session_id,
    stripe_checkout_url = p_checkout_url
  where id = p_offer_id
  returning * into v_offer;

  return v_offer;
end;
$$;

create or replace function fulfill_paid_offer(
  p_offer_id uuid,
  p_session_id text,
  p_payment_intent_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_offer offers%rowtype;
  v_jacket jackets%rowtype;
  v_sold_count integer;
begin
  select * into v_offer from offers where id = p_offer_id for update;
  if not found then
    return jsonb_build_object('result', 'missing_offer');
  end if;

  if v_offer.status = 'paid' then
    return jsonb_build_object('result', 'already_paid', 'offer_id', v_offer.id);
  end if;

  if v_offer.status = 'refunded' then
    return jsonb_build_object('result', 'already_refunded', 'offer_id', v_offer.id);
  end if;

  select * into v_jacket from jackets where id = v_offer.jacket_id for update;

  if v_jacket.status = 'sold' and v_jacket.sold_to = v_offer.waitlist_id then
    update offers
    set
      status = 'paid',
      stripe_checkout_session_id = coalesce(stripe_checkout_session_id, p_session_id),
      stripe_payment_intent_id = coalesce(stripe_payment_intent_id, p_payment_intent_id)
    where id = v_offer.id;
    return jsonb_build_object('result', 'already_paid', 'offer_id', v_offer.id);
  end if;

  -- Jacket already belongs to someone else: refund, do not sell a 4th time.
  if v_jacket.status = 'sold' and v_jacket.sold_to is distinct from v_offer.waitlist_id then
    return jsonb_build_object('result', 'refund_required', 'offer_id', v_offer.id);
  end if;

  if v_jacket.status = 'held' and v_jacket.held_by is distinct from v_offer.waitlist_id then
    return jsonb_build_object('result', 'refund_required', 'offer_id', v_offer.id);
  end if;

  select count(*) into v_sold_count from jackets where status = 'sold';
  if v_sold_count >= 3 then
    return jsonb_build_object('result', 'refund_required', 'offer_id', v_offer.id);
  end if;

  update offers
  set
    status = 'paid',
    stripe_checkout_session_id = coalesce(stripe_checkout_session_id, p_session_id),
    stripe_payment_intent_id = coalesce(p_payment_intent_id, stripe_payment_intent_id)
  where id = v_offer.id;

  update jackets
  set status = 'sold', held_by = null, sold_to = v_offer.waitlist_id
  where id = v_offer.jacket_id;

  update waitlist
  set status = 'paid'
  where id = v_offer.waitlist_id;

  return jsonb_build_object('result', 'sold', 'offer_id', v_offer.id, 'jacket_id', v_offer.jacket_id);
end;
$$;

create or replace function mark_offer_refunded(p_offer_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  update offers
  set status = 'refunded'
  where id = p_offer_id
    and status <> 'paid';
end;
$$;

create or replace function expire_offer_and_reoffer(
  p_offer_id uuid,
  p_hold_minutes integer default 30
)
returns offers
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_offer offers%rowtype;
  v_jacket jackets%rowtype;
  v_person waitlist%rowtype;
  v_next offers%rowtype;
begin
  select * into v_offer from offers where id = p_offer_id for update;
  if not found then
    return null;
  end if;

  -- Payment won the race: leave the sale alone.
  if v_offer.status = 'paid' then
    return null;
  end if;

  if v_offer.status <> 'active' then
    return null;
  end if;

  select * into v_jacket from jackets where id = v_offer.jacket_id for update;

  if v_jacket.status = 'sold' then
    update offers set status = 'expired' where id = v_offer.id and status = 'active';
    return null;
  end if;

  update offers
  set status = 'expired'
  where id = v_offer.id;

  update waitlist
  set status = 'expired'
  where id = v_offer.waitlist_id
    and status = 'offered';

  update jackets
  set status = 'available', held_by = null
  where id = v_offer.jacket_id
    and status = 'held';

  select *
  into v_person
  from waitlist
  where status = 'waiting'
  order by position
  limit 1
  for update;

  if not found then
    return null;
  end if;

  insert into offers (jacket_id, waitlist_id, token, expires_at, status)
  values (
    v_offer.jacket_id,
    v_person.id,
    encode(gen_random_bytes(32), 'hex'),
    now() + make_interval(mins => p_hold_minutes),
    'active'
  )
  returning * into v_next;

  update jackets
  set status = 'held', held_by = v_person.id
  where id = v_offer.jacket_id;

  update waitlist
  set status = 'offered'
  where id = v_person.id;

  return v_next;
end;
$$;

create or replace function claim_stripe_event(p_event_id text, p_event_type text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  insert into stripe_events (event_id, event_type)
  values (p_event_id, p_event_type);
  return true;
exception
  when unique_violation then
    return false;
end;
$$;

create or replace function reset_demo()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  -- Supabase rejects DELETE/UPDATE with no WHERE clause.
  delete from offers where id is not null;
  delete from stripe_events where event_id is not null;
  update jackets
  set status = 'available', held_by = null, sold_to = null
  where id is not null;
  update waitlist
  set status = 'waiting'
  where id is not null;
end;
$$;

revoke all on function release_jackets(integer) from public, anon, authenticated;
revoke all on function attach_checkout_session(uuid, text, text) from public, anon, authenticated;
revoke all on function fulfill_paid_offer(uuid, text, text) from public, anon, authenticated;
revoke all on function mark_offer_refunded(uuid) from public, anon, authenticated;
revoke all on function expire_offer_and_reoffer(uuid, integer) from public, anon, authenticated;
revoke all on function claim_stripe_event(text, text) from public, anon, authenticated;
revoke all on function reset_demo() from public, anon, authenticated;

grant execute on function release_jackets(integer) to service_role;
grant execute on function attach_checkout_session(uuid, text, text) to service_role;
grant execute on function fulfill_paid_offer(uuid, text, text) to service_role;
grant execute on function mark_offer_refunded(uuid) to service_role;
grant execute on function expire_offer_and_reoffer(uuid, integer) to service_role;
grant execute on function claim_stripe_event(text, text) to service_role;
grant execute on function reset_demo() to service_role;
