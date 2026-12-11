import { useEffect, useRef, useState } from 'react'
import SoftLink from './SoftLink.jsx'
import { useLocation, useNavigate } from 'react-router-dom'
import { css, hoverClass } from '../lib/style.js'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useSidebarLayout } from '../hooks/useSidebarCollapsed.js'
import { useChatUnread } from '../lib/chat.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { openCreatePost } from './CreatePost.jsx'

// Light as Threads: no box around the menu, a soft tint on hover, a little more for the current page.
// !important: the item's own inline style would otherwise win over :hover.
const HOVER = 'background:rgba(150,180,255,.08) !important; color:#e8eefc !important;'
const itemState = (active) => (active
  ? 'background:rgba(150,180,255,.13); border:1px solid transparent; color:#fff; font-weight:700;'
  : 'background:transparent; border:1px solid transparent; color:#b4c3e8; font-weight:500;')

const ICON = {
  plus: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14"></path><path d="M5 12h14"></path></svg>,
  event: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4"></path></svg>,
  search: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3-3"></path></svg>,
  home: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"></path></svg>,
  calendar: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18"></path></svg>,
  profile: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path></svg>,
  mine: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18M8 15l2.5 2.5L16 13"></path></svg>,
  saved: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>,
  chat: <svg style={{ flex: 'none' }} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"></path><path d="M8 12h.01M12 12h.01M16 12h.01"></path></svg>,
}

/**
 * Fixed left navigation, shared by every page: an icon-only rail on wide screens that opens over the page
 * (labels, the search box) while the pointer is on it or something in it has focus; on narrow screens the
 * full menu slides in from the left (☰ in the top bar). Order: Tạo bài viết, Tạo sự kiện, the search box
 * (it searches the home feed), then the pages.
 */
export default function Sidebar({ active }) {
  const { t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const [hash, setHash] = useState(location.hash)
  const { narrow, drawerOpen, setDrawerOpen } = useSidebarLayout()
  const [hover, setHover] = useState(false)
  const [focused, setFocused] = useState(false)
  const open = narrow || hover || focused
  const searchRef = useRef(null)
  useEffect(() => { if (narrow) setDrawerOpen(false) }, [location.pathname, location.hash]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e) => { if (e.key === 'Escape') setDrawerOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen]) // eslint-disable-line react-hooks/exhaustive-deps
  const { user } = useAuth()
  useEffect(() => { setHash(location.hash) }, [location.hash])

  // The search box drives the home feed's ?q= (the feed keeps it in the URL); typing elsewhere goes home.
  const urlQ = location.pathname === '/' ? new URLSearchParams(location.search).get('q') || '' : ''
  const [q, setQ] = useState(urlQ)
  useEffect(() => { setQ(urlQ) }, [urlQ])
  const search = (v) => {
    setQ(v)
    const qs = new URLSearchParams(location.pathname === '/' ? location.search : '')
    if (v) qs.set('q', v); else qs.delete('q')
    const s = qs.toString()
    navigate({ pathname: '/', search: s ? '?' + s : '' }, { replace: location.pathname === '/' })
  }

  const sub = active === 'profile' ? ({ usecase: 'overview', question: 'event' }[/#(overview|activity|usecase|question|event|saved)\b/.exec(hash)?.[1]] || /#(activity|event|saved)\b/.exec(hash)?.[1] || 'overview') : null
  const chatCount = useChatUnread(!!user).mine
  const onHome = location.pathname === '/'
  const label = (x) => <span style={css(`flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; opacity:${open ? 1 : 0}; transition:opacity .12s;`)}>{x}</span>
  // every row keeps its icon in the same 44px column, collapsed or open, so nothing jumps as it opens
  const row = 'display:flex; align-items:center; gap:12px; height:42px; padding:0 0 0 13px; border-radius:12px; text-decoration:none; font-size:14px; cursor:pointer; text-align:left; font-family:inherit; width:100%; box-sizing:border-box; overflow:hidden; transition:background .15s, color .15s;'
  const link = (to, icon, text, isActive, tour, extra = null) => (
    <SoftLink to={to} data-tour={tour} title={open ? undefined : text} className={isActive ? undefined : hoverClass(HOVER)}
      style={css(row + itemState(isActive) + 'border:none;')}>
      {icon}{label(text)}{open && extra}
    </SoftLink>
  )

  return (
    <>
    {drawerOpen && <div onClick={() => setDrawerOpen(false)} aria-hidden="true" style={css('position:fixed; inset:58px 0 0 0; z-index:1990; background:rgba(2,6,20,.6); backdrop-filter:blur(3px); -webkit-backdrop-filter:blur(3px);')}></div>}
    <aside
      id="zp-sidebar"
      aria-label={t('Menu chính')}
      aria-hidden={narrow && !drawerOpen ? true : undefined}
      inert={narrow && !drawerOpen ? true : undefined}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false) }}
      style={css(`view-transition-name:zp-sidebar; position:fixed; left:0; top:58px; bottom:0; width:${narrow ? 260 : open ? 236 : 68}px; z-index:2000; ${narrow ? `transform:translateX(${drawerOpen ? 0 : -105}%); transition:transform .22s ease;` : 'transition:width .18s ease, background .18s, box-shadow .18s;'} display:flex; flex-direction:column; gap:2px; padding:14px 10px 16px; box-sizing:border-box; ${(narrow || open) ? "background:linear-gradient(180deg, rgba(16,32,92,.96) 0%, rgba(9,16,46,.97) 50%, rgba(5,9,26,.98) 100%); border-right:1px solid rgba(130,170,255,.16); box-shadow:12px 0 40px rgba(0,0,0,.45);" : 'background:transparent; border-right:1px solid rgba(130,170,255,.08);'} color:#e8eefc; font-family:inherit; overflow-y:auto; overflow-x:hidden;`)}>

      {/* Tạo bài viết: a use case or a question */}
      <button data-tour="create" onClick={() => openCreatePost()} title={open ? undefined : t('Tạo bài viết')} className={hoverClass('filter:brightness(1.08);')}
        style={css(row + 'border:none; padding-left:10px; height:44px; margin-bottom:4px; background:linear-gradient(180deg,#4480ff,#2c5fff); color:#fff; font-weight:700; box-shadow:0 8px 20px rgba(44,95,255,.35);')}>
        <span style={css('flex:none; width:24px; height:24px; display:flex; align-items:center; justify-content:center;')}>{ICON.plus}</span>{label(t('Tạo bài viết'))}
      </button>
      {link('/events?new=event', ICON.event, t('Tạo sự kiện'), false, 'post')}
      {/* the search box: an icon while folded; a click (or the pointer) opens the rail and focuses it */}
      <div data-tour="search" onClick={() => searchRef.current?.focus()} title={open ? undefined : t('Tìm kiếm')}
        style={css(row + `cursor:text; color:#b4c3e8; ${open ? 'background:rgba(255,255,255,.08); border:1px solid rgba(160,196,255,.22);' : 'border:1px solid transparent;'}`)}>
        {ICON.search}
        <input ref={searchRef} type="search" value={q} onChange={(e) => search(e.target.value)} placeholder={t('Tìm use case, câu hỏi…')} aria-label={t('Tìm kiếm')} tabIndex={open ? 0 : -1}
          style={css(`flex:1; min-width:0; border:none; outline:none; background:transparent; color:#fff; font:400 13.5px var(--zp-font-text); opacity:${open ? 1 : 0}; transition:opacity .12s;`)} />
      </div>

      <div style={css('height:1px; margin:10px 6px; background:rgba(160,196,255,.14);')} />
      {link('/', ICON.home, t('Trang chủ'), onHome && active !== 'profile', 'home')}
      {link('/events', ICON.calendar, t('Sự kiện'), location.pathname === '/events', 'events-page')}
      {link('/chat', <span style={css('position:relative; display:inline-flex; flex:none;')}>{ICON.chat}{!open && chatCount > 0 && <span style={css('position:absolute; top:-6px; right:-8px; min-width:16px; height:16px; padding:0 4px; border-radius:999px; background:#FF3B30; color:#fff; font-size:9.5px; font-weight:800; display:flex; align-items:center; justify-content:center;')}>{chatCount}</span>}</span>,
        t('Chat với Admin'), active === 'chat', 'chat',
        chatCount > 0 ? <span style={css('flex:none; min-width:18px; height:18px; margin-right:10px; padding:0 5px; border-radius:999px; background:#FF3B30; color:#fff; font-size:10.5px; font-weight:800; display:flex; align-items:center; justify-content:center;')}>{chatCount}</span> : null)}

      <div style={css(`height:18px; margin-top:14px; padding:0 13px; font-size:11.5px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; color:#8aa0d6; white-space:nowrap; opacity:${open ? 1 : 0}; transition:opacity .12s;`)}>{t('Của tôi')}</div>
      <div data-tour="mine" style={css('display:flex; flex-direction:column; gap:2px; margin-top:4px;')}>
        {link('/profile', ICON.profile, t('Hồ sơ'), sub === 'overview', undefined)}
        {link('/profile#event', ICON.mine, t('Sự kiện của tôi'), sub === 'event', undefined)}
        {link('/profile#saved', ICON.saved, t('Đã lưu'), sub === 'saved', undefined)}
      </div>
      <div style={{ flex: 1 }}></div>
    </aside>
    </>
  )
}
