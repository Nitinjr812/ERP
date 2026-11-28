import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";
import clsx from "clsx";
import { MOBILE_MORE, MOBILE_PRIMARY, byPath } from "./nav";
import MoreSheet from "./MoreSheet";

export default function BottomNav() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const moreActive = MOBILE_MORE.some((p) => pathname.startsWith(p));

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
            const { label, icon: Icon, end } = byPath(to);
            return (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => clsx(base, isActive ? "text-accent" : "text-muted")}>
                <Icon size={22} />
                {to === "/" ? "Home" : label}
              </NavLink>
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
