// P3-E54 Wave A: Nightly read-only Camelo mirror job (W2-9 part 1).
// Snapshots the active pay window (prior 14 days + next 28 days) of shifts, timesheets,
// users, and clients into private GCS as gzipped JSON, and logs a compact run summary
// to server-only `scheduleMirrorRuns/{YYYY-MM-DD}`. Strictly read-only against Camelo.
import { gzipSync } from "node:zlib";
import type { Deps } from "../api.js";
import { type Shift, type Timesheet, dedupeTimesheets } from "../camelo.js";
import { addDays, torontoMidnight, torontoToday } from "../checks.js";
import { createCameloSource } from "../source.js";
import type { MirrorRunRecord } from "../stores.js";

export const MIRROR_LOOKBACK_DAYS = 14;
export const MIRROR_LOOKAHEAD_DAYS = 28;
export const MIRROR_SCHEMA_VERSION = 1;

const MIRROR_SHIFTS_QUERY = `
query MirrorShifts($filter: ShiftFilter, $after: String) {
  shifts(filter: $filter, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      title
      state
      startTime
      endTime
      timezone
      breakDuration
      note
      systemNote
      client { id name clientNumber phoneNumber email }
      assignee { id name phoneNumber }
      jobSite { id name address note }
      schedule { id name }
      group { id name }
      checklistAssignments { completionPercentage checklist { name } }
    }
  }
}`;

const MIRROR_TIMESHEETS_QUERY = `
query MirrorTimesheets($filter: TimesheetFilter, $after: String) {
  timesheets(filter: $filter, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      state
      from
      to
      totalDuration
      timezone
      approvedAt
      comments
      employee { id name }
      group { id name }
      client { id name }
      jobSite { id name address }
      referenceObject { __typename ... on TimeCard { shiftId note } }
    }
  }
}`;

const MIRROR_CLIENTS_QUERY = `
query MirrorClients($after: String) {
  clients(first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      name
      clientNumber
      email
      phoneNumber
      jobSites { id name address note }
    }
  }
}`;

export interface MirrorClientNode {
  id: string;
  name?: string | null;
  clientNumber?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  jobSites?: Array<{ id?: string | null; name?: string | null; address?: string | null; note?: string | null }> | null;
}

export interface MirrorSnapshotPayload {
  v: number;
  date: string;
  capturedAt: string;
  windowFrom: string;
  windowTo: string;
  shifts: Shift[];
  timesheets: Timesheet[];
  users: Array<{ id: string; name: string | null; email: string | null; state: string }>;
  clients: MirrorClientNode[];
}

export interface RunMirrorOptions {
  date?: string;
  lookbackDays?: number;
  lookaheadDays?: number;
}

async function fetchAllClients(deps: Deps): Promise<MirrorClientNode[]> {
  const source = deps.source ?? createCameloSource(deps);
  type Page = {
    clients: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: MirrorClientNode[] };
  };
  const out: MirrorClientNode[] = [];
  let after: string | null = null;
  for (;;) {
    const data: Page = await source.request<Page>(MIRROR_CLIENTS_QUERY, { after });
    out.push(...(data.clients?.nodes ?? []));
    if (!data.clients?.pageInfo?.hasNextPage) return out;
    if (!data.clients.pageInfo.endCursor || out.length > 10_000) {
      throw new Error("Camelo's client list could not be read to the end");
    }
    after = data.clients.pageInfo.endCursor;
  }
}

/**
 * Executes one nightly read-only Camelo mirror run.
 * Always writes a `MirrorRunRecord` (ok or failed) when `deps.mirrorRuns` is configured.
 */
export async function runCameloMirror(
  deps: Deps,
  opts: RunMirrorOptions = {},
): Promise<{ run: MirrorRunRecord; payload?: MirrorSnapshotPayload }> {
  const nowFn = deps.now ?? Date.now;
  const startedAt = nowFn();
  const date = opts.date ?? torontoToday(startedAt);
  const lookbackDays = opts.lookbackDays ?? MIRROR_LOOKBACK_DAYS;
  const lookaheadDays = opts.lookaheadDays ?? MIRROR_LOOKAHEAD_DAYS;
  const windowFrom = addDays(date, -lookbackDays);
  const windowTo = addDays(date, lookaheadDays);
  const gcsPath = `nightly/${date}.json.gz`;

  const source = deps.source ?? createCameloSource(deps);
  const totalDays = lookbackDays + lookaheadDays;
  const lastSecond = (next: string) => new Date(Date.parse(next) - 1000).toISOString();

  try {
    // Shard shifts in small batches (7 days at a time in parallel) to stay well within Camelo's
    // per-request latency ceiling while avoiding bursts.
    const dayRanges = Array.from({ length: totalDays }, (_, i) => {
      const d = addDays(windowFrom, i);
      const start = torontoMidnight(d);
      const end = lastSecond(torontoMidnight(addDays(d, 1)));
      return [start, end] as const;
    });

    const shiftRows: Shift[] = [];
    for (let i = 0; i < dayRanges.length; i += 7) {
      const batch = dayRanges.slice(i, i + 7);
      const pages = await Promise.all(batch.map(([a, b]) => source.fetchShifts(MIRROR_SHIFTS_QUERY, a, b)));
      for (const page of pages) shiftRows.push(...page);
    }

    const fromIso = torontoMidnight(windowFrom);
    const toIso = lastSecond(torontoMidnight(windowTo));
    const [rawTimesheets, users, clients] = await Promise.all([
      source.fetchTimesheets(MIRROR_TIMESHEETS_QUERY, fromIso, toIso),
      source.fetchPeople(),
      fetchAllClients(deps),
    ]);

    const shifts = [...new Map(shiftRows.map((s) => [s.id, s])).values()].sort(
      (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime),
    );
    const timesheets = dedupeTimesheets(rawTimesheets).sort((a, b) => Date.parse(a.from) - Date.parse(b.from));

    const payload: MirrorSnapshotPayload = {
      v: MIRROR_SCHEMA_VERSION,
      date,
      capturedAt: new Date(nowFn()).toISOString(),
      windowFrom,
      windowTo,
      shifts,
      timesheets,
      users,
      clients,
    };

    let savedPath: string | null = null;
    if (deps.mirrorFiles) {
      const gz = gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
      await deps.mirrorFiles.save(gcsPath, gz, "application/gzip");
      savedPath = gcsPath;
    }

    const run: MirrorRunRecord = {
      date,
      startedAt,
      completedAt: nowFn(),
      ok: true,
      gcsPath: savedPath,
      windowFrom,
      windowTo,
      counts: {
        shifts: shifts.length,
        timesheets: timesheets.length,
        users: users.length,
        clients: clients.length,
      },
      error: null,
    };
    await deps.mirrorRuns?.put(run);
    return { run, payload };
  } catch (e) {
    const run: MirrorRunRecord = {
      date,
      startedAt,
      completedAt: nowFn(),
      ok: false,
      gcsPath: null,
      windowFrom,
      windowTo,
      counts: { shifts: 0, timesheets: 0, users: 0, clients: 0 },
      error: e instanceof Error ? e.message : String(e),
    };
    await deps.mirrorRuns?.put(run).catch(() => undefined);
    return { run };
  }
}
