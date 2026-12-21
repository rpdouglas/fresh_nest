#!/usr/bin/env node
/**
 * P3-E54 Wave A: Read-only operator CLI to export historical Camelo data
 * (shifts, timesheets, users, clients) into a gzipped JSON archive for
 * Ontario ESA 3-year / CRA 7-year retention before Camelo retirement.
 *
 * Strictly read-only (queries only, zero mutations).
 *
 * Usage:
 *   CAMELO_TOKEN=... node scripts/ops-migration/export-camelo-history.mjs \
 *     --from=2024-01-01 --to=2026-12-31 --out=camelo-history.json.gz
 */
import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const CAMELO_ENDPOINT = 'https://api.camelohq.com/graphql'
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function parseArgs(argv) {
  const opts = { from: '', to: '', out: '', chunkDays: 7, dryRun: false }
  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true
    else if (arg.startsWith('--from=')) opts.from = arg.slice(7)
    else if (arg.startsWith('--to=')) opts.to = arg.slice(5)
    else if (arg.startsWith('--out=')) opts.out = arg.slice(6)
    else if (arg.startsWith('--chunk-days=')) opts.chunkDays = Number(arg.slice(13))
    else throw new Error(`Unknown argument: ${arg}`)
  }
  if (!DATE_RE.test(opts.from)) throw new Error('--from=YYYY-MM-DD is required')
  if (!DATE_RE.test(opts.to)) throw new Error('--to=YYYY-MM-DD is required')
  if (opts.from > opts.to) throw new Error('--from must be on or before --to')
  if (!Number.isInteger(opts.chunkDays) || opts.chunkDays < 1 || opts.chunkDays > 31) {
    throw new Error('--chunk-days must be an integer between 1 and 31')
  }
  if (!opts.out && !opts.dryRun) {
    opts.out = `camelo-history-${opts.from}-to-${opts.to}.json.gz`
  }
  return opts
}

function addDaysUtc(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

/** Splits an inclusive [from, to] YYYY-MM-DD span into contiguous [start, endExclusive] chunks. */
export function buildDateChunks(from, to, chunkDays = 7) {
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to) {
    throw new Error('Invalid date range')
  }
  const endExclusiveLimit = addDaysUtc(to, 1)
  const chunks = []
  let cursor = from
  while (cursor < endExclusiveLimit) {
    const next = addDaysUtc(cursor, chunkDays)
    const endExclusive = next < endExclusiveLimit ? next : endExclusiveLimit
    chunks.push({ from: cursor, toExclusive: endExclusive })
    cursor = endExclusive
  }
  return chunks
}

/** Deduplicates records by `id`, keeping the latest copy encountered. */
export function dedupeById(rows) {
  const map = new Map()
  for (const row of rows) {
    if (row && typeof row.id === 'string' && row.id) map.set(row.id, row)
  }
  return [...map.values()]
}

async function postReadOnlyGraphql(fetchImpl, token, query, variables) {
  if (/^\s*mutation\b/i.test(query)) {
    throw new Error('export-camelo-history refuses to execute GraphQL mutations')
  }
  const res = await fetchImpl(CAMELO_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'fresh-nest-camelo-history-export/1.0',
    },
    body: JSON.stringify({ query, variables }),
  })
  if (!res.ok) throw new Error(`Camelo HTTP ${res.status}`)
  const body = await res.json()
  if (body.errors?.length || !body.data) {
    throw new Error(`Camelo GraphQL: ${body.errors?.map((e) => e.message).join('; ') ?? 'no data'}`)
  }
  return body.data
}

const SHIFTS_QUERY = `
query ExportShifts($filter: ShiftFilter, $after: String) {
  shifts(filter: $filter, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id title state startTime endTime timezone breakDuration note systemNote
      client { id name clientNumber email phoneNumber }
      assignee { id name phoneNumber }
      jobSite { id name address note }
      schedule { id name }
      group { id name }
    }
  }
}`

const TIMESHEETS_QUERY = `
query ExportTimesheets($filter: TimesheetFilter, $after: String) {
  timesheets(filter: $filter, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id state from to totalDuration timezone approvedAt comments
      employee { id name }
      group { id name }
      client { id name }
      jobSite { id name address }
      referenceObject { __typename ... on TimeCard { shiftId note } }
    }
  }
}`

const USERS_QUERY = `
query ExportUsers($after: String) {
  users(first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { id name email state }
  }
}`

const CLIENTS_QUERY = `
query ExportClients($after: String) {
  clients(first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { id name clientNumber email phoneNumber jobSites { id name address note } }
  }
}`

async function fetchPaged(fetchImpl, token, query, field, baseVariables = {}) {
  const rows = []
  let after = null
  for (;;) {
    const data = await postReadOnlyGraphql(fetchImpl, token, query, { ...baseVariables, after })
    const page = data[field]
    rows.push(...(page?.nodes ?? []))
    if (!page?.pageInfo?.hasNextPage) return rows
    if (!page.pageInfo.endCursor || rows.length > 50_000) {
      throw new Error(`Pagination guard triggered on ${field}`)
    }
    after = page.pageInfo.endCursor
  }
}

export async function exportCameloHistory({ from, to, chunkDays = 7, token, fetchImpl = fetch }) {
  const chunks = buildDateChunks(from, to, chunkDays)
  const rawShifts = []
  const rawTimesheets = []
  for (const chunk of chunks) {
    const filter = {
      fromTime: `${chunk.from}T00:00:00.000Z`,
      toTime: new Date(Date.parse(`${chunk.toExclusive}T00:00:00.000Z`) - 1000).toISOString(),
    }
    const [shifts, timesheets] = await Promise.all([
      fetchPaged(fetchImpl, token, SHIFTS_QUERY, 'shifts', { filter }),
      fetchPaged(fetchImpl, token, TIMESHEETS_QUERY, 'timesheets', { filter }),
    ])
    rawShifts.push(...shifts)
    rawTimesheets.push(...timesheets)
  }
  const [users, clients] = await Promise.all([
    fetchPaged(fetchImpl, token, USERS_QUERY, 'users'),
    fetchPaged(fetchImpl, token, CLIENTS_QUERY, 'clients'),
  ])
  return {
    v: 1,
    exportedAt: new Date().toISOString(),
    from,
    to,
    chunkCount: chunks.length,
    shifts: dedupeById(rawShifts),
    timesheets: dedupeById(rawTimesheets),
    users: dedupeById(users),
    clients: dedupeById(clients),
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.dryRun) {
    const chunks = buildDateChunks(opts.from, opts.to, opts.chunkDays)
    console.log(JSON.stringify({ dryRun: true, from: opts.from, to: opts.to, chunkCount: chunks.length, chunks }))
    process.exit(0)
  }
  const token = process.env.CAMELO_TOKEN?.trim()
  if (!token) {
    console.error('CAMELO_TOKEN environment variable is required')
    process.exit(1)
  }
  const archive = await exportCameloHistory({ ...opts, token })
  const gz = gzipSync(Buffer.from(JSON.stringify(archive), 'utf8'))
  writeFileSync(opts.out, gz)
  console.log(
    JSON.stringify({
      ok: true,
      out: opts.out,
      bytes: gz.length,
      counts: {
        shifts: archive.shifts.length,
        timesheets: archive.timesheets.length,
        users: archive.users.length,
        clients: archive.clients.length,
      },
    }),
  )
}
