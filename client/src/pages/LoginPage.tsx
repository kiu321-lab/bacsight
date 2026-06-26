import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, setAuthToken, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import logoImg from "@/assets/bacsight-logo.jpeg";

interface LoginPageProps {
  onLogin: (user: { id: number; username: string; displayName: string; role: string }) => void;
}

export default function LoginPage({ onLogin }: LoginPageProps) {
  const { toast } = useToast();
  const [form, setForm] = useState({ username: "", password: "" });
  const [showPw, setShowPw] = useState(false);

  const loginMutation = useMutation({
    mutationFn: async (data: { username: string; password: string }) => {
      const res = await apiRequest("POST", "/api/auth/login", data);
      return res.json();
    },
    onSuccess: (data) => {
      setAuthToken(data.token);
      queryClient.clear();
      onLogin(data.user);
    },
    onError: (err: any) => {
      const msg = err?.message?.includes("401") ? "帳號或密碼錯誤" : "登入失敗，請稍後再試";
      toast({ title: msg, variant: "destructive" });
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.username || !form.password) {
      toast({ title: "請填寫帳號及密碼", variant: "destructive" });
      return;
    }
    loginMutation.mutate(form);
  }

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-5"
      style={{ position: "relative", zIndex: 1 }}
    >
      {/* Card */}
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          background: "hsl(222 44% 10% / 0.92)",
          border: "1px solid hsl(43 45% 40% / 0.25)",
          borderRadius: 20,
          padding: "36px 28px 32px",
          boxShadow: "0 8px 48px hsl(220 60% 4% / 0.7), 0 0 80px hsl(43 50% 30% / 0.08)",
        }}
      >
        {/* Logo image — large, centered */}
        <div className="flex justify-center mb-6">
          <img
            src={logoImg}
            alt="BacSight 百覽"
            style={{
              width: "100%",
              maxWidth: 320,
              borderRadius: 10,
              objectFit: "contain",
              filter: "drop-shadow(0 0 18px hsl(43 55% 38% / 0.55))",
            }}
          />
        </div>

        {/* WELCOME BACK */}
        <div className="text-center mb-6">
          <p
            className="font-brand tracking-widest text-sm mb-1"
            style={{ color: "hsl(43 55% 60%)", letterSpacing: "0.28em" }}
          >
            WELCOME BACK
          </p>
          <p className="text-sm" style={{ color: "hsl(220 14% 52%)" }}>
            登入以存取您的預測系統
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Username */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: "hsl(222 40% 14%)",
              border: "1px solid hsl(222 28% 22%)",
              borderRadius: 10,
              padding: "0 14px",
            }}
          >
            {/* User icon */}
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" style={{ marginRight: 10, flexShrink: 0 }}>
              <circle cx="12" cy="8" r="4" stroke="hsl(43 45% 48%)" strokeWidth="1.6"/>
              <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" stroke="hsl(43 45% 48%)" strokeWidth="1.6" strokeLinecap="round"/>
            </svg>
            <input
              type="text"
              placeholder="帳號"
              value={form.username}
              onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
              autoCapitalize="none"
              autoComplete="username"
              data-testid="input-username"
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                padding: "14px 0",
                fontSize: "0.9rem",
                color: "hsl(43 20% 80%)",
              }}
            />
          </div>

          {/* Password */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: "hsl(222 40% 14%)",
              border: "1px solid hsl(222 28% 22%)",
              borderRadius: 10,
              padding: "0 14px",
            }}
          >
            {/* Lock icon */}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ marginRight: 10, flexShrink: 0 }}>
              <rect x="5" y="11" width="14" height="10" rx="2" stroke="hsl(43 45% 48%)" strokeWidth="1.6"/>
              <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="hsl(43 45% 48%)" strokeWidth="1.6" strokeLinecap="round"/>
            </svg>
            <input
              type={showPw ? "text" : "password"}
              placeholder="密碼"
              value={form.password}
              onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
              autoComplete="current-password"
              data-testid="input-password"
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                padding: "14px 0",
                fontSize: "0.9rem",
                color: "hsl(43 20% 80%)",
              }}
            />
            {/* Eye toggle */}
            <button
              type="button"
              onClick={() => setShowPw(v => !v)}
              style={{ background: "none", border: "none", cursor: "pointer", padding: 0, flexShrink: 0 }}
            >
              {showPw ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path d="M3 3l18 18M10.5 10.5A3 3 0 0 0 12 15a3 3 0 0 0 2.83-2M6.3 6.3C4.3 7.7 2.7 9.7 2 12c1.5 4.4 5.5 7.5 10 7.5 1.9 0 3.7-.5 5.2-1.5M9.9 4.6C10.6 4.2 11.3 4 12 4c4.5 0 8.5 3.1 10 7.5-.5 1.4-1.3 2.7-2.3 3.7" stroke="hsl(220 14% 44%)" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <ellipse cx="12" cy="12" rx="10" ry="6" stroke="hsl(220 14% 44%)" strokeWidth="1.5"/>
                  <circle cx="12" cy="12" r="3" stroke="hsl(220 14% 44%)" strokeWidth="1.5"/>
                </svg>
              )}
            </button>
          </div>

          {/* LOGIN button */}
          <button
            type="submit"
            disabled={loginMutation.isPending}
            data-testid="button-login"
            style={{
              width: "100%",
              padding: "15px",
              marginTop: 6,
              borderRadius: 10,
              border: "none",
              background: "linear-gradient(135deg, hsl(43 65% 52%), hsl(38 60% 40%))",
              color: "hsl(222 45% 8%)",
              fontFamily: "'Inter', sans-serif",
              fontSize: "0.85rem",
              fontWeight: 700,
              letterSpacing: "0.22em",
              cursor: loginMutation.isPending ? "not-allowed" : "pointer",
              opacity: loginMutation.isPending ? 0.65 : 1,
              transition: "opacity 0.15s ease",
            }}
          >
            {loginMutation.isPending ? "登入中..." : "LOGIN"}
          </button>
        </form>

        {/* OR divider */}
        <div style={{ display: "flex", alignItems: "center", margin: "20px 0 16px" }}>
          <div style={{ flex: 1, height: 1, background: "hsl(222 28% 20%)" }} />
          <span style={{ margin: "0 12px", fontSize: "0.7rem", color: "hsl(220 14% 40%)", letterSpacing: "0.1em" }}>OR</span>
          <div style={{ flex: 1, height: 1, background: "hsl(222 28% 20%)" }} />
        </div>

        <p className="text-center text-sm" style={{ color: "hsl(220 14% 44%)" }}>
          請聯絡管理員取得帳號
        </p>
      </div>
    </div>
  );
}
