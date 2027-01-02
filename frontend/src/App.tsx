import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, lazy, Suspense } from 'react'
import { useAuthStore } from './store'
import { restoreSession } from './lib/api'
import { countPage, stopCounting } from './lib/count'
import { initVersionCheck } from './lib/versionCheck'
import NewYearBanner from './components/NewYearBanner'
import QuickExit from './components/QuickExit'
import AppLayout from './components/layout/AppLayout'
import FeatureRoute from './components/FeatureRoute'
import Landing from './pages/Landing'
import Login from './pages/auth/Login'
import Register from './pages/auth/Register'
// Everything past the signup/login funnel is lazy-loaded — a first-time visitor on
// Landing/Login/Register (the pages that matter most for "no friction getting
// registered") previously downloaded and parsed all 13 of these too, just to see a
// marketing page. Keeping those three eager avoids a loading flash in the one place
// it would actually hurt (mid-signup); everything else gets a route-level chunk.
const Dashboard = lazy(() => import('./pages/Dashboard'))
const AccessPending = lazy(() => import('./pages/AccessPending'))
const AdminRequests = lazy(() => import('./pages/AdminRequests'))
const AdminGrowth = lazy(() => import('./pages/AdminGrowth'))
const AdminAccess = lazy(() => import('./pages/AdminAccess'))
const Join = lazy(() => import('./pages/Join'))
const IssueNavigator = lazy(() => import('./pages/IssueNavigator'))
const AiAssistant = lazy(() => import('./pages/AiAssistant'))
const CaseAnalysis = lazy(() => import('./pages/CaseAnalysis'))
const DocumentGenerator = lazy(() => import('./pages/DocumentGenerator'))
const LawyerMarketplace = lazy(() => import('./pages/LawyerMarketplace'))
const LegalResearch = lazy(() => import('./pages/LegalResearch'))
const Education = lazy(() => import('./pages/Education'))
const Pricing = lazy(() => import('./pages/Pricing'))
const LegalAidCheck = lazy(() => import('./pages/LegalAidCheck'))
const RightsCards = lazy(() => import('./pages/RightsCards'))
const SectionFinder = lazy(() => import('./pages/SectionFinder'))
const LawStudents = lazy(() => import('./pages/LawStudents'))
const ChequeBounce = lazy(() => import('./pages/ChequeBounce'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Terms = lazy(() => import('./pages/Terms'))

function RouteFallback() {
  return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 1000 * 60 * 5 },
  },
})

const savedSession = restoreSession()

/** Doesn't hold up the page: the API can take most of a minute to wake up, and public
 *  pages don't need it. ProtectedRoute waits. */
function useRestoredSession() {
  const { authenticate, logout, setAuthInitialized } = useAuthStore()
  useEffect(() => {
    savedSession
      .then((data) => authenticate(data.access_token, data.user))
      .catch(logout)
      .finally(setAuthInitialized)
  }, [authenticate, logout, setAuthInitialized])
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, authInitialized } = useAuthStore()
  if (!authInitialized) return <RouteFallback />
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  return user?.user_type === 'admin' ? <>{children}</> : <Navigate to="/dashboard" replace />
}

// index.html has one static <title> for the whole app — every route showed the same
// tab title and the same browser-history entry name. Prefix-matched so /rights/:slug
// falls through to the /rights entry without needing one per slug.
const ROUTE_TITLES: [string, string][] = [
  ['/dashboard', 'Dashboard'],
  ['/issue-navigator', 'Describe Your Issue'],
  ['/legal-aid-check', 'Free Legal Aid Check'],
  ['/assistant', 'AI Assistant'],
  ['/cases', 'Case Analysis'],
  ['/documents', 'Document Generator'],
  ['/lawyers', 'Lawyer Marketplace'],
  ['/research', 'Legal Research'],
  ['/education', 'Education'],
  ['/pricing', 'Plans & Billing'],
  ['/admin/requests', 'Access Requests'],
  ['/admin/access', 'Users & Invite Links'],
  ['/admin/growth', 'Growth'],
  ['/join', 'Join'],
  ['/access-pending', 'Access Pending'],
  ['/rights', 'Know Your Rights'],
  ['/sections', 'Old and New Section Numbers'],
  ['/cheque-bounce', 'Cheque Bounce Deadlines and Drafts'],
  ['/law-students', 'Law Students: 3-Year LL.B. Notes'],
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms of Service'],
  ['/register', 'Create Account'],
  ['/login', 'Sign In'],
]

function RouteTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    const match = ROUTE_TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))
    document.title = match ? `${match[1]} — Lawgic` : 'Lawgic.AI — The Legal AId'
  }, [pathname])
  return null
}

function VisitCounter() {
  const { pathname } = useLocation()
  const isAdmin = useAuthStore((s) => s.user?.user_type === 'admin')
  useEffect(() => {
    if (isAdmin) stopCounting()
    else countPage(pathname)
  }, [pathname, isAdmin])
  return null
}

// A tab left open across a deploy keeps running the JS it loaded at page-load — that
// stale bundle calling into a changed API shape is what produced the "X is not a
// function" crashes people were hitting until they manually hard-refreshed. This
// polls for a new build and offers a one-click refresh instead.
function UpdateBanner() {
  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-white text-black rounded-full shadow-2xl px-5 py-2.5 flex items-center gap-3 text-sm font-medium">
      A new version of Lawgic is available
      <button
        onClick={() => window.location.reload()}
        className="bg-black text-white px-3 py-1.5 rounded-full text-xs font-semibold hover:bg-zinc-800 transition-colors"
      >
        Refresh
      </button>
    </div>
  )
}

export default function App() {
  const [updateAvailable, setUpdateAvailable] = useState(false)
  useRestoredSession()

  useEffect(() => {
    return initVersionCheck(() => setUpdateAvailable(true))
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <RouteTitle />
        <VisitCounter />
        <NewYearBanner />
        <QuickExit />
        {updateAvailable && <UpdateBanner />}
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/join" element={<Join />} />
            {/* Public and unauthenticated on purpose — shared rights cards need to
                open for anyone who clicks a link, not just logged-in users. */}
            <Route path="/rights" element={<RightsCards />} />
            <Route path="/rights/:slug" element={<RightsCards />} />
            <Route path="/sections" element={<SectionFinder />} />
            <Route path="/cheque-bounce" element={<ChequeBounce />} />
            <Route path="/law-students" element={<LawStudents />} />
            <Route path="/law-students/:subject" element={<LawStudents />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route
              path="/access-pending"
              element={
                <ProtectedRoute>
                  <AccessPending />
                </ProtectedRoute>
              }
            />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="issue-navigator" element={<FeatureRoute feature="ai_queries"><IssueNavigator /></FeatureRoute>} />
              <Route path="legal-aid-check" element={<LegalAidCheck />} />
              <Route path="assistant" element={<FeatureRoute feature="ai_queries"><AiAssistant /></FeatureRoute>} />
              <Route path="cases" element={<FeatureRoute feature="cases"><CaseAnalysis /></FeatureRoute>} />
              <Route path="documents" element={<FeatureRoute feature="documents"><DocumentGenerator /></FeatureRoute>} />
              <Route path="lawyers" element={<FeatureRoute feature="lawyer_matches"><LawyerMarketplace /></FeatureRoute>} />
              <Route path="research" element={<FeatureRoute feature="research"><LegalResearch /></FeatureRoute>} />
              <Route path="education" element={<Education />} />
              <Route path="pricing" element={<Pricing />} />
              <Route path="admin/requests" element={<AdminRoute><AdminRequests /></AdminRoute>} />
              <Route path="admin/growth" element={<AdminRoute><AdminGrowth /></AdminRoute>} />
              <Route path="admin/access" element={<AdminRoute><AdminAccess /></AdminRoute>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
