import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../api";
import { btnG, inp } from "./ui/kit";
import { useAction } from "./ui/toast";

/** "+ New category" right under a category dropdown, so a category can be created while adding the supplier or stock item. */
export default function NewCategory({ kind, onCreated }: { kind: "supplier" | "stock"; onCreated: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const add = useAction((n: string) => (kind === "supplier" ? api.suppliers.addCategory(n) : api.stock.addCategory(n)), {
    keys: [[`${kind}-categories`]], ok: "Category added",
    done: (created) => { onCreated(typeof created === "string" && created ? created : name.trim()); setName(""); setOpen(false); },
  });
  if (!open) return <button type="button" className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline" onClick={() => setOpen(true)}><Plus size={12} />New category</button>;
  const submit = () => { if (name.trim()) add.mutate(name.trim()); };
  return (
    <div className="mt-2 flex gap-2">
      <input autoFocus className={inp} placeholder="New category name" aria-label="New category name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
      <button type="button" className={btnG} disabled={!name.trim() || add.isPending} onClick={submit}>Add</button>
    </div>
  );
}
