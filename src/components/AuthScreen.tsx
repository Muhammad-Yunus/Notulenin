import React, { useState } from "react";
import { ArrowRight, Loader2, Mic, FileText, ShieldCheck } from "lucide-react";
import type { AuthUser } from "../types";
import { NotuleninMark } from "./AppIcons";

interface AuthScreenProps {
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? { username: username.trim(), displayName: displayName.trim(), password }
          : { username: username.trim(), password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token || !data?.user) {
        setError(data?.error || "Authentication failed. Please try again.");
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError("Connection error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full fluent-bg flex flex-col">
      {/* Minimal clean header */}
      <header className="w-full px-6 sm:px-10 py-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <NotuleninMark className="w-8 h-8" />
          <span className="text-[16px] font-semibold tracking-[-0.02em] text-[#242424]">
            Notulenin
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`h-9 px-4 rounded-full text-[13px] font-medium transition-all cursor-pointer ${
              mode === "login"
                ? "fluent-btn-primary"
                : "text-[#616161] hover:text-[#4F46BA] hover:bg-[#ECEBFE]/70"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`h-9 px-4 rounded-full text-[13px] font-medium transition-all cursor-pointer ${
              mode === "register"
                ? "fluent-btn-primary"
                : "text-[#616161] hover:text-[#4F46BA] hover:bg-[#ECEBFE]/70"
            }`}
          >
            Create account
          </button>
        </div>
      </header>

      {/* Main full-screen split home + auth */}
      <main className="flex-1 w-full max-w-[1140px] mx-auto px-6 sm:px-10 py-8 flex flex-col lg:flex-row items-center justify-between gap-12 lg:gap-16">
        {/* Left: calm editorial intro */}
        <div className="flex-1 max-w-[540px] space-y-6">
          <h1 className="text-[clamp(2.1rem,4vw,3.35rem)] font-bold tracking-[-0.035em] leading-[1.08] text-[#242424] [text-wrap:balance]">
            Turn every conversation into clear meeting notes.
          </h1>
          <p className="text-[16px] leading-[1.65] text-[#55536A]">
            Record meetings, phone calls, or podcasts directly in your browser. Conversations are automatically transcribed into clear, timestamped speaker notes and summarized into ready-to-share documents kept privately in your workspace.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
            <div className="soft-card rounded-[18px] p-4 space-y-2">
              <div className="w-8 h-8 rounded-[10px] bg-[#ECEBFE] flex items-center justify-center text-[#4F46BA]">
                <Mic className="w-4 h-4" />
              </div>
              <div className="text-[13.5px] font-semibold text-[#242424]">
                Smart transcription
              </div>
              <p className="text-[12px] leading-relaxed text-[#7F7C94]">
                Clear, timestamped paragraphs separated automatically on pauses.
              </p>
            </div>
            <div className="soft-card rounded-[18px] p-4 space-y-2">
              <div className="w-8 h-8 rounded-[10px] bg-[#ECEBFE] flex items-center justify-center text-[#4F46BA]">
                <FileText className="w-4 h-4" />
              </div>
              <div className="text-[13.5px] font-semibold text-[#242424]">
                7 structured formats
              </div>
              <p className="text-[12px] leading-relaxed text-[#7F7C94]">
                Minutes, to-do, email, phone call, podcast, Q&A, clean text.
              </p>
            </div>
            <div className="soft-card rounded-[18px] p-4 space-y-2">
              <div className="w-8 h-8 rounded-[10px] bg-[#ECEBFE] flex items-center justify-center text-[#4F46BA]">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="text-[13.5px] font-semibold text-[#242424]">
                Private & synced
              </div>
              <p className="text-[12px] leading-relaxed text-[#7F7C94]">
                Your notes and audio stay safely saved with synced playback.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Sign in / Register Card */}
        <section className="soft-card rounded-[26px] w-full max-w-[400px] p-7 sm:p-8 shrink-0">
          <h2 className="text-[20px] font-bold tracking-[-0.02em] text-[#242424]">
            {mode === "register" ? "Create your workspace" : "Sign in to Notulenin"}
          </h2>
          <p className="text-[13px] text-[#7F7C94] mt-1">
            {mode === "register"
              ? "Your account and recordings are saved privately for you."
              : "Enter your username and password to open your recordings."}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="auth-username"
                className="block text-[12px] font-medium text-[#55536A]"
              >
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. yunus.p"
                className="w-full h-11 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[14px] text-[#242424] placeholder:text-[#9895AD] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/30 focus:border-[#7E74EE]/50"
              />
            </div>

            {mode === "register" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-displayname"
                  className="block text-[12px] font-medium text-[#55536A]"
                >
                  Display name
                </label>
                <input
                  id="auth-displayname"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Yunus Pratama"
                  className="w-full h-11 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[14px] text-[#242424] placeholder:text-[#9895AD] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/30 focus:border-[#7E74EE]/50"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-[12px] font-medium text-[#55536A]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "At least 6 characters" : "Enter password"}
                className="w-full h-11 px-3.5 rounded-[12px] bg-[#F7F6FE] border border-[#7E74EE]/18 text-[14px] text-[#242424] placeholder:text-[#9895AD] focus:outline-none focus:ring-2 focus:ring-[#7E74EE]/30 focus:border-[#7E74EE]/50"
              />
            </div>

            {error && (
              <div className="rounded-[12px] bg-[#FDECEE] text-[#C42B3E] px-3.5 py-2.5 text-[12.5px]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-full fluent-btn-primary active:scale-[0.99] text-[14px] font-medium inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  {mode === "register" ? "Create account" : "Sign in"}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[#7E74EE]/12 text-center text-[12.5px] text-[#7F7C94]">
            {mode === "register" ? (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                  }}
                  className="font-semibold text-[#4F46BA] hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            ) : (
              <>
                New to Notulenin?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError(null);
                  }}
                  className="font-semibold text-[#4F46BA] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
