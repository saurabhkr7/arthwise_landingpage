"use client";

import React from "react";

export function resolveOrganizerAssetUrl(url: string | undefined | null, apiBaseUrl: string): string {
  const trimmed = (url || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/files/")) {
    return `${apiBaseUrl.replace(/\/api\/?$/, "")}${trimmed}`;
  }
  return trimmed;
}

interface OrganizerBrandLogoProps {
  apiBaseUrl: string;
  sponsorLogoUrl?: string;
  sponsorLogoDarkUrl?: string;
  alt?: string;
  surfaceTone?: "auto" | "dark" | "light";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES = {
  sm: { box: "h-8 max-w-[140px]", img: "max-h-6 max-w-[126px]", plate: "px-2.5 py-1 rounded-lg" },
  md: { box: "h-10 max-w-[170px]", img: "max-h-8 max-w-[154px]", plate: "px-3 py-1.5 rounded-xl" },
  lg: { box: "h-11 max-w-[200px]", img: "max-h-9 max-w-[184px]", plate: "px-3.5 py-1.5 rounded-xl" },
};

export default function OrganizerBrandLogo({
  apiBaseUrl,
  sponsorLogoUrl,
  sponsorLogoDarkUrl,
  alt = "Organizer Logo",
  surfaceTone = "auto",
  size = "md",
  className = "",
}: OrganizerBrandLogoProps) {
  const lightSrc = resolveOrganizerAssetUrl(sponsorLogoUrl, apiBaseUrl);
  const darkSrc = resolveOrganizerAssetUrl(sponsorLogoDarkUrl, apiBaseUrl);
  const hasAny = Boolean(lightSrc || darkSrc);
  if (!hasAny) return null;

  const dims = SIZE_CLASSES[size];

  if (surfaceTone === "dark") {
    const src = darkSrc || lightSrc;
    const needsLightPlate = !darkSrc && Boolean(lightSrc);
    return (
      <div
        className={`inline-flex items-center justify-center ${dims.box} ${
          needsLightPlate ? `bg-white/95 shadow-sm border border-black/10 ${dims.plate}` : ""
        } ${className}`}
      >
        <img src={src} alt={alt} className={`${dims.img} w-auto object-contain`} />
      </div>
    );
  }

  if (surfaceTone === "light") {
    const src = lightSrc || darkSrc;
    const needsDarkPlate = !lightSrc && Boolean(darkSrc);
    return (
      <div
        className={`inline-flex items-center justify-center ${dims.box} ${
          needsDarkPlate ? `bg-slate-900 shadow-sm border border-slate-700 ${dims.plate}` : ""
        } ${className}`}
      >
        <img src={src} alt={alt} className={`${dims.img} w-auto object-contain`} />
      </div>
    );
  }

  // "auto": switches seamlessly with Tailwind light / dark mode
  const lightModeSrc = lightSrc || darkSrc;
  const lightModeNeedsDarkPlate = !lightSrc && Boolean(darkSrc);
  const darkModeSrc = darkSrc || lightSrc;
  const darkModeNeedsLightPlate = !darkSrc && Boolean(lightSrc);

  return (
    <div className={`inline-flex items-center ${className}`}>
      <div
        className={`inline-flex dark:hidden items-center justify-center ${dims.box} ${
          lightModeNeedsDarkPlate ? `bg-slate-900 shadow-sm border border-slate-700 ${dims.plate}` : ""
        }`}
      >
        <img src={lightModeSrc} alt={alt} className={`${dims.img} w-auto object-contain`} />
      </div>
      <div
        className={`hidden dark:inline-flex items-center justify-center ${dims.box} ${
          darkModeNeedsLightPlate ? `bg-white/95 shadow-sm border border-black/10 ${dims.plate}` : ""
        }`}
      >
        <img src={darkModeSrc} alt={alt} className={`${dims.img} w-auto object-contain`} />
      </div>
    </div>
  );
}
