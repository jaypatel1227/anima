import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import { useQuery } from "convex/react";
import { BarChart3, CalendarDays, Dumbbell, Scale, Settings as Cog, Utensils } from "lucide-react";
import { api } from "../convex/_generated/api";
import { Analytics } from "./pages/Analytics";
import { todayISO } from "./lib/date";
import { Auth, clearGooglePending } from "./pages/Auth";
import { useEffect } from "react";
import { Food } from "./pages/Food";
import { Settings } from "./pages/Settings";
import { Today } from "./pages/Today";
import { Weight } from "./pages/Weight";
import { Workouts } from "./pages/Workouts";
import { navigate, useRoute, type Route } from "./lib/router";
import { AppProvider } from "./lib/state";
import { Wordmark } from "./components/Brand";
import { useScene } from "./lib/scene";

const TABS: { id: Route; label: string; icon: typeof Cog }[] = [
  { id: "today", label: "Today", icon: CalendarDays },
  { id: "food", label: "Food", icon: Utensils },
  { id: "workouts", label: "Workouts", icon: Dumbbell },
  { id: "weight", label: "Weight", icon: Scale },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Cog },
];

export default function App() {
  return (
    <>
      <AuthLoading>
        <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
          <span className="spinner" aria-label="Loading" />
        </div>
      </AuthLoading>
      <Unauthenticated>
        <Auth />
      </Unauthenticated>
      <Authenticated>
        <AppProvider>
          <Shell />
        </AppProvider>
      </Authenticated>
    </>
  );
}

function Shell() {
  const route = useRoute();
  useEffect(clearGooglePending, []);
  useScene(route === "today" ? "ambient" : "focus");
  const Page = { today: Today, food: Food, weight: Weight, workouts: Workouts, analytics: Analytics, settings: Settings }[route];
  // Analytics only joins the nav once there is something worth analysing
  // (thresholds in convex/analytics.ts). A direct /analytics link still works.
  const avail = useQuery(api.analytics.available, { today: todayISO() });
  const tabs = TABS.filter((t) => t.id !== "analytics" || avail?.any || route === "analytics");
  return (
    <div className={`shell scene-${route === "today" ? "ambient" : "focus"}`}>
      <aside className="sidebar" aria-label="Main">
        <div className="side-brand"><Wordmark size={24} /></div>
        <nav className="vstack" style={{ gap: 2 }}>
          {tabs.map((t) => (
            <button key={t.id} className="side-link" aria-current={route === t.id ? "page" : undefined} onClick={() => navigate(t.id)}>
              <t.icon size={16} strokeWidth={1.75} /> {t.label}
            </button>
          ))}
        </nav>
      </aside>
      <main className="main">
        <Page key={route} />
      </main>
      <nav className="tabbar" aria-label="Main" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((t) => (
          <button key={t.id} className="tab" aria-current={route === t.id ? "page" : undefined} onClick={() => navigate(t.id)}>
            <t.icon size={20} strokeWidth={route === t.id ? 2 : 1.6} />
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
