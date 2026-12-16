/**
 * Utilities for formatting, capping, and validating event schedule edits
 * on the event organizer dashboard.
 */

const SCHEDULE_CAP_PREFIX = "organizer_event_schedule_cap_";

export interface StoredScheduleCap {
  maxDurationMs: number;
  startMs: number;
  endMs: number;
}

export interface ScheduleValidationInput {
  startLocal: string;
  endLocal: string;
  currentStartIso?: string | null;
  currentEndIso?: string | null;
  maxDurationMs: number;
  status?: string | null;
  nowMs?: number;
}

export interface ScheduleValidationResult {
  valid: boolean;
  hasChanges: boolean;
  startMs: number | null;
  endMs: number | null;
  durationMs: number | null;
  error: string;
}

/**
 * Formats an ISO timestamp / Date as a `datetime-local` input value (YYYY-MM-DDTHH:mm) in local time.
 */
export function toDatetimeLocal(value?: string | Date | null): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Parses a `datetime-local` value (YYYY-MM-DDTHH:mm) deterministically in local time.
 */
export function parseDatetimeLocal(value: string): number {
  if (!value || typeof value !== "string") return NaN;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return NaN;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  const parsed = new Date(year, month - 1, day, hour, minute, second, 0);
  if (
    parsed.getFullYear() !== year
    || parsed.getMonth() !== month - 1
    || parsed.getDate() !== day
    || parsed.getHours() !== hour
    || parsed.getMinutes() !== minute
  ) {
    return NaN;
  }
  return parsed.getTime();
}

/**
 * Formats a date/time concisely for organizer schedule cards.
 */
export function formatScheduleDateTime(value?: string | Date | null): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Formats a millisecond duration into a human-friendly label (e.g. "30 mins", "1 hr", "3 days").
 */
export function formatDurationLabel(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "0 mins";
  const totalMinutes = Math.round(durationMs / 60000);
  if (totalMinutes < 1) {
    const secs = Math.max(1, Math.round(durationMs / 1000));
    return `${secs} sec${secs === 1 ? "" : "s"}`;
  }
  const days = Math.floor(totalMinutes / (60 * 24));
  const remainingAfterDays = totalMinutes % (60 * 24);
  const hours = Math.floor(remainingAfterDays / 60);
  const minutes = remainingAfterDays % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} day${days === 1 ? "" : "s"}`);
  if (hours > 0) parts.push(`${hours} hr${hours === 1 ? "" : "s"}`);
  if (minutes > 0) parts.push(`${minutes} min${minutes === 1 ? "" : "s"}`);
  return parts.join(" ");
}

/**
 * Resolves the initial admin-configured max duration (in ms) for an event.
 * Preserves the original cap if the organizer previously shortened the window,
 * while automatically adopting any new schedule configured by an admin externally.
 */
export function resolveMaxAllowedDurationMs(
  event: {
    id?: string;
    _id?: string;
    startTime?: string | null;
    endTime?: string | null;
    initialDurationMs?: number | null;
  } | null | undefined,
  storage?: Pick<Storage, "getItem"> | null
): number {
  if (!event) return 0;
  if (typeof event.initialDurationMs === "number" && Number.isFinite(event.initialDurationMs) && event.initialDurationMs > 0) {
    return event.initialDurationMs;
  }
  const startMs = event.startTime ? new Date(event.startTime).getTime() : NaN;
  const endMs = event.endTime ? new Date(event.endTime).getTime() : NaN;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;

  const currentDurationMs = endMs - startMs;
  const eventId = event.id || event._id;

  if (eventId && storage) {
    try {
      const raw = storage.getItem(`${SCHEDULE_CAP_PREFIX}${eventId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredScheduleCap;
        if (
          parsed
          && typeof parsed.maxDurationMs === "number"
          && parsed.maxDurationMs >= currentDurationMs
          && parsed.startMs === startMs
          && parsed.endMs === endMs
        ) {
          return parsed.maxDurationMs;
        }
      }
    } catch {
      // Ignore malformed storage entries
    }
  }

  return currentDurationMs;
}

export function rememberScheduleCap(
  eventId: string | undefined | null,
  maxDurationMs: number,
  savedStartIso: string,
  savedEndIso: string,
  storage?: Pick<Storage, "setItem"> | null
): void {
  if (!eventId || !storage || !Number.isFinite(maxDurationMs) || maxDurationMs <= 0) return;
  const startMs = new Date(savedStartIso).getTime();
  const endMs = new Date(savedEndIso).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return;

  try {
    const payload: StoredScheduleCap = { maxDurationMs, startMs, endMs };
    storage.setItem(`${SCHEDULE_CAP_PREFIX}${eventId}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearScheduleCap(
  eventId: string | undefined | null,
  storage?: Pick<Storage, "removeItem"> | null
): void {
  if (!eventId || !storage) return;
  try {
    storage.removeItem(`${SCHEDULE_CAP_PREFIX}${eventId}`);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Validates organizer edits to event start and end time.
 * Enforces that total edited duration never exceeds `maxDurationMs` (the initial
 * length configured by the admin, e.g. 30 mins, 1 hr, 3 hrs, or 3 days).
 */
export function validateScheduleEdit({
  startLocal,
  endLocal,
  currentStartIso,
  currentEndIso,
  maxDurationMs,
  status,
  nowMs = Date.now(),
}: ScheduleValidationInput): ScheduleValidationResult {
  const startMs = parseDatetimeLocal(startLocal);
  const endMs = parseDatetimeLocal(endLocal);
  const initialStartLocal = toDatetimeLocal(currentStartIso);
  const initialEndLocal = toDatetimeLocal(currentEndIso);

  const hasChanges = Boolean(
    startLocal && endLocal && (startLocal !== initialStartLocal || endLocal !== initialEndLocal)
  );

  if (!startLocal || !endLocal || !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return {
      valid: false,
      hasChanges,
      startMs: null,
      endMs: null,
      durationMs: null,
      error: "Please enter valid start and end times.",
    };
  }

  const durationMs = endMs - startMs;

  if (status && !["UPCOMING", "LIVE"].includes(status)) {
    return {
      valid: false,
      hasChanges,
      startMs,
      endMs,
      durationMs,
      error: "Schedule cannot be modified once the event has ended or been cancelled.",
    };
  }

  if (status === "LIVE" && initialStartLocal && startLocal !== initialStartLocal) {
    return {
      valid: false,
      hasChanges,
      startMs,
      endMs,
      durationMs,
      error: "Start time cannot be changed after the event has gone live.",
    };
  }

  if (endMs <= startMs) {
    return {
      valid: false,
      hasChanges,
      startMs,
      endMs,
      durationMs,
      error: "End time must be after start time.",
    };
  }

  if (hasChanges && endMs <= nowMs) {
    return {
      valid: false,
      hasChanges,
      startMs,
      endMs,
      durationMs,
      error: "End time must be in the future.",
    };
  }

  if (hasChanges && maxDurationMs > 0 && durationMs > maxDurationMs) {
    return {
      valid: false,
      hasChanges,
      startMs,
      endMs,
      durationMs,
      error: `Event duration cannot exceed the configured ${formatDurationLabel(maxDurationMs)} limit (${formatDurationLabel(durationMs)} selected). You cannot extend the event length.`,
    };
  }

  return {
    valid: true,
    hasChanges,
    startMs,
    endMs,
    durationMs,
    error: "",
  };
}
