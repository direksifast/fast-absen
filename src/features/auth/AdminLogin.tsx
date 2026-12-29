import { useState } from "react";
import { Lock, LogIn, AlertCircle, ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { api } from "../../services/api";
import { ThemeToggle } from "../../components/ThemeToggle";

export function AdminLogin({ onLogin, onBack }: { onLogin: () => void; onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await api.adminLogin(email, password);
      onLogin();
    } catch (err: any) {
      setError(err.message || "Email atau password salah!");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh relative overflow-hidden bg-background flex items-center justify-center p-4 sm:p-6 transition-colors">
      <div className="pointer-events-none fixed -top-24 -right-24 w-72 h-72 rounded-full bg-teal-400/15 dark:bg-teal-500/10 blur-3xl" />
      <div className="pointer-events-none fixed -bottom-24 -left-24 w-80 h-80 rounded-full bg-sky-400/15 dark:bg-sky-500/10 blur-3xl" />
      <div className="fixed top-4 right-4 z-20" style={{ marginTop: "env(safe-area-inset-top)" }}>
        <ThemeToggle showLabel />
      </div>

      <div className="relative z-10 bg-card rounded-3xl shadow-xl shadow-slate-900/5 w-full max-w-md p-6 sm:p-8 border border-border">
        <div className="w-14 h-14 bg-teal-50 border border-teal-100 rounded-2xl flex items-center justify-center mb-5 mx-auto">
          <Lock className="w-7 h-7 text-teal-700" />
        </div>
        <h2 className="text-2xl font-extrabold text-center text-foreground tracking-tight">
          Login Admin
        </h2>
        <p className="text-center text-muted-foreground text-xs sm:text-sm mt-1.5 mb-7">
          Masuk menggunakan akun admin untuk mengelola FAST ABSEN.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-foreground mb-1.5">Email Admin</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-border bg-input-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition-all"
              placeholder="admin@perusahaan.com"
              required
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-foreground mb-1.5">Password</label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-4 pr-11 py-3 rounded-xl border border-border bg-input-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition-all"
                placeholder="••••••••"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Lihat atau sembunyikan password"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 text-rose-700 bg-rose-50 border border-rose-200 p-3 rounded-xl text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!email || !password || loading}
            className="w-full min-h-[48px] bg-primary text-primary-foreground py-3 rounded-xl font-bold text-sm hover:bg-primary/90 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm shadow-primary/20 mt-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Memeriksa…
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" /> Masuk Panel Admin
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-border text-center">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Menu Utama
          </button>
        </div>
      </div>
    </div>
  );
}
