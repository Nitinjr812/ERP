import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LogOut, Moon, Sun } from "lucide-react";
import { api } from "../api";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";
import { Badge, Panel } from "../components/ui";
import { btnG, btnP, Field, inp } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";

export const passwordRule = z.string().min(8, "Use at least 8 characters").regex(/[A-Za-z]/, "Include a letter").regex(/\d/, "Include a number");
const schema = z.object({ current: z.string().min(1, "Enter your current password"), next: passwordRule, confirm: z.string() }).refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
type F = z.infer<typeof schema>;

export default function Profile() {
  const { user, logout, branches } = useAuth();
  const { theme, toggle } = useTheme();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<F>({ resolver: zodResolver(schema) });
  const change = useAction((v: F) => api.auth.changePassword(user!.id, v.current, v.next), { keys: [["activity"]], ok: "Password changed", done: () => reset() });
  if (!user) return null;
  return (
    <div className="max-w-2xl space-y-5">
      <header><h1 className="text-3xl font-semibold tracking-tight">My profile</h1></header>
      <Panel title="Account">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted">Name</dt><dd>{user.name}</dd></div>
          <div><dt className="text-xs text-muted">Sign-in ID</dt><dd className="truncate">{user.email ?? user.username}</dd></div>
          <div><dt className="text-xs text-muted">Branch</dt><dd className="truncate">{user.role === "Super Admin" ? "All branches" : (branches.find((b) => b.id === user.branchId)?.name ?? "")}</dd></div>
          <div><dt className="text-xs text-muted">Role</dt><dd><Badge tone="muted">{user.role}</Badge></dd></div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={btnG} onClick={toggle}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}{theme === "dark" ? "Light theme" : "Dark theme"}</button>
          <button className={btnG} onClick={logout}><LogOut size={16} />Log out</button>
        </div>
      </Panel>
      <Panel title="Change password">
        <form className="space-y-4" onSubmit={handleSubmit((v) => change.mutate(v))} noValidate>
          <Field label="Current password" error={errors.current?.message}><input className={inp} type="password" autoComplete="current-password" {...register("current")} /></Field>
          <Field label="New password" error={errors.next?.message}><input className={inp} type="password" autoComplete="new-password" {...register("next")} /></Field>
          <Field label="Confirm new password" error={errors.confirm?.message}><input className={inp} type="password" autoComplete="new-password" {...register("confirm")} /></Field>
          <div className="flex justify-end"><button className={btnP} disabled={change.isPending}>Change password</button></div>
        </form>
      </Panel>
    </div>
  );
}
