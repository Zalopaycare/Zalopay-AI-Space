import { useEffect, useRef, useState } from 'react'
import { HandIcon } from './notifIcons.jsx'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api.js'
import { css, hoverClass, CARD_HOVER } from '../lib/style.js'
import RichText from './RichText.jsx'
import { playSound } from '../lib/sound.js'

// "Quan tâm": an outline until pressed, filled blue once pressed.
// AI Exhibition booths with no write-up yet, as small tiles in the style of the exhibition's booth
// list: name, members and a
// "Quan tâm" toggle that pings the booth members ("…nhận được N lượt quan tâm. Đăng Use Case ngay!").
// A tile opens a popup with the booth's Bài toán and Giải pháp as the exhibition wrote them. Its owners
// get "Bổ sung thông tin" instead of "Quan tâm", straight to the share form.
// The booth also has a page of its own (/use-cases/ex6), where notifications and invites link to.
// `written`: use cases that already have their full write-up (library cards), listed first in the same
// tiles; one opens its page ("Xem Use Case").


function Star({ on }) {
  return <HandIcon size={14} />
}

// Where "Bổ sung thông tin" takes a booth's owner: the share form pre-filled from the exhibition, the
// write-up the team already sent, or the admin's comments on it.
function ownerHref(p) {
  const sub = p.submission && p.submission.status !== 'rejected' ? p.submission : null
  if (!sub) return `/?share=1&booth=${encodeURIComponent(p.id)}`
  return sub.status === 'changes_requested' ? `/review/${encodeURIComponent(sub.id)}` : `/?edit=${encodeURIComponent(sub.id)}`
}

// What a booth's owners get on the tile instead of "Quan tâm".
const OWNER_TILE = { pending: 'Đang chờ duyệt', changes_requested: 'Cần chỉnh sửa' }
function OwnerButton({ p, t }) {
  const navigate = useNavigate()
  const label = OWNER_TILE[p.submission?.status] || 'Bổ sung thông tin'
  return (
    <button onClick={(e) => { e.stopPropagation(); navigate(ownerHref(p)) }}
      style={css('flex:none; display:inline-flex; align-items:center; gap:6px; height:30px; padding:0 13px; border-radius:999px; border:none; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:12px; font-weight:800; cursor:pointer; white-space:nowrap;')}>
      {t(label)} →
    </button>
  )
}

function InterestButton({ p, busy, onToggle, t }) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onToggle(p) }}
      aria-pressed={!!p.mine}
      title={t('Nhắc người làm đăng Use Case này')}
      style={css(`flex:none; display:inline-flex; align-items:center; gap:6px; height:30px; padding:0 12px; border-radius:999px; border:1.5px solid ${p.mine ? 'transparent' : '#9FB6F5'}; background:${p.mine ? 'linear-gradient(180deg,#4480ff 0%,#2c5fff 100%)' : '#fff'}; color:${p.mine ? '#fff' : '#2c5fff'}; box-shadow:${p.mine ? '0 6px 16px rgba(44,95,255,.35)' : 'none'}; font-family:inherit; font-size:12px; font-weight:700; cursor:pointer; white-space:nowrap; font-variant-numeric:tabular-nums; opacity:${busy ? 0.6 : 1};`)}
    >
      <Star on={p.mine} />
      {t('Quan tâm')}{p.interest > 0 ? ` · ${p.interest}` : ''}
    </button>
  )
}

// What a booth's owner sees on its page: start the write-up, or where the team's write-up stands.
const OWNER_STATUS = {
  pending: ['Bài của team đang chờ Admin duyệt. Ai trong team cũng sửa được.', '#1E44A8', '#EEF3FF', '#CFDDFB'],
  changes_requested: ['Admin cần team chỉnh sửa / bổ sung trước khi duyệt.', '#9A5B00', '#FFF8E8', '#F3E0B0'],
  rejected: ['Bài trước chưa được duyệt. Team có thể gửi lại.', '#C0262D', '#FFF0F0', '#F5C9CB'],
}

/** On a booth's page, for its owners only: "Bổ sung thông tin" (the share form, pre-filled), or the
 *  status of the write-up already sent with a link to edit it. */
export function BoothOwnerBar({ p, t }) {
  const navigate = useNavigate()
  if (!p.owner) return null
  const sub = p.submission && p.submission.status !== 'rejected' ? p.submission : null
  const st = p.submission ? OWNER_STATUS[p.submission.status] : null
  const btn = 'display:inline-flex; align-items:center; gap:7px; height:36px; padding:0 16px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:13px; font-weight:800; cursor:pointer; box-shadow:0 6px 16px rgba(44,95,255,.35);'
  return (
    <div style={css(`display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-top:16px; padding:14px 16px; border-radius:14px; background:${st ? st[2] : '#EEF3FF'}; border:1px solid ${st ? st[3] : '#CFDDFB'};`)}>
      <div style={css('flex:1; min-width:220px;')}>
        <div style={css(`font-size:13.5px; font-weight:800; color:${st ? st[1] : '#1E3A7A'};`)}>{t('Bạn là Owner của use case này')}</div>
        <div style={css('margin-top:2px; font-size:12.5px; line-height:1.5; color:#3A4757;')}>
          {st ? t(st[0]) : t('Bài toán, Giải pháp và thành viên đã có sẵn từ AI Exhibition. Bổ sung các phần còn trống (ảnh bìa, các bước, số liệu…) rồi gửi Admin duyệt.')}
        </div>
      </div>
      {!sub && <button onClick={() => navigate(`/?share=1&booth=${encodeURIComponent(p.id)}`)} style={css(btn)}>{t('Bổ sung thông tin')} →</button>}
      {sub && sub.status === 'pending' && <button onClick={() => navigate(`/?edit=${encodeURIComponent(sub.id)}`)} style={css(btn)}>{t('Xem / sửa bài đã gửi')}</button>}
      {sub && sub.status === 'changes_requested' && <button onClick={() => navigate(`/review/${encodeURIComponent(sub.id)}`)} style={css(btn)}>{t('Xem góp ý và sửa')}</button>}
    </div>
  )
}

/** "Quan tâm" on a booth's own page, under its title: the same toggle as on the tile. */
export function BoothInterest({ p, t, requireLogin }) {
  const [, setTick] = useState(0)
  const [busy, setBusy] = useState(false)
  const toggle = () => requireLogin(() => {
    if (busy) return
    setBusy(true)
    api.interestPending(p.id)
      .then((r) => { p.interest = r.interest; p.mine = r.mine; setTick((n) => n + 1); playSound() })
      .catch(() => {})
      .finally(() => setBusy(false))
  })
  return (
    <div style={css('display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-top:16px; padding:12px 16px; border-radius:14px; background:rgba(255,255,255,.05); border:1px solid rgba(130,170,255,.22);')}>
      <span style={css('flex:1; min-width:220px; font-size:12.5px; line-height:1.5; color:#a9b8dc;')}>{t('Use case này chưa có bài chi tiết trên AI Space. Bấm "Quan tâm" để nhắc team đăng lên.')}</span>
      <InterestButton p={p} busy={busy} onToggle={toggle} t={t} />
    </div>
  )
}

export default function PendingCases({ items, written = [], t, requireLogin }) {
  const [, setTick] = useState(0)
  const [busy, setBusy] = useState(null)
  const [shown, setShown] = useState(null) // the booth whose popup is open
  if (!items.length && !written.length) return null

  const toggle = (p) => requireLogin(() => {
    if (busy) return
    setBusy(p.id)
    api.interestPending(p.id)
      .then((r) => { p.interest = r.interest; p.mine = r.mine; setTick((n) => n + 1); playSound() })
      .catch(() => {})
      .finally(() => setBusy(null))
  })

  return (
    <section style={css('margin-top:28px;')}>
      {/* the tour lights up the heading (the whole list is taller than the screen) */}
      <div data-tour="exhibition" style={css('display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; margin-bottom:4px;')}>
        <h2 style={css('margin:0; font-size:18px; font-weight:800; letter-spacing:-.2px; color:#fff;')}>{t('Use case từ AI Exhibition 2026')}</h2>
        <span style={css('font-size:12.5px; color:#8fa6d8;')}>{items.length + written.length}</span>
      </div>
      <p style={css('margin:0 0 12px; font-size:12.5px; line-height:1.5; color:#a9b8dc;')}>{t('Use case mang về từ AI Exhibition. Use case chưa có bài chi tiết: bấm "Quan tâm" để team nhận thông báo và đăng bài lên AI Space.')}</p>
      <div className="zp-pending-grid">
        {written.map((c) => (
          <div
            key={c.id}
            role="button"
            tabIndex={0}
            onClick={() => c.onOpen()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onOpen() } }}
            className={hoverClass(CARD_HOVER)}
            style={css('display:flex; align-items:flex-start; gap:12px; padding:12px 12px 12px 14px; border-radius:16px; background:#F8FAFE; border:1px solid transparent; cursor:pointer; transition:transform .18s ease, border-color .16s ease, box-shadow .16s ease;')}
          >
            <div style={css('flex:1; min-width:0; display:flex; flex-direction:column; align-self:stretch;')}>
              <div style={css('font-size:13.5px; font-weight:800; line-height:1.35; color:#0F172A; text-wrap:pretty;')}>{c.title}</div>
              {(c.byline || c.author) && (
                <div style={css('margin-top:3px; font-size:12px; line-height:1.45; color:#5B6B82;')}>
                  <span style={css('font-weight:600; color:#3A4757;')}>Owner:</span> {c.byline || c.author}
                </div>
              )}
              <div style={css('display:flex; align-items:flex-end; justify-content:flex-end; gap:8px; margin-top:auto; padding-top:8px;')}>
                <span className={hoverClass('gap:9px;')} style={css('flex:none; display:inline-flex; align-items:center; gap:6px; height:30px; font-size:12.5px; font-weight:800; color:#2c5fff; white-space:nowrap; transition:gap .16s;')}>
                  {t('Xem Use Case')}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
                </span>
              </div>
            </div>
          </div>
        ))}
        {items.map((p) => {
          return (
            <div
              key={p.id}
              role="button"
              tabIndex={0}
              onClick={() => setShown(p)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShown(p) } }}
              className={hoverClass(CARD_HOVER)}
              style={css('display:flex; align-items:flex-start; gap:12px; padding:12px 12px 12px 14px; border-radius:16px; background:#F8FAFE; border:1px solid transparent; cursor:pointer; transition:transform .18s ease, border-color .16s ease, box-shadow .16s ease;')}
            >
              <div style={css('flex:1; min-width:0; display:flex; flex-direction:column; align-self:stretch;')}>
                <div style={css('font-size:13.5px; font-weight:800; line-height:1.35; color:#0F172A; text-wrap:pretty;')}>{p.title}</div>
                {p.members?.length > 0 && (
                  <div style={css('margin-top:3px; font-size:12px; line-height:1.45; color:#5B6B82;')}>
                    <span style={css('font-weight:600; color:#3A4757;')}>Owner:</span> {p.members.join(', ')}
                  </div>
                )}
                {/* "Quan tâm" pinned to the bottom-right corner */}
                <div style={css('display:flex; align-items:flex-end; justify-content:flex-end; gap:8px; margin-top:auto; padding-top:8px;')}>
                  {p.owner ? <OwnerButton p={p} t={t} /> : <InterestButton p={p} busy={busy === p.id} onToggle={toggle} t={t} />}
                </div>
              </div>
            </div>
          )
        })}
      </div>
      {shown && <BoothPopup p={shown} t={t} busy={busy === shown.id} onToggle={toggle} onClose={() => setShown(null)} />}
    </section>
  )
}

/** A booth's Bài toán and Giải pháp in a popup, verbatim from the AI Exhibition, with "Quan tâm" (or
 *  "Bổ sung thông tin" for its owners). */
function BoothPopup({ p, t, busy, onToggle, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [onClose])
  const head = (text, color) => <div style={css(`font-size:16px; font-weight:800; letter-spacing:-.2px; color:${color}; margin-bottom:10px;`)}>{t(text)}</div>
  const body = 'font-size:13px; line-height:1.6; color:#3A4757;'
  // on <body>, so the page's sticky search bar and its stacking can't cover it
  return createPortal(
    <div onClick={onClose} style={css('position:fixed; inset:0; z-index:4000; background:rgba(4,8,20,.66); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px); display:flex; align-items:flex-start; justify-content:center; padding:48px 16px; overflow-y:auto;')}>
      <div role="dialog" aria-modal="true" aria-label={p.title} onClick={(e) => e.stopPropagation()} style={css('position:relative; width:880px; max-width:100%; background:#fff; border-radius:20px; padding:24px 26px 22px; box-sizing:border-box; box-shadow:0 30px 70px rgba(0,0,0,.4);')}>
        <button onClick={onClose} aria-label={t('Đóng')} style={css('position:absolute; top:14px; right:14px; width:34px; height:34px; border:none; border-radius:50%; background:#F1F4FA; color:#3A4757; font-size:16px; font-weight:800; cursor:pointer;')}>✕</button>
        <div style={css('padding-right:40px;')}>
          <h2 style={css('margin:0; font-size:22px; font-weight:800; line-height:1.3; letter-spacing:-.3px; color:#0F172A; text-wrap:pretty;')}>{p.title}</h2>
          {p.members?.length > 0 && <div style={css('margin-top:6px; font-size:12.5px; line-height:1.5; color:#5B6B82;')}><span style={css('font-weight:700; color:#3A4757;')}>Owner:</span> {p.members.join(', ')}</div>}
        </div>
        <div className="zp-ps2" style={css('margin-top:18px; padding-top:18px; border-top:1px solid #EEF1F7;')}>
          <div style={{ minWidth: 0 }}>
            {head('Bài toán', '#C81E1E')}
            <div style={css(body)}>{p.problem ? <RichText text={p.problem} /> : t('Thông tin đang được cập nhật')}</div>
          </div>
          <div className="zp-ps2-sol" style={{ minWidth: 0 }}>
            {head('Giải pháp', '#00893F')}
            <div style={css(body)}>{p.solution ? <RichText text={p.solution} /> : t('Thông tin đang được cập nhật')}</div>
          </div>
        </div>
        <div style={css('display:flex; align-items:center; justify-content:flex-end; gap:10px; margin-top:20px; padding-top:16px; border-top:1px solid #EEF1F7;')}>
          <span style={css('flex:1; min-width:0; font-size:12px; line-height:1.5; color:#64748b;')}>{p.owner ? t('Bạn là Owner: bổ sung các bước, ảnh bìa… để use case có trang đầy đủ.') : t('Use case này chưa có bài chi tiết trên AI Space. Bấm "Quan tâm" để nhắc team đăng lên.')}</span>
          {p.owner ? <OwnerButton p={p} t={t} /> : <InterestButton p={p} busy={busy} onToggle={onToggle} t={t} />}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** "AI Exhibition 2026" as a carousel: one booth at a time in the home page's right column (the next one
 *  peeking in), or a row of them on a narrow screen. A tile opens the booth's page; "Quan tâm" pings its team,
 *  and its owners get "Bổ sung thông tin" instead. */
export function ExhibitionCarousel({ items, t, requireLogin, layout = 'rail' }) {
  const navigate = useNavigate()
  const ref = useRef(null)
  const [, setTick] = useState(0)
  const [busy, setBusy] = useState(null)
  const [edge, setEdge] = useState({ start: true, end: false })
  const onScroll = () => {
    const el = ref.current
    if (el) setEdge({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 })
  }
  useEffect(onScroll, [items.length])
  if (!items.length) return null
  const toggle = (p) => requireLogin(() => {
    if (busy) return
    setBusy(p.id)
    api.interestPending(p.id)
      .then((r) => { p.interest = r.interest; p.mine = r.mine; setTick((n) => n + 1); playSound() })
      .catch(() => {})
      .finally(() => setBusy(null))
  })
  const step = (dir) => {
    const el = ref.current
    const tile = el && el.firstElementChild
    if (tile) el.scrollBy({ left: dir * (tile.getBoundingClientRect().width + 10), behavior: 'smooth' })
  }
  const arrow = (dir, off) => (
    <button onClick={() => step(dir)} disabled={off} aria-label={dir < 0 ? t('Trước') : t('Sau')}
      className={off ? undefined : hoverClass('background:rgba(255,255,255,.16) !important;')}
      style={css(`flex:none; width:28px; height:28px; border-radius:50%; border:1px solid rgba(160,196,255,.28); background:rgba(255,255,255,.06); color:#dbe6ff; cursor:${off ? 'default' : 'pointer'}; opacity:${off ? 0.35 : 1}; display:flex; align-items:center; justify-content:center; padding:0;`)}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={dir < 0 ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'}></path></svg>
    </button>
  )
  const rail = layout === 'rail'
  return (
    <section data-tour="exhibition" aria-label={t('Use case từ AI Exhibition 2026')} style={css(rail ? '' : 'margin-bottom:16px;')}>
      <div style={css('display:flex; align-items:center; gap:8px;')}>
        <div style={css('flex:1; min-width:0; display:flex; align-items:baseline; gap:8px; font:800 15px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; color:#fff; white-space:nowrap;')}>
          {t('AI Exhibition 2026')}<span style={css('font:600 12px var(--zp-font-text); color:#8EA0C8;')}>{items.length}</span>
        </div>
        {arrow(-1, edge.start)}{arrow(1, edge.end)}
      </div>
      <div ref={ref} onScroll={onScroll} className="zp-noscrollbar" style={css('margin-top:10px; display:flex; gap:10px; overflow-x:auto; scroll-snap-type:x mandatory; scroll-behavior:smooth;')}>
        {items.map((p) => (
          <div key={p.id} role="button" tabIndex={0} onClick={() => navigate(`/use-cases/${encodeURIComponent(p.id)}`)}
            onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/use-cases/${encodeURIComponent(p.id)}`) }}
            className={hoverClass('border-color:#9FB6F5 !important;')}
            style={css(`flex:none; width:${rail ? 'calc(100% - 26px)' : '240px'}; scroll-snap-align:start; box-sizing:border-box; display:flex; flex-direction:column; min-height:148px; padding:12px 12px 12px 14px; border-radius:14px; background:#F8FAFE; border:1px solid transparent; cursor:pointer; transition:border-color .15s;`)}>
            <div style={css('font-size:13.5px; font-weight:800; line-height:1.35; color:#0F172A; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word;')}>{p.title}</div>
            {p.members?.length > 0 && (
              <div style={css('margin-top:4px; font-size:12px; line-height:1.45; color:#5B6B82; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;')}>
                <span style={css('font-weight:600; color:#3A4757;')}>Owner:</span> {p.members.join(', ')}
              </div>
            )}
            <div style={css('margin-top:auto; padding-top:10px; display:flex; justify-content:flex-end;')}>
              {p.owner
                ? <button onClick={(e) => { e.stopPropagation(); navigate(ownerHref(p)) }} style={css('flex:none; height:30px; padding:0 12px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:12px; font-weight:700; cursor:pointer; white-space:nowrap;')}>{t('Bổ sung thông tin')}</button>
                : <InterestButton p={p} busy={busy === p.id} onToggle={toggle} t={t} />}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
