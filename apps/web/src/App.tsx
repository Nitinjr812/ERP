import { Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./layouts/AppShell";
import PageStub from "./pages/PageStub";
import Parties from "./pages/Parties";
import StockItem from "./pages/StockItem";
import Cashbook from "./pages/Cashbook";
import PurchaseForm from "./pages/PurchaseForm";
import PurchaseDetail from "./pages/PurchaseDetail";
import CustomerProfile from "./pages/CustomerProfile";
import SupplierProfile from "./pages/SupplierProfile";
import DesignBook from "./pages/DesignBook";
import DesignDetail from "./pages/DesignDetail";
import Stock from "./pages/Stock";
import Billing from "./pages/Billing";
import InvoiceEditor from "./pages/InvoiceEditor";
import InvoiceDetail from "./pages/InvoiceDetail";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";
import Users from "./pages/Users";
import Branches from "./pages/Branches";
import Employees from "./pages/Employees";
import Attendance from "./pages/Attendance";
import Profile from "./pages/Profile";
import { ForgotPassword, Login, ResetPassword } from "./pages/AuthPages";
import { RequireAuth } from "./auth/AuthProvider";

export default function App() {
  return (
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
  );
}
