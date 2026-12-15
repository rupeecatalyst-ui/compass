"use client";

import { useEffect } from "react";

/** Registers the COMPASS service worker in production only. */
export function PwaServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      // A worker left by an earlier production start on this origin must not
      // serve stale development chunks. Production registration is unchanged.
      if (!navigator.serviceWorker.controller) return;
      void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
        await Promise.all(registrations.map((registration) => registration.unregister()));
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
        window.location.reload();
      });
      return;
    }

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // Non-blocking — site remains usable without PWA.
      });
  }, []);

  return null;
}
