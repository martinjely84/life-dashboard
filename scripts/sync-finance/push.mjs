#!/usr/bin/env node
// Push a rolling household summary from the Family Finance bot into Supabase.
//
//   node scripts/sync-finance/push.mjs --file digest.json
//   node scripts/sync-finance/push.mjs --dry-run < digest.json
//   node scripts/sync-finance/push.mjs --print-sample
//
// • Reads one JSON object (file, or stdin when piped). The shape is checked
//   by model.mjs. Account-number-like text is refused.
// • Writes with the service-role key from an env file
//   (default ~/.config/family-board/supabase.env). The key is never printed.
//   Dollar amounts are not printed either — only counts.
// • Idempotent. Each push is the full current picture. Rows omitted from
//   the payload are archived, not deleted.
//
// Full instructions: docs/BOX_SYNC.md

import { readFileSync, statSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseEnv, serviceKeyProblem } from '../sync-box/map.mjs'
import { FinanceInputError, normalizeDigest, planSync, sampleDigest } from './model.mjs'

const DEFAULT_ENV = join(homedir(), '.config', 'family-board', 'supabase.env')
const TABLES = ['snapshots', 'periods', 'items', 'notes']

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }

if (flag('--help') || flag('-h')) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 16).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'))
  process.exit(0)
}

if (flag('--print-sample')) {
  process.stdout.write(`${JSON.stringify(sampleDigest(), null, 2)}\n`)
  process.exit(0)
}

const DRY = flag('--dry-run')

function fail(msg) {
  console.error(`finance: ${msg}`)
  process.exit(1)
}
const log = (...a) => console.log(`[${new Date().toISOString()}]`, ...a)

function loadConfig() {
  const envPath = opt('--env') || process.env.FAMILY_BOARD_ENV || DEFAULT_ENV
  if (!existsSync(envPath)) fail(`env file not found: ${envPath} (see docs/BOX_SYNC.md)`)
  const st = statSync(envPath)
  if (st.mode & 0o077) console.warn(`finance: warning: ${envPath} is readable by other users — run: chmod 600 ${envPath}`)
  const env = parseEnv(readFileSync(envPath, 'utf8'))
  const get = (k) => process.env[k] || env[k]
  const key = get('SUPABASE_SERVICE_ROLE_KEY') || ''
  const problem = serviceKeyProblem(key)
  if (problem) fail(problem)
  const url = (get('SUPABASE_URL') || '').replace(/\/+$/, '')
  if (!url) fail('SUPABASE_URL is missing')
  return { url, key }
}

function readPayload() {
  const file = opt('--file')
  let raw
  if (file) {
    if (!existsSync(file)) fail(`file not found: ${file}`)
    raw = readFileSync(file, 'utf8')
  } else if (!process.stdin.isTTY) {
    raw = readFileSync(0, 'utf8')
  } else {
    fail('pass --file digest.json, or pipe a JSON object on stdin. Try --print-sample.')
  }
  try {
    return JSON.parse(raw)
  } catch {
    fail('payload is not valid JSON')
  }
}

function restClient({ url, key }) {
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  async function call(method, path, body, prefer) {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      method,
      headers: prefer ? { ...headers, Prefer: prefer } : headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`${method} /${path.split('?')[0]} → HTTP ${res.status}: ${text.slice(0, 300)}`)
    return text ? JSON.parse(text) : null
  }
  return {
    async selectAll(table) {
      const out = []
      for (let offset = 0; ; offset += 1000) {
        const page = await call('GET', `${table}?select=id,archived_at&limit=1000&offset=${offset}`)
        out.push(...page)
        if (page.length < 1000) return out
      }
    },
    async upsert(table, rows) {
      if (!rows.length) return
      await call('POST', `${table}?on_conflict=id`, rows, 'resolution=merge-duplicates,return=minimal')
    },
    async archive(table, ids, at) {
      if (!ids.length) return
      for (let i = 0; i < ids.length; i += 100) {
        const list = ids.slice(i, i + 100).map((id) => `"${String(id).replace(/"/g, '')}"`).join(',')
        await call('PATCH', `${table}?id=in.(${encodeURIComponent(list)})&archived_at=is.null`, { archived_at: at }, 'return=minimal')
      }
    },
  }
}

let payload
try {
  payload = readPayload()
  // Fail before any network call if the payload itself is bad.
  normalizeDigest(payload)
} catch (e) {
  if (e instanceof FinanceInputError) fail(e.message)
  fail(e.message)
}

const cfg = loadConfig()
const rest = restClient(cfg)
const now = new Date().toISOString()

try {
  const existing = {}
  for (const key of TABLES) {
    existing[key] = DRY ? [] : await rest.selectAll(`finance_${key}`)
  }
  // A dry run still validates and reports what this payload contains.
  // It does not list rows it would archive, because it does not read the database.
  const plan = planSync(payload, existing)
  if (!DRY) {
    for (const key of TABLES) {
      await rest.upsert(`finance_${key}`, plan.upsert[key])
      await rest.archive(`finance_${key}`, plan.archive[key], now)
    }
  }
  const counts = Object.fromEntries(TABLES.map((k) => [k, plan.upsert[k].length]))
  if (DRY) log(`dry-run ok ${JSON.stringify({ counts })}`)
  else {
    const archived = Object.fromEntries(TABLES.map((k) => [k, plan.archive[k].length]))
    log(`pushed ${JSON.stringify({ counts, archived })}`)
  }
} catch (e) {
  if (e instanceof FinanceInputError) fail(e.message)
  fail(e.message)
}
