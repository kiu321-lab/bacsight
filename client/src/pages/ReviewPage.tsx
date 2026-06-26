import { useParams, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";

const SIGNAL_NAMES: Record<string, string> = {
  streak: "連莊連閒",
  markov: "馬可夫轉移",
  frequency: "頻率修正",
  chop: "切牌偵測",
};
const SIGNAL_DESC: Record<string, string> = {
  streak: "追蹤連續同邊出現趨勢",
  markov: "本靴內莊閒轉換概率",
  frequency: "均值回歸修正偏差",
  chop: "偵測 B-P-B-P 交替模式",
};

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const shoeId = parseInt(id!);
  const [, navigate] = useLocation();

  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/shoes", shoeId, "review"],
    queryFn: () => apiRequest("GET", `/api/shoes/${shoeId}/review`).then(r => r.json()),
  });

  const { data: weightsData } = useQuery<any>({
    queryKey: ["/api/weights"],
    queryFn: () => apiRequest("GET", "/api/weights").then(r => r.json()),
  });

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-3">
        <div className="text-amber-400 text-sm animate-pulse">正在分析靴局數據...</div>
        <div className="text-xs text-muted-foreground">系統學習中，請稍候</div>
      </div>
    );
  }

  const { shoe, review } = data ?? {};
  if (!shoe || !review) return null;

  const pnl = review.pnl ?? (shoe.currentBalance - shoe.bankroll);
  const algo = review.algorithmScores ?? {};
  const weights = review.newWeights ?? {};
  const globalShoes = weightsData?.shoesAnalysed ?? 0;
  const recommendedMode: "normal" | "contrarian" = review.recommendedMode ?? weightsData?.recommendedMode ?? "normal";
  const contrarianAccuracyPct: number = review.contrarianAccuracyPct ?? shoe.contrarianAccuracyPct ?? 0;
  const modeInsight: string = review.modeInsight ?? "";

  // Sort signals by accuracy
  const signalEntries = Object.entries(algo).sort((a: any, b: any) => b[1].accuracy - a[1].accuracy);

  // Global normal vs contrarian accuracy from weightsData
  const globalNormalAcc = weightsData?.normalTotal > 10
    ? Math.round((weightsData.normalCorrect / weightsData.normalTotal) * 100)
    : null;
  const globalContrarianAcc = weightsData?.contrarianTotal > 10
    ? Math.round((weightsData.contrarianCorrect / weightsData.contrarianTotal) * 100)
    : null;

  return (
    <div className="min-h-screen max-w-lg mx-auto p-4">
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => navigate("/")} className="text-muted-foreground hover:text-foreground text-sm">← 返回</button>
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 44 44" className="w-5 h-5" fill="none">
            <rect width="44" height="44" rx="10" fill="hsl(0 0% 10%)" stroke="hsl(43 74% 52%)" strokeWidth="2"/>
            <ellipse cx="22" cy="22" rx="13" ry="8" stroke="hsl(43 74% 52%)" strokeWidth="2" fill="none"/>
            <circle cx="22" cy="22" r="4.5" fill="hsl(355 75% 48%)"/>
            <circle cx="22" cy="22" r="2" fill="white"/>
          </svg>
          <h1 className="text-base font-bold text-amber-400">靴局檢討</h1>
        </div>
      </div>

      {/* Shoe summary */}
      <Card className="mb-4 border-amber-500/30">
        <CardContent className="p-4">
          <div className="flex justify-between items-start mb-3">
            <div>
              <p className="text-sm font-bold text-foreground">{shoe.name}</p>
              <p className="text-xs text-muted-foreground">共 {review.totalHands} 手</p>
            </div>
            <div className="text-right">
              <p className={`text-lg font-bold ${pnl >= 0 ? "text-green-400" : "text-red-400"}`}>
                {pnl >= 0 ? "+" : ""}{pnl.toLocaleString()}
              </p>
              <p className="text-xs text-muted-foreground">最終盈虧</p>
            </div>
          </div>

          {/* Accuracy comparison — Normal vs Contrarian */}
          <div className="border-t border-border pt-3">
            <p className="text-xs text-muted-foreground mb-2 text-center">本靴預測準確率對比</p>
            <div className="grid grid-cols-2 gap-3">
              {/* Normal accuracy */}
              <div className={`rounded-lg p-3 text-center border ${recommendedMode === "normal" ? "border-amber-500/40 bg-amber-900/10" : "border-border/40"}`}>
                <p className="text-xs text-muted-foreground mb-1">標準模式</p>
                <p className={`text-3xl font-bold ${review.accuracyPct >= 70 ? "text-green-400" : review.accuracyPct >= 55 ? "text-yellow-400" : "text-red-400"}`}>
                  {review.accuracyPct}%
                </p>
                {recommendedMode === "normal" && (
                  <p className="text-xs text-amber-400 mt-1">✓ 系統推薦</p>
                )}
              </div>
              {/* Contrarian accuracy */}
              <div className={`rounded-lg p-3 text-center border ${recommendedMode === "contrarian" ? "border-purple-500/40 bg-purple-900/10" : "border-border/40"}`}>
                <p className="text-xs text-muted-foreground mb-1">反向模式</p>
                <p className={`text-3xl font-bold ${contrarianAccuracyPct >= 70 ? "text-green-400" : contrarianAccuracyPct >= 55 ? "text-yellow-400" : "text-red-400"}`}>
                  {contrarianAccuracyPct}%
                </p>
                {recommendedMode === "contrarian" && (
                  <p className="text-xs text-purple-400 mt-1">✓ 系統推薦</p>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground text-center mt-2">
              {review.correctPredictions} / {review.bettedHands} 次投注正確（標準模式）
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Mode insight */}
      {modeInsight && (
        <Card className={`mb-4 ${recommendedMode === "contrarian" ? "border-purple-500/30 bg-purple-900/10" : "border-border/40 bg-secondary/20"}`}>
          <CardContent className="p-3">
            <div className="flex items-start gap-2">
              <span className="text-base mt-0.5">{recommendedMode === "contrarian" ? "🔄" : "✅"}</span>
              <div>
                <p className="text-xs font-semibold text-foreground mb-1">
                  系統模式建議：{recommendedMode === "contrarian" ? "啟用反向模式" : "維持標準模式"}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">{modeInsight}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Global accuracy history (if enough data) */}
      {globalNormalAcc !== null && globalContrarianAcc !== null && (
        <Card className="mb-4 border-border/40">
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-amber-400 mb-3">累計歷史準確率（{globalShoes} 靴）</p>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground w-16">標準</span>
                <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-amber-500 rounded-full" style={{ width: `${globalNormalAcc}%` }} />
                </div>
                <span className={`text-xs font-bold w-10 text-right ${globalNormalAcc >= 70 ? "text-green-400" : globalNormalAcc >= 55 ? "text-yellow-400" : "text-red-400"}`}>
                  {globalNormalAcc}%
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground w-16">反向</span>
                <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-purple-500 rounded-full" style={{ width: `${globalContrarianAcc}%` }} />
                </div>
                <span className={`text-xs font-bold w-10 text-right ${globalContrarianAcc >= 70 ? "text-green-400" : globalContrarianAcc >= 55 ? "text-yellow-400" : "text-red-400"}`}>
                  {globalContrarianAcc}%
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Algorithm performance */}
      <Card className="mb-4 border-border/60">
        <CardContent className="p-4">
          <p className="text-sm font-semibold text-amber-400 mb-3">算法表現分析</p>
          <div className="space-y-3">
            {signalEntries.map(([key, val]: any) => (
              <div key={key}>
                <div className="flex items-center justify-between mb-1">
                  <div>
                    <span className="text-xs font-semibold text-foreground">{SIGNAL_NAMES[key]}</span>
                    <span className="text-xs text-muted-foreground ml-2">{SIGNAL_DESC[key]}</span>
                  </div>
                  <span className={`text-xs font-bold ${val.accuracy >= 60 ? "text-green-400" : val.accuracy >= 50 ? "text-yellow-400" : "text-red-400"}`}>
                    {val.accuracy}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 bg-secondary rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${val.accuracy >= 60 ? "bg-green-500" : val.accuracy >= 50 ? "bg-yellow-500" : "bg-red-500"}`}
                      style={{ width: `${val.accuracy}%` }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground w-20 text-right">{val.correct}/{val.total} 次觸發</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Updated weights */}
      <Card className="mb-4 border-amber-500/20">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-amber-400">系統學習結果</p>
            <span className="text-xs text-muted-foreground bg-secondary px-2 py-0.5 rounded-full">已學習 {globalShoes} 靴</span>
          </div>
          <p className="text-xs text-muted-foreground mb-3">根據本靴數據，算法權重已自動更新：</p>
          <div className="space-y-2">
            {Object.entries(weights).map(([key, w]: any) => {
              const pct = Math.round(w * 100);
              return (
                <div key={key} className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground w-20">{SIGNAL_NAMES[key]}</span>
                  <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full transition-all duration-700"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-amber-400 w-8 text-right">{pct}%</span>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground mt-3 pt-3 border-t border-border">
            下局開始時，系統將使用以上權重進行預測。靴數越多，預測越準確。
          </p>
        </CardContent>
      </Card>

      {/* General insight */}
      {review.insight && (
        <Card className="mb-4 border-border/40 bg-secondary/30">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground leading-relaxed">💡 {review.insight}</p>
          </CardContent>
        </Card>
      )}

      <button
        onClick={() => navigate("/")}
        className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-black font-bold text-sm transition-colors"
      >
        開新靴局
      </button>
    </div>
  );
}
