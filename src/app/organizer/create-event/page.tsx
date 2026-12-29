"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@iconify/react";
import { invalidateOrganizerDashboardCache } from "@/lib/organizerCache";
import { clearScheduleCap } from "@/features/organizer-dashboard/utils/eventSchedule";
import EventProgramEditor, { type EventProgramSessionDraft } from "@/components/Organizer/EventProgramEditor";
import EventLogoUploader from "@/components/Organizer/EventLogoUploader";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "https://api.arthhwise.com/api";

const PRESET_BANNERS = [
  { name: "Neon Trading", url: "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?q=80&w=1000" },
  { name: "Crypto Tech", url: "https://images.unsplash.com/photo-1621761191319-c6fb62004040?q=80&w=1000" },
  { name: "Bull Market", url: "https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?q=80&w=1000" },
  { name: "Abstract Slate", url: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000" },
];

function toDatetimeLocal(isoString: string) {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function CreateOrEditEventForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams ? searchParams.get("edit") : null;
  const isEditMode = Boolean(editId);

  const [token, setToken] = useState("");
  const [initialLoading, setInitialLoading] = useState(isEditMode);
  
  // Create / Edit Event Form States
  const [title, setTitle] = useState("");
  const [sponsorName, setSponsorName] = useState("");
  const [sponsorLogoUrl, setSponsorLogoUrl] = useState("");
  const [sponsorLogoDarkUrl, setSponsorLogoDarkUrl] = useState("");
  const [bannerImageUrl, setBannerImageUrl] = useState(PRESET_BANNERS[0].url);
  const [bannerBgColor, setBannerBgColor] = useState("#0F172A");
  const [bannerTextColor, setBannerTextColor] = useState("#38BDF8");
  const [description, setDescription] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [passcode, setPasscode] = useState("");
  const [initialCapital, setInitialCapital] = useState(1000000);
  const [maxParticipants, setMaxParticipants] = useState(150);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [allowedAssetClasses, setAllowedAssetClasses] = useState<string[]>(["EQUITY", "FNO", "CRYPTO", "COMMODITY"]);
  const [eventMode, setEventMode] = useState<"LIVE_MARKET" | "SCENARIO_SIMULATION">("LIVE_MARKET");
  const [eventProgramEnabled, setEventProgramEnabled] = useState(false);
  const [eventProgramSessions, setEventProgramSessions] = useState<EventProgramSessionDraft[]>([]);
  const [eventProgramLoadFailed, setEventProgramLoadFailed] = useState(false);
  const [equityUniverseMode, setEquityUniverseMode] = useState<"ALL" | "CURATED">("ALL");
  const [equitySymbols, setEquitySymbols] = useState("");
  const [existingEquityInstruments, setExistingEquityInstruments] = useState<Array<{ symbol: string; name?: string; sector?: string }>>([]);
  const [simulationProfile, setSimulationProfile] = useState<any | null>(null);
  const [simulationProfileName, setSimulationProfileName] = useState("");
  const [simulationProfileId, setSimulationProfileId] = useState<string | null>(null);
  const [eventStatus, setEventStatus] = useState("UPCOMING");
  const [participantCount, setParticipantCount] = useState(0);
  const canEditProgram = !isEditMode || (eventStatus === "UPCOMING" && Date.now() < new Date(startTime).getTime());
  
  // Custom Verification Fields
  const [customFields, setCustomFields] = useState<any[]>([
    { fieldKey: "enrollmentNo", fieldLabel: "Enrollment Number", fieldType: "text", isRequired: true }
  ]);
  const [newFieldKey, setNewFieldKey] = useState("");
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState("text");
  const [newFieldOptions, setNewFieldOptions] = useState("");
  const [newFieldGroupable, setNewFieldGroupable] = useState(false);

  // Rules list
  const [rules, setRules] = useState<string[]>([
    "Paper trading uses virtual credits only.",
    "Order match happens at close execution prices."
  ]);
  const [newRule, setNewRule] = useState("");

  const [submitLoading, setSubmitLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [createdScenarioEventId, setCreatedScenarioEventId] = useState<string | null>(null);
  const [profileRetryLoading, setProfileRetryLoading] = useState(false);
  const [createdProgramEventId, setCreatedProgramEventId] = useState<string | null>(null);
  const [programRetryPayload, setProgramRetryPayload] = useState<any | null>(null);
  const [programRetryLoading, setProgramRetryLoading] = useState(false);

  // Authentication check
  useEffect(() => {
    const storedToken = sessionStorage.getItem("organizer_token");
    if (!storedToken) {
      router.push("/organizer/login");
      return;
    }
    setToken(storedToken);
  }, [router]);

  // If in Edit Mode, fetch existing event details
  useEffect(() => {
    if (!token || !isEditMode || !editId) return;

    const fetchExistingEvent = async () => {
      setInitialLoading(true);
      setFormError("");
      try {
        const res = await fetch(`${API_BASE_URL}/market-event/organizer/${editId}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const json = await res.json();
        if (res.status === 401 || (json && json.message && (json.message.includes("expired") || json.message.includes("login again")))) {
          sessionStorage.clear();
          router.push("/organizer/login");
          return;
        }

        if (!res.ok || !json.success || !json.event) {
          throw new Error(json.message || "Failed to load event details for editing.");
        }

        const ev = json.event;
        setEventProgramEnabled(Boolean(ev.eventProgramEnabled));
        setEventProgramLoadFailed(false);
        setTitle(ev.title || "");
        setSponsorName(ev.sponsorName || "");
        setSponsorLogoUrl(ev.sponsorLogoUrl || "");
        setSponsorLogoDarkUrl(ev.sponsorLogoDarkUrl || "");
        setBannerImageUrl(ev.bannerImageUrl || PRESET_BANNERS[0].url);
        setBannerBgColor(ev.bannerBgColor || "#0F172A");
        setBannerTextColor(ev.bannerTextColor || "#38BDF8");
        setDescription(ev.description || "");
        setJoinCode(ev.joinCode || "");
        setPasscode(ev.passcode || "");
        setInitialCapital(ev.initialCapital || 1000000);
        setMaxParticipants(ev.maxParticipants || 150);
        setStartTime(toDatetimeLocal(ev.startTime));
        setEndTime(toDatetimeLocal(ev.endTime));
        setAllowedAssetClasses(ev.allowedAssetClasses || ["EQUITY"]);
        setEventMode(ev.eventMode === "SCENARIO_SIMULATION" ? "SCENARIO_SIMULATION" : "LIVE_MARKET");
        setEquityUniverseMode(ev.equityUniverse?.mode === "CURATED" ? "CURATED" : "ALL");
        setEquitySymbols((ev.equityUniverse?.instruments || []).map((item: any) => item.symbol).join("\n"));
        setExistingEquityInstruments(ev.equityUniverse?.instruments || []);
        setSimulationProfileId(ev.simulationProfileId || null);
        setCustomFields(ev.customVerificationFields || []);
        setRules(ev.rules || []);
        setEventStatus(ev.status || "UPCOMING");
        setParticipantCount(ev.participantCount || 0);

        {
          const programRes = await fetch(`${API_BASE_URL}/market-event/${editId}/program`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const programJson = await programRes.json();
          if (!programRes.ok || !programJson.success || !Array.isArray(programJson.sessions)) {
            // A missing program is normal for legacy/single-session events.
            // Any other failure must be visible: silently treating a failed
            // lookup as "no sessions" made multi-session events look like
            // ordinary events in the edit form when the parent flag was stale.
            if (programJson.code === "EVENT_PROGRAM_CONFIG_REQUIRED") {
              setEventProgramEnabled(false);
              setEventProgramSessions([]);
            } else {
              throw new Error(programJson.message || "Could not load this event's multi-session schedule.");
            }
          } else {
            const loadedSessions: EventProgramSessionDraft[] = programJson.sessions.map((session: any, index: number) => ({
              key: session.key || `session_${index + 1}`,
              title: session.title || `Session ${index + 1}`,
              sequence: Number(session.sequence ?? index),
              bookKey: session.bookKey || "LIVE",
              mode: session.mode === "SCENARIO_SIMULATION" ? "SCENARIO_SIMULATION" : "LIVE_MARKET",
              startsAt: toDatetimeLocal(session.startsAt),
              endsAt: toDatetimeLocal(session.endsAt),
              positionPolicy: session.positionPolicy === "CLOSE_AT_SESSION_END" ? "CLOSE_AT_SESSION_END" : "CARRY",
              simulationGrant: Number(session.simulationGrant || 0),
              allowedAssetClasses: session.allowedAssetClasses || ["EQUITY"],
              equityUniverse: session.equityUniverse || { mode: "ALL", instruments: [] },
              equityUniverseText: (session.equityUniverse?.instruments || []).map((item: any) => item.symbol).join(", "),
              simulationProfileId: session.simulationProfileId ? String(session.simulationProfileId) : undefined,
            }));
            setEventProgramEnabled(true);
            setEventProgramSessions(loadedSessions);
            setAllowedAssetClasses(["EQUITY"]);
            setEventMode("LIVE_MARKET");
          }
        }
      } catch (err: any) {
        console.error("❌ Error fetching event for edit:", err);
        setEventProgramLoadFailed(true);
        setFormError(err.message || "Could not retrieve event details.");
      } finally {
        setInitialLoading(false);
      }
    };

    fetchExistingEvent();
  }, [token, isEditMode, editId, router]);

  // Add custom verification field
  const addCustomField = () => {
    if (!newFieldKey.trim() || !newFieldLabel.trim()) return;
    setCustomFields([
      ...customFields,
      {
        fieldKey: newFieldKey.trim(),
        fieldLabel: newFieldLabel.trim(),
        fieldType: newFieldType,
        isRequired: true,
        isGroupable: newFieldGroupable,
        ...(newFieldType === "select" ? {
          options: newFieldOptions.split(/\r?\n/).map((value) => value.trim()).filter(Boolean).map((value) => ({ value, label: value }))
        } : {})
      }
    ]);
    setNewFieldKey("");
    setNewFieldLabel("");
    setNewFieldOptions("");
    setNewFieldGroupable(false);
  };

  const toggleCustomFieldGroupable = (index: number) => {
    setCustomFields((current) => current.map((field, fieldIndex) => (
      fieldIndex === index ? { ...field, isGroupable: !field.isGroupable } : field
    )));
  };

  const removeCustomField = (index: number) => {
    setCustomFields(customFields.filter((_, i) => i !== index));
  };

  // Add custom rule
  const addRule = () => {
    if (!newRule.trim()) return;
    setRules([...rules, newRule.trim()]);
    setNewRule("");
  };

  const removeRule = (index: number) => {
    setRules(rules.filter((_, i) => i !== index));
  };

  const attachSimulationProfile = async (eventId: string) => {
    if (!simulationProfile) throw new Error("Select the generated simulation profile JSON before attaching it.");

    const profileRes = await fetch(`${API_BASE_URL}/market-event/${eventId}/simulation/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(simulationProfile)
    });
    const profileJson = await profileRes.json();
    if (!profileRes.ok || !profileJson.success) {
      throw new Error(
        profileJson.message
          || profileJson.code
          || `The simulation profile could not be attached (HTTP ${profileRes.status}).`
      );
    }
    return profileJson;
  };

  const handleSimulationProfileFile = async (file?: File) => {
    if (!file) return;
    setFormError("");
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !Array.isArray(parsed.instruments) || parsed.instruments.length === 0) {
        throw new Error("The simulation profile must contain at least one instrument.");
      }
      if (!Number.isFinite(Number(parsed.durationSeconds)) || Number(parsed.durationSeconds) <= 0) {
        throw new Error("The simulation profile must contain a positive durationSeconds value.");
      }
      setSimulationProfile(parsed);
      setSimulationProfileName(file.name);
    } catch (err: any) {
      setSimulationProfile(null);
      setSimulationProfileName("");
      setFormError(err.message || "Could not read the simulation profile JSON file.");
    }
  };

  // Submit Event Form (Create or Update)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!title.trim() || !sponsorName.trim() || !joinCode.trim() || !passcode.trim() || !startTime || !endTime) {
      setFormError("Please fill out all required fields marked with *.");
      return;
    }

    if (new Date(startTime) >= new Date(endTime)) {
      setFormError("Event Start Time must be before End Time.");
      return;
    }

    if (eventProgramEnabled && eventProgramLoadFailed) {
      setFormError("The multi-session schedule could not be loaded. Refresh the page before editing this event.");
      return;
    }

    if (eventProgramEnabled) {
      if (eventMode !== "LIVE_MARKET" || eventProgramSessions.length < 2) {
        setFormError("A multi-session event needs at least two scheduled sessions; configure each session's live or simulated market mode below.");
        return;
      }
      let previousEnd = -Infinity;
      for (const session of eventProgramSessions) {
        const sessionStart = new Date(session.startsAt).getTime();
        const sessionEnd = new Date(session.endsAt).getTime();
        if (!Number.isFinite(sessionStart) || !Number.isFinite(sessionEnd) || sessionEnd <= sessionStart
          || sessionStart < new Date(startTime).getTime() || sessionEnd > new Date(endTime).getTime()
          || sessionStart < previousEnd) {
          setFormError("Program sessions must have valid times, fit inside the event window, and be listed in chronological order without overlap.");
          return;
        }
        previousEnd = sessionEnd;
        if (session.mode === "SCENARIO_SIMULATION") {
          if (!session.profileData && !session.simulationProfileId) {
            setFormError(`Upload a scenario profile for ${session.title}.`);
            return;
          }
          const seconds = (sessionEnd - sessionStart) / 1000;
          if (session.profileData && Math.abs(seconds - Number(session.profileData.durationSeconds)) > 1) {
            setFormError(`${session.title}: the profile duration must match the session length.`);
            return;
          }
        }
        if (session.mode === "LIVE_MARKET" && session.equityUniverse.mode === "CURATED"
          && session.equityUniverse.instruments.length === 0) {
          setFormError(`${session.title}: add at least one stock or select all NSE equities.`);
          return;
        }
      }
      if (!eventProgramSessions.some((session) => session.mode === "LIVE_MARKET")) {
        setFormError("A multi-session program must include at least one live-market session.");
        return;
      }
    }

    if (eventProgramEnabled && isEditMode) {
      const eventStart = new Date(startTime).getTime();
      const eventEnd = new Date(endTime).getTime();
      const sessionsFitEventWindow = eventProgramSessions.every((session) => (
        new Date(session.startsAt).getTime() >= eventStart
        && new Date(session.endsAt).getTime() <= eventEnd
      ));
      if (!sessionsFitEventWindow) {
        setFormError("The event start/end times must continue to include every scheduled session.");
        return;
      }
    }

    if (eventMode === "SCENARIO_SIMULATION" && simulationProfile) {
      const scheduledSeconds = (new Date(endTime).getTime() - new Date(startTime).getTime()) / 1000;
      if (Math.abs(scheduledSeconds - Number(simulationProfile.durationSeconds)) > 1) {
        setFormError(`This profile runs for ${simulationProfile.durationSeconds} seconds. Set the event start/end times to the same duration, or generate a profile for your chosen duration.`);
        return;
      }
      if ((simulationProfile.scenarios || []).some((scenario: any) =>
        Number(scenario.offsetSeconds) + Math.max(0, Number(scenario.durationSeconds) || 0) > scheduledSeconds)) {
        setFormError("At least one scenario news reaction ends after the event. Update the profile timeline before creating this event.");
        return;
      }
    }

    if (!isEditMode && eventMode === "SCENARIO_SIMULATION" && !simulationProfile) {
      setFormError("Select the generated simulation profile JSON before creating a scenario event.");
      return;
    }

    setSubmitLoading(true);

    try {
      const payload: any = {
        title: title.trim(),
        sponsorName: sponsorName.trim(),
        sponsorLogoUrl: sponsorLogoUrl.trim(),
        sponsorLogoDarkUrl: sponsorLogoDarkUrl.trim(),
        bannerImageUrl,
        bannerBgColor,
        bannerTextColor,
        description: description.trim(),
        joinCode: joinCode.trim().toUpperCase(),
        passcode: passcode.trim(),
        initialCapital: Number(initialCapital),
        maxParticipants: Number(maxParticipants),
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        // Persist the selected market mode on the event as well as attaching
        // the profile below. This keeps the organizer's intent visible to
        // the backend during the two-step scenario setup flow.
        eventMode: eventProgramEnabled ? "LIVE_MARKET" : eventMode,
        // Scenario events currently use the same V2 equity engine, but never
        // expose live F&O/crypto/commodity flows to participants.
        allowedAssetClasses: eventProgramEnabled || eventMode === "SCENARIO_SIMULATION" || equityUniverseMode === "CURATED" ? ["EQUITY"] : allowedAssetClasses,
        ...(eventMode === "LIVE_MARKET" && !eventProgramEnabled && (!isEditMode || eventStatus === "UPCOMING") ? {
          equityUniverse: { mode: equityUniverseMode, instruments: equityUniverseMode === "CURATED"
            ? equitySymbols.split(/[\s,;]+/).map((value) => value.trim().toUpperCase()).filter(Boolean)
              .map((symbol) => existingEquityInstruments.find((item) => item.symbol === symbol) || { symbol }) : [] },
        } : {}),
        customVerificationFields: customFields,
        rules
      };

      const url = isEditMode
        ? `${API_BASE_URL}/market-event/organizer/${editId}`
        : `${API_BASE_URL}/market-event/organizer/create`;
      const method = isEditMode ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const json = await res.json();
      if (res.status === 401 || (json && json.message && (json.message.includes("expired") || json.message.includes("login again") || json.message.includes("Invalid token")))) {
        sessionStorage.clear();
        router.push("/organizer/login");
        return;
      }
      if (!res.ok || !json.success) {
        throw new Error(json.message || `Failed to ${isEditMode ? "update" : "create"} trading event.`);
      }

      if (eventMode === "SCENARIO_SIMULATION" && simulationProfile && (!isEditMode || !simulationProfileId)) {
        const scenarioEventId = isEditMode ? editId : (json.event?._id || json.event?.id);
        if (!scenarioEventId) {
          throw new Error("The event was created, but the API did not return its id for profile attachment.");
        }
        setCreatedScenarioEventId(String(scenarioEventId));

        // Retry once for transient failures and for an idempotent retry after
        // a profile was created but the first response was interrupted.
        let profileError: any = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            await attachSimulationProfile(String(scenarioEventId));
            profileError = null;
            break;
          } catch (error) {
            profileError = error;
            if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300));
          }
        }
        if (profileError) throw profileError;
        setCreatedScenarioEventId(null);
        setSimulationProfileId("attached");
      }

      if (eventProgramEnabled && canEditProgram) {
        const programEventId = isEditMode ? editId : (json.event?._id || json.event?.id);
        if (!programEventId) throw new Error(`The event was ${isEditMode ? "updated" : "created"}, but the API did not return its id for program setup.`);
        const programPayload = {
          sessions: eventProgramSessions.map((session) => ({
            ...session,
            startsAt: new Date(session.startsAt).toISOString(),
            endsAt: new Date(session.endsAt).toISOString(),
          })),
        };
        setCreatedProgramEventId(String(programEventId));
        setProgramRetryPayload(programPayload);
        const programRes = await fetch(`${API_BASE_URL}/market-event/${programEventId}/program`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(programPayload),
        });
        const programJson = await programRes.json();
        if (!programRes.ok || !programJson.success) {
          throw new Error(programJson.message || `The event was ${isEditMode ? "updated" : "created"}, but its session program could not be saved.`);
        }
        setCreatedProgramEventId(null);
        setProgramRetryPayload(null);
      }

      if (isEditMode && editId && typeof window !== "undefined") {
        clearScheduleCap(editId, window.localStorage);
      }
      invalidateOrganizerDashboardCache();
      router.push("/organizer/dashboard");
    } catch (err: any) {
      console.error(err);
      setFormError(err.message || "Failed to save event configuration. Please check your inputs.");
    } finally {
      setSubmitLoading(false);
    }
  };

  const retryCreatedScenarioProfile = async () => {
    if (!createdScenarioEventId) return;
    setProfileRetryLoading(true);
    setFormError("");
    try {
      await attachSimulationProfile(createdScenarioEventId);
      setCreatedScenarioEventId(null);
      if (isEditMode && editId && typeof window !== "undefined") {
        clearScheduleCap(editId, window.localStorage);
      }
      invalidateOrganizerDashboardCache();
      router.push("/organizer/dashboard");
    } catch (err: any) {
      setFormError(err.message || "The simulation profile could not be attached.");
    } finally {
      setProfileRetryLoading(false);
    }
  };

  const retryCreatedProgram = async () => {
    if (!createdProgramEventId || !programRetryPayload) return;
    setProgramRetryLoading(true);
    setFormError("");
    try {
      const response = await fetch(`${API_BASE_URL}/market-event/${createdProgramEventId}/program`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(programRetryPayload),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Could not attach the event sessions.");
      setCreatedProgramEventId(null);
      setProgramRetryPayload(null);
      if (isEditMode && editId && typeof window !== "undefined") {
        clearScheduleCap(editId, window.localStorage);
      }
      invalidateOrganizerDashboardCache();
      router.push("/organizer/dashboard");
    } catch (error: any) {
      setFormError(error.message || "Could not attach the event sessions.");
    } finally {
      setProgramRetryLoading(false);
    }
  };

  if (initialLoading) {
    return (
      <div className="min-h-screen bg-heroBg dark:bg-darkmode text-midnight_text dark:text-white p-6 pt-28 flex flex-col items-center justify-center gap-4">
        <Icon icon="line-md:loading-twotone-loop" width="48" height="48" className="text-primary" />
        <p className="text-sm font-semibold text-muted dark:text-white/70">Loading event configuration for editing...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-heroBg dark:bg-darkmode text-midnight_text dark:text-white p-6 pt-28 font-sans transition-colors duration-300">
      <div className="max-w-4xl mx-auto space-y-6">
        
        {/* Header Navigation */}
        <div className="flex items-center justify-between pb-4 border-b border-grey/10 dark:border-white/10">
          <div>
            <button 
              type="button"
              onClick={() => router.push("/organizer/dashboard")}
              className="text-xs font-bold text-primary hover:underline transition uppercase flex items-center gap-1"
            >
              <Icon icon="solar:alt-arrow-left-linear" width="14" height="14" />
              <span>Back to Dashboard</span>
            </button>
            <div className="flex items-center gap-3 mt-2">
              <h1 className="text-3xl font-extrabold text-midnight_text dark:text-white">
                {isEditMode ? "Edit Paper Trading Event" : "Create Paper Trading Event"}
              </h1>
              {isEditMode && (
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                  eventStatus === "LIVE"
                    ? "bg-green-500/20 text-green-400 border-green-500/30"
                    : eventStatus === "UPCOMING"
                    ? "bg-sky-500/20 text-sky-400 border-sky-500/30"
                    : "bg-slate-700 text-slate-300 border-slate-600"
                }`}>
                  {eventStatus}
                </span>
              )}
            </div>
          </div>

        </div>

        {/* Live Event Notice */}
        {isEditMode && eventStatus === "LIVE" && (
          <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-4 text-amber-600 dark:text-amber-400 font-medium text-xs flex items-start gap-3">
            <Icon icon="solar:shield-warning-bold" width="22" height="22" className="flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-sm">Notice: This event is currently LIVE with {participantCount} enrolled participants.</p>
              <p>You may adjust branding, guidelines, asset rules, passcode, and end times. Initial virtual capital is locked if trades have already executed to preserve leaderboard score integrity.</p>
            </div>
          </div>
        )}

        {formError && (
          <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-4 text-red-500 font-medium text-sm flex items-center gap-2">
            <Icon icon="solar:danger-triangle-bold" width="20" height="20" />
            <span>{formError}</span>
          </div>
        )}

        {createdScenarioEventId && eventMode === "SCENARIO_SIMULATION" && simulationProfile && (
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4 text-amber-700 dark:text-amber-300 text-sm">
            <p className="font-semibold">The event was created, but its simulation profile is not attached yet.</p>
            <button
              type="button"
              onClick={retryCreatedScenarioProfile}
              disabled={profileRetryLoading}
              className="mt-3 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {profileRetryLoading ? "Attaching profile..." : "Retry profile attachment"}
            </button>
          </div>
        )}
        {createdProgramEventId && programRetryPayload && (
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4 text-amber-700 dark:text-amber-300 text-sm">
            <p className="font-semibold">The event was created, but its session schedule is not attached yet.</p>
            <button type="button" onClick={retryCreatedProgram} disabled={programRetryLoading} className="mt-3 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
              {programRetryLoading ? "Attaching sessions..." : "Retry session setup"}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-white dark:bg-darkHeroBg border border-grey/10 dark:border-white/10 rounded-3xl p-8 space-y-8 shadow-2xl relative overflow-hidden">

          {/* Event mode */}
          <div className="border-b border-grey/10 dark:border-white/10 pb-6">
            <h3 className="text-xs font-extrabold text-primary uppercase tracking-widest mb-2 flex items-center gap-1.5">
              <Icon icon="solar:alt-arrow-up-down-bold" width="16" height="16" />
              <span>Event Market Mode</span>
            </h3>
            <p className="text-muted dark:text-white/70 text-xs mb-4">
              Live Market uses current market quotes. Scenario Simulation replays an organizer-authored equity market profile and does not call NSE during the event.
            </p>
            <select
              value={eventMode}
              onChange={(e) => {
                const nextMode = e.target.value as "LIVE_MARKET" | "SCENARIO_SIMULATION";
                setEventMode(nextMode);
                if (nextMode === "SCENARIO_SIMULATION") setAllowedAssetClasses(["EQUITY"]);
              }}
              disabled={isEditMode || eventProgramEnabled}
              className="w-full md:w-1/2 bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-midnight_text dark:text-white focus:outline-none focus:border-primary transition disabled:opacity-60"
            >
              <option value="LIVE_MARKET">Live Market Event</option>
              <option value="SCENARIO_SIMULATION">Scenario Simulation Event</option>
            </select>
            {isEditMode && eventMode === "SCENARIO_SIMULATION" && (
              <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">
                Event mode and its profile are locked after creation. Edit branding, timings, and other permitted event settings only.
              </p>
            )}
            {eventProgramEnabled && <p className="mt-2 text-[11px] text-muted dark:text-white/60">The event-wide market mode is set to Live Market. Each session below selects its own live or simulated market.</p>}
          </div>
          {eventProgramLoadFailed && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-300">
            We could not load the saved session schedule. Refresh the page before changing this event; session details are not being treated as empty.
          </div>}
          <EventProgramEditor
            initialEnabled={isEditMode && (eventProgramEnabled || eventProgramSessions.length > 0)}
            initialSessions={isEditMode ? eventProgramSessions : undefined}
            locked={isEditMode && eventProgramEnabled && !canEditProgram}
            onChange={(sessions, enabled) => {
            setEventProgramSessions(sessions);
            setEventProgramEnabled(enabled);
            if (enabled) {
              setEventMode("LIVE_MARKET");
              setAllowedAssetClasses(["EQUITY"]);
            }
          }} />
          
          {/* Section 1: Identity */}
          <div>
            <h3 className="text-xs font-extrabold text-primary uppercase tracking-widest mb-4 flex items-center gap-1.5">
              <Icon icon="solar:flag-bold" width="16" height="16" />
              <span>1. Event Branding & Identity</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Championship Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. National Trading Championship 2026"
                  className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">University / Sponsor Name *</label>
                <input
                  type="text"
                  value={sponsorName}
                  onChange={(e) => setSponsorName(e.target.value)}
                  placeholder="e.g. Department of Management Studies"
                  className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
                  required
                />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Championship Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short details visible on the mobile join modal card..."
              rows={3}
              className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
            />
          </div>

          {/* Organizer Brand Logo */}
          <EventLogoUploader
            apiBaseUrl={API_BASE_URL}
            token={token}
            title={title}
            sponsorName={sponsorName}
            sponsorLogoUrl={sponsorLogoUrl}
            sponsorLogoDarkUrl={sponsorLogoDarkUrl}
            onChangePrimary={setSponsorLogoUrl}
            onChangeDark={setSponsorLogoDarkUrl}
          />

          {/* Banner Selector */}
          <div>
            <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Banner Background Image URL *</label>
            <input
              type="text"
              value={bannerImageUrl}
              onChange={(e) => setBannerImageUrl(e.target.value)}
              placeholder="Paste banner image URL"
              className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-midnight_text dark:text-white focus:outline-none focus:border-primary transition mb-4"
              required
            />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {PRESET_BANNERS.map((banner) => (
                <button
                  type="button"
                  key={banner.name}
                  onClick={() => setBannerImageUrl(banner.url)}
                  className={`border rounded-xl overflow-hidden h-14 relative transition ${
                    bannerImageUrl === banner.url ? "border-primary ring-2 ring-primary/20" : "border-grey/20 dark:border-white/10"
                  }`}
                >
                  <img src={banner.url} alt={banner.name} className="w-full h-full object-cover opacity-60" />
                  <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white bg-black/40">
                    {banner.name}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Timing & Capital */}
          <div>
            <h3 className="text-xs font-extrabold text-primary uppercase tracking-widest mb-4 flex items-center gap-1.5">
              <Icon icon="solar:clock-circle-bold" width="16" height="16" />
              <span>2. Timings & Capitalization</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              <div>
                <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Start Time *</label>
                <input
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-3 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">End Time *</label>
                <input
                  type="datetime-local"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-3 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Initial Cash Capital (₹) *</label>
                <input
                  type="number"
                  value={initialCapital}
                  onChange={(e) => setInitialCapital(Number(e.target.value))}
                  className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
                  required
                  min={1000}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Max Participant Limit *</label>
                <input
                  type="number"
                  value={maxParticipants}
                  onChange={(e) => setMaxParticipants(Number(e.target.value))}
                  className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
                  required
                  min={1}
                />
              </div>
            </div>
          </div>

          {/* Access Credentials */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Participant Join Code (Unique) *</label>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="e.g. CAMPUS2026"
                className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm font-mono text-primary font-bold focus:outline-none focus:border-primary transition"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Organizer Management Passcode *</label>
              <input
                type="text"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="e.g. secretPasscode"
                className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
                required
              />
            </div>
          </div>

          {/* Allowed asset classes */}
          {eventMode === "LIVE_MARKET" && !eventProgramEnabled && <div className="border-t border-grey/10 dark:border-white/10 pt-6">
            <label htmlFor="event-equity-universe" className="block text-xs font-bold text-midnight_text dark:text-white mb-2">Equity stock list</label>
            <select id="event-equity-universe" value={equityUniverseMode} disabled={isEditMode && eventStatus !== "UPCOMING"} onChange={(e) => setEquityUniverseMode(e.target.value as "ALL" | "CURATED")} className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-midnight_text dark:text-white">
              <option value="ALL">All NSE equities</option><option value="CURATED">Curated equity-only event</option>
            </select>
            {equityUniverseMode === "CURATED" && <>
              <textarea aria-label="Permitted NSE symbols" value={equitySymbols} disabled={isEditMode && eventStatus !== "UPCOMING"} onChange={(e) => setEquitySymbols(e.target.value)} rows={6} placeholder={"HDFCBANK\nTCS\nITC"} required className="w-full mt-3 bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-midnight_text dark:text-white" />
              <p className="text-xs mt-2 text-muted dark:text-white/60">Enter 1–100 unique NSE symbols, separated by lines or commas. Participants see this list with live prices. Use Add stock on the event dashboard to append stocks after trading starts.</p>
            </>}
          </div>}
          {!eventProgramEnabled && <div>
            <label className="block text-xs font-bold text-midnight_text dark:text-white mb-3">Allowed Asset Classes</label>
            {eventMode === "SCENARIO_SIMULATION" || equityUniverseMode === "CURATED" ? (
              <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-xs font-bold text-primary">
                EQUITY only — participants trade the event's curated stock list.
              </div>
            ) : <div className="flex gap-6">
              {["EQUITY", "FNO", "CRYPTO", "COMMODITY"].map((asset) => (
                <label key={asset} className="flex items-center gap-2 text-xs font-bold text-midnight_text dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowedAssetClasses.includes(asset)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setAllowedAssetClasses([...allowedAssetClasses, asset]);
                      } else {
                        setAllowedAssetClasses(allowedAssetClasses.filter((a) => a !== asset));
                      }
                    }}
                    className="w-4 h-4 accent-primary rounded cursor-pointer"
                  />
                  {asset}
                </label>
              ))}
            </div>}
          </div>}

          {eventMode === "SCENARIO_SIMULATION" && (!isEditMode || !simulationProfileId) && (
            <div className="border-t border-grey/10 dark:border-white/10 pt-6">
              <h3 className="text-xs font-extrabold text-primary uppercase tracking-widest mb-2 flex items-center gap-1.5">
                <Icon icon="solar:database-bold" width="16" height="16" />
                <span>Scenario Market Profile *</span>
              </h3>
              <p className="text-muted dark:text-white/70 text-xs mb-4">
                Upload the generated profile JSON. It should contain the curated instruments, historical timeline candles, duration, and scenario announcements. The server validates and stores it before the event can run.
              </p>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => handleSimulationProfileFile(e.target.files?.[0])}
                className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-3 text-xs text-midnight_text dark:text-white file:mr-4 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-2 file:text-xs file:font-bold file:text-white"
              />
              {simulationProfileName && (
                <div className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-600 dark:text-emerald-400">
                  Loaded <strong>{simulationProfileName}</strong> — {simulationProfile.instruments.length} instruments, {simulationProfile.scenarios?.length || 0} scenarios, {simulationProfile.durationSeconds}s duration.
                </div>
              )}
              <p className="mt-3 text-[11px] text-muted dark:text-white/50">
                Build it with the backend script: <code>buildScenarioPilotProfile.js</code>. Do not upload the raw candle or blueprint files directly.
              </p>
            </div>
          )}

          {/* Section 3: Custom fields */}
          <div className="border-t border-grey/10 dark:border-white/10 pt-6">
            <h3 className="text-xs font-extrabold text-primary uppercase tracking-widest mb-2 flex items-center gap-1.5">
              <Icon icon="solar:user-id-bold" width="16" height="16" />
              <span>3. Participant Registration Fields</span>
            </h3>
            <p className="text-muted dark:text-white/70 text-xs mb-4">Define the details participants provide when registering (e.g. department, employee ID, or team).</p>
            
            {/* Added Fields List */}
            <div className="space-y-2 mb-4">
              {customFields.map((field, idx) => (
                <div key={idx} className="flex flex-wrap justify-between items-center gap-3 bg-gray-50 dark:bg-slate-900/60 border border-grey/20 dark:border-white/10 rounded-xl p-3.5 text-sm">
                  <span className="text-midnight_text dark:text-white">
                    <strong>{field.fieldLabel}</strong> <span className="text-xs text-muted dark:text-white/50">({field.fieldKey} - {field.fieldType})</span>
                  </span>
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-midnight_text dark:text-white cursor-pointer">
                      <input type="checkbox" checked={field.isGroupable === true} onChange={() => toggleCustomFieldGroupable(idx)} className="accent-primary" />
                      Allow group-by
                    </label>
                    <button
                      type="button"
                      onClick={() => removeCustomField(idx)}
                      className="text-red-500 hover:text-red-600 text-xs font-bold transition"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add Field Inputs */}
            <div className="flex flex-col md:flex-row gap-3">
              <input
                type="text"
                placeholder="Field Key (e.g. rollNo)"
                value={newFieldKey}
                onChange={(e) => setNewFieldKey(e.target.value)}
                className="bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition flex-1"
              />
              <input
                type="text"
                placeholder="Field Label (e.g. Roll Number)"
                value={newFieldLabel}
                onChange={(e) => setNewFieldLabel(e.target.value)}
                className="bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition flex-1"
              />
              <select
                value={newFieldType}
                onChange={(e) => setNewFieldType(e.target.value)}
                className="bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition flex-1 h-[38px] cursor-pointer"
              >
                <option value="text">Text Input</option>
                <option value="number">Number Input</option>
                <option value="select">Dropdown Select</option>
              </select>
              {newFieldType === "select" && (
                <textarea
                  placeholder="Dropdown options, one per line"
                  value={newFieldOptions}
                  onChange={(e) => setNewFieldOptions(e.target.value)}
                  className="bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition flex-1 min-h-[38px]"
                />
              )}
              <label className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold text-midnight_text dark:text-white cursor-pointer">
                <input type="checkbox" checked={newFieldGroupable} onChange={(e) => setNewFieldGroupable(e.target.checked)} className="accent-primary" />
                Allow group-by
              </label>
              <button
                type="button"
                onClick={addCustomField}
                className="bg-gray-200 dark:bg-white/10 hover:bg-gray-300 dark:hover:bg-white/20 px-5 py-2.5 rounded-xl text-xs font-bold text-midnight_text dark:text-white transition"
              >
                Add Field
              </button>
            </div>
          </div>

          {/* Section 4: Rules */}
          <div className="border-t border-grey/10 dark:border-white/10 pt-6">
            <h3 className="text-xs font-extrabold text-primary uppercase tracking-widest mb-4 flex items-center gap-1.5">
              <Icon icon="solar:document-text-bold" width="16" height="16" />
              <span>4. Custom Rules & Guidelines</span>
            </h3>
            
            <div className="space-y-2 mb-4">
              {rules.map((rule, idx) => (
                <div key={idx} className="flex justify-between items-center bg-gray-50 dark:bg-slate-900/60 border border-grey/20 dark:border-white/10 rounded-xl p-3.5 text-sm">
                  <span className="text-midnight_text dark:text-white">{idx + 1}. {rule}</span>
                  <button
                    type="button"
                    onClick={() => removeRule(idx)}
                    className="text-red-500 hover:text-red-600 text-xs font-bold transition"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-3">
              <input
                type="text"
                placeholder="Enter competition rule text"
                value={newRule}
                onChange={(e) => setNewRule(e.target.value)}
                className="w-full bg-gray-50 dark:bg-slate-900 border border-grey/20 dark:border-white/10 rounded-xl px-4 py-2.5 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary transition"
              />
              <button
                type="button"
                onClick={addRule}
                className="bg-gray-200 dark:bg-white/10 hover:bg-gray-300 dark:hover:bg-white/20 px-5 py-2.5 rounded-xl text-xs font-bold text-midnight_text dark:text-white transition whitespace-nowrap"
              >
                Add Rule
              </button>
            </div>
          </div>

          {/* Submission buttons */}
          <div className="flex justify-end gap-3 pt-6 border-t border-grey/10 dark:border-white/10">
            <button
              type="button"
              onClick={() => router.push("/organizer/dashboard")}
              className="bg-gray-100 dark:bg-white/10 text-midnight_text dark:text-white hover:bg-gray-200 dark:hover:bg-white/20 px-6 py-3 rounded-xl text-sm font-semibold border border-grey/10 dark:border-white/10 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitLoading}
              className="bg-primary hover:bg-primary/90 text-white px-8 py-3 rounded-xl text-sm font-extrabold transition shadow-lg shadow-primary/25 active:scale-[0.98] disabled:opacity-50 flex items-center gap-2"
            >
              {submitLoading ? (
                <>
                  <Icon icon="line-md:loading-twotone-loop" width="16" height="16" />
                  <span>{isEditMode ? "Updating..." : "Creating..."}</span>
                </>
              ) : (
                <span>{isEditMode ? "Update Event Configuration" : "Save Event Configuration"}</span>
              )}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}

export default function CreateEventPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-heroBg dark:bg-darkmode flex flex-col items-center justify-center gap-3">
          <Icon icon="line-md:loading-twotone-loop" width="40" height="40" className="text-primary" />
          <p className="text-xs text-muted dark:text-white/60 font-semibold">Loading Event Builder...</p>
        </div>
      }
    >
      <CreateOrEditEventForm />
    </Suspense>
  );
}
