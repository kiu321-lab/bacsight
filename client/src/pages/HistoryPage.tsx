import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import type { Shoe } from "@shared/schema";

export default function HistoryPage() {
  const [, navigate] = useLocation();

  const { data: shoes = [], isLoading } = useQuery<Shoe[]>({
    queryKey: ["/api/shoes"],
  });

  const { data: weightsData } = useQuery<any>({
    queryKey: ["/api/weights"],
    queryFn: () => fetch("/api/weights").then(r => r.json()),
  });

  const statusLabel = (s: Shoe) => {
    if (s.status === "active") return { label: "進行中", color: "text-green-400" };
    if (s.status === "stopped_win") return { label: "止賺達標", color: "text-yellow-400" };
    if (s.status === "stopped_loss") return { label: "止蝕出局", color: "text-red-400" };
    return { label: "已結束", color: "text-muted-foreground" };
  };

  const totalPnl = shoes.reduce((s, sh) => s + (sh.currentBalance - sh.bankroll), 0);
  const closedShoes = shoes.filter(s => s.status !== "active");
  const avgAccuracy = closedShoes.length
    ? Math.round(closedShoes.reduce((s, sh) => s + (sh.accuracyPct ?? 0), 0) / closedShoes.length)
    : 0;

  return (
    <div className="min-h-screen max-w-lg mx-auto p-4">
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => navigate("/")} className="text-muted-foreground hover:text-foreground text-sm">
          {"\u2190"} 返回
        </button>
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 44 44" className="w-5 h-5" fill="none">
            <rect width="44" height="44" rx="10" fill="hsl(0 0% 10%)" stroke="hsl(43 74% 52%)" strokeWidth="2"/>
            <ellipse cx="22" cy="22" rx="13" ry="8" stroke="hsl(43 74% 52%)" strokeWidth="2" fill="none"/>
            <circle cx="22" cy="22" r="4.5" fill="hsl(355 75% 48%)"/>
            <circle cx="22" cy="22" r="2" fill="white"/>
          </svg>
          <h1 className="text-base font-bold text-amber-400">BacSight 靴局歷史</h1>
        </div>
      </div>

      {/* Summary */}
      <Card className="mb-3 border-amber-500/30">
        <CardContent className="p-3 grid grid-cols-4 gap-2 text-center">
          <div>
            <p className="text-lg font-bold text-foreground">{shoes.length}</p>
            <p className="text-xs text-muted-foreground">總靴局</p>
          </div>
          <div>
            <p className={`text-lg font-bold ${totalPnl >= 0 ? "text-green-400" : "text-red-400"}`}>
              {totalPnl >= 0 ? "+" : ""}{totalPnl.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground">總盈虧</p>
          </div>
          <div>
            <p className="text-lg font-bold text-green-400">
              {shoes.length ? Math.round((shoes.filter(s => s.currentBalance >= s.bankroll).length / shoes.length) * 100) : 0}%
            </p>
            <p className="text-xs text-muted-foreground">靴勝率</p>
          </div>
          <div>
            <p className={`text-lg font-bold ${avgAccuracy >= 70 ? "text-green-400" : avgAccuracy >= 55 ? "text-yellow-400" : "text-muted-foreground"}`}>
              {avgAccuracy > 0 ? `${avgAccuracy}%` : "--"}
            </p>
            <p className="text-xs text-muted-foreground">平均準確</p>
          </div>
        </CardContent>
      </Card>

      {/* AI Learning Status */}
      {weightsData && weightsData.shoesAnalysed > 0 && (
        <Card className="mb-3 border-amber-500/20 bg-amber-950/10">
          <CardContent className="p-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-amber-400">AI 學習狀態</p>
              <span className="text-xs text-muted-foreground">{weightsData.shoesAnalysed} 靴已學習</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[
                { key: "streak", label: "連莊閒", w: weightsData.streakWeight },
                { key: "markov", label: "馬可夫", w: weightsData.markovWeight },
                { key: "frequency", label: "頻率", w: weightsData.frequencyWeight },
                { key: "chop", label: "切牌", w: weightsData.chopWeight },
              ].map(item => (
                <div key={item.key} className="text-center">
                  <p className="text-xs font-bold text-amber-400">{Math.round(item.w * 100)}%</p>
                  <p className="text-xs text-muted-foreground">{item.label}</p>
                  <div className="h-1 bg-secondary rounded mt-1 overflow-hidden">
                    <div className="h-full bg-amber-500" style={{ width: `${item.w * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {isLoading && <p className="text-center text-muted-foreground text-sm">載入中...</p>}

      <div className="space-y-2">
        {shoes.map(shoe => {
          const s = statusLabel(shoe);
          const pnl = shoe.currentBalance - shoe.bankroll;
          const isClosed = shoe.status !== "active";
          return (
            <Card
              key={shoe.id}
              className="cursor-pointer hover:border-amber-500/40 transition-colors"
              data-testid={`history-shoe-${shoe.id}`}
            >
              <CardContent className="p-3">
                <div className="flex items-center justify-between" onClick={() => navigate(`/shoe/${shoe.id}`)}>
                  <div>
                    <p className="text-sm font-semibold">{shoe.name}</p>
                    <p className="text-xs text-muted-foreground">
                      本金 ${shoe.bankroll.toLocaleString()}
                      {shoe.accuracyPct > 0 && (
                        <span className={`ml-2 ${shoe.accuracyPct >= 70 ? "text-green-400" : "text-yellow-400"}`}>
                          準確 {shoe.accuracyPct}%
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-bold ${pnl >= 0 ? "text-green-400" : "text-red-400"}`}>
                      {pnl >= 0 ? "+" : ""}{pnl.toLocaleString()}
                    </p>
                    <p className={`text-xs ${s.color}`}>{s.label}</p>
                  </div>
                </div>
                {isClosed && (
                  <button
                    onClick={() => navigate(`/review/${shoe.id}`)}
                    className="mt-2 w-full text-xs py-1 rounded border border-amber-500/30 text-amber-400 hover:bg-amber-950/30 transition-colors"
                  >
                    查看 AI 檢討報告
                  </button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {shoes.length === 0 && !isLoading && (
        <p className="text-center text-muted-foreground text-sm mt-10">尚無靴局記錄</p>
      )}
    </div>
  );
}
