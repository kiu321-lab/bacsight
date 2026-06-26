import { useState, useEffect } from "react";
import { Switch, Route, Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient, apiRequest, setAuthToken } from "@/lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import LoginPage from "@/pages/LoginPage";
import HomePage from "@/pages/HomePage";
import ShoePage from "@/pages/ShoePage";
import HistoryPage from "@/pages/HistoryPage";
import ReviewPage from "@/pages/ReviewPage";
import NotFound from "@/pages/not-found";

interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: string;
}

// Token is kept in memory only (no localStorage)
// On hard refresh the user will be asked to log in again — this is intentional
// for a gaming app where sessions should be explicit

function AppInner() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(false); // no persisted token, skip check

  function handleLogin(u: AuthUser) {
    setUser(u);
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    queryClient.clear();
  }

  if (checking) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-sm animate-pulse" style={{ color: "hsl(43 62% 58%)" }}>載入中...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLogin={handleLogin} />;
  }

  return (
    <div className="authed-layout">
      <Router hook={useHashLocation}>
        <Switch>
          <Route path="/" component={() => <HomePage user={user} onLogout={handleLogout} />} />
          <Route path="/shoe/:id" component={ShoePage} />
          <Route path="/review/:id" component={ReviewPage} />
          <Route path="/history" component={HistoryPage} />
          <Route component={NotFound} />
        </Switch>
      </Router>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppInner />
      <Toaster />
    </QueryClientProvider>
  );
}
