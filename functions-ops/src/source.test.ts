import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import type { Deps } from "./api.js";
import {
  DEFAULT_SOURCE_SETTINGS,
  type ScheduleSource,
  normalizeSourceSettings,
  resolveScheduleSource,
  resolveSourceKind,
} from "./source.js";
import { MemoryMirrorRunStore, MemorySettingsStore } from "./stores.js";
import { runCameloMirror } from "./routes/mirror-job.js";

test("ScheduleSource defaults to camelo and honors per-route overrides only when nativeSource is wired", async () => {
  const settings = new MemorySettingsStore();
  assert.deepEqual(await settings.getSource(), DEFAULT_SOURCE_SETTINGS);
  assert.equal(resolveSourceKind(await settings.getSource(), "shifts"), "camelo");

  await settings.setSource({ defaultSource: "camelo", overrides: { shifts: "native" } }, "lauren@freshnestco.ca", 1000);
  const updated = await settings.getSource();
  assert.equal(resolveSourceKind(updated, "shifts"), "native");
  assert.equal(resolveSourceKind(updated, "timesheets"), "camelo");

  const fakeNative: ScheduleSource = {
    kind: "native",
    fetchShifts: async () => [],
    fetchTimesheets: async () => [],
    fetchPeople: async () => [],
    checkVisitOwnership: async () => "yes",
    request: async () => ({}) as never,
  };

  // Without nativeSource wired, falls back safely to camelo
  const fallback = await resolveScheduleSource({ camelToken: "t", settings }, "shifts");
  assert.equal(fallback.kind, "camelo");

  // With nativeSource wired, routes overridden keys to native and keeps others on camelo
  const routedShift = await resolveScheduleSource({ camelToken: "t", settings, nativeSource: fakeNative }, "shifts");
  const routedTs = await resolveScheduleSource({ camelToken: "t", settings, nativeSource: fakeNative }, "timesheets");
  assert.equal(routedShift.kind, "native");
  assert.equal(routedTs.kind, "camelo");

  // Unknown keys/values are dropped cleanly by normalizeSourceSettings
  const norm = normalizeSourceSettings({
    defaultSource: "bogus" as unknown as "camelo",
    overrides: { shifts: "native", bogusRoute: "native" } as unknown as Record<string, "camelo" | "native">,
  });
  assert.equal(norm.defaultSource, "camelo");
  assert.deepEqual(norm.overrides, { shifts: "native" });
});

test("runCameloMirror captures shifts, timesheets, users, and clients read-only into gzipped GCS + MirrorRunStore", async () => {
  const saved = new Map<string, { bytes: Buffer; contentType: string }>();
  const mirrorRuns = new MemoryMirrorRunStore();
  const seenQueries: string[] = [];

  const fetchImpl: typeof fetch = (async (_url, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { query: string };
    seenQueries.push(body.query);
    if (body.query.includes("MirrorShifts")) {
      return new Response(
        JSON.stringify({
          data: {
            shifts: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{ id: "s1", startTime: "2026-12-12T14:00:00Z" }],
            },
          },
        }),
        { status: 200 },
      );
    }
    if (body.query.includes("MirrorTimesheets")) {
      return new Response(
        JSON.stringify({
          data: {
            timesheets: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                { id: "ts1", from: "2026-12-12T14:00:00Z", to: "2026-12-12T16:00:00Z", totalDuration: 120, employee: { id: "u1", name: "Brenda" } },
              ],
            },
          },
        }),
        { status: 200 },
      );
    }
    if (body.query.includes("MirrorClients")) {
      return new Response(
        JSON.stringify({
          data: {
            clients: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{ id: "c1", name: "Diane Lafleur", jobSites: [{ id: "js1", name: "Home", address: "123 Pitt St" }] }],
            },
          },
        }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({
        data: {
          users: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [{ id: "u1", name: "Brenda Côté", email: "brenda@example.com", state: "ACTIVE" }],
          },
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const deps: Deps = {
    camelToken: "tok",
    fetchImpl,
    mirrorRuns,
    mirrorFiles: {
      save: async (path, bytes, contentType) => {
        saved.set(path, { bytes, contentType });
      },
    },
    now: () => Date.parse("2026-12-12T07:00:00Z"),
  };

  const { run } = await runCameloMirror(deps, { date: "2026-12-12", lookbackDays: 1, lookaheadDays: 1 });
  assert.equal(run.ok, true);
  assert.equal(run.gcsPath, "nightly/2026-12-12.json.gz");
  assert.deepEqual(run.counts, { shifts: 1, timesheets: 1, users: 1, clients: 1 });
  assert.equal((await mirrorRuns.get("2026-12-12"))?.ok, true);
  assert.ok(seenQueries.every((q) => !/^\s*mutation\b/i.test(q)));

  const file = saved.get("nightly/2026-12-12.json.gz");
  assert.ok(file);
  assert.equal(file.contentType, "application/gzip");
  const unzipped = JSON.parse(gunzipSync(file.bytes).toString("utf8")) as { shifts: unknown[]; clients: unknown[] };
  assert.equal(unzipped.shifts.length, 1);
  assert.equal(unzipped.clients.length, 1);
});
