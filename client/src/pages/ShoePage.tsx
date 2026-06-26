import { useState, useEffect, useRef } from "react";
import { useParams, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import logoImg from "@/assets/bacsight-logo.jpeg";
import type { Shoe, Hand } from "@shared/schema";

type ResultType = "banker" | "player" | "tie";
type PredictionData = {
  prediction: {
    recommendation: "banker" | "player" | "tie" | "observe";
    contrarianRecommendation: "banker" | "player" | "tie" | "observe";
    bankerPct: number; playerPct: number; tiePct: number;
    confidence: number; reasoning: string[];
    signals?: Record<string, number>;
  };
  suggestedBet: number;
  recommendedMode: "normal" | "contrarian";
  contrarianReason?: string | null;
  inShoeStats?: { betted: number; normalAcc: number; contrarianAcc: number; recentNormalAcc?: number; recentContrarianAcc?: number; recentN?: number; advisoryConfidence?: number } | null;
};

const REC_LABEL: Record<string, { zh: string; en: string; color: string; glow: string; bg: string; border: string; gradient: string }> = {
  banker:  { zh: "莊", en: "BANKER",  color: "hsl(355 75% 62%)", glow: "hsl(355 75% 48% / 0.55)", bg: "hsl(355 60% 10%)", border: "hsl(355 75% 42% / 0.6)", gradient: "linear-gradient(135deg, hsl(355 65% 14%), hsl(355 55% 10%))" },
  player:  { zh: "閒", en: "PLAYER",  color: "hsl(213 80% 65%)", glow: "hsl(213 75% 48% / 0.55)", bg: "hsl(213 60% 10%)", border: "hsl(213 75% 42% / 0.6)", gradient: "linear-gradient(135deg, hsl(213 65% 14%), hsl(213 55% 10%))" },
  tie:     { zh: "和", en: "TIE",     color: "hsl(142 55% 52%)", glow: "hsl(142 55% 35% / 0.5)",  bg: "hsl(142 50% 8%)",  border: "hsl(142 55% 32% / 0.6)", gradient: "linear-gradient(135deg, hsl(142 50% 12%), hsl(142 45% 8%))" },
  observe: { zh: "—",  en: "OBSERVE", color: "hsl(43 62% 62%)",  glow: "hsl(43 55% 38% / 0.45)",  bg: "hsl(222 42% 10%)", border: "hsl(43 55% 35% / 0.4)", gradient: "linear-gradient(135deg, hsl(222 42% 13%), hsl(222 38% 9%))" },
};

const SIGNAL_META: Record<string, { label: string; labelCn: string; icon: string }> = {
  streak:      { label: "Streak Signal",    labelCn: "連莊連閒",  icon: "trend" },
  markov:      { label: "Markov Chain",     labelCn: "馬可夫",    icon: "bead" },
  frequency:   { label: "Frequency",        labelCn: "頻率修正",  icon: "streak" },
  chop:        { label: "Chop Pattern",     labelCn: "切牌偵測",  icon: "cycle" },
  dragonTail:  { label: "Dragon Tail",      labelCn: "龍尾反轉",  icon: "dragon" },
  momentum:    { label: "Momentum",         labelCn: "短線動能",  icon: "momentum" },
  markov3:     { label: "3rd Order Markov", labelCn: "3階模式",   icon: "markov3" },
  shoeProfile: { label: "Shoe Profile",     labelCn: "靴型分析",  icon: "shoe" },
};

/* Signal icon SVG */
function SignalIcon({ type }: { type: string }) {
  const s = { stroke: "hsl(43 62% 60%)", strokeWidth: "1.5", fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (type) {
    case "trend":    return <svg width="14" height="14" viewBox="0 0 16 16"><polyline points="2,12 6,7 10,9 14,4" {...s}/></svg>;
    case "bead":     return <svg width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" {...s}/><circle cx="8" cy="8" r="2" stroke="hsl(43 55% 52%)" strokeWidth="1" fill="none"/></svg>;
    case "streak":   return <svg width="14" height="14" viewBox="0 0 16 16"><path d="M3 13 Q8 3 13 13" {...s}/></svg>;
    case "cycle":    return <svg width="14" height="14" viewBox="0 0 16 16"><path d="M13 8A5 5 0 1 1 8 3" {...s}/><polyline points="8,1 8,4 11,4" {...s}/></svg>;
    case "dragon":   return <svg width="14" height="14" viewBox="0 0 16 16"><polyline points="2,8 5,4 8,8 11,4 14,8" {...s}/><line x1="14" y1="8" x2="14" y2="13" {...s}/></svg>;
    case "momentum": return <svg width="14" height="14" viewBox="0 0 16 16"><line x1="2" y1="13" x2="14" y2="3" {...s}/><polyline points="10,3 14,3 14,7" {...s}/></svg>;
    case "markov3":  return <svg width="14" height="14" viewBox="0 0 16 16"><circle cx="4" cy="8" r="2" {...s}/><circle cx="12" cy="8" r="2" {...s}/><circle cx="8" cy="4" r="2" {...s}/><line x1="6" y1="8" x2="10" y2="8" {...s}/><line x1="4" y1="6" x2="8" y2="6" {...s}/><line x1="12" y1="6" x2="8" y2="6" {...s}/></svg>;
    case "shoe":     return <svg width="14" height="14" viewBox="0 0 16 16"><rect x="2" y="5" width="12" height="8" rx="2" {...s}/><line x1="2" y1="9" x2="14" y2="9" {...s}/><line x1="6" y1="5" x2="6" y2="13" {...s}/><line x1="10" y1="5" x2="10" y2="13" {...s}/></svg>;
    default:         return <svg width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" {...s}/></svg>;
  }
}

/* Premium Confidence Arc */
function ConfidenceArc({ pct, color, glow }: { pct: number; color: string; glow: string }) {
  const size = 96;
  const r = 34;
  const cx = size / 2, cy = size / 2 + 4;
  const circ = 2 * Math.PI * r;
  const arcLen = circ * 0.75;
  const filled = (pct / 100) * arcLen;
  const rot = 135;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <filter id="arc-glow">
            <feGaussianBlur stdDeviation="2.5" result="coloredBlur"/>
            <feMerge><feMergeNode in="coloredBlur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        {/* Outer decorative ring */}
        <circle cx={cx} cy={cy} r={r + 9} fill="none"
          stroke="hsl(43 40% 35% / 0.12)" strokeWidth="1"
          strokeDasharray="2 3"
        />
        {/* Track */}
        <circle cx={cx} cy={cy} r={r} fill="none"
          stroke="hsl(222 38% 16%)" strokeWidth="7"
          strokeDasharray={`${arcLen} ${circ - arcLen}`}
          strokeLinecap="round"
          transform={`rotate(${rot} ${cx} ${cy})`}
        />
        {/* Glow fill */}
        <circle cx={cx} cy={cy} r={r} fill="none"
          stroke={color} strokeWidth="7"
          strokeDasharray={`${filled} ${circ - filled}`}
          strokeLinecap="round"
          transform={`rotate(${rot} ${cx} ${cy})`}
          filter="url(#arc-glow)"
          style={{ filter: `drop-shadow(0 0 6px ${glow})`, transition: "stroke-dasharray 0.8s cubic-bezier(0.34,1.56,0.64,1)" }}
        />
        {/* Center content */}
        <text x={cx} y={cy - 8} textAnchor="middle"
          fontSize="5.5" fontFamily="'Inter', sans-serif" letterSpacing="1.5"
          fill="hsl(220 14% 40%)">CONFIDENCE</text>
        <text x={cx} y={cy + 11} textAnchor="middle"
          fontSize="22" fontFamily="'Cormorant Garamond', serif" fontWeight="700"
          fill={color}>{pct}%</text>
      </svg>
    </div>
  );
}

/* Premium Signal Bar */
function SignalBar({ value }: { value: number }) {
  const total = 7;
  const filled = Math.round((value as number) * total);
  return (
    <div style={{ display: "flex", gap: 2.5, alignItems: "center" }}>
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} style={{
          width: 16, height: 10, borderRadius: 2,
          background: i < filled
            ? `linear-gradient(90deg, hsl(43 55% 42%), hsl(43 65% 58%))`
            : "hsl(222 35% 16%)",
          boxShadow: i < filled ? "0 0 5px hsl(43 58% 44% / 0.6)" : undefined,
          transition: "background 0.3s ease",
        }} />
      ))}
    </div>
  );
}

/* Mini sparkline chart */
function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const w = 120, h = 36;
  const min = Math.min(...values), max = Math.max(...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 6) - 3;
    return `${x},${y}`;
  }).join(" ");
  const id = `sg-${color.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25"/>
          <stop offset="100%" stopColor={color} stopOpacity="0"/>
        </linearGradient>
      </defs>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
        style={{ filter: `drop-shadow(0 0 3px ${color}88)` }}/>
    </svg>
  );
}

/* Bottom nav */
type NavTab = "predict" | "analysis" | "history";
function BottomNav({ active, onTab, onHome, onHistory }: {
  active: NavTab; onTab: (t: NavTab) => void; onHome: () => void; onHistory: () => void;
}) {
  const tabs = [
    { id: "home",     label: "HOME",     icon: "home" },
    { id: "analysis", label: "ANALYSIS", icon: "bar" },
    { id: "predict",  label: "PREDICT",  icon: "eye" },
    { id: "history",  label: "HISTORY",  icon: "clock" },
    { id: "settings", label: "SETTINGS", icon: "gear" },
  ] as const;

  function iconSvg(id: string, isActive: boolean) {
    const col = isActive ? "hsl(43 70% 62%)" : "hsl(220 14% 38%)";
    const s = { stroke: col, strokeWidth: "1.6", fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
    switch (id) {
      case "home": return <svg width="20" height="20" viewBox="0 0 24 24"><path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5z" {...s}/><path d="M9 21V12h6v9" {...s}/></svg>;
      case "bar":  return <svg width="20" height="20" viewBox="0 0 24 24"><rect x="3" y="14" width="4" height="7" rx="1" {...s}/><rect x="10" y="9" width="4" height="12" rx="1" {...s}/><rect x="17" y="4" width="4" height="17" rx="1" {...s}/></svg>;
      case "eye":  return <svg width="20" height="20" viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.5" {...s}/><circle cx="12" cy="12" r="2.5" {...s}/></svg>;
      case "clock":return <svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" {...s}/><polyline points="12,7 12,12 15,15" {...s}/></svg>;
      case "gear": return <svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" {...s}/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" {...s}/></svg>;
      default:     return null;
    }
  }

  return (
    <div style={{
      position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 50,
      background: "linear-gradient(180deg, hsl(221 46% 7% / 0.92) 0%, hsl(221 46% 6%) 100%)",
      backdropFilter: "blur(20px)",
      WebkitBackdropFilter: "blur(20px)",
      borderTop: "1px solid hsl(43 45% 35% / 0.25)",
      display: "flex", alignItems: "stretch",
      paddingBottom: "env(safe-area-inset-bottom, 0px)",
    }}>
      {/* Top gold line only on active */}
      {tabs.map(t => {
        const isActive = t.id === "predict" ? active === "predict"
          : t.id === "analysis" ? active === "analysis"
          : t.id === "history" ? active === "history"
          : t.id === "settings" ? (active as string) === "settings"
          : false;
        return (
          <button key={t.id}
            onClick={() => {
              if (t.id === "home") onHome();
              else if (t.id === "history") onHistory();
              else onTab(t.id as NavTab);
            }}
            style={{
              flex: 1, display: "flex", flexDirection: "column", alignItems: "center",
              justifyContent: "center", gap: 3, padding: "10px 4px 8px",
              background: isActive ? "hsl(43 55% 50% / 0.05)" : "none",
              border: "none", cursor: "pointer", position: "relative",
              transition: "background 0.2s",
            }}>
            {/* Active top indicator */}
            {isActive && (
              <div style={{
                position: "absolute", top: 0, left: "20%", right: "20%", height: 2,
                background: "linear-gradient(90deg, transparent, hsl(43 70% 58%), transparent)",
                borderRadius: "0 0 2px 2px",
                boxShadow: "0 0 8px hsl(43 62% 52% / 0.8)",
              }} />
            )}
            {iconSvg(t.id, isActive)}
            <span style={{
              fontSize: "0.52rem", letterSpacing: "0.1em",
              color: isActive ? "hsl(43 70% 62%)" : "hsl(220 14% 38%)",
              fontFamily: "'Inter', sans-serif", fontWeight: 600,
              transition: "color 0.2s",
            }}>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* Premium Glass Card wrapper */
function GlassCard({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      background: "linear-gradient(135deg, hsl(222 45% 10% / 0.95) 0%, hsl(222 40% 8% / 0.9) 100%)",
      backdropFilter: "blur(12px)",
      WebkitBackdropFilter: "blur(12px)",
      border: "1px solid hsl(43 50% 40% / 0.18)",
      borderRadius: 14,
      marginBottom: 10,
      boxShadow: "0 4px 24px hsl(0 0% 0% / 0.35), inset 0 1px 0 hsl(43 50% 60% / 0.06)",
      ...style,
    }}>
      {children}
    </div>
  );
}

/* Section title */
function SectionTitle({ text }: { text: string }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 8,
      fontSize: "0.58rem", fontWeight: 700, letterSpacing: "0.22em",
      color: "hsl(43 62% 58%)", textTransform: "uppercase",
      marginBottom: 14,
    }}>
      <div style={{ flex: 1, height: 1, background: "linear-gradient(90deg, transparent, hsl(43 55% 42% / 0.5))" }} />
      <span style={{ color: "hsl(43 65% 55%)", fontSize: "0.48rem", textShadow: "0 0 6px hsl(43 62% 50% / 0.6)" }}>◆</span>
      {text}
      <span style={{ color: "hsl(43 65% 55%)", fontSize: "0.48rem", textShadow: "0 0 6px hsl(43 62% 50% / 0.6)" }}>◆</span>
      <div style={{ flex: 1, height: 1, background: "linear-gradient(90deg, hsl(43 55% 42% / 0.5), transparent)" }} />
    </div>
  );
}

export default function ShoePage() {
  const { id } = useParams<{ id: string }>();
  const shoeId = parseInt(id!);
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [selectedBet, setSelectedBet] = useState<ResultType | null>(null);
  const [customBet, setCustomBet] = useState("");
  const [contrarianMode, setContrarianMode] = useState(false);
  const [modeAutoApplied, setModeAutoApplied] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("predict");

  const { data, isLoading } = useQuery<{ shoe: Shoe; hands: Hand[] }>({
    queryKey: ["/api/shoes", shoeId],
    queryFn: () => apiRequest("GET", `/api/shoes/${shoeId}`).then(r => r.json()),
    refetchInterval: false,
  });
  const { data: pd } = useQuery<PredictionData>({
    queryKey: ["/api/shoes", shoeId, "predict"],
    queryFn: () => apiRequest("GET", `/api/shoes/${shoeId}/predict`).then(r => r.json()),
    enabled: !!shoeId, refetchInterval: false,
  });
  const { data: stats } = useQuery<any>({
    queryKey: ["/api/shoes", shoeId, "stats"],
    queryFn: () => apiRequest("GET", `/api/shoes/${shoeId}/stats`).then(r => r.json()),
    enabled: !!shoeId,
  });

  useEffect(() => {
    if (pd?.recommendedMode && !modeAutoApplied) {
      setContrarianMode(pd.recommendedMode === "contrarian");
      setModeAutoApplied(true);
    }
  }, [pd?.recommendedMode, modeAutoApplied]);

  useEffect(() => {
    if (pd?.suggestedBet) setCustomBet(pd.suggestedBet.toString());
  }, [pd?.suggestedBet]);

  const submitMutation = useMutation({
    mutationFn: (result: ResultType) =>
      apiRequest("POST", `/api/shoes/${shoeId}/hands`, {
        result, betOn: selectedBet,
        betAmount: selectedBet ? (parseFloat(customBet) || pd?.suggestedBet || 0) : 0,
      }).then(r => r.json()),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/shoes", shoeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/shoes", shoeId, "predict"] });
      queryClient.invalidateQueries({ queryKey: ["/api/shoes", shoeId, "stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/shoes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/session/active"] });
      setSelectedBet(null);
      const shoe = data.shoe as Shoe;
      if (shoe.status === "stopped_win") toast({ title: "止賺達標！" });
      else if (shoe.status === "stopped_loss") toast({ title: "⚠ 止蝕出局", variant: "destructive" });
    },
    onError: () => toast({ title: "提交失敗", variant: "destructive" }),
  });

  const undoMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/shoes/${shoeId}/hands/last`).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shoes", shoeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/shoes", shoeId, "predict"] });
      queryClient.invalidateQueries({ queryKey: ["/api/shoes", shoeId, "stats"] });
    },
    onError: () => toast({ title: "無法撤銷", variant: "destructive" }),
  });

  const closeMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/shoes/${shoeId}/close`).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shoes"] });
      navigate(`/review/${shoeId}`);
    },
  });

  if (isLoading) return (
    <div className="flex items-center justify-center min-h-screen">
      <div style={{ textAlign: "center" }}>
        <div style={{
          width: 48, height: 48, borderRadius: "50%", margin: "0 auto 16px",
          border: "2px solid hsl(43 55% 40% / 0.2)",
          borderTop: "2px solid hsl(43 62% 58%)",
          animation: "spin 1s linear infinite",
        }} />
        <p style={{ fontSize: "0.75rem", color: "hsl(43 62% 52%)", letterSpacing: "0.15em" }}>載入中...</p>
      </div>
    </div>
  );
  if (!data) return null;

  const { shoe, hands } = data;
  const pred = pd?.prediction;
  const isActive = shoe.status === "active";
  const profit = shoe.currentBalance - shoe.bankroll;

  const activeKey = pred ? (contrarianMode ? pred.contrarianRecommendation : pred.recommendation) : "observe";
  const activeInfo = REC_LABEL[activeKey] ?? REC_LABEL.observe;

  // Bead road
  const ROWS = 6;
  type BEntry = { col: number; row: number; hand: Hand };
  const beadMap: BEntry[] = [];
  let br = 0, bc = 0;
  for (const h of hands) {
    beadMap.push({ col: bc, row: br, hand: h });
    br++;
    if (br >= ROWS) { br = 0; bc++; }
  }
  const totalCols = Math.max(16, bc + 2);

  const signals = pred?.signals ? Object.entries(pred.signals) : [];

  // Sparkline data
  const balanceHistory = hands.map((_, i) => {
    const slice = hands.slice(0, i + 1);
    return slice.reduce((sum, h) => sum + (h.betResult ?? 0), shoe.bankroll);
  });
  const accHistory = hands.map((_, i) => {
    const slice = hands.slice(0, i + 1).filter(h => h.predictedResult && h.predictedResult !== "observe");
    if (!slice.length) return 0;
    return Math.round((slice.filter(h => h.predictedResult === h.result).length / slice.length) * 100);
  });

  return (
    <>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeSlideDown { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pulseGold { 0%,100% { box-shadow: 0 0 0 0 hsl(43 62% 50% / 0.3); } 50% { box-shadow: 0 0 0 8px hsl(43 62% 50% / 0); } }
        @keyframes shimmer { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
        .result-btn:active { transform: scale(0.94); }
        .result-btn:hover { opacity: 0.92; }
      `}</style>
      <div style={{ minHeight: "100vh", paddingBottom: 88, position: "relative", zIndex: 1 }}>

        {/* ── HEADER ── */}
        <div style={{
          textAlign: "center", paddingTop: 18, paddingBottom: 0, position: "relative",
          background: "linear-gradient(180deg, hsl(220 50% 8% / 0.8) 0%, transparent 100%)",
        }}>
          {/* Back button */}
          <div style={{ position: "absolute", top: 16, left: 12, display: "flex", gap: 6, zIndex: 10 }}>
            <button onClick={() => navigate("/")} style={{
              background: "hsl(222 40% 12% / 0.8)", backdropFilter: "blur(8px)",
              border: "1px solid hsl(43 45% 35% / 0.25)", borderRadius: 8,
              cursor: "pointer", color: "hsl(220 14% 55%)", fontSize: "0.72rem", padding: "5px 10px",
            }}>
              ←
            </button>
          </div>
          {/* Action buttons */}
          <div style={{ position: "absolute", top: 16, right: 12, display: "flex", gap: 6, zIndex: 10 }}>
            <button onClick={() => undoMutation.mutate()} disabled={hands.length === 0 || undoMutation.isPending}
              style={{
                fontSize: "0.68rem", padding: "4px 10px", borderRadius: 8,
                border: "1px solid hsl(222 28% 22%)",
                background: "hsl(222 40% 12% / 0.8)", backdropFilter: "blur(8px)",
                color: "hsl(220 14% 46%)", cursor: "pointer",
                opacity: hands.length === 0 ? 0.3 : 1,
              }}>
              撤銷
            </button>
            {isActive && (
              <button onClick={() => closeMutation.mutate()}
                style={{
                  fontSize: "0.68rem", padding: "4px 10px", borderRadius: 8,
                  border: "1px solid hsl(355 55% 35% / 0.5)",
                  background: "hsl(355 55% 11% / 0.8)", backdropFilter: "blur(8px)",
                  color: "hsl(355 75% 58%)", cursor: "pointer",
                }}>
                結束
              </button>
            )}
          </div>

          {/* Logo + title */}
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "center",
            gap: 14, paddingTop: 8,
          }}>
            <div style={{ position: "relative" }}>
              <div style={{
                position: "absolute", inset: -4, borderRadius: "50%",
                background: "radial-gradient(circle, hsl(43 55% 40% / 0.3), transparent 70%)",
                animation: "pulseGold 3s ease-in-out infinite",
              }} />
              <img src={logoImg} alt="BacSight" style={{
                height: 66, width: 66, objectFit: "contain", borderRadius: "50%",
                filter: "drop-shadow(0 0 12px hsl(43 55% 40% / 0.75))",
                position: "relative",
              }} />
            </div>
            <div style={{ textAlign: "left" }}>
              <div style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: "1.65rem", fontWeight: 600,
                letterSpacing: "0.28em", textTransform: "uppercase",
                background: "linear-gradient(135deg, hsl(43 62% 78%), hsl(43 55% 55%), hsl(43 62% 72%))",
                backgroundSize: "200% auto",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
                animation: "shimmer 4s linear infinite",
                lineHeight: 1.1,
              }}>BACSIGHT</div>
              <div style={{
                fontFamily: "'Noto Serif TC', serif",
                fontSize: "0.68rem", letterSpacing: "0.3em",
                color: "hsl(43 50% 50%)", marginTop: 3,
              }}>— 百覽 —</div>
            </div>
          </div>

          {/* Divider */}
          <div style={{ position: "relative", margin: "12px 16px 0", height: 14, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ flex: 1, height: 1, background: "linear-gradient(90deg, transparent, hsl(43 55% 42% / 0.55))" }} />
            <span style={{ color: "hsl(43 65% 55%)", fontSize: "0.48rem", margin: "0 10px", textShadow: "0 0 6px hsl(43 62% 50% / 0.7)" }}>◆</span>
            <div style={{ flex: 1, height: 1, background: "linear-gradient(90deg, hsl(43 55% 42% / 0.55), transparent)" }} />
          </div>

          {/* Shoe subtitle */}
          <p style={{
            fontSize: "0.62rem", color: "hsl(220 14% 34%)", margin: "4px 0 10px",
            letterSpacing: "0.12em", fontFamily: "'Inter', sans-serif",
          }}>
            {shoe.name} · 第 {hands.length + 1} 手
          </p>
        </div>

        {/* ── MAIN CONTENT ── */}
        <div style={{ maxWidth: 520, margin: "0 auto", padding: "0 12px" }}>

          {/* Stopped banner */}
          {!isActive && (
            <div style={{
              textAlign: "center", padding: "11px 16px", borderRadius: 10, marginBottom: 10,
              fontSize: "0.78rem", fontWeight: 700, letterSpacing: "0.05em",
              animation: "fadeSlideDown 0.4s ease",
              ...(shoe.status === "stopped_win"
                ? { background: "linear-gradient(135deg, hsl(142 40% 10%), hsl(142 38% 8%))", color: "hsl(142 55% 55%)", border: "1px solid hsl(142 50% 28% / 0.55)", boxShadow: "0 0 16px hsl(142 55% 30% / 0.2)" }
                : shoe.status === "stopped_loss"
                ? { background: "linear-gradient(135deg, hsl(355 50% 10%), hsl(355 48% 8%))", color: "hsl(355 75% 58%)", border: "1px solid hsl(355 60% 28% / 0.55)", boxShadow: "0 0 16px hsl(355 60% 30% / 0.2)" }
                : { background: "hsl(222 42% 12%)", color: "hsl(220 14% 50%)", border: "1px solid hsl(222 28% 22%)" })
            }}>
              {shoe.status === "stopped_win" ? "✦ 止賺達標 — 建議停止投注"
                : shoe.status === "stopped_loss" ? "⚠ 止蝕出局 — 請停止投注"
                : "此靴局已結束"}
            </div>
          )}

          {/* ══ PREDICTION CARD ══ */}
          {pred && (
            <GlassCard style={{
              padding: "16px 14px 14px",
              boxShadow: `0 6px 32px hsl(0 0% 0% / 0.4), 0 0 0 1px hsl(43 50% 40% / 0.12), inset 0 1px 0 hsl(43 50% 60% / 0.07)`,
            }}>
              <SectionTitle text="NEXT HAND PREDICTION" />

              {/* Contrarian auto-suggest banner */}
              {pd?.contrarianReason && (
                <div style={{
                  display: "flex", alignItems: "flex-start", gap: 9, marginBottom: 12,
                  padding: "10px 12px", borderRadius: 9,
                  animation: "fadeSlideDown 0.4s ease",
                  ...(pd.recommendedMode === "contrarian"
                    ? {
                        background: "linear-gradient(135deg, hsl(270 50% 12%), hsl(270 45% 9%))",
                        border: "1px solid hsl(270 60% 40% / 0.5)",
                        boxShadow: "0 2px 12px hsl(270 55% 30% / 0.25)",
                      }
                    : {
                        background: "linear-gradient(135deg, hsl(142 50% 10%), hsl(142 45% 8%))",
                        border: "1px solid hsl(142 55% 32% / 0.5)",
                        boxShadow: "0 2px 12px hsl(142 55% 25% / 0.25)",
                      })
                }}>
                  <span style={{ fontSize: 14, marginTop: 0 }}>{pd.recommendedMode === "contrarian" ? "⚠️" : "✅"}</span>
                  <p style={{
                    fontSize: "0.72rem", fontWeight: 600,
                    color: pd.recommendedMode === "contrarian" ? "hsl(270 70% 75%)" : "hsl(142 60% 60%)",
                    margin: 0, lineHeight: 1.45,
                  }}>
                    {pd.contrarianReason}
                  </p>
                </div>
              )}

              {/* ── MAIN RECOMMENDATION ROW ── */}
              <div style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                background: activeInfo.gradient,
                border: `1.5px solid ${activeInfo.border}`,
                borderRadius: 12, padding: "16px 16px", marginBottom: 14,
                minHeight: 92,
                boxShadow: `0 4px 20px ${activeInfo.glow}, inset 0 1px 0 hsl(255 100% 100% / 0.04)`,
                position: "relative", overflow: "hidden",
              }}>
                {/* Subtle corner highlight */}
                <div style={{
                  position: "absolute", top: 0, left: 0, right: 0, height: 1,
                  background: `linear-gradient(90deg, transparent, ${activeInfo.color}40, transparent)`,
                }} />
                <div style={{ flex: 1 }}>
                  {activeKey === "observe" ? (
                    <>
                      <div style={{
                        width: 44, height: 3, borderRadius: 2,
                        background: "linear-gradient(90deg, hsl(43 58% 44%), hsl(43 65% 62%))",
                        marginBottom: 10,
                        boxShadow: "0 0 8px hsl(43 62% 50% / 0.6)",
                      }} />
                      <p style={{
                        fontFamily: "'Cormorant Garamond', serif",
                        fontSize: "1.5rem", fontWeight: 600, letterSpacing: "0.25em",
                        color: "hsl(43 62% 68%)", margin: 0,
                        textShadow: "0 0 12px hsl(43 62% 50% / 0.4)",
                      }}>OBSERVE</p>
                      <p style={{ fontSize: "0.62rem", color: "hsl(220 14% 44%)", margin: "5px 0 0", letterSpacing: "0.1em" }}>收集數據中...</p>
                    </>
                  ) : (
                    <>
                      <p style={{
                        fontFamily: "'Noto Serif TC', serif",
                        fontSize: "4.2rem", fontWeight: 700,
                        color: activeInfo.color, lineHeight: 1, margin: 0,
                        textShadow: `0 0 20px ${activeInfo.glow}`,
                      }}>
                        {activeInfo.zh}
                      </p>
                      <p style={{
                        fontFamily: "'Cormorant Garamond', serif",
                        fontSize: "1.1rem", fontWeight: 700, letterSpacing: "0.22em",
                        color: activeInfo.color, margin: "5px 0 0",
                        opacity: 0.85,
                      }}>
                        {activeInfo.en}
                      </p>
                    </>
                  )}
                </div>
                <ConfidenceArc pct={pred.confidence} color={activeInfo.color} glow={activeInfo.glow} />
              </div>

              {/* ── PROBABILITY BARS ── */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {[
                  { key: "banker", zh: "莊", pct: pred.bankerPct, color: "hsl(355 78% 62%)",  track: "hsl(355 68% 40%)", glow: "hsl(355 75% 50%)" },
                  { key: "player", zh: "閒", pct: pred.playerPct, color: "hsl(213 80% 64%)",  track: "hsl(213 70% 40%)", glow: "hsl(213 75% 50%)" },
                  { key: "tie",    zh: "和", pct: pred.tiePct,    color: "hsl(142 58% 52%)",  track: "hsl(142 52% 32%)", glow: "hsl(142 55% 38%)" },
                ].map(item => (
                  <div key={item.key} style={{
                    display: "flex", alignItems: "center", gap: 10,
                    padding: "10px 12px",
                    background: "linear-gradient(135deg, hsl(222 42% 11%), hsl(222 38% 9%))",
                    borderRadius: 10,
                    border: "1px solid hsl(222 30% 18%)",
                    boxShadow: "inset 0 1px 0 hsl(255 100% 100% / 0.02)",
                  }}>
                    <span style={{
                      fontFamily: "'Noto Serif TC', serif",
                      fontSize: "1.2rem", fontWeight: 700,
                      color: item.color, width: 24, flexShrink: 0,
                      textShadow: `0 0 8px ${item.glow}55`,
                    }}>{item.zh}</span>
                    <div style={{ flex: 1, height: 8, borderRadius: 4, background: "hsl(222 38% 15%)", overflow: "hidden", position: "relative" }}>
                      <div style={{
                        height: "100%", borderRadius: 4,
                        width: `${item.pct}%`,
                        background: `linear-gradient(90deg, ${item.track}, ${item.color})`,
                        transition: "width 0.75s cubic-bezier(0.34,1.56,0.64,1)",
                        boxShadow: `0 0 8px ${item.glow}66`,
                        position: "relative",
                      }}>
                        {/* Shimmer effect on bar */}
                        <div style={{
                          position: "absolute", inset: 0,
                          background: "linear-gradient(90deg, transparent 0%, hsl(0 0% 100% / 0.15) 50%, transparent 100%)",
                          backgroundSize: "200% 100%",
                          animation: "shimmer 2.5s linear infinite",
                        }} />
                      </div>
                    </div>
                    <span style={{
                      fontSize: "0.84rem", fontWeight: 700,
                      color: item.color, width: 44, textAlign: "right", flexShrink: 0,
                      textShadow: `0 0 6px ${item.glow}44`,
                    }}>{item.pct}%</span>
                  </div>
                ))}
              </div>

              {/* ── MODE SWITCH ROW ── */}
              <div style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                marginTop: 10, padding: "9px 12px", borderRadius: 9,
                background: "linear-gradient(135deg, hsl(222 40% 11%), hsl(222 36% 9%))",
                border: "1px solid hsl(222 28% 17%)",
              }}>
                <div>
                  <p style={{ fontSize: "0.7rem", color: "hsl(220 14% 44%)", margin: 0 }}>
                    反向模式 — {contrarianMode
                      ? <span style={{ color: "hsl(270 65% 72%)", fontWeight: 600 }}>啟動中</span>
                      : <span style={{ color: "hsl(220 14% 38%)" }}>關閉</span>}
                  </p>
                  {pd?.inShoeStats && (
                    <div style={{ marginTop: 5 }}>
                      <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.56rem", color: "hsl(220 14% 36%)", letterSpacing: "0.06em" }}>全靴</span>
                        <span style={{
                          fontSize: "0.63rem", padding: "1px 7px", borderRadius: 4,
                          background: pd.inShoeStats.normalAcc >= pd.inShoeStats.contrarianAcc ? "hsl(142 50% 11%)" : "hsl(222 38% 13%)",
                          color: pd.inShoeStats.normalAcc >= pd.inShoeStats.contrarianAcc ? "hsl(142 55% 55%)" : "hsl(220 14% 42%)",
                          border: "1px solid hsl(222 28% 18%)",
                        }}>正 {pd.inShoeStats.normalAcc}%</span>
                        <span style={{
                          fontSize: "0.63rem", padding: "1px 7px", borderRadius: 4,
                          background: pd.inShoeStats.contrarianAcc > pd.inShoeStats.normalAcc ? "hsl(270 50% 13%)" : "hsl(222 38% 13%)",
                          color: pd.inShoeStats.contrarianAcc > pd.inShoeStats.normalAcc ? "hsl(270 65% 70%)" : "hsl(220 14% 42%)",
                          border: "1px solid hsl(222 28% 18%)",
                        }}>反 {pd.inShoeStats.contrarianAcc}%</span>
                        <span style={{ fontSize: "0.56rem", color: "hsl(220 14% 30%)" }}>({pd.inShoeStats.betted}手)</span>
                      </div>
                      {(pd.inShoeStats.recentN ?? 0) >= 4 && (
                        <div style={{ display: "flex", gap: 5, alignItems: "center", marginTop: 3, flexWrap: "wrap" }}>
                          <span style={{ fontSize: "0.56rem", color: "hsl(220 14% 36%)", letterSpacing: "0.06em" }}>近{pd.inShoeStats.recentN}手</span>
                          <span style={{
                            fontSize: "0.63rem", padding: "1px 7px", borderRadius: 4,
                            background: (pd.inShoeStats.recentNormalAcc ?? 0) >= (pd.inShoeStats.recentContrarianAcc ?? 0) ? "hsl(142 50% 11%)" : "hsl(222 38% 13%)",
                            color: (pd.inShoeStats.recentNormalAcc ?? 0) >= (pd.inShoeStats.recentContrarianAcc ?? 0) ? "hsl(142 55% 55%)" : "hsl(220 14% 42%)",
                            border: "1px solid hsl(222 28% 18%)",
                          }}>正 {pd.inShoeStats.recentNormalAcc}%</span>
                          <span style={{
                            fontSize: "0.63rem", padding: "1px 7px", borderRadius: 4,
                            background: (pd.inShoeStats.recentContrarianAcc ?? 0) > (pd.inShoeStats.recentNormalAcc ?? 0) ? "hsl(270 50% 13%)" : "hsl(222 38% 13%)",
                            color: (pd.inShoeStats.recentContrarianAcc ?? 0) > (pd.inShoeStats.recentNormalAcc ?? 0) ? "hsl(270 65% 70%)" : "hsl(220 14% 42%)",
                            border: "1px solid hsl(222 28% 18%)",
                          }}>反 {pd.inShoeStats.recentContrarianAcc}%</span>
                          {(pd.inShoeStats.advisoryConfidence ?? 0) > 30 && (
                            <span style={{
                              fontSize: "0.56rem", padding: "1px 5px", borderRadius: 3,
                              background: "hsl(43 55% 10%)", color: "hsl(43 62% 55%)",
                              border: "1px solid hsl(43 45% 25% / 0.5)",
                            }}>
                              信心 {pd.inShoeStats.advisoryConfidence}%
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {/* Premium toggle */}
                <button onClick={() => setContrarianMode(v => !v)}
                  style={{
                    position: "relative", width: 46, height: 25, borderRadius: 13,
                    border: "1px solid hsl(222 28% 24%)",
                    background: contrarianMode
                      ? "linear-gradient(135deg, hsl(270 55% 38%), hsl(270 60% 45%))"
                      : "hsl(222 38% 16%)",
                    cursor: "pointer", flexShrink: 0,
                    transition: "background 0.25s ease",
                    boxShadow: contrarianMode ? "0 0 8px hsl(270 55% 40% / 0.4)" : undefined,
                  }}>
                  <span style={{
                    position: "absolute", top: 2.5, left: contrarianMode ? 23 : 2.5, width: 18, height: 18,
                    borderRadius: "50%",
                    background: contrarianMode ? "#fff" : "hsl(220 14% 55%)",
                    boxShadow: "0 1px 4px rgba(0,0,0,0.4)",
                    transition: "left 0.25s cubic-bezier(0.34,1.56,0.64,1)",
                  }} />
                </button>
              </div>

              {/* ══ BET INPUT ══ */}
              {isActive && (
                <div style={{
                  marginTop: 12, paddingTop: 12,
                  borderTop: "1px solid hsl(222 28% 16%)",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{
                      fontSize: "0.58rem", letterSpacing: "0.14em",
                      color: "hsl(220 14% 38%)", textTransform: "uppercase",
                      fontFamily: "'Inter', sans-serif",
                    }}>選擇投注（選填）</span>
                    {pd?.suggestedBet ? (
                      <span style={{
                        fontSize: "0.64rem", color: "hsl(43 62% 58%)",
                        fontWeight: 600, letterSpacing: "0.05em",
                      }}>建議 ${pd.suggestedBet}</span>
                    ) : null}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
                    {(["banker", "player", "tie"] as ResultType[]).map(side => {
                      const sel = selectedBet === side;
                      const c = side === "banker"
                        ? { on: "hsl(355 65% 18%)", onBorder: "hsl(355 75% 52%)", off: "hsl(222 40% 10%)", offBorder: "hsl(222 28% 18%)", color: "hsl(355 75% 65%)" }
                        : side === "player"
                        ? { on: "hsl(213 65% 18%)", onBorder: "hsl(213 75% 52%)", off: "hsl(222 40% 10%)", offBorder: "hsl(222 28% 18%)", color: "hsl(213 75% 65%)" }
                        : { on: "hsl(142 55% 14%)", onBorder: "hsl(142 55% 42%)", off: "hsl(222 40% 10%)", offBorder: "hsl(222 28% 18%)", color: "hsl(142 55% 58%)" };
                      return (
                        <button key={side} onClick={() => setSelectedBet(selectedBet === side ? null : side)}
                          style={{
                            padding: "9px 0", borderRadius: 9,
                            border: `1.5px solid ${sel ? c.onBorder : c.offBorder}`,
                            background: sel ? c.on : c.off,
                            color: sel ? c.color : "hsl(220 14% 40%)",
                            fontFamily: "'Noto Serif TC', serif", fontSize: "1.1rem", fontWeight: 700,
                            cursor: "pointer", transition: "all 0.15s ease",
                            boxShadow: sel ? `0 0 10px ${c.onBorder}55` : undefined,
                          }}>
                          {side === "banker" ? "莊" : side === "player" ? "閒" : "和"}
                        </button>
                      );
                    })}
                  </div>
                  {selectedBet && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <span style={{ fontSize: "0.7rem", color: "hsl(220 14% 42%)" }}>注碼 $</span>
                      <input type="number" value={customBet}
                        onChange={e => setCustomBet(e.target.value)}
                        onBlur={e => {
                          const snapped = Math.max(10, Math.round((parseFloat(e.target.value) || 10) / 10) * 10);
                          setCustomBet(snapped.toString());
                        }}
                        min={10} step={10}
                        style={{
                          flex: 1, borderRadius: 8, padding: "9px 12px", fontSize: "0.85rem",
                          background: "hsl(222 38% 12%)",
                          border: "1px solid hsl(222 28% 20%)",
                          color: "hsl(43 30% 85%)", outline: "none",
                          fontFamily: "'Inter', sans-serif",
                        }} />
                      <span style={{ fontSize: "0.62rem", color: "hsl(220 14% 38%)" }}>齊頭</span>
                    </div>
                  )}
                </div>
              )}

              {/* ══ RESULT INPUT ══ */}
              {isActive && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid hsl(222 28% 16%)" }}>
                  {/* Title row */}
                  <div style={{
                    display: "flex", alignItems: "center", gap: 8, marginBottom: 10,
                    fontSize: "0.58rem", fontWeight: 700, letterSpacing: "0.2em",
                    color: "hsl(43 58% 54%)", textTransform: "uppercase",
                  }}>
                    <div style={{ flex: 1, height: 1, background: "linear-gradient(90deg, transparent, hsl(43 55% 38% / 0.4))" }} />
                    輸入本手結果
                    <div style={{ flex: 1, height: 1, background: "linear-gradient(90deg, hsl(43 55% 38% / 0.4), transparent)" }} />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                    {(["banker", "player", "tie"] as ResultType[]).map(r => (
                      <button key={r} className="result-btn" onClick={() => submitMutation.mutate(r)} disabled={submitMutation.isPending}
                        style={{
                          padding: "20px 0", borderRadius: 12, border: "1.5px solid",
                          borderColor: r === "banker" ? "hsl(355 75% 42% / 0.8)" : r === "player" ? "hsl(213 75% 42% / 0.8)" : "hsl(142 55% 32% / 0.8)",
                          background: r === "banker"
                            ? "linear-gradient(135deg, hsl(355 65% 14%), hsl(355 58% 11%))"
                            : r === "player"
                            ? "linear-gradient(135deg, hsl(213 65% 14%), hsl(213 58% 11%))"
                            : "linear-gradient(135deg, hsl(142 55% 11%), hsl(142 50% 8%))",
                          color: r === "banker" ? "hsl(355 75% 68%)" : r === "player" ? "hsl(213 75% 68%)" : "hsl(142 55% 58%)",
                          fontFamily: "'Noto Serif TC', serif", fontSize: "1.55rem", fontWeight: 700,
                          cursor: "pointer", opacity: submitMutation.isPending ? 0.4 : 1,
                          transition: "transform 0.12s ease, box-shadow 0.12s ease",
                          boxShadow: r === "banker"
                            ? "0 2px 10px hsl(355 65% 20% / 0.5)"
                            : r === "player"
                            ? "0 2px 10px hsl(213 65% 20% / 0.5)"
                            : "0 2px 10px hsl(142 55% 15% / 0.5)",
                        }}>
                        {r === "banker" ? "莊" : r === "player" ? "閒" : "和"}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </GlassCard>
          )}

          {/* ══ SIGNAL ANALYSIS ══ */}
          {signals.length > 0 && (
            <GlassCard style={{ padding: "16px 14px 12px" }}>
              <SectionTitle text="SIGNAL ANALYSIS" />
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                <span style={{ fontSize: "0.53rem", letterSpacing: "0.16em", color: "hsl(220 14% 33%)", textTransform: "uppercase" }}>SIGNAL</span>
                <span style={{ fontSize: "0.53rem", letterSpacing: "0.16em", color: "hsl(220 14% 33%)", textTransform: "uppercase" }}>STRENGTH</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                {signals.map(([key, val], i) => {
                  const meta = SIGNAL_META[key] ?? { label: key, labelCn: key, icon: "bead" };
                  const absVal = Math.abs(val as number);
                  const active = absVal > 0.004;
                  return (
                    <div key={key} style={{
                      display: "flex", alignItems: "center", gap: 9, padding: "8px 0",
                      borderBottom: i < signals.length - 1 ? "1px solid hsl(222 28% 14%)" : "none",
                      opacity: active ? 1 : 0.4,
                      transition: "opacity 0.2s",
                    }}>
                      {/* Icon circle */}
                      <div style={{
                        width: 28, height: 28, borderRadius: "50%",
                        border: `1px solid ${active ? "hsl(43 55% 42% / 0.55)" : "hsl(222 28% 20%)"}`,
                        background: active ? "hsl(43 45% 12% / 0.6)" : "hsl(222 38% 10%)",
                        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                        boxShadow: active ? "0 0 6px hsl(43 55% 30% / 0.3)" : undefined,
                      }}>
                        <SignalIcon type={meta.icon} />
                      </div>
                      {/* Number badge */}
                      <div style={{
                        width: 18, height: 18, borderRadius: "50%",
                        border: "1px solid hsl(43 50% 38% / 0.35)",
                        background: "hsl(43 45% 10% / 0.4)",
                        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                      }}>
                        <span style={{ fontSize: "0.5rem", color: "hsl(43 55% 55%)", fontWeight: 700 }}>{i + 1}</span>
                      </div>
                      {/* Labels */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: "0.58rem", textTransform: "uppercase", letterSpacing: "0.07em", color: "hsl(220 14% 52%)" }}>{meta.label}</div>
                        <div style={{ fontSize: "0.54rem", color: "hsl(43 45% 40%)", marginTop: 1.5 }}>{meta.labelCn}</div>
                      </div>
                      <SignalBar value={val as number} />
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          )}

          {/* ══ BEAD ROAD ══ */}
          <GlassCard style={{ padding: "16px 14px 14px" }}>
            <SectionTitle text="BEAD ROAD" />
            <div style={{ overflowX: "auto" }}>
              <div style={{
                background: "hsl(222 45% 8%)",
                border: "1px solid hsl(222 30% 15%)",
                borderRadius: 10, padding: 5,
                backgroundImage: [
                  "linear-gradient(hsl(213 60% 38% / 0.12) 1px, transparent 1px)",
                  "linear-gradient(90deg, hsl(213 60% 38% / 0.12) 1px, transparent 1px)",
                ].join(", "),
                backgroundSize: "36px 36px",
                display: "inline-block",
                boxShadow: "inset 0 0 20px hsl(0 0% 0% / 0.2)",
              }}>
                <div style={{
                  display: "grid",
                  gridTemplateRows: `repeat(${ROWS}, 34px)`,
                  gridTemplateColumns: `repeat(${totalCols}, 34px)`,
                  gap: 2,
                  width: `${totalCols * 36}px`,
                }}>
                  {Array.from({ length: ROWS * totalCols }).map((_, idx) => {
                    const c = Math.floor(idx / ROWS), row = idx % ROWS;
                    const entry = beadMap.find(b => b.col === c && b.row === row);
                    if (!entry) return (
                      <div key={idx} style={{
                        width: 34, height: 34, borderRadius: "50%",
                        background: "hsl(222 40% 11%)",
                        border: "1px solid hsl(222 28% 15%)",
                      }} />
                    );
                    const h = entry.hand;
                    const isBanker = h.result === "banker", isPlayer = h.result === "player";
                    return (
                      <div key={idx} style={{
                        width: 34, height: 34, borderRadius: "50%",
                        background: isBanker
                          ? "radial-gradient(circle at 35% 30%, hsl(355 80% 68%), hsl(355 75% 38%))"
                          : isPlayer
                          ? "radial-gradient(circle at 35% 30%, hsl(213 80% 68%), hsl(213 75% 38%))"
                          : "radial-gradient(circle at 35% 30%, hsl(142 60% 56%), hsl(142 55% 28%))",
                        border: `1.5px solid ${isBanker ? "hsl(355 80% 72% / 0.85)" : isPlayer ? "hsl(213 80% 72% / 0.85)" : "hsl(142 58% 65% / 0.85)"}`,
                        boxShadow: [
                          "inset 0 -3px 5px hsl(0 0% 0% / 0.35)",
                          "inset 0 1px 3px hsl(0 0% 100% / 0.25)",
                          isBanker ? "0 1px 4px hsl(355 75% 40% / 0.4)" : isPlayer ? "0 1px 4px hsl(213 75% 40% / 0.4)" : "0 1px 4px hsl(142 55% 30% / 0.4)",
                        ].join(", "),
                      }} />
                    );
                  })}
                </div>
              </div>
            </div>
            {/* Legend */}
            <div style={{ display: "flex", gap: 16, marginTop: 10, paddingTop: 10, borderTop: "1px solid hsl(222 28% 15%)" }}>
              {[
                { label: "莊", bg: "radial-gradient(circle at 35% 30%, hsl(355 80% 68%), hsl(355 75% 38%))", border: "hsl(355 80% 72% / 0.85)", color: "hsl(355 75% 62%)" },
                { label: "閒", bg: "radial-gradient(circle at 35% 30%, hsl(213 80% 68%), hsl(213 75% 38%))", border: "hsl(213 80% 72% / 0.85)", color: "hsl(213 75% 62%)" },
                { label: "和", bg: "radial-gradient(circle at 35% 30%, hsl(142 60% 56%), hsl(142 55% 28%))", border: "hsl(142 58% 65% / 0.85)", color: "hsl(142 58% 55%)" },
              ].map(l => (
                <div key={l.label} style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <div style={{ width: 16, height: 16, borderRadius: "50%", background: l.bg, border: `1.5px solid ${l.border}` }} />
                  <span style={{ fontSize: "0.68rem", color: l.color, fontFamily: "'Noto Serif TC', serif" }}>{l.label}</span>
                </div>
              ))}
              <span style={{ marginLeft: "auto", fontSize: "0.56rem", color: "hsl(220 14% 30%)", letterSpacing: "0.05em" }}>{hands.length} 手</span>
            </div>
          </GlassCard>

          {/* ══ STAT CARDS ══ */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            {/* Accuracy */}
            <GlassCard style={{
              padding: "16px 16px", marginBottom: 0,
              boxShadow: `0 4px 20px hsl(0 0% 0% / 0.3), ${(stats?.accuracy ?? 0) >= 70 ? "0 0 0 1px hsl(142 55% 38% / 0.18)" : "0 0 0 1px hsl(43 55% 38% / 0.14)"}`,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <div style={{
                  width: 34, height: 34, borderRadius: "50%",
                  border: `1.5px solid ${(stats?.accuracy ?? 0) >= 70 ? "hsl(142 55% 38% / 0.6)" : "hsl(43 55% 40% / 0.5)"}`,
                  background: (stats?.accuracy ?? 0) >= 70 ? "hsl(142 50% 10%)" : "hsl(43 50% 10%)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  boxShadow: (stats?.accuracy ?? 0) >= 70 ? "0 0 8px hsl(142 55% 30% / 0.3)" : "0 0 8px hsl(43 55% 30% / 0.3)",
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                    stroke={(stats?.accuracy ?? 0) >= 70 ? "hsl(142 62% 58%)" : "hsl(43 62% 58%)"}
                    strokeWidth="1.8">
                    <circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/>
                  </svg>
                </div>
                <span style={{ fontSize: "0.53rem", letterSpacing: "0.15em", textTransform: "uppercase", color: "hsl(220 14% 40%)" }}>ACCURACY</span>
              </div>
              <p style={{
                fontFamily: "'Cormorant Garamond', serif", fontSize: "2.4rem", fontWeight: 700,
                color: (stats?.accuracy ?? 0) >= 70 ? "hsl(142 55% 55%)" : "hsl(43 62% 62%)",
                margin: 0, lineHeight: 1,
                textShadow: (stats?.accuracy ?? 0) >= 70 ? "0 0 12px hsl(142 55% 35% / 0.4)" : "0 0 12px hsl(43 62% 40% / 0.4)",
              }}>
                {stats?.accuracy ?? "--"}%
              </p>
              <div style={{ marginTop: 8, height: 36 }}>
                <Sparkline values={accHistory} color={(stats?.accuracy ?? 0) >= 70 ? "hsl(142 55% 52%)" : "hsl(43 62% 55%)"} />
              </div>
            </GlassCard>

            {/* Balance */}
            <GlassCard style={{
              padding: "16px 16px", marginBottom: 0,
              boxShadow: `0 4px 20px hsl(0 0% 0% / 0.3), ${profit >= 0 ? "0 0 0 1px hsl(142 55% 38% / 0.18)" : "0 0 0 1px hsl(355 75% 38% / 0.18)"}`,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <div style={{
                  width: 34, height: 34, borderRadius: "50%",
                  border: `1.5px solid ${profit >= 0 ? "hsl(142 55% 38% / 0.6)" : "hsl(355 75% 40% / 0.6)"}`,
                  background: profit >= 0 ? "hsl(142 50% 10%)" : "hsl(355 60% 11%)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  boxShadow: profit >= 0 ? "0 0 8px hsl(142 55% 30% / 0.3)" : "0 0 8px hsl(355 65% 28% / 0.3)",
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                    stroke={profit >= 0 ? "hsl(142 62% 58%)" : "hsl(355 75% 60%)"}
                    strokeWidth="1.8">
                    <path d="M2 8h20v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8z"/>
                    <path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v2"/>
                    <line x1="12" y1="12" x2="12" y2="16"/>
                  </svg>
                </div>
                <span style={{ fontSize: "0.53rem", letterSpacing: "0.15em", textTransform: "uppercase", color: "hsl(220 14% 40%)" }}>BALANCE</span>
              </div>
              <p style={{
                fontFamily: "'Cormorant Garamond', serif", fontSize: "2.4rem", fontWeight: 700,
                color: profit >= 0 ? "hsl(142 55% 55%)" : "hsl(355 75% 58%)",
                margin: 0, lineHeight: 1,
                textShadow: profit >= 0 ? "0 0 12px hsl(142 55% 35% / 0.4)" : "0 0 12px hsl(355 70% 35% / 0.4)",
              }}>
                {profit >= 0 ? "+" : ""}${Math.abs(profit).toLocaleString()}
              </p>
              <div style={{ marginTop: 8, height: 36 }}>
                <Sparkline values={balanceHistory} color={profit >= 0 ? "hsl(142 55% 52%)" : "hsl(355 75% 55%)"} />
              </div>
            </GlassCard>
          </div>

        </div>

        {/* ── BOTTOM NAV ── */}
        <BottomNav
          active={activeTab}
          onTab={setActiveTab}
          onHome={() => navigate("/")}
          onHistory={() => navigate("/history")}
        />
      </div>
    </>
  );
}
