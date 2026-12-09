// POST /api/settings: system settings (grace period, P3-E48 automated timesheet approval, P3-E49 capacity defaults).
import { z } from "zod";
import { type ApiRequest, type ApiResponse, type Deps } from "../api.js";
import { validDate } from "../checks.js";
import { AUTO_APPROVE_BOUNDS } from "../shared/autoApprove.js";
import { CAPACITY_BOUNDS } from "../shared/capacity.js";
import { requireOffice, requireOwner } from "../who.js";
import { runAutoApproveSweep } from "./auto-approve-job.js";

const SetAutoApproveSchema = z.object({
  mode: z.enum(["off", "dry_run", "live"]),
  scheduleToleranceMinutes: z
    .number()
    .int()
    .min(AUTO_APPROVE_BOUNDS.scheduleToleranceMinutes.min)
    .max(AUTO_APPROVE_BOUNDS.scheduleToleranceMinutes.max),
  teamSpreadMinutes: z
    .number()
    .int()
    .min(AUTO_APPROVE_BOUNDS.teamSpreadMinutes.min)
    .max(AUTO_APPROVE_BOUNDS.teamSpreadMinutes.max),
  coolOffMinutes: z
    .number()
    .int()
    .min(AUTO_APPROVE_BOUNDS.coolOffMinutes.min)
    .max(AUTO_APPROVE_BOUNDS.coolOffMinutes.max),
});

const TeamCountSchema = z.number().int().min(CAPACITY_BOUNDS.teams.min).max(CAPACITY_BOUNDS.teams.max);

const SetCapacitySchema = z
  .object({
    teamsByDay: z.object({
      mon: TeamCountSchema,
      tue: TeamCountSchema,
      wed: TeamCountSchema,
      thu: TeamCountSchema,
      fri: TeamCountSchema,
      sat: TeamCountSchema,
    }),
    windowStartMinutes: z
      .number()
      .int()
      .min(CAPACITY_BOUNDS.windowMinutes.min)
      .max(CAPACITY_BOUNDS.windowMinutes.max),
    windowEndMinutes: z
      .number()
      .int()
      .min(CAPACITY_BOUNDS.windowMinutes.min)
      .max(CAPACITY_BOUNDS.windowMinutes.max),
    bufferMinutes: z
      .number()
      .int()
      .min(CAPACITY_BOUNDS.bufferMinutes.min)
      .max(CAPACITY_BOUNDS.bufferMinutes.max),
  })
  .refine((d) => d.windowStartMinutes < d.windowEndMinutes, {
    message: "windowStartMinutes must be earlier than windowEndMinutes",
    path: ["windowEndMinutes"],
  });

/** System settings: get or update shared company settings (grace period, auto-approve policy & dry-run, capacity defaults). */
export async function handleSettings(req: ApiRequest, deps: Deps): Promise<ApiResponse> {
  const who = await requireOffice(req, deps);
  if ("status" in who) return who;
  const store = deps.settings;
  if (!store) return { status: 500, body: { error: "Settings are not set up" } };
  const p = (req.payload && typeof req.payload === "object" ? req.payload : {}) as Record<string, unknown>;
  const bad = (error: string): ApiResponse => ({ status: 400, body: { error } });

  const loadAll = async () => {
    const [grace, autoApprove, autoApproveLastRun, capacity] = await Promise.all([
      store.getGrace(),
      store.getAutoApprove(),
      store.getAutoApproveLastRun(),
      store.getCapacity(),
    ]);
    return { grace, autoApprove, autoApproveLastRun, capacity };
  };

  if (p.action === "get") {
    return { status: 200, body: { settings: await loadAll(), officeRole: who.officeRole } };
  }

  if (p.action === "set") {
    const minutes = p.minutes;
    if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 5 || minutes > 30) {
      return bad("minutes must be an integer between 5 and 30");
    }
    const grace = await store.setGrace(minutes, who.email);
    return { status: 200, body: { settings: { grace } } };
  }

  if (p.action === "setCapacity") {
    const parsed = SetCapacitySchema.safeParse(p);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return bad(first ? `${first.path.join(".") || "capacity"}: ${first.message}` : "Invalid capacity settings");
    }
    const now = (deps.now ?? Date.now)();
    await store.setCapacity(parsed.data, who.email, now);
    return { status: 200, body: { settings: await loadAll(), officeRole: who.officeRole } };
  }

  if (p.action === "setAutoApprove") {
    const owner = await requireOwner(req, deps);
    if ("status" in owner) return owner;
    const parsed = SetAutoApproveSchema.safeParse(p);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return bad(first ? `${first.path.join(".") || "settings"}: ${first.message}` : "Invalid auto-approve settings");
    }
    const now = (deps.now ?? Date.now)();
    await store.setAutoApprove(parsed.data, owner.email, now);
    return { status: 200, body: { settings: await loadAll(), officeRole: owner.officeRole } };
  }

  if (p.action === "runAutoApproveDryRun") {
    const owner = await requireOwner(req, deps);
    if ("status" in owner) return owner;
    const periodStart = typeof p.periodStart === "string" ? p.periodStart : undefined;
    if (periodStart !== undefined && !validDate(periodStart)) {
      return bad("periodStart must be YYYY-MM-DD");
    }
    const result = await runAutoApproveSweep(deps, { forceDryRun: true, periodStart });
    return {
      status: 200,
      body: {
        run: result.run ?? null,
        settings: await loadAll(),
        officeRole: owner.officeRole,
      },
    };
  }

  return bad("Unknown action");
}
