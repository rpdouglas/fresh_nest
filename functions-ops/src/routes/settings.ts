// POST /api/settings: system settings (grace period and P3-E48 automated timesheet approval).
import { z } from "zod";
import { type ApiRequest, type ApiResponse, type Deps } from "../api.js";
import { validDate } from "../checks.js";
import { AUTO_APPROVE_BOUNDS } from "../shared/autoApprove.js";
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

/** System settings: get or update shared company settings (grace period, auto-approve policy & dry-run). */
export async function handleSettings(req: ApiRequest, deps: Deps): Promise<ApiResponse> {
  const who = await requireOffice(req, deps);
  if ("status" in who) return who;
  const store = deps.settings;
  if (!store) return { status: 500, body: { error: "Settings are not set up" } };
  const p = (req.payload && typeof req.payload === "object" ? req.payload : {}) as Record<string, unknown>;
  const bad = (error: string): ApiResponse => ({ status: 400, body: { error } });

  if (p.action === "get") {
    const [grace, autoApprove, autoApproveLastRun] = await Promise.all([
      store.getGrace(),
      store.getAutoApprove(),
      store.getAutoApproveLastRun(),
    ]);
    return { status: 200, body: { settings: { grace, autoApprove, autoApproveLastRun }, officeRole: who.officeRole } };
  }

  if (p.action === "set") {
    const minutes = p.minutes;
    if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 5 || minutes > 30) {
      return bad("minutes must be an integer between 5 and 30");
    }
    const grace = await store.setGrace(minutes, who.email);
    return { status: 200, body: { settings: { grace } } };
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
    const [grace, autoApprove, autoApproveLastRun] = await Promise.all([
      store.getGrace(),
      store.setAutoApprove(parsed.data, owner.email, now),
      store.getAutoApproveLastRun(),
    ]);
    return { status: 200, body: { settings: { grace, autoApprove, autoApproveLastRun }, officeRole: owner.officeRole } };
  }

  if (p.action === "runAutoApproveDryRun") {
    const owner = await requireOwner(req, deps);
    if ("status" in owner) return owner;
    const periodStart = typeof p.periodStart === "string" ? p.periodStart : undefined;
    if (periodStart !== undefined && !validDate(periodStart)) {
      return bad("periodStart must be YYYY-MM-DD");
    }
    const result = await runAutoApproveSweep(deps, { forceDryRun: true, periodStart });
    const [grace, autoApprove, autoApproveLastRun] = await Promise.all([
      store.getGrace(),
      store.getAutoApprove(),
      store.getAutoApproveLastRun(),
    ]);
    return {
      status: 200,
      body: {
        run: result.run ?? null,
        settings: { grace, autoApprove, autoApproveLastRun },
        officeRole: owner.officeRole,
      },
    };
  }

  return bad("Unknown action");
}
