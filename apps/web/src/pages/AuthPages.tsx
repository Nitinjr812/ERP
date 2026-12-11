import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, Info, Loader2, MailCheck } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { api } from "../api";
import { passwordRule } from "./Profile";
import { useAction } from "../components/ui/toast";

const field = "h-11 w-full rounded-lg border border-border bg-surface-2 px-3 text-sm outline-none placeholder:text-muted focus:border-accent";
const btn = "flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-semibold text-accent-fg disabled:opacity-60";

function AuthLayout({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="relative grid min-h-full place-items-center p-4" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
      <div className="ambient" aria-hidden="true" />
      <div className="glass-strong relative z-10 w-full max-w-sm rounded-3xl border p-7">
        <span className="mb-5 grid h-11 w-11 place-items-center rounded-xl bg-accent text-lg font-bold text-accent-fg">D</span>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mb-6 mt-1 text-sm text-muted">{sub}</p>
        {children}
      </div>
    </div>
  );
}

const loginSchema = z.object({
  login: z.string().trim().min(2, "Enter your email or username"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});
type LoginForm = z.infer<typeof loginSchema>;

export function Login() {
  const { login, user } = useAuth();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/parties";
  const [show, setShow] = useState(false);
  const options = useQuery({ queryKey: ["auth-options"], queryFn: api.auth.options, staleTime: 5 * 60_000 });
  const [error, setError] = useState("");
  const [expired] = useState(() => sessionStorage.getItem("erp.expired") === "1");
  useEffect(() => { sessionStorage.removeItem("erp.expired"); }, []);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  if (user) return <Navigate to={from} replace />;
  const submit = handleSubmit(async (v) => {
    setError("");
    try { await login(v.login, v.password); nav(from, { replace: true }); }
    catch (e) { setError(e instanceof Error ? e.message : "Sign in failed. Try again."); }
  });

  return (
    <AuthLayout title="Sign in" sub="Use your work account to open the Design Book.">
      {expired && <p role="status" className="mb-4 rounded-lg border border-border px-3 py-2 text-sm">Your session expired because of inactivity. Please sign in again.</p>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <input className={field} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Email or username" {...register("login")} />
          {errors.login && <p className="mt-1 text-xs" style={{ color: "var(--bad)" }}>{errors.login.message}</p>}
        </div>
        <div>
          <div className="relative">
            <input className={field} type={show ? "text" : "password"} autoComplete="current-password" placeholder="Password" {...register("password")} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-3 top-3 text-muted">
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {errors.password && <p className="mt-1 text-xs" style={{ color: "var(--bad)" }}>{errors.password.message}</p>}
        </div>
        {error && <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>{error}</p>}
        <button className={btn} disabled={isSubmitting}>{isSubmitting && <Loader2 size={16} className="animate-spin" />}Sign in</button>
        {options.data?.emailReset
          ? <Link to="/forgot-password" className="block text-center text-sm text-muted hover:text-fg">Forgot password?</Link>
          : <p className="text-center text-xs text-muted">Forgot your password? Ask your manager or admin to set a new one for you.</p>}
      </form>
    </AuthLayout>
  );
}

export function ForgotPassword() {
  const [sent, setSent] = useState(false);
  const options = useQuery({ queryKey: ["auth-options"], queryFn: api.auth.options, staleTime: 5 * 60_000 });
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>({
    resolver: zodResolver(z.object({ email: z.string().email("Enter a valid email address") })),
  });
  return (
    <AuthLayout title="Reset password" sub={options.data?.emailReset === false ? "Ask your manager or admin." : "We'll email you a link to choose a new password."}>
      {options.data?.emailReset === false ? (
        <div className="space-y-4 text-sm">
          <p className="flex gap-2"><Info size={18} className="mt-0.5 shrink-0 text-muted" /><span>Password reset by email is not switched on here. Ask your manager (or the Super Admin) to set a new password for you. They can do it in a few seconds, and you can change it again yourself under your profile after you sign in.</span></p>
          <Link to="/login" className={btn}>Back to sign in</Link>
        </div>
      ) : sent ? (
        <div className="text-center">
          <MailCheck className="mx-auto" size={32} />
          <p className="mt-3 text-sm">If an account exists for that email, a reset link is on its way.</p>
          <Link to="/login" className={clsx(btn, "mt-4")}>Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit(async (v) => { await api.auth.forgotPassword(v.email); setSent(true); })} className="space-y-4" noValidate>
          <div>
            <input className={field} type="email" placeholder="Email" {...register("email")} />
            {errors.email && <p className="mt-1 text-xs" style={{ color: "var(--bad)" }}>{errors.email.message}</p>}
          </div>
          <button className={btn} disabled={isSubmitting}>{isSubmitting && <Loader2 size={16} className="animate-spin" />}Send reset link</button>
          <Link to="/login" className="block text-center text-sm text-muted hover:text-fg">Back to sign in</Link>
        </form>
      )}
    </AuthLayout>
  );
}

const resetSchema = z.object({ next: passwordRule, confirm: z.string() }).refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
type ResetForm = z.infer<typeof resetSchema>;

export function ResetPassword() {
  const [sp] = useSearchParams();
  const token = sp.get("token") ?? "";
  const nav = useNavigate();
  const { register, handleSubmit, formState: { errors } } = useForm<ResetForm>({ resolver: zodResolver(resetSchema) });
  const reset = useAction((v: ResetForm) => api.auth.resetPassword(token, v.next), { keys: [], ok: "Password updated. Sign in with your new password.", done: () => nav("/login", { replace: true }) });
  if (!token) {
    return <AuthLayout title="Link not valid" sub="This reset link is invalid or has expired."><Link to="/forgot-password" className={btn}>Request a new link</Link></AuthLayout>;
  }
  return (
    <AuthLayout title="Choose a new password" sub="Use at least 8 characters with a letter and a number.">
      <form onSubmit={handleSubmit((v) => reset.mutate(v))} className="space-y-4" noValidate>
        <div><input className={field} type="password" autoComplete="new-password" placeholder="New password" {...register("next")} />{errors.next && <p className="mt-1 text-xs" style={{ color: "var(--bad)" }}>{errors.next.message}</p>}</div>
        <div><input className={field} type="password" autoComplete="new-password" placeholder="Confirm password" {...register("confirm")} />{errors.confirm && <p className="mt-1 text-xs" style={{ color: "var(--bad)" }}>{errors.confirm.message}</p>}</div>
        <button className={btn} disabled={reset.isPending}>{reset.isPending && <Loader2 size={16} className="animate-spin" />}Update password</button>
      </form>
    </AuthLayout>
  );
}
