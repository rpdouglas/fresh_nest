import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import Layout from '@/components/layout/Layout'
import { CORNWALL_ON, AKWESASNE, SNYE_QC, LONG_SAULT, MORRISBURG } from '@/lib/data/locationData'
import { SERVICE_CONFIG_MAP } from '@/lib/data/serviceData'
import CustomerPortalLayout from '@/components/layout/CustomerPortalLayout'
import { CustomerProtectedRoute } from '@/components/layout/CustomerProtectedRoute'
import { CustomerAuthProvider } from '@/components/layout/CustomerAuthContext'
import PageLoader from '@/components/common/PageLoader'
import ErrorBoundary from '@/components/common/ErrorBoundary'
import { SHOW_GALLERY, SHOW_REVIEWS } from '@/lib/config'

const Home                 = lazy(() => import('@/pages/Home'))
const Gallery              = lazy(() => import('@/pages/Gallery'))
const LocationPage         = lazy(() => import('@/pages/LocationPage'))
const LocationsOverview    = lazy(() => import('@/pages/LocationsOverview'))
const FaqPage              = lazy(() => import('@/pages/FaqPage'))
const BookingPage          = lazy(() => import('@/pages/BookingPage'))
const AirbnbTurnoverPage   = lazy(() => import('@/pages/AirbnbTurnoverPage'))
const ServicePage          = lazy(() => import('@/pages/ServicePage'))
const ServicesOverview     = lazy(() => import('@/pages/ServicesOverview'))
const ThankYouPage         = lazy(() => import('@/pages/ThankYouPage'))
const AdminLayout          = lazy(() => import('@/components/admin/layout/AdminLayout'))
const AdminHomePage        = lazy(() => import('@/components/admin/home/AdminHomePage'))
const AdminLeadsPage       = lazy(() => import('@/pages/admin/AdminLeadsPage'))
const AdminBookingsPage    = lazy(() => import('@/pages/admin/AdminBookingsPage'))
const AdminAgreementsPage  = lazy(() => import('@/pages/admin/AdminAgreementsPage'))
const AdminReviewsPage     = lazy(() => import('@/pages/admin/AdminReviewsPage'))
const AdminGalleryPage     = lazy(() => import('@/pages/admin/AdminGalleryPage'))
const AdminReportsPage     = lazy(() => import('@/pages/admin/AdminReportsPage'))
const AdminDispatchPage    = lazy(() => import('@/pages/admin/AdminDispatchPage'))
const AdminStaffPage       = lazy(() => import('@/pages/admin/AdminStaffPage'))
const AdminChecklistsPage  = lazy(() => import('@/pages/admin/AdminChecklistsPage'))
const AdminPayRatesPage    = lazy(() => import('@/pages/admin/AdminPayRatesPage'))
const AdminSettingsPage    = lazy(() => import('@/pages/admin/AdminSettingsPage'))
const AdminTeamPage        = lazy(() => import('@/pages/admin/AdminTeamPage'))
const AdminAuditPage       = lazy(() => import('@/pages/admin/AdminAuditPage'))
const AgreementPage        = lazy(() => import('@/pages/AgreementPage'))
const Blog                 = lazy(() => import('@/pages/Blog'))
const BlogPost             = lazy(() => import('@/pages/BlogPost'))
const LeaveReviewPage      = lazy(() => import('@/pages/LeaveReviewPage'))
const ReviewsPage          = lazy(() => import('@/pages/ReviewsPage'))
const AboutPage            = lazy(() => import('@/pages/AboutPage'))
const CareersPage          = lazy(() => import('@/pages/CareersPage'))
const PrivacyPage          = lazy(() => import('@/pages/PrivacyPage'))
const OfflinePage          = lazy(() => import('@/pages/OfflinePage'))
const NotFoundPage         = lazy(() => import('@/pages/NotFoundPage'))
const LoginPage            = lazy(() => import('@/pages/customer/LoginPage'))
const LoginConfirmPage     = lazy(() => import('@/pages/customer/LoginConfirmPage'))
const CustomerBookingsPage = lazy(() => import('@/pages/customer/CustomerBookingsPage'))
const CustomerUpcomingPage = lazy(() => import('@/pages/customer/CustomerUpcomingPage'))
const CustomerProfilePage  = lazy(() => import('@/pages/customer/CustomerProfilePage'))

/**
 * React Router v6 browser router.
 * All routes are nested under the root Layout (Navbar + Footer).
 *
 * Route inventory:
 *  /                        — Hero + homepage sections
 *  /services                — Services Grid
 *  /services/:service       — Individual service pages
 *  /services/airbnb-turnover— Airbnb Turnover (Gallagher P6)
 *  /locations               — Service Areas
 *  /locations/:location     — Individual location pages
 *  /locations/akwesasne     — (Kahnawà:ke P4)
 *  /locations/snye-qc       — (Sophie P5)
 *  /pricing                 — Redirects to /booking (P3-E29: no public pricing)
 *  /faq                     — FAQ
 *  /gallery                 — Before/After Gallery
 *  /booking                 — Multi-Step Booking Form
 *  /thank-you               — Thank You page
 *  /about                   — How It Works + About
 *  /reviews                 — Reviews
 *  /privacy                 — Static privacy policy
 *  /admin                   — Admin Dashboard
 *  *                        — Not found (noindex)
 */
const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      // ── Core pages ──
      { index: true, element: <Home /> },

      // ── Services ──
      { path: 'services',                     element: <ServicesOverview /> },
      { path: 'services/airbnb-turnover',     element: <AirbnbTurnoverPage /> },
      { path: 'services/standard-cleaning',   element: <ServicePage config={SERVICE_CONFIG_MAP.standard} /> },
      { path: 'services/deep-cleaning',       element: <ServicePage config={SERVICE_CONFIG_MAP.deep} /> },
      { path: 'services/move-out-cleaning',   element: <ServicePage config={SERVICE_CONFIG_MAP.moveout} /> },
      { path: 'services/post-construction',   element: <ServicePage config={SERVICE_CONFIG_MAP.postconstruction} /> },
      { path: 'services/commercial-cleaning', element: <ServicePage config={SERVICE_CONFIG_MAP.commercial} /> },

      // ── Locations ──
      { path: 'locations',             element: <LocationsOverview /> },
      { path: 'locations/cornwall-on', element: <LocationPage config={CORNWALL_ON} /> },
      { path: 'locations/akwesasne',   element: <LocationPage config={AKWESASNE} /> },
      { path: 'locations/snye-qc',     element: <LocationPage config={SNYE_QC} /> },
      { path: 'locations/long-sault',  element: <LocationPage config={LONG_SAULT} /> },
      { path: 'locations/morrisburg',  element: <LocationPage config={MORRISBURG} /> },

      // ── Marketing & info pages ──
      { path: 'pricing',      element: <Navigate to="/booking" replace /> },
      { path: 'faq',          element: <FaqPage /> },
      { path: 'gallery',      element: SHOW_GALLERY ? <Gallery /> : <Navigate to="/" replace /> },
      { path: 'booking',      element: <BookingPage /> },
      { path: 'thank-you',    element: <ThankYouPage /> },
      { path: 'about',        element: <AboutPage /> },
      { path: 'reviews',      element: SHOW_REVIEWS ? <ReviewsPage /> : <Navigate to="/" replace /> },
      { path: 'leave-review', element: <LeaveReviewPage /> },
      { path: 'privacy',      element: <PrivacyPage /> },
      { path: 'careers',      element: <CareersPage /> },
      { path: 'offline',      element: <OfflinePage /> },

      // ── Blog ──
      { path: 'blog',       element: <Blog /> },
      { path: 'blog/:slug', element: <BlogPost /> },

      // ── Client E-Agreements (P3-E39, ADR-021, noindex) ──
      { path: 'agreement/:token', element: <AgreementPage /> },

      // ── Customer Portal ──
      { path: 'login',         element: <LoginPage /> },
      { path: 'login-confirm', element: <LoginConfirmPage /> },
      {
        path: 'account',
        element: (
          <CustomerProtectedRoute>
            <CustomerPortalLayout />
          </CustomerProtectedRoute>
        ),
        children: [
          { index: true,         element: <CustomerBookingsPage /> },
          { path: 'bookings',    element: <CustomerBookingsPage /> },
          { path: 'upcoming',    element: <CustomerUpcomingPage /> },
          { path: 'profile',     element: <CustomerProfilePage /> },
        ],
      },

      // ── Unknown URLs (noindex 404) ──
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  // ── Standalone Admin Portal (P3-E43: outside marketing Layout, zero public Navbar/Footer/GA4/JsonLd) ──
  {
    path: '/admin',
    element: <AdminLayout />,
    children: [
      { index: true,                  element: <AdminHomePage /> },
      { path: 'leads',                element: <AdminLeadsPage /> },
      { path: 'leads/:leadId',        element: <AdminLeadsPage /> },
      { path: 'bookings',             element: <AdminBookingsPage /> },
      { path: 'bookings/:bookingId',  element: <AdminBookingsPage /> },
      { path: 'agreements',           element: <AdminAgreementsPage /> },
      { path: 'agreements/:id',       element: <AdminAgreementsPage /> },
      { path: 'reviews',              element: <AdminReviewsPage /> },
      { path: 'gallery',              element: <AdminGalleryPage /> },
      { path: 'reports',              element: <AdminReportsPage /> },
      { path: 'dispatch',             element: <AdminDispatchPage /> },
      { path: 'staff',                element: <AdminStaffPage /> },
      { path: 'checklists',           element: <AdminChecklistsPage /> },
      { path: 'pay-rates',            element: <AdminPayRatesPage /> },
      { path: 'settings',             element: <AdminSettingsPage /> },
      { path: 'team',                 element: <AdminTeamPage /> },
      { path: 'audit',                element: <AdminAuditPage /> },
      { path: '*',                    element: <Navigate to="/admin" replace /> },
    ],
  },
])

export default function App() {
  return (
    <CustomerAuthProvider>
      <ErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <RouterProvider router={router} />
        </Suspense>
      </ErrorBoundary>
    </CustomerAuthProvider>
  )
}
