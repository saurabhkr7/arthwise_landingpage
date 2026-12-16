"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Icon } from "@iconify/react";
import { invalidateOrganizerDashboardCache } from "@/lib/organizerCache";
import {
  formatDurationLabel,
  formatScheduleDateTime,
  rememberScheduleCap,
  resolveMaxAllowedDurationMs,
  toDatetimeLocal,
  validateScheduleEdit,
} from "../utils/eventSchedule";

interface EventSchedulePanelProps {
  apiBaseUrl: string;
  event: any;
  passcode: string;
  onUpdated: (updatedEvent?: any) => void;
}

export default function EventSchedulePanel({
  apiBaseUrl,
  event,
  passcode,
  onUpdated,
}: EventSchedulePanelProps) {
  const eventId = event?.id || event?._id;
  const [editing, setEditing] = useState(false);
  const [draftStart, setDraftStart] = useState("");
  const [draftEnd, setDraftEnd] = useState("");
  const [maxDurationMs, setMaxDurationMs] = useState(0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Sync max allowed duration from event (with localStorage fallback across organizer edits)
  useEffect(() => {
    if (!event) return;
    const storage = typeof window !== "undefined" ? window.localStorage : null;
    const resolved = resolveMaxAllowedDurationMs(event, storage);
    setMaxDurationMs(resolved);
  }, [event]);

  // Keep draft inputs aligned when not actively editing
  useEffect(() => {
    if (!editing && event) {
      setDraftStart(toDatetimeLocal(event.startTime));
      setDraftEnd(toDatetimeLocal(event.endTime));
    }
  }, [editing, event?.startTime, event?.endTime]);

  const currentStartMs = event?.startTime ? new Date(event.startTime).getTime() : NaN;
  const currentEndMs = event?.endTime ? new Date(event.endTime).getTime() : NaN;
  const currentDurationMs =
    Number.isFinite(currentStartMs) && Number.isFinite(currentEndMs) && currentEndMs > currentStartMs
      ? currentEndMs - currentStartMs
      : 0;

  const isStatusEditable = ["UPCOMING", "LIVE"].includes(event?.status);
  const isProgramManaged = Boolean(event?.eventProgramEnabled);
  const canEdit = isStatusEditable && !isProgramManaged;
  const isLive = event?.status === "LIVE";

  const validation = useMemo(
    () =>
      validateScheduleEdit({
        startLocal: draftStart,
        endLocal: draftEnd,
        currentStartIso: event?.startTime,
        currentEndIso: event?.endTime,
        maxDurationMs,
        status: event?.status,
      }),
    [draftStart, draftEnd, event?.startTime, event?.endTime, maxDurationMs, event?.status]
  );

  const openEditor = () => {
    setDraftStart(toDatetimeLocal(event?.startTime));
    setDraftEnd(toDatetimeLocal(event?.endTime));
    setFeedback(null);
    setEditing(true);
  };

  const cancelEditor = () => {
    setEditing(false);
    setFeedback(null);
    setDraftStart(toDatetimeLocal(event?.startTime));
    setDraftEnd(toDatetimeLocal(event?.endTime));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventId || !validation.valid || !validation.hasChanges || validation.startMs === null || validation.endMs === null) {
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      const authToken =
        passcode || (typeof window !== "undefined" ? sessionStorage.getItem("organizer_token") : null) || "";
      const nextStartIso = new Date(validation.startMs).toISOString();
      const nextEndIso = new Date(validation.endMs).toISOString();

      const res = await fetch(`${apiBaseUrl}/market-event/organizer/${eventId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          startTime: nextStartIso,
          endTime: nextEndIso,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Could not update event timing.");
      }

      const savedStart = json.event?.startTime || nextStartIso;
      const savedEnd = json.event?.endTime || nextEndIso;
      const effectiveMax = maxDurationMs > 0 ? maxDurationMs : currentDurationMs;

      if (typeof window !== "undefined" && effectiveMax > 0) {
        rememberScheduleCap(String(eventId), effectiveMax, savedStart, savedEnd, window.localStorage);
      }

      invalidateOrganizerDashboardCache();
      setEditing(false);
      setFeedback({ type: "success", text: "Event start and end time updated." });
      onUpdated({ startTime: savedStart, endTime: savedEnd });
      setTimeout(() => setFeedback(null), 5000);
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Failed to update event timing." });
    } finally {
      setSaving(false);
    }
  };

  if (!event) return null;

  return (
    <section
      aria-label="Event schedule"
      className="bg-white dark:bg-darkHeroBg border border-primary/20 rounded-2xl p-5 shadow-xl mb-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-grey/10 dark:border-white/10">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary uppercase tracking-widest">
              <Icon icon="solar:clock-circle-bold" width="15" height="15" />
              Event Schedule & Timing
            </span>
            {maxDurationMs > 0 && (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                Max Length: {formatDurationLabel(maxDurationMs)}
              </span>
            )}
          </div>
          <p className="text-xs text-muted dark:text-white/60 mt-1">
            {isProgramManaged
              ? "Multi-session program schedules are managed in Event Setup."
              : canEdit
                ? `Start and end times can be shifted or shortened within the configured ${formatDurationLabel(maxDurationMs || currentDurationMs)} limit.`
                : "Event schedule is locked after completion or cancellation."}
          </p>
        </div>

        {canEdit && !editing && (
          <button
            type="button"
            onClick={openEditor}
            className="self-start sm:self-center bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 px-3.5 py-2 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 whitespace-nowrap"
          >
            <Icon icon="solar:pen-bold" width="14" height="14" />
            <span>Edit Timing</span>
          </button>
        )}
      </div>

      {!editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
          <div className="rounded-xl bg-gray-50 dark:bg-white/5 border border-grey/10 dark:border-white/10 px-4 py-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted dark:text-white/60 block">
              Start Time
            </span>
            <p className="text-sm font-extrabold text-midnight_text dark:text-white mt-1">
              {formatScheduleDateTime(event.startTime)}
            </p>
          </div>

          <div className="rounded-xl bg-gray-50 dark:bg-white/5 border border-grey/10 dark:border-white/10 px-4 py-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted dark:text-white/60 block">
              End Time
            </span>
            <p className="text-sm font-extrabold text-midnight_text dark:text-white mt-1">
              {formatScheduleDateTime(event.endTime)}
            </p>
          </div>

          <div className="rounded-xl bg-gray-50 dark:bg-white/5 border border-grey/10 dark:border-white/10 px-4 py-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted dark:text-white/60 block">
              Configured Duration
            </span>
            <p className="text-sm font-extrabold text-midnight_text dark:text-white mt-1">
              {formatDurationLabel(currentDurationMs)}
              {maxDurationMs > 0 && currentDurationMs < maxDurationMs && (
                <span className="ml-1.5 text-xs font-semibold text-muted dark:text-white/60">
                  (Limit: {formatDurationLabel(maxDurationMs)})
                </span>
              )}
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="pt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="organizer-schedule-start"
                className="block text-xs font-bold text-midnight_text dark:text-white mb-1.5"
              >
                Start Time {isLive && <span className="text-[11px] font-semibold text-amber-500">(Locked while live)</span>}
              </label>
              <input
                id="organizer-schedule-start"
                type="datetime-local"
                value={draftStart}
                disabled={isLive || saving}
                onChange={(e) => setDraftStart(e.target.value)}
                className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-3 py-2.5 text-xs font-semibold text-midnight_text dark:text-white focus:outline-none focus:border-primary transition disabled:opacity-60 disabled:cursor-not-allowed"
                required
              />
            </div>

            <div>
              <label
                htmlFor="organizer-schedule-end"
                className="block text-xs font-bold text-midnight_text dark:text-white mb-1.5"
              >
                End Time
              </label>
              <input
                id="organizer-schedule-end"
                type="datetime-local"
                value={draftEnd}
                disabled={saving}
                onChange={(e) => setDraftEnd(e.target.value)}
                className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-3 py-2.5 text-xs font-semibold text-midnight_text dark:text-white focus:outline-none focus:border-primary transition disabled:opacity-60"
                required
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              {validation.durationMs !== null && validation.durationMs > 0 && (
                <span
                  className={`font-bold px-2.5 py-1 rounded-lg border ${
                    validation.valid
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                      : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                  }`}
                >
                  Selected Duration: {formatDurationLabel(validation.durationMs)}
                  {maxDurationMs > 0 ? ` / ${formatDurationLabel(maxDurationMs)} max` : ""}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cancelEditor}
                disabled={saving}
                className="bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/20 text-midnight_text dark:text-white px-4 py-2 rounded-xl text-xs font-bold border border-grey/10 dark:border-white/10 transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !validation.valid || !validation.hasChanges}
                className="bg-primary hover:bg-primary/90 text-white px-4 py-2 rounded-xl text-xs font-extrabold transition shadow-md shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {saving ? (
                  <>
                    <Icon icon="line-md:loading-twotone-loop" width="14" height="14" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Save Timing</span>
                )}
              </button>
            </div>
          </div>

          {!validation.valid && validation.error && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-2"
            >
              <Icon icon="solar:danger-triangle-bold" width="16" height="16" className="shrink-0" />
              <span>{validation.error}</span>
            </p>
          )}
        </form>
      )}

      {feedback && (
        <p
          role="status"
          className={`mt-3 text-xs font-semibold flex items-center gap-1.5 ${
            feedback.type === "success"
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-red-600 dark:text-red-400"
          }`}
        >
          <Icon
            icon={feedback.type === "success" ? "solar:check-circle-bold" : "solar:danger-triangle-bold"}
            width="15"
            height="15"
          />
          <span>{feedback.text}</span>
        </p>
      )}
    </section>
  );
}
