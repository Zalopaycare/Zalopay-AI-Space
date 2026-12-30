import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { css, hoverClass } from '../lib/style.js'
import { api } from '../lib/api.js'
import { allCases } from '../data/useCases.js'
import { usePublishedUseCases } from '../lib/publishedUseCases.js'

const FONT = '"Aeonik Pro","Geist","Be Vietnam Pro",sans-serif'

/** The use cases the home page lists: Zalopay Agent Base (c4) and every approved post. */
export const shownOnHome = (c) => c.id === 'c4' || String(c.title || '').toLowerCase().includes('zalopay agent base') || !!c.submitted

// The awards, each a ranking of the home page's use cases by one count. Add one here to add a tab.
const AWARDS = [
  { key: 'likes', label: 'Yêu thích nhất', unit: 'lượt thích', count: (m) => m.helpful || 0,
    icon: <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"></path> },
  { key: 'talk', label: 'Sôi nổi nhất', unit: 'bình luận', count: (m) => (m.comments || []).length,
    icon: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"></path> },
  { key: 'saves', label: 'Được lưu nhiều nhất', unit: 'lượt lưu', count: (m) => m.saves || 0,
    icon: <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"></path> },
]
const MEDAL = ['linear-gradient(180deg,#FFD866,#F2A900)', 'linear-gradient(180deg,#E9EEF5,#AEB9C8)', 'linear-gradient(180deg,#F3B98A,#C9733A)']
const TOP_N = 5

/** "Bảng xếp hạng": the right-hand column beside the use cases and the Ask feed (`layout="rail"`), or, where that
 *  column doesn't fit (laptop, phone), a strip above the list with the top use cases side by side (`"strip"`). */
export default function Leaderboard({ layout = 'rail' }) {
  const strip = layout === 'strip'
  const navigate = useNavigate()
  const { version } = usePublishedUseCases()
  const [meta, setMeta] = useState(null) // id -> { helpful, comments, saves }
  const [award, setAward] = useState(AWARDS[0].key)

  // counts for every listed use case; again when the list changes, every minute and on coming back to the tab
  useEffect(() => {
    const ids = allCases.filter(shownOnHome).map((c) => c.id)
    if (!ids.length) return undefined
    const pull = () => { if (document.visibilityState !== 'hidden') api.useCaseMetaBatch(ids).then((d) => setMeta(d.meta || {})).catch(() => {}) }
    pull()
    const t = setInterval(pull, 60_000)
    document.addEventListener('visibilitychange', pull)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', pull) }
  }, [version])

  const a = AWARDS.find((x) => x.key === award) || AWARDS[0]
  const ranked = meta ? allCases.filter(shownOnHome)
    .map((c) => ({ c, n: a.count(meta[c.id] || {}) }))
    .filter((x) => x.n > 0)
    .sort((x, y) => y.n - x.n || String(x.c.title).localeCompare(String(y.c.title)))
    .slice(0, TOP_N) : null

  return (
    <aside aria-label="Bảng xếp hạng" data-tour="leaderboard" style={strip ? css('margin-bottom:18px;') : undefined}>
      <div style={css(`display:flex; align-items:center; gap:8px; font:800 15px ${FONT}; color:#FFFFFF;`)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFC93C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path></svg>
        Bảng xếp hạng
      </div>
      <div style={css('margin-top:3px; font:400 12px/1.45 var(--zp-font-text); color:#8EA0C8;')}>Use case nổi bật nhất do cộng đồng bình chọn.</div>

      {/* one award at a time */}
      <div role="tablist" aria-label="Giải" style={css('margin-top:12px; display:flex; flex-wrap:wrap; gap:6px;')}>
        {AWARDS.map((x) => {
          const on = x.key === award
          return (
            <button key={x.key} role="tab" aria-selected={on} onClick={() => setAward(x.key)}
              className={on ? undefined : hoverClass('color:#fff !important; border-color:rgba(130,175,255,.45) !important;')}
              style={css(`height:28px; padding:0 11px; border-radius:999px; cursor:pointer; font:700 12px ${FONT}; white-space:nowrap; ${on ? 'background:#2c5fff; border:1px solid #2c5fff; color:#fff;' : 'background:rgba(255,255,255,.06); border:1px solid rgba(160,196,255,.22); color:#b4c3e8;'}`)}>
              {x.label}
            </button>
          )
        })}
      </div>

      <div className={strip ? 'zp-thinscroll' : undefined} style={css(strip
        ? 'margin-top:10px; display:flex; gap:10px; overflow-x:auto; scroll-snap-type:x mandatory; padding-bottom:6px;'
        : 'margin-top:12px; background:#fff; border-radius:16px; box-shadow:0 10px 26px rgba(3,12,40,.35); padding:6px 0; overflow:hidden;')}>
        {ranked === null && <div style={css(`padding:14px; font:400 12.5px var(--zp-font-text); color:${strip ? '#8EA0C8' : '#94a3b8'};`)}>Đang tải…</div>}
        {ranked && !ranked.length && <div style={css(`padding:${strip ? '4px 0' : '14px'}; font:400 12.5px/1.5 var(--zp-font-text); color:${strip ? '#8EA0C8' : '#94a3b8'};`)}>Chưa có use case nào có {a.unit}. Hãy là người đầu tiên!</div>}
        {ranked && ranked.map(({ c, n }, i) => (
          <div key={c.id} role="link" tabIndex={0} onClick={() => navigate('/use-cases/' + encodeURIComponent(c.id))} onKeyDown={(e) => { if (e.key === 'Enter') navigate('/use-cases/' + encodeURIComponent(c.id)) }}
            className={hoverClass('background:#F3F6FD;')}
            style={css(strip
              ? 'flex:none; width:220px; scroll-snap-align:start; display:flex; align-items:flex-start; gap:10px; padding:10px 12px; cursor:pointer; background:#fff; border-radius:14px; box-shadow:0 8px 20px rgba(3,12,40,.3);'
              : `display:flex; align-items:flex-start; gap:10px; padding:9px 12px; cursor:pointer; ${i ? 'border-top:1px solid #EEF1F7;' : ''}`)}>
            <span aria-label={'Hạng ' + (i + 1)} style={css(`flex:none; width:24px; height:24px; border-radius:50%; display:flex; align-items:center; justify-content:center; font:800 12px ${FONT}; ${i < 3 ? `background:${MEDAL[i]}; color:#fff; text-shadow:0 1px 1px rgba(0,0,0,.18); box-shadow:0 2px 6px rgba(0,0,0,.12);` : 'background:#EEF1F7; color:#64748b;'}`)}>{i + 1}</span>
            <span style={css('flex:1; min-width:0;')}>
              <span style={css(`display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word; font:700 13px/1.35 ${FONT}; color:#0F172A;`)}>{c.title}</span>
              <span style={css('margin-top:3px; display:flex; align-items:center; gap:4px; font:600 11.5px var(--zp-font-text); color:#64748b;')}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{a.icon}</svg>
                {n} {a.unit}
              </span>
            </span>
          </div>
        ))}
      </div>
    </aside>
  )
}
