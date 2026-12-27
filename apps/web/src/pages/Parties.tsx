import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Truck, Users } from "lucide-react";
import { api } from "../api";
import CheckInCard from "../components/CheckInCard";
import { SummaryStrip } from "../components/ui/report";
import { money } from "../lib/format";
import Customers from "./Customers";
import Suppliers from "./Suppliers";

/** Customers and suppliers in one place. The tab is kept in the address (?tab=suppliers), so Back from a profile returns to the same list. */
export default function Parties() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "suppliers" ? "suppliers" : "customers";
  const customers = useQuery({ queryKey: ["customers"], queryFn: api.customers.list });
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: api.suppliers.list });
  // Like a khata book: a customer who owes us, or a supplier we paid in advance, is "you will get"; a supplier we owe, or a customer who paid in advance, is "you will give".
  const pos = (n: number) => Math.max(0, n), neg = (n: number) => Math.max(0, -n);
  const toGet = (customers.data ?? []).reduce((s, c) => s + pos(c.outstanding), 0) + (suppliers.data ?? []).reduce((s, x) => s + neg(x.outstanding), 0);
  const toGive = (suppliers.data ?? []).reduce((s, x) => s + pos(x.outstanding), 0) + (customers.data ?? []).reduce((s, c) => s + neg(c.outstanding), 0);
  const tabs = [["customers", "Customers", Users], ["suppliers", "Suppliers", Truck]] as const;
  // Both totals stay on screen in either tab, like the top of a khata book.
  const summary = <SummaryStrip reportsTo={`/reports?tab=${tab}`} items={[{ label: "You will give", value: money(toGive), tone: "bad" }, { label: "You will get", value: money(toGet), tone: "ok" }]} />;
  return (
    <div className="space-y-5">
      <CheckInCard />
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Parties</h1>
        <p className="text-sm text-muted">The people you sell to and the people who work for you.</p>
      </header>
      <div className="glass inline-flex rounded-xl border p-1" role="tablist" aria-label="Parties">
        {tabs.map(([key, label, Icon]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setParams(key === "customers" ? {} : { tab: key }, { replace: true })}
            className={`flex h-10 items-center gap-2 rounded-lg px-5 text-sm font-medium ${tab === key ? "bg-accent text-accent-fg" : "text-muted"}`}>
            <Icon size={16} />{label}
          </button>
        ))}
      </div>
      {tab === "customers" ? <Customers embedded summary={summary} /> : <Suppliers embedded summary={summary} />}
    </div>
  );
}
