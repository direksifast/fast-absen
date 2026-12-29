import { useState, useEffect } from "react";
import { Download, Smartphone } from "lucide-react";
import { isMedianApp } from "../utils";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export function InstallPwaButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(display-mode: standalone)").matches) {
      setIsInstalled(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      alert(
        "Cara install di HP:\n• iPhone (Safari): Tekan tombol Bagikan (Share) → 'Tambah ke Layar Utama'.\n• Android (Chrome): Buka menu titik tiga (⋮) → 'Install Aplikasi' / 'Tambahkan ke Layar Utama'."
      );
      return;
    }

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
      setIsInstalled(true);
    }
  };

  if (isInstalled || isMedianApp()) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={handleInstallClick}
      className="w-full bg-gradient-to-r from-teal-700 to-teal-600 text-white rounded-2xl p-4 flex items-center justify-between gap-3 shadow-md shadow-teal-900/15 hover:from-teal-800 hover:to-teal-700 active:scale-[0.99] transition-all group"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-11 h-11 bg-white/15 rounded-xl flex items-center justify-center shrink-0 backdrop-blur-sm group-hover:scale-105 transition-transform">
          <Smartphone className="w-5 h-5 text-white" />
        </div>
        <div className="text-left min-w-0">
          <p className="font-bold text-white text-sm leading-tight truncate">
            Pasang di Layar Utama
          </p>
          <p className="text-xs text-teal-100 mt-0.5 truncate">
            Akses lebih cepat seperti aplikasi native
          </p>
        </div>
      </div>
      <div className="bg-white text-teal-800 px-3 py-1.5 rounded-xl font-bold text-xs shadow-sm flex items-center gap-1 shrink-0">
        <Download className="w-3.5 h-3.5" /> Install
      </div>
    </button>
  );
}
