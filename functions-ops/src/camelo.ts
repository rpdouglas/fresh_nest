// The Camelo client: one GraphQL request with its timeout and retries, and Relay paging.
import type { Deps } from "./api.js";

const ENDPOINT = "https://api.camelohq.com/graphql";

export type Shift = { id: string; startTime: string } & Record<string, unknown>;

export interface DedupeableTimesheet {
  id: string;
  from: string;
  to?: string | null;
  totalDuration?: number | null;
  state?: string | null;
  approvedAt?: string | null;
  comments?: number | null;
  employee?: { id?: string | null; name?: string | null } | null;
  group?: { id?: string | null; name?: string | null } | null;
  client?: { id?: string | null; name?: string | null } | null;
  jobSite?: { id?: string | null; name?: string | null } | null;
  referenceObject?: { __typename?: string | null; shiftId?: string | null; note?: string | null } | null;
}

export type Timesheet = DedupeableTimesheet & Record<string, unknown>;

const STATE_PRIORITY: Record<string, number> = {
  PROCESSED: 5,
  APPROVED: 4,
  SUBMITTED: 3,
  DRAFT: 2,
  REJECTED: 0,
};

function stateRank(state: string | null | undefined): number {
  if (!state) return 1;
  const upper = state.trim().toUpperCase();
  return upper in STATE_PRIORITY ? STATE_PRIORITY[upper] : 1;
}

function entityKey(entity: { id?: string | null; name?: string | null } | null | undefined): string {
  return entity?.id?.trim() || entity?.name?.trim().toLowerCase() || "";
}

function duplicateSignature(t: DedupeableTimesheet): string | null {
  const employeeId = t.employee?.id?.trim();
  if (!employeeId) return null;
  const fromMs = Date.parse(t.from);
  if (Number.isNaN(fromMs)) return null;
  let toKey: string;
  if (t.to == null || t.to === "") {
    toKey = "open";
  } else {
    const toMs = Date.parse(t.to);
    if (Number.isNaN(toMs)) return null;
    toKey = String(toMs);
  }
  const durationKey = t.totalDuration == null ? "null" : String(t.totalDuration);
  const refType = t.referenceObject?.__typename?.trim() ?? "";
  const refShiftId = t.referenceObject?.shiftId?.trim() ?? "";
  return JSON.stringify([
    employeeId,
    fromMs,
    toKey,
    durationKey,
    entityKey(t.client),
    entityKey(t.jobSite),
    entityKey(t.group),
    refType,
    refShiftId,
  ]);
}

function parsedInstant(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/** Negative when `a` should be kept over `b`; strict total order for distinct ids. */
function compareDuplicatePriority(a: DedupeableTimesheet, b: DedupeableTimesheet): number {
  const stateDiff = stateRank(b.state) - stateRank(a.state);
  if (stateDiff !== 0) return stateDiff;

  const commentsDiff = (b.comments ?? 0) - (a.comments ?? 0);
  if (commentsDiff !== 0) return commentsDiff;

  const noteDiff = (b.referenceObject?.note?.trim() ? 1 : 0) - (a.referenceObject?.note?.trim() ? 1 : 0);
  if (noteDiff !== 0) return noteDiff;

  const aApproved = parsedInstant(a.approvedAt);
  const bApproved = parsedInstant(b.approvedAt);
  if (aApproved !== null && bApproved !== null && aApproved !== bApproved) return aApproved - bApproved;
  if (aApproved !== null && bApproved === null) return -1;
  if (aApproved === null && bApproved !== null) return 1;

  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Deduplicates Camelo timesheets first by `id` (Relay paging overlap) and then collapses
 * Camelo ghost-duplicates: distinct timesheet UUIDs for the exact same employee, start/end
 * instants (to the millisecond), duration, client/site/position, and reference link.
 * Picks the surviving record deterministically so approving one suppresses any unapproved clone.
 */
export function dedupeTimesheets<T extends DedupeableTimesheet>(sheets: readonly T[]): T[] {
  const byId = new Map<string, T>();
  for (const sheet of sheets) byId.set(sheet.id, sheet);

  const out: T[] = [];
  const slotBySig = new Map<string, number>();
  const droppedBySlot = new Map<number, string[]>();

  for (const sheet of byId.values()) {
    const sig = duplicateSignature(sheet);
    if (!sig) {
      out.push(sheet);
      continue;
    }
    const existingSlot = slotBySig.get(sig);
    if (existingSlot === undefined) {
      slotBySig.set(sig, out.length);
      out.push(sheet);
      continue;
    }
    const existing = out[existingSlot];
    const dropped = droppedBySlot.get(existingSlot) ?? [];
    if (compareDuplicatePriority(sheet, existing) < 0) {
      dropped.push(existing.id);
      out[existingSlot] = sheet;
    } else {
      dropped.push(sheet.id);
    }
    droppedBySlot.set(existingSlot, dropped);
  }

  if (droppedBySlot.size > 0) {
    const groups = [...droppedBySlot.entries()].map(([slot, droppedIds]) => ({
      keptId: out[slot].id,
      droppedIds,
    }));
    const count = groups.reduce((n, g) => n + g.droppedIds.length, 0);
    console.warn("Collapsed duplicate Camelo timesheet(s)", { count, groups });
  }

  return out;
}

/**
 * Each Camelo request gives up after timeoutMs instead of running into the
 * function's 60 s limit. Reads are retried after a network error, a timeout, a
 * 429 or a 5xx; mutations never are, since a retry after a lost reply could
 * apply the change twice. A 429 or 503 that says how long to wait (Retry-After,
 * in seconds) is waited out, up to maxWaitMs so the call stays inside the 60 s.
 * Tests shorten these.
 */
export const cameloRetry = { timeoutMs: 15_000, delaysMs: [500, 1500], maxWaitMs: 10_000 };

/** How long Camelo asked us to wait, in ms, or 0 if it did not say. */
function retryAfterMs(res: Response): number {
  const seconds = Number(res.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
}

/** One GraphQL request to Camelo; returns the parsed JSON body. */
async function postCamelo(fetchImpl: typeof fetch, token: string, query: string, variables: unknown): Promise<unknown> {
  const delays = /^\s*mutation\b/.test(query) ? [] : cameloRetry.delaysMs;
  for (let attempt = 0; ; attempt++) {
    let failure: unknown;
    let retryable = true;
    let asked = 0;
    try {
      const res = await fetchImpl(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "User-Agent": "fresh-nest-schedule-report/1.0",
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(cameloRetry.timeoutMs),
      });
      if (res.ok) return await res.json();
      failure = new Error(`Camelo HTTP ${res.status}`);
      retryable = res.status === 429 || res.status >= 500;
      if (res.status === 429 || res.status === 503) asked = retryAfterMs(res);
    } catch (e) {
      failure = e instanceof Error && e.name === "TimeoutError" ? new Error("Camelo timed out") : e;
    }
    if (!retryable || attempt >= delays.length) throw failure;
    const wait = Math.max(delays[attempt], Math.min(asked, cameloRetry.maxWaitMs));
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

/** Follows Relay pagination for a connection filtered by fromTime/toTime, and by `only` when given. */
export async function fetchAll<T>(
  query: string,
  field: string,
  token: string,
  from: string,
  to: string,
  fetchImpl: typeof fetch,
  /** More of the filter, beside the dates: one person's shifts or timesheets. */
  only: Record<string, unknown> = {},
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    const payload = (await postCamelo(fetchImpl, token, query, { filter: { fromTime: from, toTime: to, ...only }, after })) as {
      data?: Record<string, { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: T[] }>;
      errors?: { message: string }[];
    };
    if (payload.errors?.length || !payload.data) {
      throw new Error(`Camelo GraphQL: ${payload.errors?.map((e) => e.message).join("; ") ?? "no data"}`);
    }
    const page = payload.data[field];
    rows.push(...page.nodes);
    if (!page.pageInfo.hasNextPage) return rows;
    after = page.pageInfo.endCursor;
  }
}

/** One request with the site's token (or a cleaner's token); returns its data, and throws if Camelo reports an error. */
export async function camelo<T>(deps: Deps, query: string, variables: unknown, token = deps.camelToken): Promise<T> {
  const payload = (await postCamelo(deps.fetchImpl ?? fetch, token, query, variables)) as {
    data?: T;
    errors?: { message: string }[];
  };
  if (payload.errors?.length || !payload.data) {
    throw new Error(`Camelo GraphQL: ${payload.errors?.map((e) => e.message).join("; ") ?? "no data"}`);
  }
  return payload.data;
}
