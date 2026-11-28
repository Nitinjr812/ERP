const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const money = (n: number) => inr.format(n);
export const num = (n: number) => new Intl.NumberFormat("en-IN").format(n);
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const inputDate = (iso?: string) => (iso ? iso.slice(0, 10) : "");
export const todayInput = () => new Date().toISOString().slice(0, 10);
