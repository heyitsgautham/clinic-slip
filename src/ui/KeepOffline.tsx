"use client";

import { useEffect } from "react";

/** Keeps the pages on this device, so typing, editing and printing work with no connection. */
export function KeepOffline() {
  useEffect(() => {
    // In development the files change under the worker, so it stays out of the way.
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
