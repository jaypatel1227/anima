import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { todayISO } from "./date";

type Ctx = {
  date: string;
  setDate: (d: string) => void;
  toast: (msg: string) => void;
};
const AppCtx = createContext<Ctx>(null as never);

export function AppProvider({ children }: { children: ReactNode }) {
  const [date, setDate] = useState(todayISO());
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const toast = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 2200);
  }, []);
  // Roll "today" forward if the app stays open past midnight.
  useEffect(() => {
    let last = todayISO();
    const id = window.setInterval(() => {
      const t = todayISO();
      if (t !== last) {
        setDate((d) => (d === last ? t : d));
        last = t;
      }
    }, 60000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <AppCtx.Provider value={{ date, setDate, toast }}>
      {children}
      <AnimatePresence>
        {msg && (
          <motion.div
            className="toast"
            role="status"
            initial={{ opacity: 0, y: -6, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, x: "-50%" }}
            transition={{ duration: 0.15 }}
          >
            <Check size={14} className="accent" /> {msg}
          </motion.div>
        )}
      </AnimatePresence>
    </AppCtx.Provider>
  );
}
export const useApp = () => useContext(AppCtx);
