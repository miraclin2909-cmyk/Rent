"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getCurrentRelativeUrl, recordNavigationUrl } from "@/lib/nav-history";

export function NavigationHistoryTracker() {
  const pathname = usePathname();

  useEffect(() => {
    recordNavigationUrl(getCurrentRelativeUrl());
  }, [pathname]);

  return null;
}
