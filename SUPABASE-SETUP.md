# Running the shop and staff POS on Supabase

The app picks its database automatically:

| Where it runs | Database it uses |
|---|---|
| Hosted by you (Vercel, Netlify…) with `supabase.url` and `supabase.anonKey` filled in `config.js` | **Supabase** |
| The claude.ai artifact link | Claude's artifact database (Claude pages can't reach Supabase) |
| A file opened on your computer | This browser only (marked "Offline demo") |

## 1. Create the database (about 2 minutes)

1. Sign in at supabase.com and create a project (any region near your shop).
2. In the project, open **SQL Editor → New query**.
3. Paste all of `supabase/schema.sql` and press **Run**. It creates the tables, the security rules, the server functions and the 16-item starter menu. Running it again later is safe.
4. If your tax rate isn't 8.25 %, change it in both places so totals match:
   - in Supabase: **Table Editor → settings → tax_rate**
   - in `config.js`: `taxRate`

## 2. Connect the app

1. In Supabase, open **Project Settings → API** and copy:
   - **Project URL**
   - the **anon public** key (never the `service_role` key)
2. Paste them into `config.js`:

   ```js
   supabase: {
     url: "https://YOUR-PROJECT.supabase.co",
     anonKey: "eyJhbGciOi..."
   }
   ```

## 3. Put the files online

Upload these files together to any static host:

```
index.html   admin.html   config.js   store.js   styles.css
```

- **Netlify:** app.netlify.com → **Add new site → Deploy manually** → drag the folder in.
- **Vercel:** vercel.com → **Add New → Project** → upload the folder. No build settings are needed.

Then:

- Customers use `https://your-site/`.
- Staff use `https://your-site/admin.html` (not linked from the shop). The shop link plus `#staff` also opens it.
- The first person to open `admin.html` creates the manager account with their name and PIN.

## What changes on Supabase

- **Anyone can order.** Customers don't need a Claude account. Orders, stock checks and totals are worked out on the Supabase server, so prices can't be changed from the browser.
- **Stock can't oversell.** Each order locks the products it uses while it takes the stock.
- **Staff sign-in is checked on the server.** PINs are stored as bcrypt hashes and never sent to the browser. A sign-in gives a 12-hour session, and every staff action is checked against it. A wrong PIN takes a moment longer to answer, which slows down guessing.
- **Customer privacy.** The public key can read the menu but not orders or staff. "My orders" returns only the orders for the email typed in.
- **Live updates.** Menu and stock changes reach every open shop and till instantly. Staff screens refresh orders every 5 seconds.

## Good to know

- Moving data across: orders and staff from the claude.ai version don't copy over. Start fresh on Supabase, or ask Claude to export them.
- Payments are still a demo. To take real payments, add a payment provider such as Stripe (a separate step).
- Backups: Supabase backs up paid projects daily. On the free plan, export from **Database → Backups**, or with `pg_dump`.
