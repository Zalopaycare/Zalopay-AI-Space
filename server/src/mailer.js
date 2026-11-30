import nodemailer from 'nodemailer'

const {
  SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM,
  SMTP_SECURE, SMTP_AUTH_METHOD, SMTP_TLS_SERVERNAME, SMTP_TLS_INSECURE,
  ALLOW_DEV_LOGIN_CODE,
} = process.env

let transporter = null
if (SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    // Implicit TLS is assumed on 465, but some relays speak plaintext + STARTTLS there:
    // SMTP_SECURE=false overrides the guess (SMTP_SECURE=true forces implicit TLS on any port).
    secure: SMTP_SECURE ? String(SMTP_SECURE).toLowerCase() === 'true' : Number(SMTP_PORT) === 465,
    // IP-allowlisted relays (e.g. Exchange Online's "from your org's mail server" connector)
    // have no SMTP_USER/SMTP_PASS — they authenticate by source IP instead.
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    // Some relays only accept one mechanism (e.g. SMTP_AUTH_METHOD=LOGIN, as `swaks --auth LOGIN`).
    ...(SMTP_AUTH_METHOD ? { authMethod: String(SMTP_AUTH_METHOD).toUpperCase() } : {}),
    // Without implicit TLS, insist on STARTTLS so credentials and codes never go out in plaintext.
    requireTLS: true,
    // When SMTP_HOST is a bare IP the relay's certificate names a hostname instead:
    // SMTP_TLS_SERVERNAME checks the cert against that name; SMTP_TLS_INSECURE=true skips the check.
    tls: {
      ...(SMTP_TLS_SERVERNAME ? { servername: SMTP_TLS_SERVERNAME } : {}),
      ...(String(SMTP_TLS_INSECURE || '').toLowerCase() === 'true' ? { rejectUnauthorized: false } : {}),
    },
  })
  transporter.verify()
    .then(() => console.log(`[mailer] SMTP ready: ${SMTP_HOST}:${SMTP_PORT || 587} as ${SMTP_USER || '(IP relay)'}`))
    .catch((e) => console.error(`[mailer] SMTP check failed for ${SMTP_HOST}:${SMTP_PORT || 587}: ${e.code || ''} ${e.message}`))
}

export const mailerConfigured = !!transporter
export const devLoginCodeAllowed = String(ALLOW_DEV_LOGIN_CODE || '').toLowerCase() === 'true'

/** The address mail goes out from ("Name <a@b>" → "a@b"); calendar invites name it as their organizer. */
export const senderAddress = (() => { const f = String(SMTP_FROM || SMTP_USER || ''); const m = /<([^>]+)>/.exec(f); return (m ? m[1] : f).trim() })()

// `icalEvent` ({ method: 'REQUEST' | 'CANCEL', content }) adds a calendar invitation: Outlook shows it as a
// meeting request (Accept puts it in the calendar) and a CANCEL takes it out again.
// Every email also goes out as simple HTML (what Outlook shows): the text in paragraphs, links clickable, and
// the closing "Xem tại: <link>" as a button instead of a long raw URL.
const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const linkify = (v) => esc(v).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#2c5fff;">${u}</a>`)
export function htmlOf(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
  let button = ''
  const last = lines.length ? lines[lines.length - 1] : ''
  const m = /^Xem tại:\s*(https?:\/\/\S+)\s*$/.exec(last)
  if (m) { lines.pop(); button = `<p style="margin:22px 0 4px;"><a href="${esc(m[1])}" style="display:inline-block; padding:10px 20px; border-radius:999px; background:#2c5fff; color:#ffffff; font-weight:700; text-decoration:none;">Mở trên Zalopay AI Space</a></p>` }
  const body = lines.join('\n').trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px;">${linkify(p).replace(/\n/g, '<br>')}</p>`).join('')
  return `<div style="font-family:Segoe UI,Arial,sans-serif; font-size:14px; line-height:1.6; color:#1e293b; max-width:560px;">${body}${button}<p style="margin:24px 0 0; font-size:12px; color:#94a3b8;">Zalopay AI Space · email tự động, vui lòng không trả lời.</p></div>`
}

export async function sendMail({ to, subject, text, icalEvent }) {
  if (!transporter) {
    console.log(`[mailer] SMTP not configured — would send to ${to}: ${subject}\n${text}${icalEvent ? `\n[calendar ${icalEvent.method}]\n${icalEvent.content}` : ''}`)
    return { sent: false }
  }
  await transporter.sendMail({ from: SMTP_FROM || SMTP_USER, to, subject, text, ...(icalEvent ? {} : { html: htmlOf(text) }), ...(icalEvent ? { icalEvent: { filename: 'invite.ics', ...icalEvent } } : {}) })
  return { sent: true }
}
