import { useEffect, useState } from "react";

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const u = () => setOn(true), d = () => setOn(false);
    addEventListener("online", u); addEventListener("offline", d);
    return () => { removeEventListener("online", u); removeEventListener("offline", d); };
  }, []);
  return on;
}

interface InstallEvent extends Event { prompt: () => Promise<void> }
export function useInstallPrompt() {
  const [ev, setEv] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEv(e as InstallEvent); };
    addEventListener("beforeinstallprompt", h);
    addEventListener("appinstalled", () => setEv(null));
    return () => removeEventListener("beforeinstallprompt", h);
  }, []);
  return { canInstall: !!ev, install: async () => { await ev?.prompt(); setEv(null); } };
}
