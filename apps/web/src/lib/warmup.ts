import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api";

/** A moment after the app opens, quietly fetches the main pages and lists so the first tap on them is instant. */
export function useWarmUp() {
  const qc = useQueryClient();
  useEffect(() => {
    const t = setTimeout(() => {
      // A page that fails to preload is simply loaded again when it is opened.
      [() => import("../pages/Parties"), () => import("../pages/DesignBook"), () => import("../pages/DesignDetail"), () => import("../pages/Stock"), () => import("../pages/Billing"), () => import("../pages/Cashbook")].forEach((load) => load().catch(() => {}));
      qc.prefetchQuery({ queryKey: ["designs"], queryFn: api.designs.list });
      qc.prefetchQuery({ queryKey: ["stock"], queryFn: api.stock.list });
      qc.prefetchQuery({ queryKey: ["suppliers"], queryFn: api.suppliers.list });
    }, 1200);
    return () => clearTimeout(t);
  }, [qc]);
}
