import { useState, useEffect, useRef, useCallback } from "react";
import { Sparkles, RefreshCw, X } from "lucide-react";

interface VersionData {
  version: string;
  builtAt?: string;
}

export function VersionChecker() {
  const [hasUpdate, setHasUpdate] = useState(false);
  const [countdown, setCountdown] = useState(5);
  const [isReloading, setIsReloading] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const currentVersionRef = useRef<string | null>(null);
  const isCheckingRef = useRef(false);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const forceReload = useCallback(() => {
    setIsReloading(true);
    window.location.reload();
  }, []);

  const checkVersion = useCallback(async () => {
    if (isCheckingRef.current) return;
    isCheckingRef.current = true;

    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: "no-store",
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate",
          Pragma: "no-cache",
        },
      });

      if (!res.ok) return;

      const data: VersionData = await res.json();
      const serverVersion = data.version;

      if (!currentVersionRef.current) {
        currentVersionRef.current = serverVersion;
      } else if (serverVersion !== currentVersionRef.current) {
        setHasUpdate(true);
        forceReload();
      }
    } catch {
      // ignore transient network failures
    } finally {
      isCheckingRef.current = false;
    }
  }, [forceReload]);

  useEffect(() => {
    const handlePreloadError = () => {
      forceReload();
    };
    const handleWindowError = (e: ErrorEvent) => {
      if (
        e.message &&
        (e.message.includes("Failed to fetch dynamically imported module") ||
          e.message.includes("Importing a module script failed") ||
          e.message.includes("Loading chunk"))
      ) {
        forceReload();
      }
    };

    window.addEventListener("vite:preloadError", handlePreloadError);
    window.addEventListener("error", handleWindowError);

    return () => {
      window.removeEventListener("vite:preloadError", handlePreloadError);
      window.removeEventListener("error", handleWindowError);
    };
  }, [forceReload]);

  useEffect(() => {
    checkVersion();
    const interval = setInterval(checkVersion, 30000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") checkVersion();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleVisibilityChange);
    };
  }, [checkVersion]);

  useEffect(() => {
    if (!hasUpdate || dismissed) return;
    setCountdown(5);
    countdownIntervalRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
          forceReload();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, [hasUpdate, dismissed, forceReload]);

  if (!hasUpdate || dismissed) return null;

  return (
    <div className="fixed bottom-5 right-4 left-4 md:left-auto md:max-w-sm z-[9999] bg-card text-foreground p-4 rounded-2xl shadow-2xl border border-teal-200 overflow-hidden">
      <div className="absolute top-0 left-0 right-0 h-1 bg-muted overflow-hidden">
        <div
          className="h-full bg-teal-600 transition-all duration-1000 linear"
          style={{ width: `${(countdown / 5) * 100}%` }}
        />
      </div>

      <div className="flex items-start gap-3 pt-1">
        <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4 text-teal-600" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-sm text-foreground">Pembaruan Tersedia</h4>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted transition-colors"
              title="Tunda"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Memperbarui otomatis dalam <span className="font-bold text-teal-700">{countdown}</span> detik…
          </p>

          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={forceReload}
              disabled={isReloading}
              className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground py-2 px-3 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isReloading ? "animate-spin" : ""}`} />
              {isReloading ? "Memperbarui…" : "Muat Ulang"}
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="px-3 py-2 text-xs text-muted-foreground hover:text-foreground bg-muted hover:bg-muted/80 rounded-xl font-medium transition-colors"
            >
              Nanti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
