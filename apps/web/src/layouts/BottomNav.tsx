import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";
import clsx from "clsx";
import { MOBILE_MORE, MOBILE_PRIMARY, byPath, canSee, isActiveItem } from "./nav";
import { useAuth } from "../auth/AuthProvider";
import MoreSheet from "./MoreSheet";

export default function BottomNav() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { user } = useAuth();
  const moreActive = pathname.startsWith("/profile") || MOBILE_MORE.some((p) => isActiveItem(byPath(p), pathname));

  const base = "flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors";
  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 glass-strong border-t md:hidden print:!hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex h-16">
          {MOBILE_PRIMARY.map((to) => {
            const item = byPath(to);
            if (!canSee(item, user?.role)) return null;
            const active = isActiveItem(item, pathname);
            return (
              <Link key={to} to={to} aria-current={active ? "page" : undefined} className={clsx(base, active ? "text-accent" : "text-muted")}>
                <item.icon size={22} />
                {item.label}
              </Link>
            );
          })}
          <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={clsx(base, moreActive ? "text-accent" : "text-muted")}>
            <Menu size={22} />
            More
          </button>
        </div>
      </nav>
      {open && <MoreSheet onClose={() => setOpen(false)} />}
    </>
  );
}
