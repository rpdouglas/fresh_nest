// Scheduled & on-demand runner for P3-E48 Automated Timesheet Approval.
// Evaluates the current pay period against the shared pure rule engine, checks Camelo comments
// only for otherwise-eligible candidates (ignoring Camelo's systemGenerated log entries), and
// either previews (dry_run) or approves in Camelo (live) with full scheduleChangeLog audit entries.
import type { Deps } from "../api.js";
import { resolveScheduleSource } from "../source.js";
import { TZ, fridayOf } from "../checks.js";
import {
  AUTO_APPROVE_ACTION,
  AUTO_APPROVE_ACTOR_EMAIL,
  type AutoApproveLastRun,
  type AutoApproveRunItem,
  type AutoApproveSheetInput,
  type AutoApproveShiftInput,
  candidateIdsNeedingCommentCheck,
  evaluateAutoApprove,
} from "../shared/autoApprove.js";
import { type ReviewPeriodData, type ReviewSheetNode, type ReviewShiftNode, fetchReviewPeriod } from "./timesheet-review.js";

const SHEET_FIELDS = "id state from to totalDuration timezone employee { id name }";
const APPROVE_BATCH_SIZE = 100;
const MAX_STORED_ITEMS = 200;

type CameloSheet = {
  id: string;
  state: string;
  from: string;
  to: string | null;
  totalDuration: number | null;
  employee: { id: string; name: string | null } | null;
};

type MutationError = { attribute: string | null; fullMessage: string | null; type: string | null };
type CommentNode = { id: string; systemGenerated: boolean };

const snapshot = (s: CameloSheet | null) =>
  s ? { state: s.state, from: s.from, to: s.to, totalDuration: s.totalDuration } : null;

const sayNo = (errors: MutationError[] | null | undefined) =>
  errors?.length ? errors.map((e) => e.fullMessage || e.type || "refused").join("; ") : null;

function asNamed(x: unknown): { id: string; name: string | null } | null {
  if (!x || typeof x !== "object") return null;
  const o = x as { id?: unknown; name?: unknown };
  if (typeof o.id !== "string" || !o.id) return null;
  return { id: o.id, name: typeof o.name === "string" ? o.name : null };
}

function asGroup(x: unknown): { id?: string; name: string | null } | null {
  if (!x || typeof x !== "object") return null;
  const o = x as { id?: unknown; name?: unknown };
  return {
    id: typeof o.id === "string" ? o.id : undefined,
    name: typeof o.name === "string" ? o.name : null,
  };
}

function toSheetInput(s: ReviewSheetNode): AutoApproveSheetInput {
  return {
    id: s.id,
    state: typeof s.state === "string" ? s.state : "",
    from: s.from,
    to: typeof s.to === "string" ? s.to : null,
    totalDuration: typeof s.totalDuration === "number" ? s.totalDuration : null,
    timezone: typeof s.timezone === "string" ? s.timezone : null,
    comments: typeof s.comments === "number" ? s.comments : 0,
    employee: asNamed(s.employee),
    group: asGroup(s.group),
    client: asNamed(s.client),
    jobSite: asGroup(s.jobSite),
    referenceObject: s.referenceObject
      ? {
          __typename: s.referenceObject.__typename ?? null,
          shiftId: s.referenceObject.shiftId ?? null,
          note: s.referenceObject.note ?? null,
        }
      : null,
  };
}

function toShiftInput(s: ReviewShiftNode | Record<string, unknown>): AutoApproveShiftInput {
  const rawChecklists = Array.isArray(s.checklistAssignments) ? s.checklistAssignments : [];
  const rawPartners = Array.isArray(s.shiftPartners) ? s.shiftPartners : [];
  return {
    id: String(s.id ?? ""),
    startTime: String(s.startTime ?? ""),
    endTime: String(s.endTime ?? ""),
    timezone: typeof s.timezone === "string" ? s.timezone : null,
    breakDuration: typeof s.breakDuration === "number" ? s.breakDuration : null,
    client: asNamed(s.client),
    assignee: asNamed(s.assignee),
    jobSite: asGroup(s.jobSite),
    group: asGroup(s.group),
    checklistAssignments: rawChecklists.map((c) => {
      const item = c as { completionPercentage?: unknown; checklist?: { name?: unknown } | null };
      return {
        completionPercentage: typeof item.completionPercentage === "number" ? item.completionPercentage : null,
        checklist: item.checklist ? { name: typeof item.checklist.name === "string" ? item.checklist.name : null } : null,
      };
    }),
    shiftPartners: rawPartners
      .filter((p): p is { id: string; assignee?: unknown } => !!p && typeof p === "object" && typeof (p as { id?: unknown }).id === "string")
      .map((p) => ({ id: p.id, assignee: asNamed(p.assignee) })),
  };
}

/**
 * Checks Camelo comments for candidate sheet IDs and returns those that have at least one
 * non-system (`!systemGenerated`) human comment. Fails closed: if fetching comments for a sheet
 * errors, that sheet ID is included so it is held for manual review instead of auto-approved.
 */
async function findHumanCommentSheetIds(ids: string[], deps: Deps): Promise<Set<string>> {
  const human = new Set<string>();
  const unique = [...new Set(ids)];
  const source = await resolveScheduleSource(deps, "auto-approve");
  await Promise.all(
    unique.map(async (id) => {
      try {
        const data = await source.request<{ comments: { nodes: CommentNode[] } }>(
          "query($id: ID!) { comments(commentableId: $id, commentableType: TIMESHEET, first: 50) { nodes { id systemGenerated } } }",
          { id },
        );
        if (data.comments.nodes.some((c) => !c.systemGenerated)) {
          human.add(id);
        }
      } catch (e) {
        console.error(`Auto-approve comment check failed for timesheet ${id}; holding safely`, e);
        human.add(id);
      }
    }),
  );
  return human;
}

function clientNameOf(sheet: AutoApproveSheetInput, shift: AutoApproveShiftInput | undefined): string {
  return sheet.client?.name || shift?.client?.name || sheet.jobSite?.name || shift?.jobSite?.name || "No client";
}

export interface SweepResult {
  skipped: boolean;
  reason?: "off" | "settings_unavailable";
  run?: AutoApproveLastRun;
}

/**
 * Runs one auto-approve sweep over the current pay period (or an explicit `periodStart` for on-demand dry-run).
 * Never mutates Camelo unless `settings.mode === "live"` and `opts?.forceDryRun` is not set.
 */
export async function runAutoApproveSweep(
  deps: Deps,
  opts?: { forceDryRun?: boolean; periodStart?: string },
): Promise<SweepResult> {
  if (!deps.settings) return { skipped: true, reason: "settings_unavailable" };

  const now = (deps.now ?? Date.now)();
  const settings = await deps.settings.getAutoApprove();
  const effectiveMode = opts?.forceDryRun ? "dry_run" : settings.mode;
  if (effectiveMode === "off") return { skipped: true, reason: "off" };

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(now));
  const periodStart = opts?.periodStart ?? fridayOf(today);

  let period: ReviewPeriodData;
  try {
    period = await fetchReviewPeriod(periodStart, deps);
  } catch (e) {
    console.error("Auto-approve sweep failed loading Camelo period", e);
    const failedRun: AutoApproveLastRun = {
      at: now,
      mode: effectiveMode,
      periodStart,
      scannedCount: 0,
      eligibleCount: 0,
      approvedCount: 0,
      heldCount: 0,
      failedCount: 0,
      error: "Could not load timesheets and shifts from Camelo",
      items: [],
    };
    await deps.settings.setAutoApproveLastRun(failedRun);
    return { skipped: false, run: failedRun };
  }

  const sheets = period.timesheets.map(toSheetInput);
  const shifts = period.shifts.map(toShiftInput);
  const otherShifts = period.otherShifts.map(toShiftInput);
  const shiftMap = new Map([...shifts, ...otherShifts].map((s) => [s.id, s]));
  const sheetMap = new Map(sheets.map((s) => [s.id, s]));

  // Live mode enforces the non-retroactive cutoff (`liveEnabledAt`) so backlog prior to turning Live on is never auto-approved.
  const minCompletedAfterMs = effectiveMode === "live" ? settings.liveEnabledAt : null;

  const firstPass = evaluateAutoApprove({
    timesheets: sheets,
    shifts,
    otherShifts,
    settings,
    now,
    enforceCoolOff: true,
    minCompletedAfterMs,
  });

  const commentCandidates = candidateIdsNeedingCommentCheck(sheets, firstPass);
  const humanCommentIds = commentCandidates.length > 0 ? await findHumanCommentSheetIds(commentCandidates, deps) : new Set<string>();

  const finalEval =
    commentCandidates.length > 0
      ? evaluateAutoApprove({
          timesheets: sheets,
          shifts,
          otherShifts,
          settings,
          humanCommentIds,
          now,
          enforceCoolOff: true,
          minCompletedAfterMs,
        })
      : firstPass;

  const scannedCount = finalEval.byId.size;
  const eligibleIds = finalEval.eligibleIds;
  const heldCount = finalEval.heldIds.length;
  const items: AutoApproveRunItem[] = [];
  let approvedCount = 0;
  let failedCount = 0;

  if (effectiveMode === "dry_run") {
    for (const id of eligibleIds.slice(0, MAX_STORED_ITEMS)) {
      const sheet = sheetMap.get(id)!;
      const row = finalEval.byId.get(id);
      const shift = row?.shiftId ? shiftMap.get(row.shiftId) : undefined;
      items.push({
        timesheetId: id,
        employee: sheet.employee?.name ?? null,
        clientName: clientNameOf(sheet, shift),
        sheetFrom: sheet.from,
        minutes: sheet.totalDuration ?? 0,
        status: "would_approve",
      });
    }
  } else if (eligibleIds.length > 0) {
    for (let i = 0; i < eligibleIds.length; i += APPROVE_BATCH_SIZE) {
      const batchIds = eligibleIds.slice(i, i + APPROVE_BATCH_SIZE);
      try {
        const source = await resolveScheduleSource(deps, "auto-approve");
        const data = await source.request<{
          approveTimesheets: { errors: MutationError[] | null; result: CameloSheet[] | null } | null;
        }>(
          `mutation($input: ApproveTimesheetsInput!) { approveTimesheets(input: $input) { errors { attribute fullMessage type } result { ${SHEET_FIELDS} } } }`,
          { input: { timesheetIds: batchIds } },
        );
        const refused = sayNo(data.approveTimesheets?.errors);
        const afterMap = new Map((data.approveTimesheets?.result ?? []).map((s) => [s.id, s]));

        for (const id of batchIds) {
          const before = sheetMap.get(id)!;
          const row = finalEval.byId.get(id);
          const shift = row?.shiftId ? shiftMap.get(row.shiftId) : undefined;
          const after = afterMap.get(id) ?? null;
          const ok = after?.state === "APPROVED";
          const message = ok ? null : (refused ?? "Camelo did not approve it");
          if (ok) approvedCount++;
          else failedCount++;

          await deps.changeLog?.write({
            at: now,
            email: AUTO_APPROVE_ACTOR_EMAIL,
            action: AUTO_APPROVE_ACTION,
            timesheetId: id,
            employee: before.employee?.name ?? null,
            sheetFrom: before.from,
            before: { state: before.state, from: before.from, to: before.to, totalDuration: before.totalDuration },
            after: ok ? snapshot(after) : null,
            ok,
            message,
          });

          if (items.length < MAX_STORED_ITEMS) {
            items.push({
              timesheetId: id,
              employee: before.employee?.name ?? null,
              clientName: clientNameOf(before, shift),
              sheetFrom: before.from,
              minutes: before.totalDuration ?? 0,
              status: ok ? "approved" : "failed",
              message,
            });
          }
        }
      } catch (e) {
        console.error("Auto-approve batch mutation failed", e);
        for (const id of batchIds) {
          const before = sheetMap.get(id)!;
          const row = finalEval.byId.get(id);
          const shift = row?.shiftId ? shiftMap.get(row.shiftId) : undefined;
          const message = "Camelo could not be reached; nothing was changed";
          failedCount++;
          await deps.changeLog?.write({
            at: now,
            email: AUTO_APPROVE_ACTOR_EMAIL,
            action: AUTO_APPROVE_ACTION,
            timesheetId: id,
            employee: before.employee?.name ?? null,
            sheetFrom: before.from,
            before: { state: before.state, from: before.from, to: before.to, totalDuration: before.totalDuration },
            after: null,
            ok: false,
            message,
          });
          if (items.length < MAX_STORED_ITEMS) {
            items.push({
              timesheetId: id,
              employee: before.employee?.name ?? null,
              clientName: clientNameOf(before, shift),
              sheetFrom: before.from,
              minutes: before.totalDuration ?? 0,
              status: "failed",
              message,
            });
          }
        }
      }
    }
    deps.readCache?.clear();
  }

  const run: AutoApproveLastRun = {
    at: now,
    mode: effectiveMode,
    periodStart,
    scannedCount,
    eligibleCount: eligibleIds.length,
    approvedCount,
    heldCount,
    failedCount,
    error: null,
    items,
  };
  await deps.settings.setAutoApproveLastRun(run);
  return { skipped: false, run };
}
