"use client";

import React, { useState } from "react";
import { Icon } from "@iconify/react";
import { resolveOrganizerAssetUrl } from "@/components/Organizer/OrganizerBrandLogo";

type Variant = "light" | "dark";

interface EventLogoUploaderProps {
  apiBaseUrl: string;
  token: string;
  title: string;
  sponsorName: string;
  sponsorLogoUrl: string;
  sponsorLogoDarkUrl: string;
  onChangePrimary: (url: string) => void;
  onChangeDark: (url: string) => void;
}

export default function EventLogoUploader({
  apiBaseUrl,
  token,
  title,
  sponsorName,
  sponsorLogoUrl,
  sponsorLogoDarkUrl,
  onChangePrimary,
  onChangeDark,
}: EventLogoUploaderProps) {
  const [uploadingVariant, setUploadingVariant] = useState<Variant | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [uploadMeta, setUploadMeta] = useState<Record<string, string>>({});

  const handleFileUpload = async (file: File | undefined, variant: Variant) => {
    if (!file) return;
    if (!token) {
      setUploadError("Organizer session expired. Please sign in again.");
      return;
    }
    setUploadError("");
    setUploadingVariant(variant);
    try {
      // 1. Normalize & auto-trim PNG/JPEG/SVG/WebP/PDF in Next.js sharp route
      const prepBody = new FormData();
      prepBody.append("file", file);
      const prepRes = await fetch("/api/organizer/prepare-logo", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: prepBody,
      });
      const prepJson = await prepRes.json();
      if (!prepRes.ok || !prepJson.success || !prepJson.dataUrl) {
        throw new Error(prepJson.message || "Could not prepare logo image.");
      }

      // 2. Upload trimmed PNG to backend GCS / Firebase Storage endpoint
      const pngBlob = await (await fetch(prepJson.dataUrl)).blob();
      const uploadBody = new FormData();
      uploadBody.append("variant", variant);
      uploadBody.append("logo", new File([pngBlob], `event-logo-${variant}.png`, { type: "image/png" }));

      const uploadRes = await fetch(`${apiBaseUrl}/market-event/organizer/upload-logo`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: uploadBody,
      });
      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok || !uploadJson.success || !uploadJson.url) {
        throw new Error(uploadJson.message || "Failed to store uploaded logo.");
      }

      if (variant === "dark") {
        onChangeDark(uploadJson.url);
      } else {
        onChangePrimary(uploadJson.url);
      }
      setUploadMeta((prev) => ({
        ...prev,
        [variant]: `${prepJson.width}×${prepJson.height}px (${uploadJson.storage === "firebase" ? "Cloud Storage" : "Local Dev"})`,
      }));
    } catch (error: any) {
      setUploadError(error?.message || "Logo upload failed.");
    } finally {
      setUploadingVariant(null);
    }
  };

  const lightSrc = resolveOrganizerAssetUrl(sponsorLogoUrl || sponsorLogoDarkUrl, apiBaseUrl);
  const darkSrc = resolveOrganizerAssetUrl(sponsorLogoDarkUrl || sponsorLogoUrl, apiBaseUrl);
  const usingPlateFallbackInDark = !sponsorLogoDarkUrl && Boolean(sponsorLogoUrl);
  const displaySponsor = sponsorName.trim() || "Organizer Partner";
  const displayTitle = title.trim() || "Paper Trading Championship";

  return (
    <div className="rounded-2xl border border-grey/15 dark:border-white/10 bg-gray-50/70 dark:bg-slate-900/50 p-5 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
        <div>
          <h4 className="text-xs font-extrabold text-midnight_text dark:text-white uppercase tracking-wider flex items-center gap-1.5">
            <Icon icon="solar:gallery-wide-bold" width="16" height="16" className="text-primary" />
            <span>Organizer Brand Logo (Banner &amp; Live Leaderboard)</span>
          </h4>
          <p className="text-[11px] text-muted dark:text-white/60 mt-1">
            Upload PNG, JPEG, WebP, SVG, or PDF. Transparent padding is auto-trimmed and stored on Cloud Storage.
          </p>
        </div>
      </div>

      {uploadError && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
          {uploadError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Primary Logo */}
        <div className="rounded-xl border border-grey/15 dark:border-white/10 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-midnight_text dark:text-white">Primary Logo (Light / Standard)</span>
            {sponsorLogoUrl && (
              <button
                type="button"
                onClick={() => onChangePrimary("")}
                className="text-[11px] text-red-500 hover:underline font-semibold"
              >
                Clear
              </button>
            )}
          </div>
          <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 hover:bg-primary/10 px-3 py-3 cursor-pointer transition text-xs font-semibold text-primary">
            <Icon icon="solar:upload-minimalistic-bold" width="16" height="16" />
            <span>{uploadingVariant === "light" ? "Processing & uploading..." : "Choose PNG / JPEG / SVG / PDF"}</span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.svg,.pdf,image/*,application/pdf"
              disabled={uploadingVariant !== null}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                handleFileUpload(file, "light");
              }}
            />
          </label>
          <input
            type="text"
            value={sponsorLogoUrl}
            onChange={(e) => onChangePrimary(e.target.value)}
            placeholder="Or paste hosted logo URL (https://...)"
            className="w-full bg-gray-50 dark:bg-slate-950 border border-grey/20 dark:border-white/10 rounded-lg px-3 py-2 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary"
          />
          {uploadMeta.light && (
            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">Saved: {uploadMeta.light}</p>
          )}
        </div>

        {/* Optional Dark Mode Variant */}
        <div className="rounded-xl border border-grey/15 dark:border-white/10 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-midnight_text dark:text-white">
              Dark-Background Variant <span className="text-muted dark:text-white/50 font-normal">(optional)</span>
            </span>
            {sponsorLogoDarkUrl && (
              <button
                type="button"
                onClick={() => onChangeDark("")}
                className="text-[11px] text-red-500 hover:underline font-semibold"
              >
                Clear
              </button>
            )}
          </div>
          <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-grey/30 dark:border-white/20 bg-gray-50 dark:bg-slate-800/60 hover:border-primary/50 px-3 py-3 cursor-pointer transition text-xs font-semibold text-midnight_text dark:text-white/80">
            <Icon icon="solar:moon-stars-bold" width="16" height="16" className="text-primary" />
            <span>{uploadingVariant === "dark" ? "Processing & uploading..." : "Upload White / Dark-Mode Logo"}</span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.svg,.pdf,image/*,application/pdf"
              disabled={uploadingVariant !== null}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                handleFileUpload(file, "dark");
              }}
            />
          </label>
          <input
            type="text"
            value={sponsorLogoDarkUrl}
            onChange={(e) => onChangeDark(e.target.value)}
            placeholder="Optional white-ink logo URL for Dark Mode"
            className="w-full bg-gray-50 dark:bg-slate-950 border border-grey/20 dark:border-white/10 rounded-lg px-3 py-2 text-xs text-midnight_text dark:text-white focus:outline-none focus:border-primary"
          />
          {uploadMeta.dark && (
            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">Saved: {uploadMeta.dark}</p>
          )}
        </div>
      </div>

      {/* Live Preview on Light & Dark App Cards */}
      {(lightSrc || darkSrc) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Light Theme Preview</span>
              <span className="text-[10px] font-extrabold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">LIVE</span>
            </div>
            <div className="flex items-center gap-3">
              {lightSrc && (
                <div className="h-9 max-w-[165px] flex items-center">
                  <img src={lightSrc} alt={displaySponsor} className="max-h-8 w-auto object-contain" />
                </div>
              )}
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                Hosted by {displaySponsor}
              </span>
            </div>
            <p className="text-sm font-extrabold text-slate-900 mt-2 truncate">{displayTitle}</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Dark Theme Preview</span>
              <span className="text-[10px] font-extrabold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full">LIVE</span>
            </div>
            <div className="flex items-center gap-3">
              {darkSrc && (
                <div
                  className={
                    usingPlateFallbackInDark
                      ? "h-9 max-w-[165px] rounded-lg bg-white/95 px-2.5 py-1 flex items-center"
                      : "h-9 max-w-[165px] flex items-center"
                  }
                >
                  <img src={darkSrc} alt={displaySponsor} className="max-h-7 w-auto object-contain" />
                </div>
              )}
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                Hosted by {displaySponsor}
              </span>
            </div>
            <p className="text-sm font-extrabold text-white mt-2 truncate">{displayTitle}</p>
          </div>
        </div>
      )}
    </div>
  );
}
