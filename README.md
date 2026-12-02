# QR Table Ordering — Setup Guide

A real, working QR-code ordering system: customers scan a table's code, order
from their phone with OTP verification, and staff see everything live on a
kitchen dashboard. Built with **Next.js 14 (App Router) + TypeScript +
Tailwind + Supabase** (Postgres, Auth, Storage, Realtime). No mock data —
every screen reads and writes real rows in your own Supabase project.

---

## 0. What you need before you start

- Node.js 18+ and VS Code
- A free [Supabase](https://supabase.com) account
- A Twilio (or Vonage/MessageBird) account **only if** you want the phone
  OTP step to actually send SMS. Without it, everything else works, but OTP
  codes won't be delivered — see step 3.

---

## 1. Create the Supabase project

1. Go to supabase.com → **New project**. Note the **Project URL** and
   **anon public key** (Project Settings → API) — you'll need them shortly.
2. Open **SQL Editor → New query**, paste the entire contents of
   `supabase/schema.sql` from this project, and run it. This creates every
   table, security policy, realtime subscription, and the `menu-images`
   storage bucket. It's safe to re-run.

---

## 2. Configure the project in VS Code

```bash
# unzip the project, then:
cd qr-restaurant
npm install
cp .env.local.example .env.local
```

Open `.env.local` and fill in your real values:

```
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

Run it:

```bash
npm run dev
```

Visit `http://localhost:3000`.

---

## 3. Turn on phone OTP (so "Verify with OTP" actually texts customers)

In Supabase: **Authentication → Providers → Phone**.

1. Enable the Phone provider.
2. Choose an SMS provider (Twilio is the simplest) and enter your Twilio
   Account SID, Auth Token, and Message Service SID/From number.
3. Save.

That's it — the app already calls `supabase.auth.signInWithOtp({ phone })`
and `supabase.auth.verifyOtp(...)`, so real codes will be sent as soon as
this is configured. Until you configure it, the app will show a clear error
("SMS is not configured for this restaurant yet") instead of pretending it
worked — no fake/mock OTP codes are used anywhere.

> Twilio trial accounts can only text verified numbers — verify your own
> test phone in the Twilio console while developing.

---

## 4. Create your restaurant

1. Go to `/admin/signup` and fill in the restaurant name, your name, email
   and password. This creates:
   - a Supabase Auth user (you, as `owner`)
   - a row in `restaurants`
   - a row in `staff` linking you to that restaurant
2. You're redirected to `/admin/{your-restaurant-slug}` — your dashboard.

---

## 5. Add tables and print QR codes

1. From the dashboard, open **Tables & QR codes**.
2. Add a table number (e.g. `12`). A real QR code is generated client-side
   (via the `qrcode` package) encoding:
   `https://your-domain.com/order/{restaurant-slug}/{table-qr-token}`
3. Click **Download QR** and print it onto a table tent/sticker.

Each table gets its own unguessable `qr_token` (a UUID), which is how the
app "automatically knows the restaurant + table number" the moment the code
is scanned — no manual selection needed.

---

## 6. Build your menu

1. Open **Menu** from the dashboard.
2. Add categories (Starters, Mains, Drinks…).
3. Click **+ Add item**: upload a real photo (stored in Supabase Storage,
   bucket `menu-images`), set name, description, price, veg/non-veg, and
   category.
4. Toggle **Available / 86'd** any time an item runs out — it disappears
   from the customer menu instantly without deleting it.

---

## 7. Try the full customer flow

1. Open the QR download (or just copy the `/order/...` URL) on your phone.
2. Browse the menu, add items to the cart.
3. Tap **Place order** → you'll be asked to verify your phone (OTP) the
   first time only. After that, the session stays verified.
4. Place the order — it appears instantly on `/kitchen/{slug}`.
5. Add more items later in the same visit — they show up as a new "order"
   inside the same table visit (session), so the kitchen sees them as they
   come in, not just once at the end.
6. Tap **Call waiter** or **Request bill** — both raise a live alert on the
   kitchen dashboard.

---

## 8. Add kitchen/waiter staff accounts

The signup form only creates the **owner**. To add kitchen or waiter staff:

1. Supabase Dashboard → **Authentication → Users → Add user** (set an email
   + password for them).
2. Copy their new user UUID.
3. SQL Editor:

```sql
insert into staff (id, restaurant_id, full_name, role)
values ('paste-their-user-uuid', 'your-restaurant-id', 'Kitchen Staff', 'kitchen');
```

They can now log in at `/admin/login` and will land on `/kitchen/{slug}`
directly.

---

## 9. Deploy it

Easiest path: push this folder to a GitHub repo, then import it on
[Vercel](https://vercel.com) → set the same two environment variables in
Project Settings → Environment Variables → redeploy. Any Node host works
too (`npm run build && npm start`).

Once deployed, regenerate your table QR codes (the URL now uses your real
domain instead of `localhost`).

---

## How it's built (architecture)

```
app/
  page.tsx                        Landing page
  admin/signup, admin/login       Owner + staff auth
  admin/[slug]/page.tsx           Dashboard (today's orders/revenue)
  admin/[slug]/menu/page.tsx      Menu CRUD + image upload
  admin/[slug]/tables/page.tsx    Tables + QR code generator
  kitchen/[slug]/page.tsx         Realtime kitchen display (KDS)
  order/[slug]/[token]/page.tsx   Customer ordering page (the QR target)

components/
  customer/   MenuBrowser, MenuItemCard, CartSheet, OtpModal,
              StickyActions (call waiter / request bill), OrderStatusList
  admin/      MenuItemForm (with Supabase Storage upload)
  ui/         Spinner, EmptyState

lib/
  supabase/client.ts   Single Supabase browser client
  cartStore.ts         Zustand cart (per browser tab, resets on reload —
                        placed orders themselves are safely persisted in
                        Postgres and re-fetched by session id)
  useStaffSession.ts   Auth guard for /admin and /kitchen routes
  types.ts, utils.ts

supabase/schema.sql    Full schema, RLS policies, realtime, storage bucket
```

**Data model:** `restaurants → tables → dining_sessions → orders → order_items`.
A `dining_session` represents one visit at a table (created the moment a
customer's phone loads the menu, closed when staff settle the bill). Every
"Place order" tap creates a new `orders` row inside that session, which is
how customers can keep adding items throughout the meal while the kitchen
still sees each order separately.

**Realtime:** the kitchen dashboard and the customer's "Your orders" list
both subscribe to Postgres changes via Supabase Realtime — no polling.

**Security:** Row Level Security is enabled on every table. Customers (anon
key) can only read menus/tables and create sessions/orders/waiter calls;
they can never read another restaurant's data or edit menu items. Staff
actions (menu edits, order status changes, viewing orders) require a
Supabase Auth session tied to a `staff` row for that specific restaurant,
enforced in Postgres — not just hidden in the UI.

**Error handling:** every network call (auth, menu load, order placement,
image upload, realtime) is wrapped in try/catch with a user-facing toast
(via `sonner`) and, for critical actions, inline error text — nothing fails
silently. Invalid/expired QR codes show a clear "not recognized" screen
instead of a blank page or crash.

**No mock data:** there are no seeded demo restaurants, items, or fake OTP
codes anywhere in the code. Every restaurant, table, menu item, order, and
phone verification is created through the real signup/admin flows and
stored in your Supabase project.

---

## Things you may want to extend next

- Staff invite flow (currently done via one SQL insert, see step 8)
- Order cancellation / refund handling
- Printable KOT (kitchen order ticket) formatting
- Push/SMS notification to the customer when their order status changes
- Multi-language menu content
