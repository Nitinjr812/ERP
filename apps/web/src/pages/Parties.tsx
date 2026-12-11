import { useSearchParams } from "react-router-dom";
import { Truck, Users } from "lucide-react";
import CheckInCard from "../components/CheckInCard";
import Customers from "./Customers";
import Suppliers from "./Suppliers";

/** Customers and suppliers in one place. The tab is kept in the address (?tab=suppliers), so Back from a profile returns to the same list. */
export default function Parties() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "suppliers" ? "suppliers" : "customers";
  const tabs = [["customers", "Customers", Users], ["suppliers", "Suppliers", Truck]] as const;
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
      {tab === "customers" ? <Customers embedded /> : <Suppliers embedded />}
    </div>
  );
}
