import { Hammer } from "lucide-react";

export default function PageStub({ title, phase }: { title: string; phase: string }) {
  return (
    <section>
      <h1 className="font-display text-3xl font-semibold">{title}</h1>
      <div className="mt-6 grid place-items-center glass rounded-2xl border border-dashed px-6 py-16 text-center">
        <Hammer size={28} className="text-muted" />
        <p className="mt-3 font-medium">{title} is not built yet</p>
        <p className="mt-1 max-w-sm text-sm text-muted">Planned for {phase}. The navigation, theme and layout around this page are already working.</p>
      </div>
    </section>
  );
}
