import { useEffect } from "react";
import { NavLink } from "react-router-dom";
import { Download, LogOut, Moon, Sun, UserCircle } from "lucide-react";
import { MOBILE_MORE, byPath, canSee } from "./nav";
import { useTheme } from "../theme/ThemeProvider";
import { useAuth } from "../auth/AuthProvider";
import { useInstallPrompt } from "../lib/pwa";

export default function MoreSheet({ onClose }: { onClose: () => void }) {
  const { theme, toggle } = useTheme();
  const { user, logout } = useAuth();
  const { canInstall, install } = useInstallPrompt();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  const row = "flex h-12 w-full items-center gap-3 rounded-lg px-3 text-[15px] font-medium";

  return (
    <div className="fixed inset-0 z-50 md:hidden print:!hidden" role="dialog" aria-modal="true" aria-label="More">
      <div className="fade-in absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="glass-strong sheet-up absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t p-4" style={{ background: "color-mix(in srgb, var(--bg) 94%, transparent)", paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" />
        <ul className="space-y-1">
          {MOBILE_MORE.filter((to) => canSee(byPath(to), user?.role)).map((to) => {
            const { label, icon: Icon } = byPath(to);
            return (
              <li key={to}>
                <NavLink to={to} end={to === "/"} onClick={onClose} className={({ isActive }) => `${row} ${isActive ? "bg-surface-2 text-accent" : "text-fg"}`}>
                  <Icon size={20} />{to === "/users" ? "User Management" : label}
                </NavLink>
              </li>
            );
          })}
          <li><NavLink to="/profile" onClick={onClose} className={({ isActive }) => `${row} ${isActive ? "bg-surface-2 text-accent" : "text-fg"}`}><UserCircle size={20} />My profile</NavLink></li>
        </ul>
        <button type="button" onClick={toggle} className={`${row} mt-3 border border-border`}>
          {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}{theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        </button>
        {canInstall && <button type="button" onClick={() => { install(); onClose(); }} className={`${row} mt-2 border border-border`}><Download size={20} />Install app</button>}
        <button type="button" onClick={logout} className={`${row} mt-2 text-muted`}><LogOut size={20} />Log out{user ? ` (${user.name})` : ""}</button>
      </div>
    </div>
  );
}
