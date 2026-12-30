import express from 'express'
import cookieParser from 'cookie-parser'
import compression from 'compression'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { attachUser } from './auth.js'
import { maintenanceGate } from './maintenance.js'
import { aliasGuard } from './anon.js'
import authRoutes from './routes/auth.js'
import questionRoutes from './routes/questions.js'
import reviewRoutes from './routes/review.js'
import commentFileRoutes from './commentFiles.js'
import useCaseRoutes from './routes/useCases.js'
import notificationRoutes from './notifications.js'
import adminRoutes from './routes/admin.js'
import { reportRoutes } from './reports.js'
import showcaseRoutes from './routes/showcase.js'
import chatRoutes from './routes/chat.js'
import eventRoutes, { sendEventReminders, syncEventInvites, syncOutlookMeetings } from './routes/events.js'
import topicRoutes from './routes/topics.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const STATIC_DIR = process.env.STATIC_DIR || path.join(__dirname, '..', 'public')
const PORT = Number(process.env.PORT || 3000)

const app = express()

// One public address: a page opened on any other host (e.g. the old generated *.zalopay.xyz link)
// is sent to the same path on APP_URL. SSO needs this — its state cookie is set on the host where
// login starts, while Microsoft always returns to APP_URL. Internal calls (localhost, raw IPs,
// the health check) and non-GET requests are left alone.
const canonical = (() => { try { return process.env.APP_URL ? new URL(process.env.APP_URL) : null } catch { return null } })()
app.use((req, res, next) => {
  if (!canonical || (req.method !== 'GET' && req.method !== 'HEAD') || req.path === '/api/health') return next()
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '')
  if (!host || host === canonical.hostname || host === 'localhost' || /^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.')) return next()
  res.redirect(301, canonical.origin + req.originalUrl)
})

// gzip every text response (the app's JS is ~900 KB raw, ~250 KB compressed)
app.use(compression())

// Up to 3 × 10 MB question attachments (base64 adds ~37%), plus images.
// 5 attachments × 10 MB, base64-encoded in JSON, plus the text.
app.use(express.json({ limit: '72mb' }))
app.use(cookieParser())
app.use(attachUser)
// MAINTENANCE=on: only admins get past the sign-in endpoints (maintenance.js)
app.use(maintenanceGate)
app.use('/api', aliasGuard)

app.get('/api/health', (req, res) => res.json({ ok: true }))
app.use('/api/auth', authRoutes)
app.use('/api/questions', questionRoutes)
app.use('/api/use-cases', useCaseRoutes)
app.use('/api/review', reviewRoutes)
app.use('/api/files', commentFileRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/reports', reportRoutes)
app.use('/api/showcase', showcaseRoutes)
app.use('/api/chat', chatRoutes)
app.use('/api/events', eventRoutes)
app.use('/api/topics', topicRoutes)

// Vite's /assets/ files carry a hash in their name, so a browser keeps them for good; index.html is checked
// every time (it names the current hashes), the rest (fonts, icons) for a day.
app.use(express.static(STATIC_DIR, {
  setHeaders(res, file) {
    if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    else if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache')
    else res.setHeader('Cache-Control', 'public, max-age=86400')
  },
}))
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next()
  // a page file from an older build (a tab left open over a deploy): a plain 404, not the app's HTML,
  // so the page sees the import fail and reloads itself (main.jsx)
  if (req.path.startsWith('/assets/')) return res.status(404).end()
  res.setHeader('Cache-Control', 'no-cache')
  res.sendFile(path.join(STATIC_DIR, 'index.html'))
})

app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ error: 'server_error' })
})

app.listen(PORT, () => {
  console.log(`Server listening on :${PORT} (static: ${STATIC_DIR})`)
})

// "Sự kiện": the day-before reminder emails (routes/events.js)
const remind = () => {
  const base = String(process.env.APP_URL || '').replace(/\/+$/, '')
  try { sendEventReminders(base) } catch (e) { console.error('[events] reminders failed:', e.message) }
  try { syncEventInvites(base) } catch (e) { console.error('[events] invitations failed:', e.message) }
  syncOutlookMeetings().catch((e) => console.error('[events] outlook sync failed:', e.message))
}
// Events are off the site, so the reminders / invitations no longer run. EVENTS_JOBS=on turns them back on.
if (process.env.EVENTS_JOBS === 'on') {
  setInterval(remind, 10 * 60_000)
  setTimeout(remind, 30_000)
}
