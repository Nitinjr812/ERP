import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./layouts/AppShell";
import PageStub from "./pages/PageStub";
const Parties = lazy(() => import("./pages/Parties"));
const StockItem = lazy(() => import("./pages/StockItem"));
const Cashbook = lazy(() => import("./pages/Cashbook"));
const PurchaseForm = lazy(() => import("./pages/PurchaseForm"));
const PurchaseDetail = lazy(() => import("./pages/PurchaseDetail"));
const CustomerProfile = lazy(() => import("./pages/CustomerProfile"));
const SupplierProfile = lazy(() => import("./pages/SupplierProfile"));
const DesignBook = lazy(() => import("./pages/DesignBook"));
const DesignDetail = lazy(() => import("./pages/DesignDetail"));
const Stock = lazy(() => import("./pages/Stock"));
const Billing = lazy(() => import("./pages/Billing"));
const InvoiceEditor = lazy(() => import("./pages/InvoiceEditor"));
const InvoiceDetail = lazy(() => import("./pages/InvoiceDetail"));
const Reports = lazy(() => import("./pages/Reports"));
const Settings = lazy(() => import("./pages/Settings"));
const Users = lazy(() => import("./pages/Users"));
const Branches = lazy(() => import("./pages/Branches"));
const Employees = lazy(() => import("./pages/Employees"));
const Attendance = lazy(() => import("./pages/Attendance"));
const Profile = lazy(() => import("./pages/Profile"));
const auth = () => import("./pages/AuthPages");
const Login = lazy(() => auth().then((m) => ({ default: m.Login })));
const ForgotPassword = lazy(() => auth().then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => auth().then((m) => ({ default: m.ResetPassword })));
import { RequireAuth } from "./auth/AuthProvider";

export default function App() {
  return (
    <Suspense fallback={null}>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route index element={<Navigate to="/parties" replace />} />
        <Route path="parties" element={<Parties />} />
        <Route path="customers" element={<Navigate to="/parties" replace />} />
        <Route path="customers/:id" element={<CustomerProfile />} />
        <Route path="suppliers" element={<Navigate to="/parties?tab=suppliers" replace />} />
        <Route path="suppliers/:id" element={<SupplierProfile />} />
        <Route path="designs" element={<DesignBook />} />
        <Route path="designs/:id" element={<DesignDetail />} />
        <Route path="stock" element={<Stock />} />
        <Route path="stock/:id" element={<StockItem />} />
        <Route path="cashbook" element={<Cashbook />} />
        <Route path="billing" element={<Billing />} />
        <Route path="billing/purchase/new" element={<PurchaseForm />} />
        <Route path="billing/purchase/:id" element={<PurchaseDetail />} />
        <Route path="billing/new" element={<InvoiceEditor />} />
        <Route path="billing/:id" element={<InvoiceDetail />} />
        <Route path="billing/:id/edit" element={<InvoiceEditor />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<Settings />} />
        <Route path="users" element={<Users />} />
        <Route path="branches" element={<Branches />} />
        <Route path="employees" element={<Employees />} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<PageStub title="Page not found" phase="no phase" />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
