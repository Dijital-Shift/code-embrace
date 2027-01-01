import { useEffect } from "react";

/** Installed app only, so browser visitors keep zoom. iPhone needs the gesture event; CSS covers the rest. */
export function InstalledAppZoomLock() {
  useEffect(() => {
    const installed = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!installed) return;
    const block = (event: Event) => event.preventDefault();
    document.documentElement.classList.add("kp-installed");
    document.addEventListener("gesturestart", block, { passive: false });
    return () => {
      document.documentElement.classList.remove("kp-installed");
      document.removeEventListener("gesturestart", block);
    };
  }, []);
  return null;
}
