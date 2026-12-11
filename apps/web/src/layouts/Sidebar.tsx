import { Link, useLocation } from "react-router-dom";
import clsx from "clsx";
import { NAV, canSee, isActiveItem } from "./nav";
import { useAuth } from "../auth/AuthProvider";

export default function Sidebar({ collapsed, width, onNavigate }: { collapsed: boolean; width?: string; onNavigate?: () => void }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  return (
    <aside
      className="glass fixed inset-y-0 left-0 z-30 hidden flex-col border-r transition-[width] duration-200 md:flex print:!hidden"
      style={{ width: width ?? "var(--sb-w)" }}
      aria-label="Primary"
    >
      <div className="flex h-16 items-center gap-3 border-b border-border px-5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-accent font-display text-base font-semibold text-accent-fg">D</span>
        {!collapsed && <span className="font-display text-lg font-semibold">Design Book</span>}
      </div>
      <nav className="flex-1 space-y-1 p-3">
        {NAV.filter((n) => canSee(n, user?.role)).map((item) => {
          const { to, label, icon: Icon } = item, isActive = isActiveItem(item, pathname);
          return (
          <Link
            key={to}
            to={to}
            aria-label={label}
            aria-current={isActive ? "page" : undefined}
            onClick={onNavigate}
            className={clsx("group relative flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors", isActive ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg")}
          >
            {(
              <>
                {isActive && <span className="absolute -left-3 h-5 w-1 rounded-r bg-accent" />}
                <Icon size={20} className={clsx("shrink-0", isActive && "text-accent")} />
                {!collapsed && <span className="truncate">{label}</span>}
                {collapsed && (
                  <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-md border border-border bg-surface px-2.5 py-1 text-xs text-fg opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{label}</span>
                )}
              </>
            )}
          </Link>
          );
        })}
      </nav>
    </aside>
  );
}
