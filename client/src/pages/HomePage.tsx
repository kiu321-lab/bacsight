import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import logoImg from "@/assets/bacsight-logo.jpeg";
import type { Shoe } from "@shared/schema";

interface HomePageProps {
  user: { id: number; username: string; displayName: string; role: string };
  onLogout: () => void;
}

export default function HomePage({ user, onLogout }: HomePageProps) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [form, setForm] = useState({ name: "", bankroll: "", stopWin: "", stopLoss: "" });

  const { data: shoes = [], isLoading } = useQuery<Shoe[]>({ queryKey: ["/api/shoes"] });
  const { data: session } = useQuery<{ shoe: Shoe | null; hands: any[] }>({ queryKey: ["/api/session/active"] });

  const createMutation = useMutation({
    mutationFn: (d: any) => apiRequest("POST", "/api/shoes", d),
    onSuccess: async (res) => {
      const shoe = await res.json();
      queryClient.invalidateQueries({ queryKey: ["/api/shoes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/session/active"] });
      navigate(`/shoe/${shoe.id}`);
    },
    onError: () => toast({ title: "錯誤", description: "開局失敗", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (shoeId: number) => apiRequest("DELETE", `/api/shoes/${shoeId}`).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shoes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/session/active"] });
    },
    onError: () => toast({ title: "刪除失敗", variant: "destructive" }),
  });

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const bankroll = parseFloat(form.bankroll);
    const stopWin  = parseFloat(form.stopWin);
    const stopLoss = parseFloat(form.stopLoss);
    if (!form.bankroll || isNaN(bankroll) || isNaN(stopWin) || isNaN(stopLoss)) {
      toast({ title: "請填寫所有欄位", variant: "destructive" });
      return;
    }
    createMutation.mutate({ name: form.name || `靴 #${shoes.length + 1}`, bankroll, stopWin, stopLoss });
  }

  const statusInfo = (s: Shoe) => {
    if (s.status === "active")       return { label: "進行中",  color: "hsl(142 55% 50%)" };
    if (s.status === "stopped_win")  return { label: "止賺達標", color: "hsl(43 62% 58%)" };
    if (s.status === "stopped_loss") return { label: "止蝕出局", color: "hsl(355 75% 52%)" };
    return                                  { label: "已結束",  color: "hsl(220 14% 46%)" };
  };

  const inputStyle = {
    width: "100%",
    background: "hsl(222 38% 13%)",
    border: "1px solid hsl(222 28% 22%)",
    borderRadius: 8,
    padding: "10px 12px",
    fontSize: "0.875rem",
    color: "hsl(43 25% 85%)",
    outline: "none",
  };

  return (
    <div className="min-h-screen max-w-lg mx-auto px-4 pb-10" style={{ position: "relative", zIndex: 1 }}>

      {/* ── Header ── */}
      <div className="pt-6 mb-6">
        {/* User row */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-xs" style={{ color: "hsl(220 14% 40%)" }}>
            <span style={{ color: "hsl(43 55% 52%)" }}>{user.displayName}</span>
          </p>
          <button onClick={onLogout}
            className="text-xs px-2.5 py-1 rounded border transition-colors"
            style={{ color: "hsl(220 14% 44%)", borderColor: "hsl(222 28% 22%)" }}
            data-testid="button-logout">
            登出
          </button>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center mb-3">
            <img src={logoImg} alt="BacSight 百覽"
              style={{ height: 56, objectFit: "contain", filter: "drop-shadow(0 0 10px hsl(43 60% 38% / 0.6))" }} />
          </div>
          <p className="text-xs tracking-widest uppercase" style={{ color: "hsl(220 14% 40%)", letterSpacing: "0.18em" }}>
            ScoreSight 系列 · 百家樂智能預測
          </p>
          <div className="gold-divider mt-4" />
        </div>
      </div>

      {/* ── Active session resume ── */}
      {session?.shoe && session.shoe.status === "active" && (
        <div className="ds-card p-4 mb-4" style={{ borderColor: "hsl(43 55% 48% / 0.4)" }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs mb-0.5" style={{ color: "hsl(220 14% 46%)" }}>進行中的靴局</p>
              <p className="font-semibold" style={{ color: "hsl(43 62% 60%)" }}>{session.shoe.name}</p>
              <p className="text-xs mt-0.5" style={{ color: "hsl(220 14% 46%)" }}>{session.hands.length} 手已記錄</p>
            </div>
            <button
              onClick={() => navigate(`/shoe/${session.shoe!.id}`)}
              className="px-4 py-2.5 rounded-xl text-sm font-bold transition-all hover:opacity-90"
              style={{ background: "linear-gradient(135deg, hsl(43 62% 52%), hsl(43 50% 38%))", color: "hsl(222 45% 8%)" }}>
              繼續入局
            </button>
          </div>
        </div>
      )}

      {/* ── New shoe form ── */}
      <div className="ds-card p-4 mb-6">
        <div className="ds-section-title mb-4">
          <span className="diamond">◆</span>開新靴局<span className="diamond">◆</span>
        </div>
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="text-xs block mb-1.5" style={{ color: "hsl(220 14% 46%)" }}>靴局名稱（選填）</label>
            <input placeholder="例：靴 #1 / 澳門場" value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              style={inputStyle} data-testid="input-shoe-name" />
          </div>
          <div>
            <label className="text-xs block mb-1.5" style={{ color: "hsl(220 14% 46%)" }}>本金 ($)</label>
            <input type="number" placeholder="例：10000" value={form.bankroll}
              onChange={e => setForm(f => ({ ...f, bankroll: e.target.value }))}
              style={inputStyle} data-testid="input-bankroll" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs block mb-1.5" style={{ color: "hsl(142 55% 48%)" }}>止賺目標 ($)</label>
              <input type="number" placeholder="例：2000" value={form.stopWin}
                onChange={e => setForm(f => ({ ...f, stopWin: e.target.value }))}
                style={{ ...inputStyle, borderColor: "hsl(142 50% 25% / 0.6)" }}
                data-testid="input-stop-win" required />
            </div>
            <div>
              <label className="text-xs block mb-1.5" style={{ color: "hsl(355 75% 52%)" }}>止蝕上限 ($)</label>
              <input type="number" placeholder="例：3000" value={form.stopLoss}
                onChange={e => setForm(f => ({ ...f, stopLoss: e.target.value }))}
                style={{ ...inputStyle, borderColor: "hsl(355 60% 25% / 0.6)" }}
                data-testid="input-stop-loss" required />
            </div>
          </div>
          <button type="submit" disabled={createMutation.isPending}
            className="w-full py-3 rounded-xl text-sm font-bold transition-all hover:opacity-90 disabled:opacity-60"
            style={{ background: "linear-gradient(135deg, hsl(43 62% 52%), hsl(43 50% 38%))", color: "hsl(222 45% 8%)" }}
            data-testid="button-create-shoe">
            {createMutation.isPending ? "開局中..." : "開始入局"}
          </button>
        </form>
      </div>

      {/* ── Shoe history ── */}
      {shoes.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="ds-section-title flex-1">
              <span className="diamond">◆</span>靴局記錄
            </div>
            <button onClick={() => navigate("/history")}
              className="text-xs ml-3 shrink-0" style={{ color: "hsl(220 14% 44%)" }}>
              查看全部
            </button>
          </div>
          <div className="space-y-2">
            {shoes.slice(0, 5).map(shoe => {
              const s = statusInfo(shoe);
              const pnl = shoe.currentBalance - shoe.bankroll;
              return (
                <div key={shoe.id} className="ds-card p-3 flex items-center justify-between cursor-pointer transition-all hover:border-opacity-60"
                  style={{ borderColor: "hsl(43 55% 40% / 0.2)" }}
                  onClick={() => navigate(`/shoe/${shoe.id}`)}
                  data-testid={`card-shoe-${shoe.id}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: "hsl(43 25% 82%)" }}>{shoe.name}</p>
                    <p className="text-xs mt-0.5" style={{ color: "hsl(220 14% 44%)" }}>本金 ${shoe.bankroll.toLocaleString()}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-3">
                    <div className="text-right">
                      <p className="text-sm font-bold" style={{ color: pnl >= 0 ? "hsl(142 55% 50%)" : "hsl(355 75% 52%)" }}>
                        {pnl >= 0 ? "+" : ""}{pnl.toLocaleString()}
                      </p>
                      <p className="text-xs" style={{ color: s.color }}>{s.label}</p>
                    </div>
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        if (confirm(`確認刪除「${shoe.name}」？`)) deleteMutation.mutate(shoe.id);
                      }}
                      className="text-xs px-2 py-1 rounded border transition-colors"
                      style={{ color: "hsl(220 14% 44%)", borderColor: "hsl(222 28% 22%)" }}
                      data-testid={`button-delete-${shoe.id}`}>
                      刪除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {isLoading && (
        <p className="text-center text-xs py-4 animate-pulse" style={{ color: "hsl(220 14% 40%)" }}>載入中...</p>
      )}
    </div>
  );
}
