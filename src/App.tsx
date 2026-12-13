import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import type { Locale } from "@/i18n/config";
import { lazyPage, useHydrated } from "@/lib/hydration";
import DesignRoute from "@/pages/DesignRoute";
import SeoHeadSync from "@/seo/SeoHeadSync";
import { pagesInBuild, type PageId } from "@/seo/routes";
import MetaPixelPageViews from "@/components/MetaPixelPageViews";
import ScrollToTop from "@/components/ScrollToTop";
import ThreadDyes from "@/components/ThreadDyes";
import AuthProvider from "@/features/auth/AuthProvider";
import I18nProvider from "@/i18n/I18nProvider";
import CartProvider from "@/features/cart/CartProvider";
import SupportWidget from "@/features/support/SupportWidget";
import { ROUTES } from "@/lib/routes";
import LandingPage from "@/pages/LandingPage";
import NotFoundPage from "@/pages/NotFoundPage";

const CartPage = lazy(() => import("@/pages/CartPage"));
const AuthPage = lazy(() => import("@/pages/AuthPage"));
const CheckoutPage = lazy(() => import("@/pages/CheckoutPage"));
const OrderConfirmedPage = lazy(() => import("@/pages/OrderConfirmedPage"));
const CashPaymentPage = lazy(() => import("@/pages/CashPaymentPage"));
const MyGroupsPage = lazy(() => import("@/pages/MyGroupsPage"));
const GroupPage = lazy(() => import("@/pages/GroupPage"));
const GroupJoinPage = lazy(() => import("@/pages/GroupJoinPage"));
const AdminOrdersPage = lazy(() => import("@/pages/AdminOrdersPage"));
const AdminOrderPage = lazy(() => import("@/pages/AdminOrderPage"));
const AdminPaymentsPage = lazy(() => import("@/pages/AdminPaymentsPage"));
const AdminSupportPage = lazy(() => import("@/pages/AdminSupportPage"));

/** The content pages (senior jackets, size guide, FAQ…): one chunk, preloaded before hydration. */
export const ContentPage = lazyPage<{ id: PageId }>(() => import("@/pages/ContentPage"));

/** Content routes: every public page except the homepage and the configurator, in both languages. */
const CONTENT_ROUTES = pagesInBuild().filter((p) => p.id !== "home" && p.id !== "design");

/**
 * The whole site inside a router: BrowserRouter in the browser (App below), StaticRouter when
 * scripts/seo/prerender.mjs renders the public pages to HTML (entry-server.tsx).
 *
 * Public pages answer at /x (Arabic) and /en/x (English) through one route each ("/en?/x"), so
 * the language switch never remounts a page (the configurator keeps its state).
 */
export function AppShell({ initialLocale }: { initialLocale?: Locale }) {
  return (
    <I18nProvider initialLocale={initialLocale}>
      <AuthProvider>
      <CartProvider>
        <ScrollToTop />
        <MetaPixelPageViews />
        <ThreadDyes />
        <Suspense fallback={<div className="min-h-screen bg-jk-canvas" />}>
          <Routes>
            <Route path="/en?" element={<LandingPage />} />
            <Route path="/en?/design" element={<DesignRoute />} />
            {CONTENT_ROUTES.map((p) => (
              <Route key={p.id} path={`/en?${p.path}`} element={<ContentPage id={p.id} />} />
            ))}
            <Route path={ROUTES.cart} element={<CartPage />} />
            <Route path={ROUTES.auth} element={<AuthPage />} />
            <Route path={ROUTES.checkout} element={<CheckoutPage />} />
            <Route path={`${ROUTES.order}/:orderId`} element={<OrderConfirmedPage />} />
            <Route path={ROUTES.cashPayment} element={<CashPaymentPage />} />
            <Route path={`${ROUTES.cashPayment}/verify/:token`} element={<CashPaymentPage />} />
            <Route path={ROUTES.groups} element={<MyGroupsPage />} />
            <Route path={`${ROUTES.groups}/:groupId`} element={<GroupPage />} />
            <Route path={`${ROUTES.join}/:token`} element={<GroupJoinPage />} />
            <Route path={ROUTES.admin} element={<Navigate to={ROUTES.adminOrders} replace />} />
            <Route path={ROUTES.adminOrders} element={<AdminOrdersPage />} />
            <Route path={`${ROUTES.adminOrders}/:orderId`} element={<AdminOrderPage />} />
            <Route path={ROUTES.adminPayments} element={<AdminPaymentsPage />} />
            <Route path={ROUTES.adminSupport} element={<AdminSupportPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
        <SeoHeadSync />
        <ClientSupportWidget />
      </CartProvider>
      </AuthProvider>
    </I18nProvider>
  );
}

/** The support chat reads browser storage: it appears once the page is live (never in prerendered HTML). */
function ClientSupportWidget() {
  return useHydrated() ? <SupportWidget /> : null;
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
