-- =====================================================================
-- Hearth & Crumb POS + shop — Supabase schema
-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run again: it creates what is missing and replaces the functions.
--
-- Security model
--   * Customers (the public "anon" key) can READ the menu and call a few
--     functions: place_order, my_orders, product_sales.
--   * Orders and staff tables are NOT readable or writable directly.
--     Staff sign in with name + PIN through staff_login(), which returns a
--     session token; every staff function checks that token on the server.
--   * PINs are stored as bcrypt hashes (pgcrypto). Prices, stock and totals
--     are checked on the server, so a customer can't change them.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table if not exists public.settings (
  id            int primary key default 1 check (id = 1),
  tax_rate      numeric not null default 0.0825,   -- keep in step with taxRate in config.js
  order_prefix  text    not null default 'HC'
);
insert into public.settings (id) values (1) on conflict do nothing;

create table if not exists public.products (
  id          text primary key,
  sku         text,
  name        text not null,
  cat         text not null,
  price       numeric(10,2) not null check (price >= 0),
  stock       int not null default 0 check (stock >= 0),
  kind        text default 'loaf',
  color       text default '#c98a4b',
  featured    boolean not null default false,
  "desc"      text default '',
  pos         int default 999,
  image       text default '',                      -- product photo (small JPEG as data: URL, or https address)
  updated_at  timestamptz not null default now()
);
alter table public.products add column if not exists image text default '';

create table if not exists public.orders (
  id          text primary key,
  date        bigint not null,
  channel     text not null,
  customer    text default 'Walk-in',
  email       text default '',
  phone       text default '',
  pickup      text default '',
  payment     text default '',
  status      text not null default 'Preparing'
              check (status in ('Preparing','Ready for pickup','Completed','Cancelled')),
  items       jsonb not null,
  sub         numeric(10,2) not null,
  disc        numeric(10,2) not null default 0,
  tax         numeric(10,2) not null,
  total       numeric(10,2) not null,
  tendered    numeric(10,2) not null default 0,
  notes       text default '',
  staff_id    uuid,
  staff_name  text default '',
  created_at  timestamptz not null default now()
);
create index if not exists orders_email_idx on public.orders (lower(email));
create index if not exists orders_date_idx  on public.orders (date desc);

create table if not exists public.staff (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  role         text not null default 'Cashier',
  email        text default '',
  phone        text default '',
  pin_hash     text not null,
  active       boolean not null default true,
  created      bigint,
  last_login   bigint default 0,
  pin_changed  bigint
);

create table if not exists public.staff_sessions (
  token       uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references public.staff(id) on delete cascade,
  expires_at  timestamptz not null default now() + interval '12 hours'
);

-- ---------- row level security ----------
alter table public.settings       enable row level security;
alter table public.products       enable row level security;
alter table public.orders         enable row level security;
alter table public.staff          enable row level security;
alter table public.staff_sessions enable row level security;

drop policy if exists "menu is public" on public.products;
create policy "menu is public" on public.products for select to anon, authenticated using (true);
-- No other policies: orders, staff and sessions are reachable only through the functions below.

-- Live menu updates for the shop and the till
do $$ begin
  alter publication supabase_realtime add table public.products;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- ---------- helpers (not callable by the public) ----------
create or replace function public._now_ms() returns bigint
language sql stable as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

create or replace function public._norm(t text) returns text
language sql immutable as $$ select lower(regexp_replace(trim(coalesce(t, '')), '\s+', ' ', 'g')) $$;

create or replace function public._staff_json(s public.staff) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role, 'email', s.email, 'phone', s.phone,
    'active', s.active, 'created', s.created, 'lastLogin', s.last_login)
$$;

create or replace function public._order_json(o public.orders) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', o.id, 'date', o.date, 'channel', o.channel, 'customer', o.customer,
    'email', o.email, 'phone', o.phone, 'pickup', o.pickup, 'payment', o.payment, 'status', o.status,
    'items', o.items, 'sub', o.sub, 'disc', o.disc, 'tax', o.tax, 'total', o.total, 'tendered', o.tendered,
    'notes', o.notes, 'staffId', o.staff_id, 'staffName', o.staff_name)
$$;

create or replace function public._staff(p_token uuid) returns public.staff
language plpgsql security definer set search_path = public, extensions as $$
declare s public.staff;
begin
  select st.* into s from public.staff_sessions ss join public.staff st on st.id = ss.staff_id
   where ss.token = p_token and ss.expires_at > now() and st.active;
  if not found then raise exception 'Your session has ended. Sign in again.' using errcode = '28000'; end if;
  return s;
end $$;

create or replace function public._manager(p_token uuid) returns public.staff
language plpgsql security definer set search_path = public, extensions as $$
declare s public.staff := public._staff(p_token);
begin
  if s.role <> 'Manager' then raise exception 'Only managers can do that'; end if;
  return s;
end $$;

create or replace function public._pin_taken(p_pin text, p_except uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.staff
                  where active and id is distinct from p_except and pin_hash = crypt(p_pin, pin_hash))
$$;

create or replace function public._new_session(p_staff uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  delete from public.staff_sessions where expires_at < now();
  insert into public.staff_sessions (staff_id) values (p_staff) returning token into t;
  return t;
end $$;

-- ---------- public: shop ----------
create or replace function public.place_order(o jsonb, p_token uuid default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  st public.staff; it jsonb; pr public.products; q int;
  v_sub numeric := 0; v_disc numeric; v_tax numeric; v_rate numeric; v_prefix text;
  v_items jsonb := '[]'::jsonb; v_id text; v_pos boolean := p_token is not null; ord public.orders;
begin
  if v_pos then st := public._staff(p_token); end if;
  if jsonb_typeof(o -> 'items') <> 'array' or jsonb_array_length(o -> 'items') = 0 then
    raise exception 'The order is empty'; end if;
  if jsonb_array_length(o -> 'items') > 50 then raise exception 'Too many lines in one order'; end if;
  if not v_pos and (length(trim(coalesce(o ->> 'customer', ''))) < 2 or coalesce(o ->> 'email', '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then
    raise exception 'Please enter your name and a valid email'; end if;
  select tax_rate, order_prefix into v_rate, v_prefix from public.settings where id = 1;

  for it in select value from jsonb_array_elements(o -> 'items') loop
    q := (it ->> 'qty')::int;
    if q is null or q < 1 or q > 99 then raise exception 'Invalid quantity'; end if;
    select * into pr from public.products where id = it ->> 'id' for update;
    if not found then raise exception 'An item in your order is no longer on the menu'; end if;
    if pr.stock < q then raise exception 'Only % × % left in stock', pr.stock, pr.name; end if;
    update public.products set stock = stock - q, updated_at = now() where id = pr.id;
    v_sub := v_sub + pr.price * q;
    v_items := v_items || jsonb_build_object('id', pr.id, 'name', pr.name, 'price', pr.price, 'qty', q);
  end loop;

  -- Staff may give any discount; online orders may carry at most 50 % (the bundle deal).
  v_disc := round(least(greatest(coalesce((o ->> 'disc')::numeric, 0), 0), case when v_pos then v_sub else v_sub * 0.5 end), 2);
  v_tax  := round((v_sub - v_disc) * v_rate, 2);
  v_id   := v_prefix || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 7));

  insert into public.orders (id, date, channel, customer, email, phone, pickup, payment, status, items,
                             sub, disc, tax, total, tendered, notes, staff_id, staff_name)
  values (v_id, public._now_ms(), case when v_pos then 'POS' else 'Online' end,
          left(coalesce(nullif(trim(o ->> 'customer'), ''), 'Walk-in'), 100),
          left(coalesce(o ->> 'email', ''), 200), left(coalesce(o ->> 'phone', ''), 40),
          left(coalesce(o ->> 'pickup', ''), 100), left(coalesce(o ->> 'payment', ''), 40),
          case when v_pos then 'Completed' else 'Preparing' end, v_items,
          round(v_sub, 2), v_disc, v_tax, round(v_sub - v_disc + v_tax, 2),
          case when v_pos then greatest(coalesce((o ->> 'tendered')::numeric, 0), 0) else 0 end,
          left(coalesce(o ->> 'notes', ''), 500), st.id, coalesce(st.name, ''))
  returning * into ord;
  return public._order_json(ord);
end $$;

create or replace function public.my_orders(p_email text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public._order_json(o) order by o.date desc), '[]'::jsonb)
    from (select * from public.orders
           where trim(coalesce(p_email, '')) <> '' and lower(email) = lower(trim(p_email))
           order by date desc limit 50) o
$$;

create or replace function public.product_sales() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(pid, qty), '{}'::jsonb) from (
    select i ->> 'id' as pid, sum((i ->> 'qty')::int) as qty
      from public.orders, jsonb_array_elements(items) i
     where status <> 'Cancelled' and date > public._now_ms() - 30::bigint * 86400000
     group by 1) x
$$;

-- ---------- public: staff sign-in ----------
create or replace function public.staff_needs_setup() returns boolean
language sql stable security definer set search_path = public as $$ select not exists (select 1 from public.staff) $$;

create or replace function public.staff_setup(p_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s public.staff;
begin
  perform pg_advisory_xact_lock(7311);
  if exists (select 1 from public.staff) then raise exception 'Setup is already done. Sign in instead.'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Enter your name'; end if;
  if coalesce(p_pin, '') !~ '^\d{4,8}$' then raise exception 'PIN must be 4 to 8 digits'; end if;
  insert into public.staff (name, role, pin_hash, created, last_login)
  values (left(trim(p_name), 80), 'Manager', crypt(p_pin, gen_salt('bf')), public._now_ms(), public._now_ms())
  returning * into s;
  return jsonb_build_object('token', public._new_session(s.id), 'staff', public._staff_json(s));
end $$;

create or replace function public.staff_login(p_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s public.staff;
begin
  perform pg_sleep(0.3);  -- slows down PIN guessing
  select * into s from public.staff
   where active and public._norm(name) = public._norm(p_name) and pin_hash = crypt(coalesce(p_pin, ''), pin_hash)
   limit 1;
  if not found then raise exception 'That name and PIN don''t match an active account'; end if;
  update public.staff set last_login = public._now_ms() where id = s.id returning * into s;
  return jsonb_build_object('token', public._new_session(s.id), 'staff', public._staff_json(s));
end $$;

create or replace function public.staff_logout(p_token uuid) returns void
language sql security definer set search_path = public as $$ delete from public.staff_sessions where token = p_token $$;

create or replace function public.staff_me(p_token uuid) returns jsonb
language sql security definer set search_path = public as $$ select public._staff_json(public._staff(p_token)) $$;

create or replace function public.staff_list(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._staff(p_token);
  return (select coalesce(jsonb_agg(public._staff_json(s) order by s.name), '[]'::jsonb) from public.staff s);
end $$;

create or replace function public.staff_orders(p_token uuid, p_limit int default 500) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._staff(p_token);
  return (select coalesce(jsonb_agg(public._order_json(o) order by o.date desc), '[]'::jsonb)
            from (select * from public.orders order by date desc limit least(greatest(p_limit, 1), 1000)) o);
end $$;

-- Add (no id) or update (with id) an employee. Managers only.
create or replace function public.staff_save(p_token uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare m public.staff := public._manager(p_token); s public.staff; v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if v_id is null then
    if length(trim(coalesce(p ->> 'name', ''))) < 2 then raise exception 'Enter the employee''s name'; end if;
    if coalesce(p ->> 'pin', '') !~ '^\d{4,8}$' then raise exception 'PIN must be 4 to 8 digits'; end if;
    if public._pin_taken(p ->> 'pin', null) then raise exception 'Another active employee already uses that PIN'; end if;
    insert into public.staff (name, role, email, phone, pin_hash, created)
    values (left(trim(p ->> 'name'), 80), coalesce(nullif(p ->> 'role', ''), 'Cashier'),
            left(coalesce(p ->> 'email', ''), 200), left(coalesce(p ->> 'phone', ''), 40),
            crypt(p ->> 'pin', gen_salt('bf')), public._now_ms())
    returning * into s;
  else
    update public.staff set
      name   = coalesce(left(nullif(trim(p ->> 'name'), ''), 80), name),
      role   = coalesce(nullif(p ->> 'role', ''), role),
      email  = coalesce(left(p ->> 'email', 200), email),
      phone  = coalesce(left(p ->> 'phone', 40), phone),
      active = coalesce((p ->> 'active')::boolean, active)
    where id = v_id returning * into s;
    if not found then raise exception 'That employee no longer exists'; end if;
    if not exists (select 1 from public.staff where active and role = 'Manager') then
      raise exception 'Keep at least one active manager'; end if;
    if not s.active then delete from public.staff_sessions where staff_id = s.id; end if;
  end if;
  return public._staff_json(s);
end $$;

-- Change a PIN. Your own needs your current PIN; someone else's needs a manager.
create or replace function public.staff_set_pin(p_token uuid, p_staff uuid, p_new text, p_current text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare me public.staff := public._staff(p_token);
begin
  if p_staff = me.id then
    if me.pin_hash <> crypt(coalesce(p_current, ''), me.pin_hash) then raise exception 'Your current PIN isn''t right'; end if;
  elsif me.role <> 'Manager' then raise exception 'Only managers can change other people''s PINs';
  end if;
  if coalesce(p_new, '') !~ '^\d{4,8}$' then raise exception 'PIN must be 4 to 8 digits'; end if;
  if public._pin_taken(p_new, p_staff) then raise exception 'Another active employee already uses that PIN'; end if;
  update public.staff set pin_hash = crypt(p_new, gen_salt('bf')), pin_changed = public._now_ms() where id = p_staff;
end $$;

-- Add (no id) or update (with id) a product. Any signed-in staff member.
create or replace function public.product_save(p_token uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id text := nullif(p ->> 'id', ''); r public.products;
begin
  perform public._staff(p_token);
  if v_id is not null and exists (select 1 from public.products where id = v_id) then
    update public.products set
      name     = coalesce(nullif(p ->> 'name', ''), name),
      cat      = coalesce(nullif(p ->> 'cat', ''), cat),
      price    = coalesce((p ->> 'price')::numeric, price),
      stock    = coalesce(greatest((p ->> 'stock')::int, 0), stock),
      kind     = coalesce(p ->> 'kind', kind),
      color    = coalesce(p ->> 'color', color),
      featured = coalesce((p ->> 'featured')::boolean, featured),
      "desc"   = coalesce(p ->> 'desc', "desc"),
      image    = case when p ? 'image' then left(coalesce(p ->> 'image', ''), 400000) else image end,
      updated_at = now()
    where id = v_id returning * into r;
  else
    if length(trim(coalesce(p ->> 'name', ''))) < 2 then raise exception 'Enter a product name'; end if;
    if length(coalesce(p ->> 'image', '')) > 400000 then raise exception 'That photo is too large'; end if;
    insert into public.products (id, sku, name, cat, price, stock, kind, color, featured, "desc", pos, image)
    values (coalesce(v_id, substr(md5(random()::text), 1, 10)), p ->> 'sku', trim(p ->> 'name'), coalesce(p ->> 'cat', 'Bread'),
            coalesce((p ->> 'price')::numeric, 0), greatest(coalesce((p ->> 'stock')::int, 0), 0),
            coalesce(p ->> 'kind', 'loaf'), coalesce(p ->> 'color', '#c98a4b'), coalesce((p ->> 'featured')::boolean, false),
            coalesce(p ->> 'desc', ''), (select coalesce(max(pos), 0) + 1 from public.products), coalesce(p ->> 'image', ''))
    returning * into r;
  end if;
  return to_jsonb(r);
end $$;

-- Change an order's status; cancelling puts stock back, un-cancelling takes it again.
create or replace function public.order_status(p_token uuid, p_id text, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders; it jsonb; sgn int;
begin
  perform public._staff(p_token);
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'That order no longer exists'; end if;
  if o.status = p_status then return public._order_json(o); end if;
  sgn := case when p_status = 'Cancelled' then 1 when o.status = 'Cancelled' then -1 else 0 end;
  if sgn <> 0 then
    for it in select value from jsonb_array_elements(o.items) loop
      update public.products set stock = greatest(stock + sgn * (it ->> 'qty')::int, 0), updated_at = now()
       where id = it ->> 'id';
    end loop;
  end if;
  update public.orders set status = p_status where id = p_id returning * into o;
  return public._order_json(o);
end $$;

-- Fixed search_path on helpers, and an index for session lookups (Supabase advisor fixes)
alter function public._now_ms() set search_path = public;
alter function public._norm(text) set search_path = public;
alter function public._staff_json(public.staff) set search_path = public;
alter function public._order_json(public.orders) set search_path = public;
create index if not exists staff_sessions_staff_id_idx on public.staff_sessions (staff_id);

-- ---------- permissions ----------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.place_order(jsonb, uuid), public.my_orders(text), public.product_sales(),
  public.staff_needs_setup(), public.staff_setup(text, text), public.staff_login(text, text),
  public.staff_logout(uuid), public.staff_me(uuid), public.staff_list(uuid), public.staff_orders(uuid, int),
  public.staff_save(uuid, jsonb), public.staff_set_pin(uuid, uuid, text, text),
  public.product_save(uuid, jsonb), public.order_status(uuid, text, text)
to anon, authenticated;
revoke all on public.orders, public.staff, public.staff_sessions, public.settings from anon, authenticated;
grant select on public.products to anon, authenticated;

-- ---------- starter menu (skip or edit for another client) ----------
insert into public.products (id, sku, name, cat, price, stock, kind, color, featured, "desc", pos) values
 ('sourdough','HC-101','Country sourdough','Bread',8.50,14,'loaf','#c98a4b',true,'48-hour fermented wheat and rye with a blistered crust and open crumb. 900 g loaf.',0),
 ('rye','HC-102','Seeded rye','Bread',7.75,4,'loaf','#7a4f32',false,'Dense Danish-style rye packed with sunflower, flax and pumpkin seeds.',1),
 ('baguette','HC-103','Baguette','Bread',4.25,22,'baguette','#d79b55',false,'Crisp shell, creamy crumb. Baked three times a day.',2),
 ('brioche','HC-104','Brioche loaf','Bread',9.00,6,'loaf','#e0a04a',false,'Butter-rich and golden. Best for French toast.',3),
 ('croissant','HC-105','Butter croissant','Pastry',3.75,30,'croissant','#dc9a43',true,'Laminated with cultured butter over three days. 81 layers.',4),
 ('painchoc','HC-106','Pain au chocolat','Pastry',4.25,18,'croissant','#b8742f',false,'Two batons of 70 % dark chocolate inside croissant dough.',5),
 ('cardamom','HC-107','Cardamom bun','Pastry',4.50,3,'bun','#cf8d47',true,'Swedish-style knot with freshly ground cardamom and pearl sugar.',6),
 ('almond','HC-108','Almond croissant','Pastry',4.95,0,'croissant','#e3b06a',false,'Twice-baked with frangipane and toasted flaked almonds.',7),
 ('lemon','HC-109','Lemon drizzle slice','Cake',5.25,9,'slice','#f3d35c',false,'Sharp lemon syrup soaked into a light sponge, crunchy sugar top.',8),
 ('carrot','HC-110','Carrot cake slice','Cake',5.50,7,'slice','#d8823a',true,'Spiced carrot and walnut sponge with cream cheese frosting.',9),
 ('torte','HC-111','Chocolate torte (whole)','Cake',38.00,2,'torte','#4a2a20',false,'Flourless dark chocolate torte, serves 10. Order ahead for weekends.',10),
 ('brownbutter','HC-112','Brown butter cookie','Cookies',2.95,40,'cookie','#c48a4e',false,'Chewy middle, crisp edge, flaked sea salt.',11),
 ('oat','HC-113','Oat & raisin cookie','Cookies',2.75,25,'cookie','#b98d5d',false,'Rolled oats, plump raisins and a little cinnamon.',12),
 ('flatwhite','HC-114','Flat white','Drinks',4.40,99,'cup','#8a5a3b',false,'Double ristretto with silky steamed milk.',13),
 ('chai','HC-115','Chai latte','Drinks',4.80,99,'cup','#c79560',false,'House chai brewed with whole spices and black tea.',14),
 ('oj','HC-116','Fresh orange juice','Drinks',4.95,12,'glass','#f39a1e',false,'Pressed to order from Valencia oranges.',15)
on conflict (id) do nothing;
