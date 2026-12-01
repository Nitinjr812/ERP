import { Building2 } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";

/** Super Admins switch between branches here. Everyone else just sees which branch they are in. */
export default function BranchSwitcher() {
  const { user, branches, branchId, setBranch } = useAuth();
  const current = branches.find((b) => b.id === branchId);
  if (!user || !current) return null;
  const choices = branches.filter((b) => b.active || b.id === branchId);
  if (user.role === "Super Admin" && choices.length > 1) {
    return (
      <label className="flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2 text-sm">
        <Building2 size={15} className="shrink-0 text-muted" aria-hidden="true" />
        <select aria-label="Branch" value={branchId} onChange={(e) => setBranch(e.target.value)} className="h-9 max-w-[9.5rem] truncate bg-transparent text-sm font-medium outline-none sm:max-w-[14rem]">
          {choices.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
    );
  }
  return <span className="flex h-9 items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2.5 text-sm font-medium"><Building2 size={15} className="text-muted" aria-hidden="true" /><span className="max-w-[9.5rem] truncate sm:max-w-[14rem]">{current.name}</span></span>;
}
