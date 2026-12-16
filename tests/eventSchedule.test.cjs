const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function loadTsModule(relativePath, dependencies = {}) {
  const filename = path.join(__dirname, "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (id) => (Object.prototype.hasOwnProperty.call(dependencies, id) ? dependencies[id] : require(id)),
    mod,
    mod.exports
  );
  return mod.exports;
}

const scheduleUtils = loadTsModule("src/features/organizer-dashboard/utils/eventSchedule.ts");
const { default: EventSchedulePanel } = loadTsModule(
  "src/features/organizer-dashboard/components/EventSchedulePanel.tsx",
  {
    "@iconify/react": { Icon: () => null },
    "@/lib/organizerCache": { invalidateOrganizerDashboardCache: () => {} },
    "../utils/eventSchedule": scheduleUtils,
  }
);

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function localIso(year, month, day, hour, minute) {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

const NOW_MS = new Date(2026, 11, 16, 18, 0, 0, 0).getTime(); // 16 Dec 2026 6:00 PM

test("1-hour event: organizer can shorten, shift within 1h, but cannot extend past 1h", () => {
  const currentStartIso = localIso(2026, 12, 17, 12, 0);
  const currentEndIso = localIso(2026, 12, 17, 13, 0);
  const maxDurationMs = 60 * 60 * 1000;

  // 1) Change start to 12:30pm, keep end at 1:00pm -> 30 mins (valid)
  const shortened = scheduleUtils.validateScheduleEdit({
    startLocal: "2026-12-17T12:30",
    endLocal: "2026-12-17T13:00",
    currentStartIso,
    currentEndIso,
    maxDurationMs,
    status: "UPCOMING",
    nowMs: NOW_MS,
  });
  assert.equal(shortened.valid, true);
  assert.equal(shortened.hasChanges, true);
  assert.equal(shortened.durationMs, 30 * 60 * 1000);

  // 2) Change both start to 12:30pm and end to 1:30pm -> 1 hr (valid)
  const shifted = scheduleUtils.validateScheduleEdit({
    startLocal: "2026-12-17T12:30",
    endLocal: "2026-12-17T13:30",
    currentStartIso,
    currentEndIso,
    maxDurationMs,
    status: "UPCOMING",
    nowMs: NOW_MS,
  });
  assert.equal(shifted.valid, true);
  assert.equal(shifted.durationMs, 60 * 60 * 1000);

  // 3) Extend end time only to 1:30pm -> 1.5 hrs (blocked)
  const extendedHalfHr = scheduleUtils.validateScheduleEdit({
    startLocal: "2026-12-17T12:00",
    endLocal: "2026-12-17T13:30",
    currentStartIso,
    currentEndIso,
    maxDurationMs,
    status: "UPCOMING",
    nowMs: NOW_MS,
  });
  assert.equal(extendedHalfHr.valid, false);
  assert.match(extendedHalfHr.error, /1 hr/);

  // 4) Extend end time only to 2:00pm -> 2 hrs (blocked)
  const extendedOneHr = scheduleUtils.validateScheduleEdit({
    startLocal: "2026-12-17T12:00",
    endLocal: "2026-12-17T14:00",
    currentStartIso,
    currentEndIso,
    maxDurationMs,
    status: "UPCOMING",
    nowMs: NOW_MS,
  });
  assert.equal(extendedOneHr.valid, false);
});

test("30-min, 3-hour, and 3-day events enforce exact configured duration ceilings", () => {
  const cases = [
    {
      label: "30 mins",
      startIso: localIso(2026, 12, 17, 10, 0),
      endIso: localIso(2026, 12, 17, 10, 30),
      validShift: ["2026-12-17T10:15", "2026-12-17T10:45"],
      invalidExtend: ["2026-12-17T10:00", "2026-12-17T10:31"],
    },
    {
      label: "3 hrs",
      startIso: localIso(2026, 12, 17, 9, 15),
      endIso: localIso(2026, 12, 17, 12, 15),
      validShift: ["2026-12-17T10:00", "2026-12-17T13:00"],
      invalidExtend: ["2026-12-17T09:15", "2026-12-17T12:20"],
    },
    {
      label: "3 days",
      startIso: localIso(2026, 12, 17, 9, 0),
      endIso: localIso(2026, 12, 20, 9, 0),
      validShift: ["2026-12-18T09:00", "2026-12-21T09:00"],
      invalidExtend: ["2026-12-17T09:00", "2026-12-20T09:05"],
    },
  ];

  for (const c of cases) {
    const maxDurationMs = new Date(c.endIso).getTime() - new Date(c.startIso).getTime();
    assert.equal(scheduleUtils.formatDurationLabel(maxDurationMs), c.label);

    const ok = scheduleUtils.validateScheduleEdit({
      startLocal: c.validShift[0],
      endLocal: c.validShift[1],
      currentStartIso: c.startIso,
      currentEndIso: c.endIso,
      maxDurationMs,
      status: "UPCOMING",
      nowMs: NOW_MS,
    });
    assert.equal(ok.valid, true, `${c.label} shift should be allowed`);

    const blocked = scheduleUtils.validateScheduleEdit({
      startLocal: c.invalidExtend[0],
      endLocal: c.invalidExtend[1],
      currentStartIso: c.startIso,
      currentEndIso: c.endIso,
      maxDurationMs,
      status: "UPCOMING",
      nowMs: NOW_MS,
    });
    assert.equal(blocked.valid, false, `${c.label} extension should be blocked`);
  }
});

test("initial duration cap persists after shortening and resets when admin alters schedule", () => {
  const storage = createMemoryStorage();
  const initialStart = localIso(2026, 12, 17, 12, 0);
  const initialEnd = localIso(2026, 12, 17, 13, 0);
  const initialCap = scheduleUtils.resolveMaxAllowedDurationMs(
    { id: "evt-1", startTime: initialStart, endTime: initialEnd },
    storage
  );
  assert.equal(initialCap, 60 * 60 * 1000);

  // Organizer shortens to 12:30 - 13:00 (30m) and saves
  const shortenedStart = localIso(2026, 12, 17, 12, 30);
  const shortenedEnd = localIso(2026, 12, 17, 13, 0);
  scheduleUtils.rememberScheduleCap("evt-1", initialCap, shortenedStart, shortenedEnd, storage);

  // On reload, backend returns 12:30 - 13:00; cap must still be 1 hr
  const reloadedCap = scheduleUtils.resolveMaxAllowedDurationMs(
    { id: "evt-1", startTime: shortenedStart, endTime: shortenedEnd },
    storage
  );
  assert.equal(reloadedCap, 60 * 60 * 1000);

  // If admin later extends event to 2 hrs, timestamps differ so cap adopts new 2 hr window
  const adminStart = localIso(2026, 12, 17, 12, 0);
  const adminEnd = localIso(2026, 12, 17, 14, 0);
  const adminUpdatedCap = scheduleUtils.resolveMaxAllowedDurationMs(
    { id: "evt-1", startTime: adminStart, endTime: adminEnd },
    storage
  );
  assert.equal(adminUpdatedCap, 2 * 60 * 60 * 1000);
});

test("status, order, and past end-time guards behave properly", () => {
  const currentStartIso = localIso(2026, 12, 16, 17, 0);
  const currentEndIso = localIso(2026, 12, 16, 20, 0);
  const maxDurationMs = 3 * 60 * 60 * 1000;

  // LIVE event cannot change start time
  const liveStartEdit = scheduleUtils.validateScheduleEdit({
    startLocal: "2026-12-16T17:30",
    endLocal: "2026-12-16T20:00",
    currentStartIso,
    currentEndIso,
    maxDurationMs,
    status: "LIVE",
    nowMs: NOW_MS,
  });
  assert.equal(liveStartEdit.valid, false);
  assert.match(liveStartEdit.error, /Start time cannot be changed/);

  // LIVE event can pull endTime earlier within future
  const liveEndShorten = scheduleUtils.validateScheduleEdit({
    startLocal: "2026-12-16T17:00",
    endLocal: "2026-12-16T19:00",
    currentStartIso,
    currentEndIso,
    maxDurationMs,
    status: "LIVE",
    nowMs: NOW_MS,
  });
  assert.equal(liveEndShorten.valid, true);

  // COMPLETED event cannot be edited
  const completedEdit = scheduleUtils.validateScheduleEdit({
    startLocal: "2026-12-16T17:00",
    endLocal: "2026-12-16T19:00",
    currentStartIso,
    currentEndIso,
    maxDurationMs,
    status: "COMPLETED",
    nowMs: NOW_MS,
  });
  assert.equal(completedEdit.valid, false);

  // End before start rejected
  const reversed = scheduleUtils.validateScheduleEdit({
    startLocal: "2026-12-17T14:00",
    endLocal: "2026-12-17T13:00",
    currentStartIso: localIso(2026, 12, 17, 12, 0),
    currentEndIso: localIso(2026, 12, 17, 13, 0),
    maxDurationMs: 60 * 60 * 1000,
    status: "UPCOMING",
    nowMs: NOW_MS,
  });
  assert.equal(reversed.valid, false);
  assert.match(reversed.error, /after start time/);
});

test("EventSchedulePanel displays start time, end time, and edit trigger cleanly", () => {
  const html = renderToStaticMarkup(
    React.createElement(EventSchedulePanel, {
      apiBaseUrl: "http://localhost:8088/api",
      passcode: "PASS123",
      onUpdated: () => {},
      event: {
        id: "evt-1",
        status: "UPCOMING",
        startTime: localIso(2026, 12, 17, 12, 0),
        endTime: localIso(2026, 12, 17, 13, 0),
      },
    })
  );

  assert.match(html, /Event Schedule &amp; Timing/);
  assert.match(html, /Start Time/);
  assert.match(html, /End Time/);
  assert.match(html, /Edit Timing/);

  const lockedHtml = renderToStaticMarkup(
    React.createElement(EventSchedulePanel, {
      apiBaseUrl: "http://localhost:8088/api",
      passcode: "PASS123",
      onUpdated: () => {},
      event: {
        id: "evt-2",
        status: "COMPLETED",
        startTime: localIso(2026, 12, 17, 12, 0),
        endTime: localIso(2026, 12, 17, 13, 0),
      },
    })
  );
  assert.doesNotMatch(lockedHtml, /Edit Timing/);
  assert.match(lockedHtml, /locked/i);
});
