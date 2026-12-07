"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { getMonitoringCapabilities, trackPageView } from "@/lib/monitoring/analytics";

const CAPABILITIES = getMonitoringCapabilities();

export default function MonitoringProvider({ children }) {
  const pathname = usePathname();
  const lastPageViewPathRef = useRef(null);

  useEffect(() => {
    if (!CAPABILITIES.analytics) return;

    const pagePath = pathname || "/";
    if (lastPageViewPathRef.current === pagePath) return;

    trackPageView(pagePath);
    lastPageViewPathRef.current = pagePath;
  }, [pathname]);

  return (
    <>
      {children}
    </>
  );
}
