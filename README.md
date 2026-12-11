# Hearth & Crumb: online shop and staff POS

A rebrandable bakery storefront and point-of-sale system that share one Supabase database.

| Page | Who uses it |
|---|---|
| `index.html` | Customers: menu, product pages, cart, pickup orders, "My orders" |
| `admin.html` | Staff, signed in with name + PIN: orders, register, inventory with photos, reports, employees |

## Run it

It's a static site with no build step. Host the files on Netlify, Vercel or GitHub Pages and open `index.html`. Staff go to `/admin.html`, or the shop address with `#staff` on the end.

## Configure

Everything client-specific is in `config.js`:
- the shop's name, colours, logo, currency, time zone, tax rate, opening hours, contact details, banners and deal
- the Supabase project URL and **publishable** key (public by design; never put the service_role key here)

## Database

Run `supabase/schema.sql` once in the Supabase SQL Editor. It's safe to run again. See `SUPABASE-SETUP.md` for the full steps and the security model.

Payments are a demo: no card details are collected and nothing is charged.
