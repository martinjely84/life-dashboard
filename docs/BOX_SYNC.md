# Box → Supabase sync

`scripts/sync-box/sync.mjs` copies the box Command Centre's **to-dos** and
**calendar** (`/home/box/command-centre/data/cc.db`) into Supabase, so the
family board online shows what the box knows. Run it on the box.

- **Read-only on the box.** It opens the SQLite file with
  `readOnly: true` and never writes to it.
- **No dependencies.** It uses Node's built-in `node:sqlite` and `fetch`,
  so you need **Node 22.5 or newer** (`node -v`). You don't need
  `npm install`.
- **Secrets stay in an env file**, never on the command line. Key values
  are never printed.
- **Idempotent.** Run it as often as you like. Every 5 minutes is fine.

## What it syncs

| Box | Supabase | How |
|---|---|---|
| `todos` | `todos` (`source = 'box'`) | Same ids. New ones are inserted. For changed ones, a **three-way merge**: a field the box changed since the last sync takes the box value, and a field only changed on the web (e.g. ticked on a phone) is kept. If both changed, the box wins and it's counted in the output. Gone from the box → `archived_at` (never deleted). |
| `calendar_sources` | `calendar_sources` | Name and feed status. **Not the ICS URL.** Error text has URLs redacted. |
| `calendar_events` | `calendar_events` | Upsert by id. Gone from the box → `archived_at`. Descriptions and raw ICS aren't copied. |

| `bots`, `bot_updates` | `bots`, `bot_updates` (migration 04) | `--only bots`. Upsert by id; the roster and the newest 40 feed lines per bot. A bot gone from the box gets `archived_at`. Read-only on the site (**Bots** tab, `/bots`, `/bots/<slug>`, and bot chips on the Life Domain cards). |

**All-day events:** any event whose start is a bare date (`2026-11-20`)
becomes an all-day event with `start_date`/`end_date`, even if the box
flagged it as timed. The box had such rows, and reading them as instants
is what put them at 6 PM the evening before. The database's check
constraint refuses any other shape.

## Set up

1. Get a checkout of this repo on the box, e.g.
   `git clone https://github.com/martinjely84/life-dashboard ~/life-dashboard`.
2. Create the env file (it's outside the repo, so it can't be committed):

   ```bash
   mkdir -p ~/.config/family-board
   install -m 600 /dev/null ~/.config/family-board/supabase.env
   nano ~/.config/family-board/supabase.env
   ```

   ```ini
   SUPABASE_URL=https://<project>.supabase.co
   # Supabase → Project Settings → API Keys → Secret key (sb_secret_…).
   # NOT the publishable key; the script refuses that one.
   SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
   # Optional:
   # CC_DB_PATH=/home/box/command-centre/data/cc.db
   # SYNC_CALENDAR_SOURCES=family,work,board   # default: all of them
   ```

   The script warns if the file is readable by other users.

3. Try it:

   ```bash
   cd ~/life-dashboard
   node scripts/sync-box/sync.mjs --check-db   # offline: reads the box DB, no network, no key
   node scripts/sync-box/sync.mjs --dry-run    # reads Supabase, writes nothing
   node scripts/sync-box/sync.mjs              # for real
   ```

   Output is counts only, e.g.
   `synced {"todos":{"box":31,"inserted":31,…},"calendar":{"events":123,"all_day":24,"date_only_fixed":3,…}}`.

## Run it every 5 minutes

**systemd (user) timer:**

```ini
# ~/.config/systemd/user/family-board-sync.service
[Unit]
Description=Push Command Centre to-dos and calendar to Supabase

[Service]
Type=oneshot
WorkingDirectory=%h/life-dashboard
ExecStart=/usr/bin/env node scripts/sync-box/sync.mjs
```

```ini
# ~/.config/systemd/user/family-board-sync.timer
[Unit]
Description=Family board sync every 5 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now family-board-sync.timer
loginctl enable-linger "$USER"      # keep running when logged out
journalctl --user -u family-board-sync -n 20
```

**or cron:**

```cron
*/5 * * * * cd $HOME/life-dashboard && /usr/bin/env node scripts/sync-box/sync.mjs >> $HOME/.local/state/family-board-sync.log 2>&1
```

## Options

| Flag | Meaning |
|---|---|
| `--env PATH` | env file (default `~/.config/family-board/supabase.env`, or `$FAMILY_BOARD_ENV`) |
| `--db PATH` | box database (default `/home/box/command-centre/data/cc.db`, or `CC_DB_PATH`) |
| `--dry-run` | compute everything, write nothing |
| `--only todos` / `--only calendar` | one half only |
| `--check-db` | offline sanity check of the box database |

## Family Finance bot

`scripts/sync-finance/push.mjs` is separate from the box sync. The Family
Finance bot calls it whenever it has a new rolling summary. The web app
only reads the result (Finance tab, and Family board → Finance).

- **Service-role key only.** Same env file as the box sync
  (`~/.config/family-board/supabase.env`: `SUPABASE_URL` and
  `SUPABASE_SERVICE_ROLE_KEY`). The script refuses the publishable key.
- **No dollars in the log.** Output is row counts.
- **Full picture each time.** Rows left out of the payload are archived,
  not deleted. Sending the same file again changes nothing visible.
- **Summaries only.** Do not send account numbers, card numbers, salaries
  or mortgage details. The script rejects forbidden keys (`account_number`,
  `iban`, `routing_number`, `salary`, `mortgage`, …) and any text with a
  long digit run. Amounts are integer cents.

Run migration `supabase/migrations/20261201_03_finance.sql` first
([MIGRATION_NOTES.md](../MIGRATION_NOTES.md) step 9).

### Payload

One JSON object:

| Field | Meaning |
|---|---|
| `source` | optional, default `family-finance` |
| `snapshots` | at least one. `period_kind` is `month` or `rolling_30`. Use stable ids `month` and `rolling-30`. |
| `periods` | monthly trend. `id` is `YYYY-MM`. |
| `items` | bills and watch items. `kind` is `bill`, `upcoming` or `watch`. `status` is `upcoming`, `paid` or `watch`. |
| `notes` | short highlights. `pinned: true` sorts first. |

Amounts are cents (`840000` = 840.00 in the `currency`, default `USD`).
Cashflow is not stored; the tab computes income minus spend. `savings_cents`
is whatever snapshot the bot wants to show (it may be null).

A synthetic example (not a real household) is printed by:

```bash
node scripts/sync-finance/push.mjs --print-sample
```

### Run it

```bash
cd ~/life-dashboard
node scripts/sync-finance/push.mjs --print-sample > /tmp/sample-finance.json
node scripts/sync-finance/push.mjs --dry-run --file /tmp/sample-finance.json
node scripts/sync-finance/push.mjs --file /path/to/digest.json
```

Or pipe the JSON: `node scripts/sync-finance/push.mjs < digest.json`.

The bot should send its own digest, not the sample. Open the Finance tab
(or wait a moment — the tab listens for changes) to see the update.

Suggested schedule: whenever the bot finishes a refresh, or hourly. The
push is idempotent.

| Flag | Meaning |
|---|---|
| `--file PATH` | JSON digest. If omitted, stdin is read when it is not a terminal. |
| `--env PATH` | env file (default `~/.config/family-board/supabase.env`, or `$FAMILY_BOARD_ENV`) |
| `--dry-run` | check the payload and the key, write nothing |
| `--print-sample` | print a fake digest and exit. No key, no network. |

## Good to know

- The box's ICS sync keeps running as before. This script only mirrors its
  results, so the online calendar is at most ~5 minutes behind the box.
- Ticks made on the web are **not** written back to the box (the box is
  read-only to this script). If someone un-ticks a to-do on the box after
  it was ticked on the web, the box's change wins on the next sync.
- To-dos made on the web stay web-only (`source` is null) and the sync
  never touches them.
- Tests: `npm test` covers the mapping and merge (`tests/sync-map.test.mjs`).


## Bots tab (roster mirror)

The **Bots** tab shows every bot on the desk, grouped by life area, one page per
bot. It is **members-only**: the data lives in Supabase (migration
`20261208_04_bots.sql`, RLS like Finance), never in the repo or in a public file.

```bash
# on the box (Command Centre CLI)
cc bot publish --owner ceo          # the one command for Ops runs: refresh from open-items, then push
cc bot push                         # push only (needs ~/.config/family-board/supabase.env)
cc bot export --out bots.sql        # no key: SQL for the Supabase connector / SQL editor (idempotent)
node scripts/sync-box/sync.mjs --only bots [--dry-run | --sql]   # what the above call
```

With no env file, `cc bot publish` writes `/workspace/desk/bots-publish.sql`; run it with
the Supabase connector's `execute_sql` (project `nmfoqkrdalhhtymbekpp`). Nothing else changes.
Lane → Life Domain mapping lives in `scripts/sync-box/bots.mjs` (`LANE_DOMAINS`, `BOT_DOMAINS`).
