import { useRef } from "react";
import { ImagePlus, X } from "lucide-react";
import { readImage } from "../lib/files";
import { useToast } from "./ui/toast";

/** Up to `max` photos: shows each one with a remove button, and an add button until the limit is reached. */
export default function MultiPhoto({ value, onChange, max = 3, label = "Add photo" }: { value: string[]; onChange: (v: string[]) => void; max?: number; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        {value.map((src, i) => (
          <div key={`${i}-${src.slice(-12)}`} className="relative h-20 w-20 overflow-hidden rounded-xl border border-border">
            <img loading="lazy" decoding="async" src={src} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
            <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white"><X size={14} /></button>
          </div>
        ))}
        {value.length < max && (
          <button type="button" onClick={() => ref.current?.click()} aria-label={label} className="grid h-20 w-20 place-items-center rounded-xl border border-dashed border-border text-muted hover:bg-surface-2"><ImagePlus size={22} /></button>
        )}
      </div>
      <p className="mt-1.5 text-xs text-muted">{value.length} of {max} photos. They are resized automatically.</p>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (!f) return;
        try { onChange([...value, await readImage(f)]); } catch (err) { toast(err instanceof Error ? err.message : "Upload failed.", "bad"); }
      }} />
    </div>
  );
}
