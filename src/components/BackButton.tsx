"use client";

import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  getCurrentRelativeUrl,
  isHomeUrl,
  popPreviousNavigationUrl,
} from "@/lib/nav-history";

interface BackButtonProps {
  fallbackHref?: string;
  label?: string;
  variant?: "light" | "dark" | "subtle";
  className?: string;
}

export function BackButton({
  fallbackHref = "/",
  label = "Back",
  variant = "light",
  className = "",
}: BackButtonProps) {
  const pathname = usePathname() || "/";
  const isAtHome = isHomeUrl(pathname);

  function handleBack(e: React.MouseEvent<HTMLAnchorElement>) {
    if (typeof window === "undefined") return;
    if (isAtHome) {
      e.preventDefault();
      return;
    }
    const currentUrl = getCurrentRelativeUrl();
    const prevUrl = popPreviousNavigationUrl(currentUrl);
    if (prevUrl && prevUrl !== currentUrl) {
      e.preventDefault();
      window.location.assign(prevUrl);
      return;
    }
    // Otherwise let the native <a href={fallbackHref}> navigate cleanly to fallbackHref
  }

  const styles =
    variant === "dark"
      ? "bg-white/10 text-white border-white/20 hover:bg-white/20 hover:border-white/35"
      : variant === "subtle"
      ? "bg-transparent text-[#2b4b3d] border-transparent hover:bg-black/[0.05] hover:text-[#0b2e22] !px-2.5"
      : "bg-white text-[#0b2e22] border-black/10 hover:border-black/30 hover:bg-black/[0.02]";

  if (isAtHome) {
    const disabledStyles =
      variant === "dark"
        ? "bg-white/5 text-white/35 border-white/10"
        : variant === "subtle"
        ? "bg-transparent text-[#6c8779] border-transparent !px-2.5"
        : "bg-[#f2f7f4] text-[#6c8779] border-black/[0.06]";
    return (
      <button
        type="button"
        disabled
        aria-disabled="true"
        aria-label={label}
        title="You are on the home page"
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[13px] font-medium whitespace-nowrap shrink-0 cursor-not-allowed opacity-70 ${disabledStyles} ${className}`}
      >
        <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <a
      href={fallbackHref}
      onClick={handleBack}
      aria-label={label}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer shrink-0 no-underline ${styles} ${className}`}
    >
      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </a>
  );
}
