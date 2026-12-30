import { Suspense, useEffect, useState, type CSSProperties } from "react";
import { useWarmUp } from "../lib/warmup";
import { Skeleton } from "../components/ui";
import { Link, Outlet } from "react-router-dom";
import { Download, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun, WifiOff } from "lucide-react";
import Sidebar from "./Sidebar";
import BottomNav from "./BottomNav";
import { useTheme } from "../theme/ThemeProvider";
import { useAuth } from "../auth/AuthProvider";
import { useMediaQuery } from "../lib/useMediaQuery";
import { useInstallPrompt, useOnline } from "../lib/pwa";
import BranchSwitcher from "../components/BranchSwitcher";

const KEY = "erp.sidebar.collapsed";
const icon = "grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg";

export default function AppShell() {
  const { theme, toggle } = useTheme();
  const { user, logout } = useAuth();
  const online = useOnline();
  useWarmUp();
  const { canInstall, install } = useInstallPrompt();
  const isTablet = useMediaQuery("(min-width: 768px) and (max-width: 1023px)");
  const [rail, setRail] = useState(false);
  const [pref, setPref] = useState(() => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem(KEY, pref ? "1" : "0"); } catch {} }, [pref]);
  useEffect(() => { if (!isTablet) setRail(false); }, [isTablet]);

  // Tablets get the icon rail (expandable as an overlay); desktops honour the saved preference.
  const collapsed = isTablet || pref;
  const style = { "--sb-w": collapsed ? "72px" : "248px" } as CSSProperties;

  return (
    <div style={style} className="relative min-h-full">
      <div className="ambient print:!hidden" aria-hidden="true" />
      <Sidebar collapsed={collapsed} />
      {isTablet && rail && (
        <>
          <div className="fade-in fixed inset-0 z-[25] bg-black/40 print:!hidden" onClick={() => setRail(false)} />
          <Sidebar collapsed={false} width="248px" onNavigate={() => setRail(false)} />
        </>
      )}
      <div className="relative z-10 transition-[padding] duration-200 md:pl-[var(--sb-w)] print:!pl-0">
        {!online && (
          <div role="status" className="flex items-center gap-2 bg-[var(--bad)] px-4 py-2 text-sm font-medium text-white print:!hidden">
            <WifiOff size={16} />You are offline. Billing, stock and payments need a connection, so saving is paused.
          </div>
        )}
        <header
          className="glass-strong sticky top-0 z-20 flex items-center justify-between border-b px-4 md:px-8 print:!hidden"
          style={{ paddingTop: "env(safe-area-inset-top)", height: "calc(4rem + env(safe-area-inset-top))" }}
        >
          <div className="flex items-center gap-3">
            {isTablet
              ? <button type="button" onClick={() => setRail((r) => !r)} aria-label="Open menu" className={icon}><Menu size={20} /></button>
              : <button type="button" onClick={() => setPref((c) => !c)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className={`${icon} hidden md:grid`}>{collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}</button>}
            <span className="font-display text-lg font-semibold md:hidden">Design Book</span>
            <div className="md:hidden"><BranchSwitcher /></div>
          </div>
          <div className="hidden items-center gap-1 md:flex">
            <div className="mr-2"><BranchSwitcher /></div>
            <Link to="/profile" className="mr-2 text-right leading-tight">
              <span className="block text-sm font-medium">{user?.name}</span>
              <span className="block text-xs text-muted">{user?.role}</span>
            </Link>
            {canInstall && <button type="button" onClick={install} aria-label="Install app" title="Install app" className={icon}><Download size={20} /></button>}
            <button type="button" onClick={toggle} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} className={icon}>{theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}</button>
            <button type="button" onClick={logout} aria-label="Log out" className={icon}><LogOut size={20} /></button>
          </div>
        </header>
        <main className="px-4 py-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:px-8 md:pb-10 print:!p-0">
          <Suspense fallback={<Skeleton className="h-64" />}><Outlet /></Suspense>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
