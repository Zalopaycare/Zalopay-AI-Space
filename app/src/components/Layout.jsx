import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Sidebar from './Sidebar.jsx'
import TopNav from './TopNav.jsx'
import WelcomeTour from './WelcomeTour.jsx'
import { useSidebarLayout } from '../hooks/useSidebarCollapsed.js'

/**
 * Shared chrome for every logged-area page: fixed (collapsible) Sidebar + fixed TopNav, content
 * offset to clear both. The column is a full-height flex stack so "Về đầu trang" always sits at the
 * bottom of the screen on short pages, and the content area clips its decorative backdrops so the
 * page can never scroll past the end.
 */
// `rail`: a column fixed on the right (the Bảng xếp hạng), as wide as the sidebar on the left, so the page's
// content sits in the middle of the screen. It shows once the 760px content column still fits between the two.
export const RAIL_W = 224
export default function Layout({ active, children, noTop = false, rail = null }) {
  const { offset, rightPad: basePad, narrow, width } = useSidebarLayout()
  const showRail = !!rail && !narrow && width - offset - RAIL_W >= 760 + 48
  const rightPad = showRail ? RAIL_W : basePad
  const railRight = showRail ? RAIL_W : 0
  const { pathname } = useLocation()
  // "Về đầu trang" only on a page long enough to need it (over one and a half screens)
  const [long, setLong] = useState(false)
  useEffect(() => {
    const check = () => setLong(document.documentElement.scrollHeight > window.innerHeight * 1.5)
    check()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null
    if (ro) ro.observe(document.body)
    window.addEventListener('resize', check)
    return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', check) }
  }, [pathname])
  return (
    <>
      <Sidebar active={active} />
      {/* full width: the page's backdrop (SpaceBackdrop) runs on under the see-through sidebar; the content
          itself starts after the sidebar and keeps as much room on the right (main's padding; --zp-rail and
          --zp-rail-r for the backdrops that bleed out to both edges), so every page centres on the screen */}
      <div style={{ paddingTop: 58, minHeight: '100vh', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: '#07070c' }}>
        <TopNav railRight={railRight} />
        {showRail && (
          // fixed to the right edge under the top bar, the length of the screen; scrolls inside if long
          <div className="zp-thinscroll" style={{ position: 'fixed', top: 58, right: 0, bottom: 0, width: RAIL_W, zIndex: 40, overflowY: 'auto', boxSizing: 'border-box', padding: '22px 16px 24px 4px' }}>{rail}</div>
        )}
        {/* the welcome tour, once for someone new (and on request from the account menu) */}
        <WelcomeTour />
        <main key={pathname} className={'zp-main ' + (typeof document !== 'undefined' && document.documentElement.classList.contains('zp-vt') ? '' : 'zp-page-in')} style={{ flex: 1, minWidth: 0, position: 'relative', overflow: 'clip', paddingLeft: offset, paddingRight: rightPad, '--zp-rail': offset + 'px', '--zp-rail-r': rightPad + 'px', transition: 'padding-left .16s ease, padding-right .16s ease' }}>
          {children}
        </main>
        {/* a way back to the top of a long page, just under the last post, at the very bottom (no band of its
            own: it sits on the same near-black as the pages, #07070c); centred over the page content
            like the tabs in the top bar */}
        {noTop || !long ? <div style={{ height: 32 }}></div> : <div style={{ position: 'relative', zIndex: 1, display: 'flex', justifyContent: 'center', padding: '4px var(--zp-gutter) 32px', paddingRight: `calc(var(--zp-gutter) + ${railRight}px)`, marginLeft: offset, transition: 'margin-left .16s ease, padding-right .16s ease' }}>
          <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="zp-to-top" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 2px', border: 'none', background: 'none', color: '#9DB8FF', font: '600 13.5px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif', textDecoration: 'underline', textUnderlineOffset: 4, cursor: 'pointer', transition: 'color .15s' }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7"></path><path d="M12 19V5"></path></svg>
            Về đầu trang
          </button>
        </div>}
      </div>
    </>
  )
}
