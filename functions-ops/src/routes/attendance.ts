// POST /api/attendance: unplanned employee absence tracking (P3-E47).
// Office-only (Owner & Manager via live `admins/{email}` check); cleaners are refused with 403.
import { z } from "zod";
import { type ApiRequest, type ApiResponse, type Deps } from "../api.js";
import { addDays, DAY_MS, isId, text } from "../checks.js";
import type {
  AttendanceCoverage,
  AttendanceNotice,
  AttendanceRecord,
  AttendanceScope,
  AttendanceType,
} from "../stores.js";
import { day, dayRange, id, parse, rangeWords } from "../validate.js";
import { findPersonEmail, requireOffice } from "../who.js";

export const ATTENDANCE_TYPES: readonly AttendanceType[] = [
  "sick",
  "family_caregiver",
  "personal",
  "no_show",
  "left_early",
];
export const ATTENDANCE_SCOPES: readonly AttendanceScope[] = ["full_day", "partial_day"];
export const ATTENDANCE_NOTICES: readonly AttendanceNotice[] = [
  "advance",
  "night_before",
  "same_morning",
  "under_2h",
  "none",
];
export const ATTENDANCE_COVERAGES: readonly AttendanceCoverage[] = [
  "covered",
  "solo",
  "rescheduled",
  "cancelled",
  "unneeded",
];

const MAX_LIST_DAYS = 400;
const MAX_MULTI_DAYS = 14;

const ListRange = dayRange(MAX_LIST_DAYS);

const TypeSchema = z.enum(["sick", "family_caregiver", "personal", "no_show", "left_early"]);
const ScopeSchema = z.enum(["full_day", "partial_day"]);
const NoticeSchema = z.enum(["advance", "night_before", "same_morning", "under_2h", "none"]);
const CoverageSchema = z.enum(["covered", "solo", "rescheduled", "cancelled", "unneeded"]);

const CoveredBySchema = z
  .object({
    id,
    name: z.string().trim().min(1).max(120),
  })
  .nullable();

const HoursMissedSchema = z
  .number()
  .finite()
  .gt(0)
  .lte(24)
  .transform((n) => Math.round(n * 100) / 100)
  .nullable();

const AffectedClientsSchema = z
  .array(z.string().trim().min(1).max(120))
  .max(20)
  .transform((arr) => [...new Set(arr)]);

const NoteSchema = z
  .string()
  .max(1000)
  .transform((s) => s.trim() || null)
  .nullable();

const CreateSchema = z.object({
  employeeId: id,
  employeeName: z.string().trim().min(1).max(120),
  employeeEmail: z.string().trim().toLowerCase().max(254).nullable().optional(),
  date: day,
  throughDate: day.nullable().optional(),
  type: TypeSchema,
  scope: ScopeSchema.default("full_day"),
  hoursMissed: HoursMissedSchema.optional(),
  notice: NoticeSchema,
  coverage: CoverageSchema,
  coveredBy: CoveredBySchema.optional(),
  affectedClients: AffectedClientsSchema.optional(),
  note: NoteSchema.optional(),
});

const UpdateSchema = z.object({
  id,
  type: TypeSchema.optional(),
  scope: ScopeSchema.optional(),
  hoursMissed: HoursMissedSchema.optional(),
  notice: NoticeSchema.optional(),
  coverage: CoverageSchema.optional(),
  coveredBy: CoveredBySchema.optional(),
  affectedClients: AffectedClientsSchema.optional(),
  note: NoteSchema.optional(),
});

const CREATE_WORDS: Record<string, string> = {
  employeeId: "Select an employee",
  employeeName: "An employee name is required",
  employeeEmail: "employeeEmail is too long",
  date: "date must be YYYY-MM-DD",
  throughDate: "throughDate must be YYYY-MM-DD",
  type: `type must be one of: ${ATTENDANCE_TYPES.join(", ")}`,
  scope: `scope must be one of: ${ATTENDANCE_SCOPES.join(", ")}`,
  hoursMissed: "hoursMissed must be between 0 and 24",
  notice: `notice must be one of: ${ATTENDANCE_NOTICES.join(", ")}`,
  coverage: `coverage must be one of: ${ATTENDANCE_COVERAGES.join(", ")}`,
  coveredBy: "coveredBy must have a valid id and name",
  affectedClients: "affectedClients must be a list of up to 20 names",
  note: "Note can be up to 1000 characters",
};

const UPDATE_WORDS: Record<string, string> = {
  id: "id is required",
  type: CREATE_WORDS.type,
  scope: CREATE_WORDS.scope,
  hoursMissed: CREATE_WORDS.hoursMissed,
  notice: CREATE_WORDS.notice,
  coverage: CREATE_WORDS.coverage,
  coveredBy: CREATE_WORDS.coveredBy,
  affectedClients: CREATE_WORDS.affectedClients,
  note: CREATE_WORDS.note,
};

/** Inclusive list of YYYY-MM-DD dates from `start` through `end`. */
function dateSpan(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Office-only employee attendance CRUD (`scheduleAttendance` server-only collection). */
export async function handleAttendance(req: ApiRequest, deps: Deps): Promise<ApiResponse> {
  const who = await requireOffice(req, deps);
  if ("status" in who) return who;
  const actor = who.email.trim().toLowerCase();
  const store = deps.attendance;
  if (!store) return { status: 500, body: { error: "Attendance is not set up" } };
  const p = (req.payload && typeof req.payload === "object" ? req.payload : {}) as Record<string, unknown>;
  const now = (deps.now ?? Date.now)();
  const bad = (error: string): ApiResponse => ({ status: 400, body: { error } });

  if (p.action === "list") {
    const parsed = parse(ListRange, p, rangeWords);
    if ("error" in parsed) return bad(parsed.error);
    const entries = (await store.list(parsed.data.from, parsed.data.to)).filter((e) => !e.removedAt);
    entries.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    return { status: 200, body: { entries } };
  }

  if (p.action === "create") {
    const parsed = parse(CreateSchema, p, CREATE_WORDS);
    if ("error" in parsed) return bad(parsed.error);
    const d = parsed.data;
    const endDate = d.throughDate ?? d.date;
    if (endDate < d.date) return bad("throughDate must be on or after date");
    const spanDays = Math.round((Date.parse(endDate) - Date.parse(d.date)) / DAY_MS) + 1;
    if (spanDays > MAX_MULTI_DAYS) return bad(`At most ${MAX_MULTI_DAYS} consecutive days at a time`);

    const coveredBy = d.coverage === "covered" ? (d.coveredBy ?? null) : null;
    if (coveredBy && coveredBy.id === d.employeeId) {
      return bad("An employee cannot be listed as covering their own absence");
    }

    const dates = dateSpan(d.date, endDate);
    const existingInSpan = (await store.list(d.date, endDate)).filter(
      (e) => !e.removedAt && e.employeeId === d.employeeId && dates.includes(e.date),
    );
    if (existingInSpan.length > 0) {
      existingInSpan.sort((a, b) => a.date.localeCompare(b.date));
      const conflict = existingInSpan[0];
      return {
        status: 409,
        body: {
          error: `An absence is already logged for ${conflict.employeeName} on ${conflict.date}`,
          code: "duplicate",
          existing: conflict,
        },
      };
    }

    const explicitEmail = d.employeeEmail ? text(d.employeeEmail, 254)?.toLowerCase() ?? null : null;
    const employeeEmail = explicitEmail ?? (await findPersonEmail(d.employeeId, deps));

    const created: AttendanceRecord[] = [];
    for (const date of dates) {
      const entry = await store.create({
        employeeId: d.employeeId,
        employeeName: d.employeeName,
        employeeEmail,
        date,
        type: d.type,
        scope: d.scope,
        hoursMissed: d.hoursMissed ?? null,
        notice: d.notice,
        coverage: d.coverage,
        coveredBy,
        affectedClients: d.affectedClients ?? [],
        note: d.note ?? null,
        createdAt: now,
        createdBy: actor,
        updatedAt: null,
        updatedBy: null,
        removedAt: null,
        removedBy: null,
      });
      created.push(entry);
    }

    return { status: 200, body: { entry: created[0], entries: created } };
  }

  if (p.action === "update") {
    const parsed = parse(UpdateSchema, p, UPDATE_WORDS);
    if ("error" in parsed) return bad(parsed.error);
    const d = parsed.data;
    const existing = await store.get(d.id);
    if (!existing || existing.removedAt) return { status: 404, body: { error: "That attendance entry no longer exists" } };

    const patch: Partial<Omit<AttendanceRecord, "id">> = {};
    if (d.type !== undefined) patch.type = d.type;
    if (d.scope !== undefined) patch.scope = d.scope;
    if ("hoursMissed" in p) patch.hoursMissed = d.hoursMissed ?? null;
    if (d.notice !== undefined) patch.notice = d.notice;
    if (d.coverage !== undefined) patch.coverage = d.coverage;
    if ("affectedClients" in p) patch.affectedClients = d.affectedClients ?? [];
    if ("note" in p) patch.note = d.note ?? null;

    const nextCoverage = d.coverage ?? existing.coverage;
    if (nextCoverage !== "covered") {
      if (existing.coveredBy !== null || "coveredBy" in p) patch.coveredBy = null;
    } else if ("coveredBy" in p) {
      if (d.coveredBy && d.coveredBy.id === existing.employeeId) {
        return bad("An employee cannot be listed as covering their own absence");
      }
      patch.coveredBy = d.coveredBy ?? null;
    }

    if (Object.keys(patch).length === 0) return bad("Nothing to change");
    const fullPatch = { ...patch, updatedAt: now, updatedBy: actor };
    await store.update(d.id, fullPatch);
    return { status: 200, body: { entry: { ...existing, ...fullPatch } } };
  }

  if (p.action === "remove") {
    if (!isId(p.id)) return bad("id is required");
    const existing = await store.get(p.id);
    if (!existing || existing.removedAt) return { status: 404, body: { error: "That attendance entry no longer exists" } };
    await store.update(p.id, { removedAt: now, removedBy: actor });
    return { status: 200, body: { removed: p.id } };
  }

  return bad("Unknown action");
}
