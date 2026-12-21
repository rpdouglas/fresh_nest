// P3-E54 Wave A: ScheduleSource adapter covering all 10 Camelo touchpoints in functions-ops.
// Defaults to CameloSource (`scheduleSettings/source`) so live Camelo operations remain 100%
// undisturbed during Waves A–B while Wave C flips each route/report onto NativeSource one by one.
import type { Deps } from "./api.js";
import { type Shift, type Timesheet, camelo, fetchAll } from "./camelo.js";
import type { Person } from "./who.js";

export type SourceKind = "camelo" | "native";

export const SOURCE_ROUTE_KEYS = [
  "shifts",
  "timesheets",
  "timesheet-review",
  "live",
  "timesheet-actions",
  "my-week",
  "visit-photos",
  "attendance",
  "whoami",
  "auto-approve",
] as const;

export type SourceRouteKey = (typeof SOURCE_ROUTE_KEYS)[number];

export interface SourceSettings {
  defaultSource: SourceKind;
  overrides: Partial<Record<SourceRouteKey, SourceKind>>;
  updatedAt: number | null;
  updatedBy: string | null;
}

export const DEFAULT_SOURCE_SETTINGS: Readonly<SourceSettings> = {
  defaultSource: "camelo",
  overrides: {},
  updatedAt: null,
  updatedBy: null,
};

function isSourceKind(v: unknown): v is SourceKind {
  return v === "camelo" || v === "native";
}

export function normalizeSourceSettings(raw?: Partial<Record<keyof SourceSettings, unknown>> | null): SourceSettings {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SOURCE_SETTINGS, overrides: {} };
  }
  const defaultSource: SourceKind = isSourceKind(raw.defaultSource) ? raw.defaultSource : "camelo";
  const overrides: Partial<Record<SourceRouteKey, SourceKind>> = {};
  if (raw.overrides && typeof raw.overrides === "object") {
    const rec = raw.overrides as Record<string, unknown>;
    for (const key of SOURCE_ROUTE_KEYS) {
      const val = rec[key];
      if (isSourceKind(val)) overrides[key] = val;
    }
  }
  return {
    defaultSource,
    overrides,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : null,
    updatedBy: typeof raw.updatedBy === "string" ? raw.updatedBy : null,
  };
}

export function resolveSourceKind(settings: SourceSettings | null | undefined, routeKey: SourceRouteKey): SourceKind {
  return settings?.overrides?.[routeKey] ?? settings?.defaultSource ?? "camelo";
}

export interface ScheduleSource {
  readonly kind: SourceKind;
  fetchShifts(query: string, from: string, to: string, only?: Record<string, unknown>): Promise<Shift[]>;
  fetchTimesheets(query: string, from: string, to: string, only?: Record<string, unknown>): Promise<Timesheet[]>;
  fetchPeople(): Promise<Person[]>;
  checkVisitOwnership(employeeId: string, shiftIds: string[], mode: "own" | "shared"): Promise<"yes" | "no" | "unknown">;
  request<T>(query: string, variables: unknown, token?: string): Promise<T>;
}

const PEOPLE_QUERY =
  "query($after: String) { users(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { id name email state } } }";

const SHIFT_PEOPLE_QUERY =
  "query($id: ID!) { shift(id: $id) { assignee { id } shiftPartners { assignee { id } } } }";

type ShiftPeople = {
  shift: { assignee: { id: string } | null; shiftPartners: { assignee: { id: string } | null }[] | null } | null;
};

/** Default live Camelo implementation — 100% identical behaviour to direct Camelo calls. */
export function createCameloSource(deps: Deps): ScheduleSource {
  const fetchImpl = deps.fetchImpl ?? fetch;
  return {
    kind: "camelo",
    fetchShifts(query, from, to, only = {}) {
      return fetchAll<Shift>(query, "shifts", deps.camelToken, from, to, fetchImpl, only);
    },
    fetchTimesheets(query, from, to, only = {}) {
      return fetchAll<Timesheet>(query, "timesheets", deps.camelToken, from, to, fetchImpl, only);
    },
    async fetchPeople(): Promise<Person[]> {
      type Page = { users: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Person[] } };
      const people: Person[] = [];
      let after: string | null = null;
      for (;;) {
        const data: Page = await camelo<Page>(deps, PEOPLE_QUERY, { after });
        people.push(...data.users.nodes);
        if (!data.users.pageInfo.hasNextPage) return people;
        if (!data.users.pageInfo.endCursor || people.length > 5000) {
          throw new Error("Camelo's list of people could not be read to the end");
        }
        after = data.users.pageInfo.endCursor;
      }
    },
    async checkVisitOwnership(employeeId, shiftIds, mode): Promise<"yes" | "no" | "unknown"> {
      const found = await Promise.all(
        [...new Set(shiftIds)].map((shiftId) =>
          camelo<ShiftPeople>(deps, SHIFT_PEOPLE_QUERY, { id: shiftId }).then(
            ({ shift }) =>
              shift?.assignee?.id === employeeId ||
              (mode === "shared" && (shift?.shiftPartners ?? []).some((x) => x.assignee?.id === employeeId)),
            () => null,
          ),
        ),
      );
      return found.includes(false) ? "no" : found.includes(null) ? "unknown" : "yes";
    },
    request<T>(query: string, variables: unknown, token?: string): Promise<T> {
      return camelo<T>(deps, query, variables, token);
    },
  };
}

/**
 * Resolves the active ScheduleSource for a given route key.
 * Always defaults to CameloSource unless `scheduleSettings/source` selects `"native"`
 * AND a `nativeSource` implementation is wired in `deps`.
 */
export async function resolveScheduleSource(deps: Deps, routeKey: SourceRouteKey): Promise<ScheduleSource> {
  if (deps.source) return deps.source;
  const settings = deps.settings?.getSource ? await deps.settings.getSource().catch(() => null) : null;
  const kind = resolveSourceKind(settings, routeKey);
  if (kind === "native" && deps.nativeSource) return deps.nativeSource;
  return createCameloSource(deps);
}
