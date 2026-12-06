# Sacbé

Intercity bus tickets for Honduras: search a route, pick seats on a map of the bus, pay cash at PagoExpress and board with a QR code. Bus companies get a panel to scan tickets, confirm payments and manage their trips.

**Live:** https://sacbe-theta.vercel.app · **User manual:** [Sacbé User Manual](https://claude.ai/artifact/P5VkzKcz5TS21sNw12rRC3) · **Checklist:** [issue #26](https://github.com/ReneBourdeth/sacbe/issues/26)

*Sacbé* is the Maya word for the white raised roads that joined their cities.

## What it does

**Passengers**
- Search 15 routes between six cities (San Pedro Sula, Tegucigalpa, La Ceiba, Comayagua, Choluteca, Copán Ruinas), one way or round trip.
- Pick a departure and up to 6 seats on a live seat map (seats taken by others update without reloading).
- Buy without an account: confirmation by email or WhatsApp. Or sign in with an email link (no password).
- Pay cash at PagoExpress; get one QR ticket per seat; download it or send it to WhatsApp. Unpaid reservations expire after 24 hours (or when the bus leaves) and the seat goes back on sale.
- See tickets in *Mis boletos*; cancel before departure (paid tickets are refunded by the company).
- Spanish / English, light / night mode, phone, tablet and desktop.

**Bus companies** (`/panel`, staff email + password)
- Scan a ticket's QR with the phone camera (or type the code) to board it, on the day of the trip.
- See each day's trips and passengers; mark cash payments as paid and refunds as paid back.
- Create routes and trips, change a trip's time or price.
- Revenue by route for any date range.

**Sacbé admins** (same `/panel`): a table of every company (routes, upcoming trips, tickets sold, revenue); **Abrir** makes the panel work as that company.

## How it is built

| Part | Tool |
|---|---|
| Web app | Next.js 14 (App Router), React 18, TypeScript |
| Database, auth, live updates | Supabase: PostgreSQL with row-level security, SQL functions, Realtime, email-link and anonymous (guest) sign-in |
| QR codes | `qrcode` (images made in the browser and by the `/qr/<code>` route) |
| Hosting | Vercel (every push to `main` goes live) |
| Design | the *taste* design skill (kit in `public/assets`), Figtree type, logo from the *logo-design* skill |

**Rules the code follows**
- The browser only holds the public (publishable) Supabase key. What each person may read or change is decided by row-level security in the database (`docs/schema.sql`, `docs/panel-empresa.sql`).
- Everything that changes data runs as one SQL function, in one transaction: booking (`reservar_varios`), cancelling, marking paid, validating a ticket. The browser never sends a price or a user id that the database trusts.
- Every staff rule goes through one function, `mi_empresa()`: the staff member's company, or the company an admin picked. That is all admin mode needed.
- A seat is taken by one `update … where estado = 'disponible'`, so two people can never get the same seat.
- Ticket codes (`SCB-XXXX-XXXX-XXXX`, 60 random bits) come from the browser's secure random generator, so they can't be guessed.
- Every text the user sees is in `src/lib/i18n.tsx` (or `src/app/inicio-textos.ts` for the home page), in Spanish and English.

## Project structure

```
src/
  app/                    pages (folder = URL)
    page.tsx, InicioCliente.tsx, inicio-textos.ts, RedRutas.tsx   /  home: search, route map, sample windows
    resultados/           /resultados  departures window, seat map, booking window (ModalCompra)
    mis-viajes/           /mis-viajes  my tickets
    entrar/               /entrar      email-link sign-in (+ /callback)
    panel/                /panel       company panel: scanner, schedules, revenue; admin mode (Admin.tsx)
    creditos/             /creditos    photo credits
    qr/[codigo]/          /qr/<code>   a ticket's QR as a PNG
    icon1.svg, apple-icon1.png         tab and iPhone icons
  components/             shared UI: top bar and footer, departures window, macaw logo, switches
  lib/                    logic without UI: api.ts (every database call), i18n, dates, prices, QR, phone numbers
  styles/globals.css      colours, type and layout of the inner pages
public/assets/            the taste design kit (home page) and inicio.css
docs/                     database SQL (run in order, below) and logo masters (docs/logo)
```

## Run it locally

1. **Supabase:** create a project. In the SQL Editor run, in this order: `docs/schema.sql`, `docs/sprint1-reservas.sql`, `docs/asientos-trigger.sql`, `docs/panel-empresa.sql`, `docs/cancelaciones.sql`, `docs/admin-y-arreglos.sql` (admin mode, seat expiry, boarding-day check), and optionally `docs/viajes-demo.sql` (demo trips for 30 days). Then run `docs/pruebas.sql`: every row must say `ok = true`. To make yourself an admin, run the last line of `docs/admin-y-arreglos.sql` with your login's email.
2. In Supabase → Authentication → URL Configuration, set the Site URL to your address and add `http://localhost:3000/**` to the redirect URLs. Turn on anonymous sign-ins (guest checkout uses them).
3. Copy `env.example` to `.env.local` and fill in the project URL and publishable key.
4. Run:

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # unit tests (node --test)
npm run lint
npm run build
```

## Branches and releases

`sprint-2` is where work happens. A release fast-forwards `develop` to it, merges it into `main` and pushes all three; Vercel deploys `main`. CI (`.github/workflows/ci.yml`) runs lint, tests and a build on every push. Commit messages start with `feat:`, `fix:`, `design:`, `docs:` or `chore:`.

## Limits and next steps

- Only cash payment is real. The card option is a test mode: it fills in the test card 4242 4242 4242 4242 (read-only, so no real card is typed), books the seats and shows the QR, charges nothing, and leaves the ticket reserved. Real cards need Stripe (issue #12).
- Supabase's free email sends about 2 emails an hour; a free SMTP service (e.g. Gmail) would lift it.
- Automatic WhatsApp messages are paid, so passengers send their tickets to themselves.
- The free database pauses after 7 days without use; demo trips must be reloaded after they run out (`docs/viajes-demo.sql`; the current ones run until January 5, 2027).
- Ideas: installable app (PWA), push reminders, routes to Guatemala and El Salvador.

## Credits

Photographs from Wikimedia Commons, credited on [/creditos](https://sacbe-theta.vercel.app/creditos). Design kit: taste skill (MIT, `public/assets/LICENSE-taste-skill.txt`). Logo made with the logo-design skill (MIT).
