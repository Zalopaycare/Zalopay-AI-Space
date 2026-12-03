import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { I18nProvider } from './i18n/I18nContext.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import LoginModal from './components/LoginModal.jsx'
import Toaster from './components/Toaster.jsx'
import PresenceBeat from './components/PresenceBeat.jsx'
import PageFade from './components/PageFade.jsx'
import RequireAuth from './components/RequireAuth.jsx'
import UseCaseLibraryPage from './pages/UseCaseLibraryPage.jsx'
import QuestionsPage from './pages/QuestionsPage.jsx'
import EventsPage from './pages/EventsPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import AdminConsolePage from './pages/AdminConsolePage.jsx'
import ReviewPage from './pages/ReviewPage.jsx'
import ChatPage from './pages/ChatPage.jsx'
import NoAccessPage from './pages/NoAccessPage.jsx'
import MaintenanceGate from './components/MaintenanceGate.jsx'

// Old /questions links land on the events page.
function ToEvents() {
  const { hash } = useLocation()
  return <Navigate to={{ pathname: '/events', hash }} replace />
}
// /use-cases (the list) is the home page now: its links (?share=1, ?edit=…, filters) open there.
function ToLibrary() {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: '/', search, hash }} replace />
}
// The home page is the Use Case Library. Links from when it was the events page (/?event=…, /?topic=…,
// /?new=event, /?tab=calendar: notifications, emails, Outlook invitations already sent) go on to /events.
const EVENT_KEYS = ['event', 'topic', 'new', 'fromTopic', 'tab']
function Home() {
  const { search, hash } = useLocation()
  const qs = new URLSearchParams(search)
  if (EVENT_KEYS.some((k) => qs.has(k))) {
    if (qs.get('tab') === 'wish') qs.delete('tab')
    const rest = qs.toString()
    return <Navigate to={{ pathname: '/events', search: rest ? '?' + rest : '', hash }} replace />
  }
  return <UseCaseLibraryPage />
}

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter>
          <PageFade>
            <MaintenanceGate>
            <Routes>
              {/* the home page: the Use Case Library, with the coming events and the topics in a column on the
                  right. The events (list and calendar) have their own page. Posts aren't written any more; an
                  old post's link (/questions/<id>) still opens it on its own page. */}
              <Route path="/" element={<RequireAuth><Home /></RequireAuth>} />
              <Route path="/events" element={<RequireAuth><EventsPage /></RequireAuth>} />
              <Route path="/use-cases" element={<ToLibrary />} />
              <Route path="/use-cases/:id" element={<RequireAuth><UseCaseLibraryPage /></RequireAuth>} />
              <Route path="/questions" element={<ToEvents />} />
              <Route path="/questions/:id" element={<RequireAuth><QuestionsPage /></RequireAuth>} />
              <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
              {/* "Chat với Admin": a person's conversation with the admins; for admins, their shared inbox */}
              <Route path="/chat" element={<RequireAuth><ChatPage /></RequireAuth>} />
              {/* review page for a submitted use case: admins comment, the author replies (others get "not found") */}
              <Route path="/review/:id" element={<RequireAuth><ReviewPage /></RequireAuth>} />
              {/* hidden — no nav link, direct URL only; has its own login + admin-role gate. Each section has its
                  own URL (/admin/usecases, /admin/members…); /admin is Tổng quan */}
              <Route path="/admin/*" element={<AdminConsolePage />} />
              {/* where sign-in sends someone Microsoft doesn't list under Zalopay: ask the admins for access */}
              <Route path="/no-access" element={<NoAccessPage />} />
            </Routes>
            </MaintenanceGate>
          </PageFade>
          <LoginModal />
          <Toaster />
          <PresenceBeat />
        </BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  )
}
