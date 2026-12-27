import type { KeyboardEvent, MouseEvent } from "react";
import type { NavigateFunction } from "react-router-dom";

/** Makes a whole list row open something when tapped, not just the name. Buttons and links inside the row keep doing their own thing. */
export const ROW_CLICK = "cursor-pointer transition-colors hover:bg-surface-2";
export const rowLink = (nav: NavigateFunction, to: string) => ({
  role: "link" as const,
  tabIndex: 0,
  onClick: (e: MouseEvent<HTMLElement>) => { if (!(e.target as HTMLElement).closest("a,button,input,select,textarea,label")) nav(to); },
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (e.key === "Enter" && e.target === e.currentTarget) nav(to); },
});
/** Same, for a row that opens a form or a panel instead of a page. */
export const rowAction = (open: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: (e: MouseEvent<HTMLElement>) => { if (!(e.target as HTMLElement).closest("a,button,input,select,textarea,label")) open(); },
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (e.key === "Enter" && e.target === e.currentTarget) open(); },
});
