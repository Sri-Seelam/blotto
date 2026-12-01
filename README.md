# Colonel Blotto Arena

A real-time classroom game based on the **Colonel Blotto game**, for a high-school mathematics presentation.
Students join from their phones with a room code, secretly split 100 soldiers across 5 towers, and every army
fights every other army in a round-robin. The projected host screen shows the battle, an animated leaderboard
and a full mathematics dashboard (heatmaps, matchup matrix, simulation, approximate Nash equilibrium,
counter-strategies).

**Stack:** React 19 + TypeScript, Tailwind CSS 4, Supabase (Postgres, Row Level Security, Realtime,
anonymous auth), Recharts, Framer Motion, Vite. Deploys to Vercel as a static site.

---

## 1. Try it first: demo mode (no backend)

```bash
npm install
npm run dev
```

Open http://localhost:5173/#/demo. Simulated classmates join, think, and submit armies with different styles
(about 1 in 12 "forgets" to submit, which shows the zero-points rule). You see the projector screen and a phone
side by side. Demo mode runs only in that browser; it is not shared between devices and is not the real game.

---

## 2. Set up the backend (Supabase), about 10 minutes

1. Create a free project at https://supabase.com (a project dedicated to this game is simplest).
2. **SQL Editor → New query**: paste the whole file
   `supabase/migrations/20261125000000_blotto_arena.sql` and click **Run**. Then do the same with
   `supabase/migrations/20261201000000_round_rules.sql` (round types; ties score 0).
   (Or with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.)
3. **Authentication → Sign In / Providers → Anonymous sign-ins**: turn it **on**.
   Students never create accounts; each browser gets an anonymous session, which is how they reconnect.
4. **Authentication → Rate Limits → anonymous sign-ins per hour**: raise it to **200** or more.
   The default (30 per hour per IP address) is too low for a classroom where every phone shares the school's
   network address.
5. Optional safety net: **Database → Extensions → enable `pg_cron`**, then run once in the SQL editor:
   ```sql
   select cron.schedule('blotto-resolve-overdue', '* * * * *', $$select private.resolve_overdue_rounds()$$);
   ```
   Rounds are normally scored by the browsers the moment the timer ends; this also scores them if every
   browser was closed.
6. **Project Settings → API**: copy the **Project URL** and the **anon / publishable key**.

### Environment variables

Copy `.env.example` to `.env.local` and fill in:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL, e.g. `https://abcd1234.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | anon (or publishable) key. This key is public by design; security comes from the database policies. |
| `VITE_PUBLIC_APP_URL` | Optional. The URL students should open (used in the QR code). Defaults to the current site. |

Never put the `service_role` key in the frontend.

Run `npm run dev` again: **Host a game** and **Join** are now enabled.

---

## 3. Deploy to Vercel (public URL for every device)

1. Push this folder to a GitHub repository.
2. On https://vercel.com: **Add New → Project →** import the repository. Vercel detects Vite
   (build `npm run build`, output `dist`).
3. Under **Environment Variables** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
   (and optionally `VITE_PUBLIC_APP_URL` = your Vercel URL). Deploy.
4. Open `https://<your-app>.vercel.app`, click **Host a game**, and project the dashboard.
   Students scan the QR code or go to the site and type the 6-character code.

Or from the command line: `npm i -g vercel && vercel --prod` (add the variables with `vercel env add`).

The app uses hash URLs (`/#/play/ABC123`), so it also works on Netlify, GitHub Pages or any static host
without rewrite rules.

---

## 4. Running a lesson

1. **Host a game**: choose soldiers, number of towers, tower values and round length. Keep the
   **host recovery key** shown on the dashboard: with the room code it lets you take over the room from another
   device.
2. Students join with the code and a nickname. Each gets a 4-digit **PIN** for moving to another device
   (5 wrong PINs lock that nickname for 10 minutes).
3. **Start round.** The host sees how many armies are deployed, never what they are.
4. The round is scored on the server automatically when every active player has submitted, or when the timer
   runs out (plus 2 seconds' grace for slow networks). **End round now** scores it immediately.
   Players who did not submit get 0 points for the round.
5. **Reveal the results**: animated battle of the top two, top commanders with their armies, animated
   leaderboard. Each phone shows that student's own battles, record, win %, rank and towers won.
6. **Analytics** tab (great for the maths discussion): averages, distributions, heatmap of every army, matchup
   matrix, strategy styles, changes across rounds, computer simulation, game-theory mode and the
   "Why no perfect army?" explanation.
7. **Next round**: change soldiers, towers or values if you like (players see the new rules in their lobby).
8. Remove disruptive players from the **Players** tab or by hovering their name. **Close room** at the end
   shows the final podium.

Rules: each army is compared with every other army. On each tower the larger army takes all its points; a tie
scores 0 for both. Each round has a type (the host picks it; the default plan is 1 → 4):

1. **Standard**: towers worth 1–10.
2. **Soldier Snowball**: towers are fought from 1 upward; half of the winner's soldiers at a tower (rounded down)
   join its army at the next tower, and it chains. A tie moves nobody.
3. **Deadly Defeats**: −5 points for each two towers in a row you lose (losing 2, 3, 4, 7, 8 costs 15). A tie is
   not a loss. Scores can go below 0.
4. **Bonus Bundles**: win every tower of a bundle for a bonus: Powers of 2 (1, 2, 4, 8) +20, Primes (2, 3, 5, 7)
   +25, Fibonacci (1, 2, 3, 5, 8) +35. Bonuses stack.
 A player's **score is the average number of tower points won per battle** (total tower
points ÷ battles fought, over all revealed rounds). Rounds a player skips don't count toward their average.
Win/draw/loss records are still shown in the analytics.

---

## 5. Security model

* Clients have **read-only** access to tables; every write goes through a `SECURITY DEFINER` function that
  checks who is calling and validates the input (`supabase/migrations/...sql`).
* **Secret strategies**: Row Level Security lets a player read only their own submission until the host
  reveals the round; the host can read armies only after the round has closed. The armies table is not
  streamed over Realtime.
* **Validation on the server**: correct number of towers, whole numbers, none negative, exactly the round's
  soldier total, round still open, one submission per player, player not removed.
* **Scoring on the server**: the full round-robin runs in one transaction in Postgres. Tower points are stored
  doubled, so half points from ties are exact integers.
* Players cannot change scores (no update rights; totals are applied only by the host's reveal function).
* PIN and host-key hashes live in a `private` schema that the API does not expose; wrong guesses are rate limited.
* Limits: 60 players per room (change `max_players`), 20 rooms per host per hour, nicknames 1–20 characters.

Because players are anonymous, a removed student could rejoin by clearing their browser and choosing a new
nickname; remove them again or close the room if needed.

---

## 6. Tests

```bash
npm test
```

* `tests/engine.test.ts`: scoring rules, validation, round-robin invariants for 37 players, uniform random
  armies, the counter-strategy solver checked against brute force, rock–paper–scissors equilibrium, and an
  exhaustive check that **all 4,598,126 armies** in the classic game can be beaten.
* `tests/sql.test.ts`: runs the real migration in PGlite (Postgres compiled to WebAssembly) with small
  shims for Supabase's `auth` schema, then plays full rounds as different users. It checks that database
  scoring matches the TypeScript engine on every matchup (including tie-heavy games), that armies stay secret,
  that direct writes are refused, auto-resolution, kicking, PIN rejoin with lockout, and host recovery.

Realtime delivery and Supabase Auth themselves can only be tested against a real project: do one rehearsal
with two or three phones before class.

---

## 7. The mathematics in the analytics

* **Number of armies**: compositions of S soldiers into T towers, C(S+T−1, T−1) = 4,598,126 for 100 and 5.
* **Simulation**: uniform random armies via "stars and bars" (every army equally likely), or value-weighted
  (Dirichlet) armies, each played against every class army.
* **Counter-strategy**: an exact best response to any army by a knapsack over the soldier budget (lose a
  tower: cost 0; tie: cost = enemy soldiers; win: cost = enemy + 1). It shows that every army in the classic
  game has a weakness, so no fixed allocation is universally optimal.
* **Game-theory mode (experimental)**: builds the payoff matrix (+1/0/−1) of a *restricted* set of at most 80
  armies and approximates a mixed-strategy Nash equilibrium of that small game by regret matching+. It reports
  the remaining exploitability ε and tests the mix against thousands of armies outside the set. This is
  **not** an exact equilibrium of the full game.

---

## Project layout

```
supabase/migrations/   schema, RLS policies, server functions (single SQL file)
src/lib/               scoring, strategies, analytics, simulation, Nash, counter-strategy, Supabase client
src/game/              live store (Supabase Realtime) and demo engine (simulated players), same interface
src/views/             HostView (projector dashboard) and PlayerView (phone)
src/components/        battlefield, towers, battle animation, leaderboard, analytics tabs
src/pages/             landing, host create/room, player room, demo
tests/                 engine tests and PGlite database tests
```
