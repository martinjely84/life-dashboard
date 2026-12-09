import { useEffect, useMemo, useState } from 'react'
import { useCalendar } from '../lib/calendar'
import { dateKey, addDays, daysBetween } from '../lib/tz'
import {
  CATEGORIES, catInfo, DOW, monthName, longDate, shortDate, timeRange, fmtClock,
  itemsOn, itemsByDay, monthGrid, startOfWeek, startOfMonth, addMonths, addYears, yearList, earliestN400,
} from '../lib/calendarModel'

// Daily / weekly / monthly / yearly calendar. Read-only; every date is a
// Chicago calendar date and every time is Central wall-clock time. Data:
// calendar_items + calendar_gaps (migration 06), read through /api/calendar.

const MODES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']]
const PEOPLE = ['Martin', 'Joanne', 'Sophia', 'Elsie']

const parseKey = (k) => k.split('-').map(Number)
const dayNum = (k) => parseKey(k)[2]
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

function initialState() {
  const q = new URLSearchParams(window.location.search)
  const mode = MODES.some(([m]) => m === q.get('v')) ? q.get('v') : 'month'
  const d = /^\d{4}-\d{2}-\d{2}$/.test(q.get('d') || '') ? q.get('d') : dateKey()
  return { mode, anchor: d }
}

export default function Calendar() {
  const st = useCalendar()
  const today = dateKey()
  const [{ mode, anchor }, setNav] = useState(initialState)
  const [cats, setCats] = useState(() => new Set(Object.keys(CATEGORIES)))
  const [who, setWho] = useState('all')
  const [sel, setSel] = useState(null)

  useEffect(() => {
    const u = new URL(window.location.href)
    u.searchParams.set('v', mode)
    u.searchParams.set('d', anchor)
    window.history.replaceState(null, '', u)
  }, [mode, anchor])

  const items = useMemo(() => st.items.filter((i) => cats.has(i.category)
    && (who === 'all' || (i.who || '').includes(who))), [st.items, cats, who])

  if (st.status === 'loading') return <div className="center">Loading calendar…</div>
  if (st.status === 'error') {
    return (
      <div className="err">
        <strong>Could not load the calendar.</strong> {st.error}
        <div style={{ marginTop: 6, color: 'var(--mut)' }}>
          Migration 06 (supabase/migrations/20261208_06_calendar_items.sql) has to be applied and the items loaded.
        </div>
      </div>
    )
  }

  const go = (m, a) => { setSel(null); setNav({ mode: m, anchor: a }) }
  const step = (dir) => {
    const a = mode === 'day' ? addDays(anchor, dir) : mode === 'week' ? addDays(anchor, 7 * dir)
      : mode === 'month' ? addMonths(startOfMonth(anchor), dir) : addYears(anchor, dir)
    go(mode, a)
  }
  const [ay, am] = parseKey(anchor)
  const title = mode === 'day' ? longDate(anchor)
    : mode === 'week' ? `${shortDate(startOfWeek(anchor))} – ${shortDate(addDays(startOfWeek(anchor), 6))}, ${parseKey(addDays(startOfWeek(anchor), 6))[0]}`
      : mode === 'month' ? `${monthName(am)} ${ay}` : String(ay)
  const toggleCat = (c) => setCats((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n })

  return (
    <div className="cal">
      <div className="cal-hd">
        <div>
          <h2>Calendar</h2>
          <p>Central time · {plural(st.items.length, 'dated item')} · each with its source</p>
        </div>
        <p className="cal-note">{st.demo ? 'Sample data (no database connected)' : 'Appointments, expiries, school and deadlines'}</p>
      </div>

      <div className="cal-bar">
        <div className="cal-tabs" role="tablist" aria-label="Calendar view">
          {MODES.map(([m, label]) => (
            <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => go(m, anchor)}>{label}</button>
          ))}
        </div>
        <div className="cal-step">
          <button onClick={() => step(-1)} aria-label="Previous">‹</button>
          <button className="cal-today" onClick={() => go(mode, today)}>Today</button>
          <button onClick={() => step(1)} aria-label="Next">›</button>
        </div>
        <div className="cal-title">{title}</div>
      </div>

      <div className="cal-filters">
        <div className="cal-chips">
          {Object.entries(CATEGORIES).map(([c, info]) => (
            <button key={c} className={`cal-chip-f${cats.has(c) ? ' on' : ''}`} style={{ '--c': info.color }} onClick={() => toggleCat(c)}>
              <i />{info.label}
            </button>
          ))}
        </div>
        <select aria-label="Person" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="all">Everyone</option>
          {PEOPLE.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>

      {sel && <Detail item={sel.item} dateKey={sel.key} onClose={() => setSel(null)} />}

      {mode === 'day' && <DayView items={items} anchor={anchor} today={today} onPick={setSel} onGo={go} />}
      {mode === 'week' && <WeekView items={items} anchor={anchor} today={today} onPick={setSel} onGo={go} />}
      {mode === 'month' && <MonthView items={items} anchor={anchor} today={today} onPick={setSel} onGo={go} />}
      {mode === 'year' && <YearView items={items} anchor={anchor} today={today} onPick={setSel} onGo={go} />}

      <DocumentsCard items={st.items} today={today} onPick={setSel} />
      <CitizenshipCard />
      <MissingCard gaps={st.gaps} />
    </div>
  )
}

function Detail({ item, dateKey: key, onClose }) {
  const info = catInfo(item.category)
  return (
    <aside className="cal-detail" style={{ '--c': info.color }}>
      <button className="cal-x" onClick={onClose} aria-label="Close">×</button>
      <div className="cal-d-cat"><i />{info.label}{item.kind && item.kind !== 'event' ? ` · ${item.kind}` : ''}</div>
      <h3>{item.title}</h3>
      <p className="cal-d-when">
        {longDate(key)}{item.approx ? ' (month only / estimated)' : ''}
        {item.end_date && item.end_date > item.start_date ? ` – through ${longDate(item.end_date)}` : ''}
        {item.start_time ? ` · ${timeRange(item)} CT` : ''}
        {item.recur ? ` · repeats ${item.recur}` : ''}
      </p>
      <p className="cal-d-who">{item.who || 'Family'}</p>
      {item.note && <p className="cal-d-note">{item.note}</p>}
      <p className="cal-d-src">Source: {item.source}</p>
    </aside>
  )
}

function Chip({ item, dateKey: key, onPick, showTime = true }) {
  const c = catInfo(item.category).color
  return (
    <button className={`cal-ev${item.approx ? ' approx' : ''}`} style={{ '--c': c }} onClick={() => onPick({ item, key })} title={item.title}>
      {showTime && item.start_time && <b>{fmtClock(item.start_time)}</b>} {item.title}{item.approx ? ' ~' : ''}
    </button>
  )
}

function DayView({ items, anchor, today, onPick, onGo }) {
  const list = itemsOn(items, anchor)
  const allDay = list.filter((i) => !i.start_time)
  const timed = list.filter((i) => i.start_time)
  const upcoming = Object.entries(itemsByDay(items, addDays(anchor, 1), addDays(anchor, 14)))
  return (
    <div className="cal-day">
      <section className="cal-panel">
        <div className="cal-ph">{anchor === today ? 'Today · ' : ''}{longDate(anchor)}</div>
        {!list.length && <p className="empty">Nothing scheduled.</p>}
        {allDay.length > 0 && (
          <div className="cal-allday">
            <div className="cal-sub">All day</div>
            {allDay.map((i) => <Chip key={i.id} item={i} dateKey={anchor} onPick={onPick} />)}
          </div>
        )}
        {timed.map((i) => (
          <div className="cal-row" key={i.id}>
            <div className="cal-time">{timeRange(i)}</div>
            <Chip item={i} dateKey={anchor} onPick={onPick} showTime={false} />
          </div>
        ))}
      </section>
      <section className="cal-panel">
        <div className="cal-ph">Next 14 days</div>
        {!upcoming.length && <p className="empty">Nothing in the next two weeks.</p>}
        {upcoming.map(([k, list2]) => (
          <div className="cal-up" key={k}>
            <button className="cal-link" onClick={() => onGo('day', k)}>{shortDate(k)}</button>
            <div>{list2.map((i) => <Chip key={i.id} item={i} dateKey={k} onPick={onPick} />)}</div>
          </div>
        ))}
      </section>
    </div>
  )
}

function WeekView({ items, anchor, today, onPick, onGo }) {
  const start = startOfWeek(anchor)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  return (
    <div className="cal-week">
      {days.map((k, i) => {
        const list = itemsOn(items, k)
        return (
          <section key={k} className={`cal-wcol${k === today ? ' today' : ''}`}>
            <button className="cal-wh" onClick={() => onGo('day', k)}>
              <span>{DOW[i]}</span><b>{dayNum(k)}</b><em>{monthName(parseKey(k)[1]).slice(0, 3)}</em>
            </button>
            {!list.length && <p className="cal-none">—</p>}
            {list.map((it) => <Chip key={it.id} item={it} dateKey={k} onPick={onPick} />)}
          </section>
        )
      })}
    </div>
  )
}

function MonthView({ items, anchor, today, onPick, onGo }) {
  const weeks = monthGrid(anchor)
  const [, m] = parseKey(anchor)
  const first = weeks[0][0], last = weeks[weeks.length - 1][6]
  const map = itemsByDay(items, first, last)
  return (
    <div className="cal-month">
      <div className="cal-dow">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
      {weeks.map((w) => (
        <div className="cal-wk" key={w[0]}>
          {w.map((k) => {
            const list = map[k] || []
            const inMonth = parseKey(k)[1] === m
            return (
              <div key={k} className={`cal-cell${inMonth ? '' : ' out'}${k === today ? ' today' : ''}`}>
                <button className="cal-dn" onClick={() => onGo('day', k)}>{dayNum(k)}</button>
                <div className="cal-chips-m">
                  {list.slice(0, 3).map((i) => <Chip key={i.id} item={i} dateKey={k} onPick={onPick} showTime={false} />)}
                  {list.length > 3 && <button className="cal-more" onClick={() => onGo('day', k)}>+{list.length - 3} more</button>}
                </div>
                <div className="cal-dots" onClick={() => list.length && onGo('day', k)}>
                  {list.slice(0, 4).map((i) => <i key={i.id} style={{ background: catInfo(i.category).color }} />)}
                </div>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function YearView({ items, anchor, today, onPick, onGo }) {
  const [y] = parseKey(anchor)
  const map = itemsByDay(items, `${y}-01-01`, `${y}-12-31`)
  const rows = yearList(items, y)
  const byMonth = Array.from({ length: 12 }, (_, i) => rows.filter((r) => parseKey(r.key)[1] === i + 1))
  return (
    <div className="cal-year">
      <div className="cal-minis">
        {Array.from({ length: 12 }, (_, i) => {
          const first = `${y}-${String(i + 1).padStart(2, '0')}-01`
          return (
            <section className="cal-mini" key={first}>
              <button className="cal-mh" onClick={() => onGo('month', first)}>{monthName(i + 1)} <em>{byMonth[i].length || ''}</em></button>
              <div className="cal-mdow">{DOW.map((d) => <span key={d}>{d[0]}</span>)}</div>
              {monthGrid(first).map((w) => (
                <div className="cal-mrow" key={w[0]}>
                  {w.map((k) => {
                    const list = map[k] || []
                    const inM = parseKey(k)[1] === i + 1
                    return (
                      <button key={k} className={`cal-md${inM ? '' : ' out'}${k === today ? ' today' : ''}${list.length && inM ? ' has' : ''}`}
                        onClick={() => inM && onGo('day', k)} tabIndex={inM ? 0 : -1} aria-label={inM ? `${shortDate(k)}${list.length ? `, ${plural(list.length, 'item')}` : ''}` : undefined}>
                        <span>{inM ? dayNum(k) : ''}</span>
                        <span className="cal-md-dots">{inM && list.slice(0, 3).map((it) => <i key={it.id} style={{ background: catInfo(it.category).color }} />)}</span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </section>
          )
        })}
      </div>

      <section className="cal-panel">
        <div className="cal-ph">All items in {y} <span className="bt-count">{rows.length}</span></div>
        {!rows.length && <p className="empty">Nothing dated in {y}.</p>}
        {byMonth.map((list, i) => list.length > 0 && (
          <div key={i} className="cal-ym">
            <div className="cal-sub">{monthName(i + 1)}</div>
            {list.map(({ item, key, repeats }) => (
              <button key={item.id} className="cal-yrow" style={{ '--c': catInfo(item.category).color }} onClick={() => onPick({ item, key })}>
                <span className="cal-yd">{item.approx ? `~${shortDate(key)}` : shortDate(key)}{item.end_date && item.end_date > item.start_date ? ` – ${shortDate(item.end_date)}` : ''}</span>
                <span className="cal-yt"><i />{item.title}</span>
                <span className="cal-yw">{item.who || 'Family'}{repeats ? ` · ${repeats}` : ''}</span>
              </button>
            ))}
          </div>
        ))}
      </section>
    </div>
  )
}

// ── Documents and vehicles ────────────────────────────────────────────────
function leftText(today, key) {
  const n = daysBetween(today, key)
  if (n < 0) return `${Math.abs(n)} days ago`
  if (n < 60) return `in ${n} days`
  const mths = Math.round(n / 30.44)
  return mths < 24 ? `in ${mths} months` : `in ${(n / 365.25).toFixed(1)} years`
}

function DocumentsCard({ items, today, onPick }) {
  const find = (p, kind) => items.find((i) => i.category === 'document' && i.kind === kind && i.who === p && /passport/i.test(i.title))
  const vehicles = items.filter((i) => i.category === 'vehicle' && i.kind === 'expiry')
  return (
    <section className="cal-card" id="documents">
      <h3>Documents and vehicles</h3>
      <p className="cal-sub2">Only document type and dates are kept here. Never numbers.</p>
      <div className="cal-tablewrap">
        <table className="cal-table">
          <thead><tr><th>Person</th><th>Passport expires</th><th>Renewal window opens</th><th>Driver licence</th><th>Green card</th></tr></thead>
          <tbody>
            {PEOPLE.map((p) => {
              const ex = find(p, 'expiry'), win = find(p, 'window')
              const winOpen = win && win.start_date <= today
              const six = ex && daysBetween(today, ex.start_date) < 183
              return (
                <tr key={p}>
                  <th>{p}</th>
                  <td>{ex ? <button className="cal-link" onClick={() => onPick({ item: ex, key: ex.start_date })}>{shortDate(ex.start_date)}, {parseKey(ex.start_date)[0]}</button> : <span className="unk">Unknown</span>}
                    {ex && <small>{leftText(today, ex.start_date)}{six ? ' · under 6 months of validity' : ''}</small>}</td>
                  <td>{win ? <button className="cal-link" onClick={() => onPick({ item: win, key: win.start_date })}>{shortDate(win.start_date)}, {parseKey(win.start_date)[0]}</button> : <span className="unk">Unknown</span>}
                    {win && <small>{winOpen ? 'open now: start the renewal' : leftText(today, win.start_date)}</small>}</td>
                  <td><span className="unk">Unknown</span></td>
                  <td><span className="unk">Unknown</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ul className="cal-rules">
        <li><b>Passports.</b> GOV.UK: renew any time if you do not have enough validity left; unused time is not carried over to the new passport. Planning guide used here: start 9 months ahead, because many countries want 3 to 6 months left. <a href="https://www.gov.uk/renew-adult-passport/renew" target="_blank" rel="noreferrer">GOV.UK renew</a></li>
        <li><b>Texas driver licence.</b> Can be renewed up to 2 years before it expires. Licences for non-citizens may be limited-term and follow the immigration document. <a href="https://www.dps.texas.gov/section/driver-license/renew-your-texas-dl-cdl-motorcycle-license-or-id" target="_blank" rel="noreferrer">Texas DPS</a></li>
        <li><b>Green card.</b> Replace it if it has expired or expires within 6 months (Form I-90). A card issued before age 14 must be replaced at 14 (unless it expires before 16). <a href="https://www.uscis.gov/green-card/after-we-grant-your-green-card/replace-your-green-card" target="_blank" rel="noreferrer">USCIS</a></li>
      </ul>

      <h4>Vehicles</h4>
      <div className="cal-tablewrap">
        <table className="cal-table">
          <thead><tr><th>Vehicle</th><th>Registration expires</th><th>State inspection</th></tr></thead>
          <tbody>
            {vehicles.map((v) => (
              <tr key={v.id}>
                <th>{v.title.replace(/ registration expires.*/, '')}</th>
                <td><button className="cal-link" onClick={() => onPick({ item: v, key: v.start_date })}>{v.approx ? `Dec ${parseKey(v.start_date)[0]} (month only)` : shortDate(v.start_date)}</button></td>
                <td>Emissions inspection needed first in Denton County, no earlier than 90 days before expiry</td>
              </tr>
            ))}
            <tr><th>Other vehicles</th><td><span className="unk">Unknown</span></td><td><span className="unk">Unknown</span></td></tr>
          </tbody>
        </table>
      </div>
      <p className="cal-sub2">Texas stopped the safety inspection on Jan 1, 2025; registration renews up to 90 days before it expires, and Denton County still needs the emissions inspection first. <a href="https://www.twostepsonesticker.com/" target="_blank" rel="noreferrer">Two Steps, One Sticker (TxDMV)</a></p>
    </section>
  )
}

// ── Citizenship timing (planning aid; nothing is saved) ──────────────────
function CitizenshipCard() {
  const [dates, setDates] = useState({ Martin: '', Joanne: '' })
  return (
    <section className="cal-card" id="citizenship">
      <h3>Citizenship timing</h3>
      <p>
        The five years run from the <b>“resident since” date on the green card</b>, not from the move to the US.
        The 2019 move date is not an eligibility date. USCIS lets you file up to <b>90 days</b> before the five years are complete.{' '}
        <a href="https://www.uscis.gov/n-400" target="_blank" rel="noreferrer">USCIS N-400</a>
      </p>
      <div className="cal-tablewrap">
        <table className="cal-table">
          <thead><tr><th>Adult</th><th>Resident since (from the card)</th><th>Five years complete</th><th>Earliest filing</th></tr></thead>
          <tbody>
            {Object.keys(dates).map((p) => {
              const r = earliestN400(dates[p])
              return (
                <tr key={p}>
                  <th>{p}</th>
                  <td><input type="date" aria-label={`${p} resident since`} value={dates[p]} onChange={(e) => setDates({ ...dates, [p]: e.target.value })} /></td>
                  <td>{r ? longDate(r.fiveYears) : <span className="unk">Unknown</span>}</td>
                  <td>{r ? <b>{longDate(r.earliestFiling)}</b> : <span className="unk">Unknown until the date is known</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="cal-sub2">The dates you type here are not saved. This is a planning aid, not legal advice: continuous residence, physical presence and long trips abroad also count. A shorter 3-year path applies only to someone married to a US citizen.</p>
      <p>
        <b>Children.</b> A child under 18 who is a permanent resident, living in the legal and physical custody of a parent who is a US citizen, generally becomes a citizen automatically
        once that parent naturalizes (Child Citizenship Act). Whether Sophia and Elsie hold green cards is not recorded.{' '}
        <a href="https://www.uscis.gov/policy-manual/volume-12-part-h-chapter-4" target="_blank" rel="noreferrer">USCIS Policy Manual</a>
      </p>
    </section>
  )
}

// ── Missing information ───────────────────────────────────────────────────
function MissingCard({ gaps }) {
  const groups = []
  gaps.forEach((g) => {
    let grp = groups.find((x) => x.name === g.group_name)
    if (!grp) { grp = { name: g.group_name, rows: [] }; groups.push(grp) }
    grp.rows.push(g)
  })
  const need = gaps.filter((g) => g.status === 'unknown').length
  return (
    <section className="cal-card" id="missing">
      <h3>Missing information <span className="bt-count">{need}</span></h3>
      <p className="cal-sub2">Every field still needed to fill the yearly calendar. Anything without a source is unknown. Document, VIN and plate numbers are not needed for reminders and are not stored here.</p>
      {!groups.length && <p className="empty">Nothing recorded as missing.</p>}
      {groups.map((grp) => (
        <details key={grp.name} open className="cal-gap">
          <summary>{grp.name} <span className="bt-count">{grp.rows.filter((r) => r.status === 'unknown').length}</span></summary>
          <ul>
            {grp.rows.map((r) => (
              <li key={r.id} className={r.status}>
                <b>{r.who}</b>: {r.field}
                {r.status === 'not_stored' && <em> — not needed for reminders, not stored here</em>}
                {r.note && <small>{r.note}</small>}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  )
}
