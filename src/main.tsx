import { WalletRequests } from "@/pages/wallet-requests";
import { BuyerTransfersPage } from "@/pages/buyer-transfers";
import { PaymentExceptionsPage } from "@/pages/payment-exceptions";
import React from "react";
import ReactDOM from "react-dom/client";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Route,
  RouterProvider,
} from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/query";
import { AuthProvider } from "@/auth/auth";
import { ProtectedLayout } from "@/components/layout";
import { LoginPage } from "@/pages/login";
import { DashboardPage } from "@/pages/dashboard";
import { SupportPage } from "@/pages/support";
import { MaintenancePage } from "@/pages/maintenance";
import { ConsentPage } from "@/pages/consents";
import "./index.css";

const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route
          path="/categories"
          lazy={async () => ({
            Component: (await import("@/pages/categories")).CategoriesPage,
          })}
        />
        <Route
          path="/categories/:categoryId/products"
          lazy={async () => ({
            Component: (await import("@/pages/category-products"))
              .CategoryProductsPage,
          })}
        />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/seller-support" element={<SupportPage key="seller" seller />} />
        <Route path="/sellers" lazy={async () => ({
          Component: (await import("@/pages/sellers")).SellersPage,
        })} />
        <Route path="/sellers/:sellerId" lazy={async () => ({
          Component: (await import("@/pages/sellers")).SellerProfilePage,
        })} />
        <Route path="/orders" lazy={async () => ({
          Component: (await import("@/pages/orders")).OrdersPage,
        })} />
        <Route path="/delivery-exceptions" element={<PaymentExceptionsPage key="delivery" delivery />} />
        <Route path="/payment-exceptions" element={<PaymentExceptionsPage />} />
        {(__API_ENV__ !== "stg" || import.meta.env.VITE_STG_TRANSFERS === "true") && <Route path="/buyer-transfers" element={<BuyerTransfersPage />} />}
        <Route path="/deposits" element={<WalletRequests key="deposits" direction="deposit" />} />
        <Route path="/withdrawals" element={<WalletRequests key="withdrawals" direction="withdrawal" />} />
        <Route path="/maintenance" element={<MaintenancePage />} />
        <Route path="/consents" element={<ConsentPage />} />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </>,
  ),
);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
