import { rememberReturn, useScrollReturn } from '../lib/scrollReturn.js'
import { stripInline } from '../lib/inlineFormat.js'
import AnonTag from '../components/AnonTag.jsx'
import { useEffect, useRef, useState } from 'react'
import { copyWithToast } from '../lib/clipboard.js'
import AvatarPhotoPicker from '../components/AvatarPhotoPicker.jsx'
import { useTitle } from '../hooks/useTitle.js'
import CoverImage from '../components/CoverImage.jsx'
import { renderMentions } from '../components/MentionField.jsx'
import { useLocation, useNavigate } from 'react-router-dom'
import { css, hoverClass, CARD_HOVER } from '../lib/style.js'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useAuth } from '../auth/AuthContext.jsx'
import { api, relativeTime, threadTime } from '../lib/api.js'
import Layout from '../components/Layout.jsx'
import { allCases, prdMeta, avatarColor, avatarPhoto } from '../data/useCases.js'
import { avatarPhotoCss } from '../components/Avatar.jsx'
import { usePublishedUseCases } from '../lib/publishedUseCases.js'
import SpaceBackdrop, { BLEED } from '../components/SpaceBackdrop.jsx'
import CardActions from '../components/CardActions.jsx'
import TagRow from '../components/TagRow.jsx'
import { useNotifications, markNotificationsRead } from '../lib/notifications.js'
import { NOTIF_ICONS } from '../components/notifIcons.jsx'
import { whenLabel } from '../components/Events.jsx'
import { listUcDrafts, ucDraftTitle, ucDraftWhen } from '../lib/ucDrafts.js'

const FONT = '"Aeonik Pro","Geist","Be Vietnam Pro",sans-serif'

// Review-status meta for the "Use case của tôi" board columns, always rendered in this order.
// 'draft' has no backend equivalent yet (api.listSubmissions only returns approved/pending/rejected),
// so that column is always empty — it still renders per the design spec.
const UC_STATUS = {
  draft: { label: 'Bản nháp', bg: '#EDF0FA', color: '#3A4757', accent: '#94a3b8' },
  pending: { label: 'Chờ duyệt', bg: '#FFF1E0', color: '#B45300', accent: '#FF8D00' },
  changes_requested: { label: 'Cần chỉnh sửa', bg: '#FFF4E3', color: '#9A5B00', accent: '#F5A524' },
  rejected: { label: 'Bị từ chối', bg: '#FFECEC', color: '#D8232A', accent: '#E0353F' },
  approved: { label: 'Đã đăng', bg: '#E7F9F0', color: '#00893F', accent: '#00CF6A' },
}
const UC_ORDER = ['draft', 'pending', 'changes_requested', 'rejected', 'approved']
// Status tabs on "Use case của tôi" (Shopee-style, "Tất cả" first); each keeps its colour for the count.
const UC_TABS = [
  { key: 'all', label: 'Tất cả', color: '#2c5fff' },
  { key: 'pending', label: 'Chờ duyệt', color: '#FFB020' },
  { key: 'approved', label: 'Đã đăng', color: '#22C55E' },
  { key: 'changes_requested', label: 'Cần chỉnh sửa', color: '#FF7A1A' },
  { key: 'rejected', label: 'Từ chối', color: '#EF4444' },
]

// Same bright gradient/glow text treatment as the Use Case Library hero title.
const GRAD_TEXT = 'background:linear-gradient(180deg,#ffffff 0%,#cfe3ff 46%,#4f93ff 100%); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 6px 40px rgba(26,95,255,.85)) drop-shadow(0 0 16px rgba(90,150,255,.6));'
const GRAD_TEXT_SM = 'background:linear-gradient(180deg,#ffffff 0%,#cfe3ff 46%,#4f93ff 100%); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 3px 14px rgba(26,95,255,.6)) drop-shadow(0 0 6px rgba(90,150,255,.4));'
const heroHeading = css(`margin:0; font:800 34px/1.15 ${FONT}; letter-spacing:-.01em; ${GRAD_TEXT}`)
// Smaller inline sub-headings (the two lists within "Đã lưu") — same gradient treatment,
// scaled-down glow so it doesn't wash out the white empty-state box right below it.
const subHeading = css(`margin:0 0 20px; font:800 26px/1.2 ${FONT}; ${GRAD_TEXT_SM}`)

/** Compact "post" card shared by every column of the Use case board. */
function BoardCard({ p }) {
  return (
    <div style={css('background:#fff; border:1px solid #E6EBF3; border-radius:16px; padding:14px 18px; box-shadow:0 10px 26px rgba(0,0,0,.18);')}>
      <div style={css('display:flex; align-items:center; gap:8px; flex-wrap:wrap;')}>
        <span style={css(`flex:none; white-space:nowrap; display:inline-flex; align-items:center; height:24px; padding:0 11px; border-radius:999px; background:${p.statusBg}; color:${p.statusColor}; font:700 11.5px ${FONT};`)}>{p.statusLabel}</span>
        <span style={css(`margin-left:auto; margin-right:4px; font:400 12.5px var(--zp-font-text); color:#94a3b8;`)}>{p.time}</span>
      </div>
      <h4 style={css(`margin:12px 0 0; font:800 16.5px/1.35 ${FONT}; color:#0F172A; text-wrap:pretty;`)}>{p.title}</h4>
      <p style={css(`margin:8px 0 0; font:400 13.5px/1.55 var(--zp-font-text); color:#5B6675;`)}>{p.desc}</p>
      {p.hasReason && (
        <div style={css(`margin-top:12px; padding:12px 14px; border-radius:12px; background:${p.reasonBg || '#FFECEC'}; font:600 12.5px/1.55 ${FONT}; color:${p.reasonColor || '#B4232A'}; white-space:pre-wrap;`)}>{p.reasonPrefix}: {p.reason}</div>
      )}
      <div style={css(`display:flex; align-items:center; gap:14px; margin-top:14px; padding-top:12px; border-top:1px solid #EEF1F7; font:600 12.5px ${FONT}; color:#64748b;`)}>
        <span>{p.metric}</span>
        <button onClick={p.onOpen} style={css(`margin-left:auto; border:none; background:none; padding:0; cursor:pointer; font:700 12.5px ${FONT}; color:#3366F0;`)}>{p.cta}</button>
      </div>
    </div>
  )
}

/** Rich question card (Questions-page pattern) — reused for "Câu hỏi của tôi" and saved questions. */
function QuestionCard({ q }) {
  const { t } = useI18n()
  return (
    <div
      onClick={q.onOpen}
      className={'zp-card zp-card-q ' + hoverClass(CARD_HOVER)}
      style={css('position:relative; background:#ffffff; border:1px solid transparent; border-radius:20px; cursor:pointer; box-shadow:0 10px 26px rgba(0,0,0,.2); transition:transform .16s ease,box-shadow .16s ease,border-color .16s ease;')}
    >
      <div style={css('display:flex; align-items:center; gap:10px; padding:14px 16px 0;')}>
        <span style={css(`flex:none; width:28px; height:28px; border-radius:50%; background:${q.avatarBg}; color:#fff; display:flex; align-items:center; justify-content:center; font:800 12px ${FONT};${avatarPhotoCss(q.avatarUrl)}`)}>{q.initials}</span>
        <div style={css('flex:1; min-width:0; display:flex; align-items:center; gap:8px;')}>
          <span style={css(`font:600 12.5px ${FONT}; color:#0F172A; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;`)}>{q.author}</span><AnonTag p={q} />
          {/* its topic after the name, as on AI Space: name › topic */}
          {(q.topics || [])[0] && <>
            <svg style={{ flex: 'none', margin: '0 -4px' }} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"></path></svg>
            <span style={css(`min-width:0; font:600 12.5px ${FONT}; color:#0F172A; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;`)}>{q.topics[0]}</span>
          </>}
          <span style={css(`font:400 12.5px var(--zp-font-text); color:#94a3b8; white-space:nowrap;`)}>· {q.time}</span>
        </div>
        {q.menu && <QuestionMenu m={q.menu} />}
      </div>
      <div style={css('padding:6px 16px 0;')}>
        {q.hasTitle !== false && <h3 className="zp-card-title" style={css(`margin:0; font:800 15px/1.38 ${FONT}; color:#0F172A; text-wrap:pretty;`)}>{q.title}</h3>}
        <p style={css(`margin:5px 0 0; font:400 14px/1.55 var(--zp-font-text); color:#3A4757; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;`)}>{renderMentions(q.body)}</p>
      </div>
      <div style={css('display:flex; align-items:center; gap:8px 12px; flex-wrap:wrap; margin:10px 16px 0; padding:9px 0 11px; border-top:1px solid #EEF1F7;')}>
        <CardActions compact helpful={q.helpful} helped={q.helped} onHelpful={q.onHelpful} replies={q.answers} onReply={q.onOpen} saved={q.menu.saved} saves={q.saves} onSave={q.menu.onSave} />
        <TagRow tools={q.tools} />
      </div>
    </div>
  )
}

/** Compact use case preview — same card as Home "Use case nổi bật" and the Use Case Library grid. */
function UseCaseCard({ c }) {
  const { t } = useI18n()
  return (
    <div
      onClick={c.onOpen}
      className={'zp-card ' + hoverClass(CARD_HOVER)}
      style={css('position:relative; border:1px solid transparent; border-radius:18px; background:#ffffff; cursor:pointer; padding:14px 16px; box-shadow:0 10px 26px rgba(0,0,0,.2); transition:transform .18s ease, box-shadow .18s ease, border-color .18s ease;')}
    >
      {c.menu && <div style={css('position:absolute; top:12px; right:12px; z-index:2;')}><QuestionMenu m={c.menu} kind="use case" /></div>}
      <div style={css('display:flex; gap:13px; padding-right:34px;')}>
        <CoverImage c={allCases.find((x) => x.id === c.id) || c} />
        <div style={css('flex:1; min-width:0; display:flex; flex-direction:column; justify-content:center;')}>
          <h3 className="zp-card-title" style={css(`margin:0; font:800 15px/1.38 ${FONT}; color:#0F172A; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;`)}>{c.title}</h3>
        </div>
      </div>
      <div style={css('display:flex; align-items:center; gap:8px; min-width:0; margin-top:10px;')}>
        <span style={css(`flex:none; width:26px; height:26px; border-radius:50%; background:${c.avatarBg}; color:#fff; display:flex; align-items:center; justify-content:center; font:800 11px ${FONT};${avatarPhotoCss(c.avatarUrl)}`)}>{c.initial}</span>
        <span style={css(`font:600 12.5px ${FONT}; color:#0F172A; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;`)}>{c.author}</span>
      </div>
      <TagRow topics={c.topics} tools={c.toolsR.map((x) => x.name)} style={{ marginTop: 10 }} />
      <div style={css('display:flex; align-items:center; gap:8px; margin-top:12px; padding-top:10px; border-top:1px solid #EEF1F7;')}>
        <CardActions compact helpful={c.helpful} helped={c.helped} onHelpful={c.onHelpful} replies={c.comments} onReply={c.onOpenComments} saved={!!c.menu?.saved} onSave={c.menu?.onSave} />
        <button onClick={(e) => { e.stopPropagation(); c.onOpen() }} className={hoverClass('gap:9px;')} style={css(`flex:none; margin-left:auto; display:inline-flex; align-items:center; gap:6px; border:none; background:transparent; padding:0; cursor:pointer; font:800 12.5px ${FONT}; color:#2c5fff; white-space:nowrap; transition:gap .16s;`)}>
          {t('Xem Use Case')}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
        </button>
      </div>
    </div>
  )
}

export default function ProfilePage() {
  const { t } = useI18n()
  const { user, setUser } = useAuth()
  const navigate = useNavigate()
  const { version: pubV, loaded: pubLoaded } = usePublishedUseCases() // approved submissions appear in "Đã lưu" too
  useScrollReturn(pubLoaded ? pubV + 1 : false)
  const location = useLocation()

  // Section is driven by the Sidebar's "Của tôi" sub-links (/profile#usecase|#question|#saved).
  // react-router's useLocation() re-renders on hash-only navigation within the same route, but we
  // also listen for the native `hashchange` event as a fallback, per the known SPA gotcha.
  const [hash, setHash] = useState(location.hash)
  const [showAllNotif, setShowAllNotif] = useState(false)
  const [ucTab, setUcTab] = useState(null) // null = first tab that has posts
  useEffect(() => { setHash(location.hash) }, [location.hash])
  useEffect(() => {
    const onHash = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const notif = useNotifications(!!user)
  // (#question, the posts part, is now "Sự kiện của tôi": posts are no longer written)
  const section = { question: 'event' }[/#(overview|activity|usecase|question|event|saved)\b/.exec(hash || '')?.[1]] || /#(overview|activity|usecase|event|saved)\b/.exec(hash || '')?.[1] || 'overview'
  useTitle({ overview: 'Hồ sơ của tôi', activity: 'Thông báo', usecase: 'Use case của tôi', event: 'Sự kiện của tôi', saved: 'Đã lưu' }[section])

  const [myQuestions, setMyQuestions] = useState([])
  const [savedQuestions, setSavedQuestions] = useState([])
  const [answersGiven, setAnswersGiven] = useState(0)
  const [myUseCases, setMyUseCases] = useState([])
  // events I run (created / co-host) and the ones I'm interested in, past ones included
  const [myEvents, setMyEvents] = useState({ hosting: [], interested: [] })
  const [evTab, setEvTab] = useState('hosting')
  // "Muốn nghe" topics I saved
  const [savedTopics, setSavedTopics] = useState([])
  const [savedEvents, setSavedEvents] = useState([])
  const [savedUseCaseIds, setSavedUseCaseIds] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [ucMeta, setUcMeta] = useState({})
  const refreshUcMeta = (ucId) => api.useCaseMeta(ucId).then((d) => setUcMeta((m) => ({ ...m, [ucId]: d }))).catch(() => {})
  useEffect(() => { if (savedUseCaseIds.length) api.useCaseMetaBatch(savedUseCaseIds).then((d) => setUcMeta((m) => ({ ...m, ...(d.meta || {}) }))).catch(() => {}) }, [savedUseCaseIds])

  // Each part loads on its own: one failed request must not blank the whole profile (it used to,
  // silently — "Use case của tôi" showed 0 while the approval notification was right there).
  const [loadErr, setLoadErr] = useState({})
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => {
    if (!user) { setLoaded(true); return }
    setLoadErr({})
    const part = (key, p, apply) => p.then(apply).then(() => true, () => { setLoadErr((e) => ({ ...e, [key]: true })); return false })
    Promise.all([
      part('questions', api.listQuestions(), (qd) => {
        const qs = qd.questions || []
        setMyQuestions(qs.filter((q) => q.authorId === user.id))
        setSavedQuestions(qs.filter((q) => q.saved))
        let answered = 0
        qs.forEach((q) => (q.answers || []).forEach((a) => { if (a.authorId === user.id) answered++ }))
        setAnswersGiven(answered)
      }),
      part('usecases', api.listSubmissions('?mine=1'), (sd) => setMyUseCases(sd.submissions || [])),
      part('events', api.myEvents(), (d) => setMyEvents({ hosting: d.hosting || [], interested: d.interested || [] })),
      part('topics', api.listTopics(), (d) => setSavedTopics((d.topics || []).filter((x) => x.saved))),
      part('savedEvents', api.savedEvents(), (d) => setSavedEvents(d.events || [])),
      part('saved', api.mySavedUseCaseIds(), (d) => setSavedUseCaseIds(d.ids || [])),
    ]).finally(() => setLoaded(true))
  }, [user, reloadKey])
  const loadFailed = Object.keys(loadErr).length > 0
  const loadErrorBox = loadFailed ? (
    <div role="alert" style={css(`display:flex; align-items:center; gap:12px; margin:0 0 12px; padding:10px 14px; border-radius:12px; background:#FFF4E3; border:1px solid #F5D29A; font:600 13px ${FONT}; color:#7A4700;`)}>
      <span style={css('flex:1;')}>{t('Không tải được')} {[loadErr.usecases && t('use case của bạn'), loadErr.questions && t('post'), loadErr.saved && t('mục đã lưu')].filter(Boolean).join(', ')}.</span>
      <button onClick={() => setReloadKey((k) => k + 1)} style={css(`flex:none; height:30px; padding:0 14px; border:none; border-radius:999px; background:#2c5fff; color:#fff; font:700 12.5px ${FONT}; cursor:pointer;`)}>{t('Thử lại')}</button>
    </div>
  ) : null

  if (!user) {
    return (
      <Layout active="profile">
        <div style={css('display:flex; align-items:center; justify-content:center; padding:120px 24px;')}>
          <div style={css(`font:700 18px ${FONT}; color:#fff;`)}>{t('Bạn cần đăng nhập để xem hồ sơ.')}</div>
        </div>
      </Layout>
    )
  }

  // ---- shared card mappers ----
  const mapQuestion = (q) => ({
    id: q.id,
    anonymous: q.anonymous, alias: q.alias, realAuthor: q.realAuthor, authorId: q.authorId,
    initials: q.initials,
    avatarBg: q.avatarColor || avatarColor(q.author),
    avatarUrl: q.avatarUrl || null,
    author: q.author,
    team: q.team,
    time: threadTime(q.time),
    title: q.title,
    hasTitle: q.hasTitle,
    body: q.body,
    saves: q.saves || 0,
    topics: q.topics || [], tools: q.tools || [],
    accepted: q.answers.some((a) => a.accepted),
    helpful: q.answers.reduce((n, a) => n + (a.helpful || 0), 0) + (q.qHelpful || 0),
    helped: !!q.iHelpedQ,
    onHelpful: () => api.reactQuestion(q.id).then((d) => {
      const swap = (list) => list.map((x) => (x.id === q.id ? d.question : x))
      setMyQuestions(swap); setSavedQuestions(swap)
    }).catch(() => {}),
    // the 💬 count: every reply and every comment under them
    answers: q.answers.reduce((n, a) => n + 1 + (a.comments || []).length, 0),
    onOpen: () => navigate(`/questions/${encodeURIComponent(q.id)}`),
    // ⋯ menu, same actions as the Questions page card
    menu: {
      saved: !!q.saved,
      canEdit: q.authorId === user.id,
      canDelete: q.authorId === user.id || !!user.isAdmin,
      onCopy: () => copyWithToast(window.location.origin + '/questions/' + encodeURIComponent(q.id), 'Đã sao chép link'),
      onSave: () => api.saveQuestion(q.id).then((d) => {
        if (d && d.question) setMyQuestions((list) => list.map((x) => (x.id === q.id ? d.question : x)))
        setSavedQuestions((list) => (d && d.question && d.question.saved ? [d.question, ...list.filter((x) => x.id !== q.id)] : list.filter((x) => x.id !== q.id)))
      }).catch(() => {}),
      onEdit: () => navigate('/#edit=' + encodeURIComponent(q.id)),
      onDelete: () => api.deleteQuestion(q.id).then(() => {
        setMyQuestions((list) => list.filter((x) => x.id !== q.id)); setSavedQuestions((list) => list.filter((x) => x.id !== q.id))
      }).catch(() => {}),
    },
  })
  const myQuestionCards = myQuestions.map(mapQuestion)
  const savedQuestionCards = savedQuestions.map(mapQuestion)

  // ---- use case board (status columns, always in this order) ----
  const ucCta = (c) => ({ changes_requested: t('Xem góp ý & chỉnh sửa'), rejected: t('Gửi use case mới'), draft: t('Tiếp tục chỉnh sửa'), approved: t('Xem trên AI Space') })[c.reviewStatus] || t('Xem use case')
  const ucHref = (c) => ({ changes_requested: `/review/${encodeURIComponent(c.id)}`, pending: `/review/${encodeURIComponent(c.id)}`, rejected: '/?share=1', draft: '/?share=1', approved: `/use-cases/${encodeURIComponent(c.id)}` })[c.reviewStatus] || '/profile#usecase'
  const ucPosts = myUseCases.map((c) => {
    const st = UC_STATUS[c.reviewStatus] || UC_STATUS.pending
    return {
      id: c.id,
      statusKey: c.reviewStatus,
      statusLabel: t(st.label),
      statusBg: st.bg,
      statusColor: st.color,
      time: relativeTime(c.time),
      title: c.title,
      desc: stripInline(c.problem),
      hasReason: (c.reviewStatus === 'rejected' || c.reviewStatus === 'changes_requested') && !!c.adminNote,
      reasonPrefix: c.reviewStatus === 'changes_requested' ? t('Admin cần bổ sung') : t('Lý do từ chối'),
      reasonBg: c.reviewStatus === 'changes_requested' ? '#FFF4E3' : '#FFECEC',
      reasonColor: c.reviewStatus === 'changes_requested' ? '#7A4700' : '#B4232A',
      reason: c.adminNote,
      metric: c.reviewStatus === 'approved' ? t('Đã đăng') : t('Chưa đăng'),
      cta: ucCta(c),
      onOpen: () => navigate(ucHref(c)),
    }
  })
  const ucTabs = UC_TABS.map((tab) => {
    const items = tab.key === 'all' ? ucPosts : ucPosts.filter((p) => p.statusKey === tab.key)
    return { ...tab, label: t(tab.label), count: items.length, items }
  })
  // Default: posts that need my action first, then whatever has posts, else "Tất cả".
  const activeUcTab = ucTabs.find((x) => x.key === ucTab) || ucTabs.find((x) => x.key === 'changes_requested' && x.count > 0) || ucTabs.find((x) => x.key !== 'all' && x.count > 0) || ucTabs.find((x) => x.key === 'all')

  // ---- saved section ----
  const savedUseCaseCards = savedUseCaseIds
    .map((id) => allCases.find((c) => c.id === id))
    .filter(Boolean)
    .map((c) => ({
      id: c.id,
      title: c.title,
      desc: c.desc,
      author: c.author,
      initial: c.author.slice(0, 1).toUpperCase(),
      avatarBg: avatarColor(c.author),
      avatarUrl: avatarPhoto(c.author),
      topics: (prdMeta[c.id] || {}).topics || [],
      helpful: ucMeta[c.id] ? ucMeta[c.id].helpful : (prdMeta[c.id] || {}).helpful || 0,
      helped: !!(ucMeta[c.id] && ucMeta[c.id].iHelped),
      comments: ucMeta[c.id] ? ucMeta[c.id].comments.length : 0,
      onHelpful: () => api.reactUseCase(c.id).then(() => refreshUcMeta(c.id)).catch(() => {}),
      onOpenComments: () => { rememberReturn(c.id); navigate(`/use-cases/${c.id}#comments`) },
      toolsR: c.tools.map((name) => ({ name })),
      onOpen: () => { rememberReturn(c.id); navigate(`/use-cases/${c.id}`) },
      menu: {
        saved: true,
        canEdit: !!c.authorId && c.authorId === user.id,
        canDelete: false,
        onCopy: () => copyWithToast(window.location.origin + '/use-cases/' + encodeURIComponent(c.id), 'Đã sao chép link'),
        onSave: () => api.saveUseCase(c.id).then(() => setSavedUseCaseIds((ids) => ids.filter((x) => x !== c.id))).catch(() => {}),
        onEdit: () => navigate('/?edit=' + encodeURIComponent(c.id)),
        onDelete: () => {},
      },
    }))

  // The share form's autosaved drafts (kept in this browser, several at once): shown on top of "Use case của tôi".
  const ucDrafts = listUcDrafts().filter((d) => d.shareForm && Object.values(d.shareForm).some((v) => String(v || '').trim()))

  const sectionTitle = section === 'overview' ? t('Hồ sơ của tôi') : section === 'activity' ? t('Thông báo') : section === 'usecase' ? t('Use case của tôi') : section === 'event' ? t('Sự kiện của tôi') : section === 'saved' ? t('Đã lưu') : ''

  return (
    <Layout active="profile" noTop={section === 'activity'}>
      <div style={css('position:relative; background:#07070c; color:#e8eefc;' + BLEED)}>
        <SpaceBackdrop arcTop={section ? 200 : 230} />

        {/* Profile header — only on the main view, hidden once a specific section is selected. */}
        {/* Section heading — gradient/glow style, no item-count label (removed per latest design revision). */}
        {section && (
          <section style={css('position:relative; padding:22px var(--zp-gutter) 0;')}>
            <div style={css('max-width:760px; margin:0 auto;')}>
              <h1 style={heroHeading}>{sectionTitle}</h1>
              {loaded && loadErrorBox && <div style={css('margin-top:12px;')}>{loadErrorBox}</div>}
            </div>
          </section>
        )}

        {section === 'overview' && (
          <section style={css('position:relative; padding:18px var(--zp-gutter) 20px;')}>
            <div style={css('max-width:760px; margin:0 auto; display:flex; flex-direction:column; gap:14px;')}>
              <ProfileCard user={user} setUser={setUser} />
              <div className="zp-profile-stats">
                {[
                  ['usecase', 'Use case của tôi', myUseCases.length, `${myUseCases.filter((c) => c.reviewStatus === 'approved').length} ${t('đã đăng')}`],
                  ['event', 'Sự kiện tôi tổ chức', myEvents.hosting.length, `${myEvents.interested.length} ${t('sự kiện đang quan tâm')}`],
                  // Đã lưu has its own link in the menu; this card counts the use cases still being written
                  ['drafts', 'Bản nháp', ucDrafts.length, `${t('use case chưa gửi duyệt')}`],
                ].map(([key, label, n, sub]) => (
                  <div key={key} style={css('display:flex; flex-direction:column; padding:16px 18px; border-radius:18px; background:#fff; border:1px solid #E6EBF3; box-shadow:0 10px 24px rgba(30,50,90,.08);')}>
                    <div style={css(`font:700 13px ${FONT}; color:#64748b;`)}>{t(label)}</div>
                    <div style={css(`margin-top:4px; font:800 34px/1.1 ${FONT}; color:#0F172A;`)}>{loaded ? n : '…'}</div>
                    <div style={css(`margin-top:2px; font:500 12.5px ${FONT}; color:#94a3b8;`)}>{loaded ? sub : ''}</div>
                    <button onClick={() => (key === 'drafts' ? (ucDrafts.length ? document.getElementById('my-usecases')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : navigate('/?share=1')) : document.getElementById(key === 'usecase' ? 'my-usecases' : 'my-events')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))} className={hoverClass('gap:9px !important;')} style={css(`margin-top:12px; align-self:flex-start; display:inline-flex; align-items:center; gap:6px; padding:0; border:none; background:none; cursor:pointer; font:800 13px ${FONT}; color:#2c5fff; transition:gap .15s;`)}>
                      {t('Xem thêm')}
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {section === 'activity' && (
          <section style={css('position:relative; padding:14px var(--zp-gutter) 0;')}>
            <div style={css('max-width:760px; margin:0 auto;')}>
              <div style={css('background:#fff; border:1px solid #E6EBF3; border-radius:16px; overflow:hidden;')}>
                <div style={css('display:flex; justify-content:flex-end; padding:10px 16px; border-bottom:1px solid #EEF1F7;')}>
                  {notif.unread > 0 ? (<button onClick={() => markNotificationsRead()} disabled={!notif.unread} style={css(`border:none; background:transparent; cursor:${notif.unread ? 'pointer' : 'default'}; font:700 12.5px ${FONT}; color:${notif.unread ? '#3366F0' : '#94a3b8'}; padding:0;`)}>{t('Đánh dấu đã đọc tất cả')}</button>) : <span style={css(`font:600 12.5px ${FONT}; color:#94a3b8;`)}>{t('Đã đọc hết')}</span>}
                </div>
                {notif.loaded && notif.items.length === 0 && (
                  <div style={css(`padding:32px 18px; text-align:center; font:600 13.5px ${FONT}; color:#94a3b8;`)}>{t('Chưa có thông báo nào. Khi có người trả lời, bình luận hoặc nhắc đến bạn, thông báo sẽ hiện ở đây.')}</div>
                )}
                {notif.items.slice(0, showAllNotif ? undefined : 6).map((n) => {
                  const unread = n.unread
                  return (
                    <div key={n.id} onClick={() => { if (unread) markNotificationsRead([n.id]); if (n.href) navigate(n.href) }} className={hoverClass('background:#F7F9FD;')} style={css(`display:flex; gap:12px; align-items:center; padding:10px 16px; border-bottom:1px solid #F3F5FA; background:${unread ? '#F3F7FF' : '#fff'}; cursor:pointer;`)}>
                      <span style={css(`flex:none; width:30px; height:30px; border-radius:10px; background:${n.iconBg}; color:${n.iconFg}; display:flex; align-items:center; justify-content:center;`)}>{(NOTIF_ICONS[n.icon] || NOTIF_ICONS[n.kind]) || NOTIF_ICONS.answer}</span>
                      <div style={css('flex:1; min-width:0;')}>
                        <div style={css(unread ? `font:800 13.5px/1.5 ${FONT}; color:#1a5fff;` : `font:400 13.5px/1.5 var(--zp-font-text); color:#475569;`)}>{n.text}</div>
                        <div style={css(`margin-top:1px; font:400 12px var(--zp-font-text); color:#94a3b8;`)}>{n.timeLabel}</div>
                      </div>
                      {unread && <span style={css('flex:none; width:9px; height:9px; border-radius:50%; background:#2c5fff; box-shadow:0 0 0 3px rgba(44,95,255,.18);')}></span>}
                    </div>
                  )
                })}
                {notif.items.length > 6 && (
                  <button onClick={() => setShowAllNotif((v) => !v)} className={hoverClass('background:#F7F9FD;')} style={css(`display:block; width:100%; padding:10px 16px; border:none; background:#fff; cursor:pointer; font:700 12.5px ${FONT}; color:#2c5fff;`)}>
                    {showAllNotif ? t('Thu gọn') : t('Xem thêm') + ` ${notif.items.length - 6} ` + t('thông báo')}
                  </button>
                )}
              </div>
            </div>
          </section>
        )}


        {/* "Use case của tôi" and "Câu hỏi của tôi" live on the profile page itself (and still on their own #hash views). */}
        {(section === 'usecase' || section === 'overview') && (
          <section style={css(`position:relative; padding:${section === 'overview' ? '10px var(--zp-gutter) 12px' : '18px var(--zp-gutter) 40px'};`)}>
            <div style={css('max-width:760px; margin:0 auto;')}>
              {section === 'overview' && <h2 id="my-usecases" style={css(`scroll-margin-top:80px; margin:0 0 12px; font:800 22px ${FONT}; ${GRAD_TEXT_SM}`)}>{t('Use case của tôi')}</h2>}
              {/* one white card, Shopee-style: the status tabs across the top, the use cases under them */}
              <div style={css('background:#fff; border-radius:18px; box-shadow:0 14px 34px rgba(3,12,40,.3); overflow:hidden;')}>
              <StatusTabs tabs={ucTabs} active={activeUcTab.key} onPick={setUcTab} />
              <div style={css('display:flex; flex-direction:column; gap:12px; padding:16px;')}>
                {ucDrafts.map((d) => (
                  <div key={d.id} id={'uc-draft-' + d.id} onClick={() => navigate('/?share=1&draft=' + encodeURIComponent(d.id))} className={'zp-card ' + hoverClass('transform:translateY(-2px); border-color:#CFE0FF;')} style={css('cursor:pointer; background:#fff; border:1.5px dashed #B9CCF8; border-radius:16px; padding:14px 18px; display:flex; align-items:center; gap:14px;')}>
                    <span style={css(`flex:none; display:inline-flex; align-items:center; height:24px; padding:0 11px; border-radius:999px; background:#EDF0FA; color:#3A4757; font:700 11.5px ${FONT};`)}>{t('Bản nháp')}</span>
                    <div style={css('flex:1; min-width:0;')}>
                      <div className="zp-card-title" style={css(`font:700 14.5px ${FONT}; color:#0F172A; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;`)}>{ucDraftTitle(d) || t('(Chưa có tên use case)')}</div>
                      <div style={css(`margin-top:3px; font:400 12.5px var(--zp-font-text); color:#94a3b8;`)}>{t('Use case đang soạn, chưa gửi duyệt')}{ucDraftWhen(d) ? ' · ' + t(ucDraftWhen(d)) : ''}</div>
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); navigate('/?share=1&draft=' + encodeURIComponent(d.id)) }} style={css(`flex:none; height:32px; padding:0 14px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff,#2c5fff); color:#fff; font:700 12.5px ${FONT}; cursor:pointer;`)}>{t('Tiếp tục chỉnh sửa')} →</button>
                  </div>
                ))}
                {activeUcTab.items.map((p) => <BoardCard key={p.id} p={p} />)}
                {activeUcTab.items.length === 0 && ucDrafts.length === 0 && (
                  <div style={css(`padding:28px 24px; text-align:center; font:600 13.5px ${FONT}; color:#94a3b8;`)}>
                    {activeUcTab.key === 'all' ? t('Bạn chưa chia sẻ use case nào.') : t('Chưa có use case ở mục này.')}
                    {ucPosts.length === 0 && (
                      <div style={{ marginTop: 14 }}>
                        <button onClick={() => navigate('/?share=1')} style={css(`height:40px; padding:0 20px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff,#2c5fff); color:#fff; font:700 13.5px ${FONT}; cursor:pointer; box-shadow:0 10px 22px rgba(44,95,255,.35);`)}>{t('Chia sẻ use case đầu tiên')}</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              </div>
            </div>
          </section>
        )}

        {(section === 'event' || section === 'overview') && (() => {
          // the same white card as "Use case của tôi": tabs across the top, the events under them
          const tabs = [
            { key: 'hosting', label: t('Sự kiện tôi tổ chức'), count: myEvents.hosting.length, color: '#2c5fff' },
            { key: 'interested', label: t('Sự kiện tôi quan tâm'), count: myEvents.interested.length, color: '#2c5fff' },
          ]
          const items = myEvents[evTab] || []
          return (
            <section style={css(`position:relative; padding:${section === 'overview' ? '22px var(--zp-gutter) 40px' : '18px var(--zp-gutter) 40px'};`)}>
              <div style={css('max-width:760px; margin:0 auto;')}>
                {section === 'overview' && <h2 id="my-events" style={css(`scroll-margin-top:80px; margin:0 0 12px; font:800 22px ${FONT}; ${GRAD_TEXT_SM}`)}>{t('Sự kiện của tôi')}</h2>}
                <div style={css('background:#fff; border-radius:18px; box-shadow:0 14px 34px rgba(3,12,40,.3); overflow:hidden;')}>
                  <StatusTabs tabs={tabs} active={evTab} onPick={setEvTab} />
                  <div style={css('display:flex; flex-direction:column; padding:6px 16px 10px;')}>
                    {items.map((ev) => <EventRow key={ev.id} ev={ev} onOpen={() => navigate('/events?event=' + encodeURIComponent(ev.id))} />)}
                    {loaded && items.length === 0 && (
                      <div style={css(`padding:26px 16px; text-align:center; font:600 13.5px ${FONT}; color:#94a3b8;`)}>
                        {evTab === 'hosting' ? t('Bạn chưa tổ chức sự kiện nào.') : t('Bạn chưa quan tâm sự kiện nào.')}
                        <div style={{ marginTop: 12 }}>
                          <button onClick={() => navigate(evTab === 'hosting' ? '/events?new=event' : '/events')} style={css(`height:38px; padding:0 18px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff,#2c5fff); color:#fff; font:700 13px ${FONT}; cursor:pointer;`)}>{evTab === 'hosting' ? t('Tạo sự kiện') : t('Xem các sự kiện')}</button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )
        })()}

        {section === 'saved' && (
          <section style={css('position:relative; padding:14px var(--zp-gutter) 28px;')}>
            <div style={css('max-width:760px; margin:0 auto;')}>
              <h3 style={subHeading}>{t('Use case đã lưu')}</h3>
              {savedUseCaseCards.length === 0 ? (
                <div style={css(`background:#fff; border:1px dashed #DDE3EC; border-radius:16px; padding:32px; text-align:center; margin-bottom:24px; font:600 13.5px ${FONT}; color:#94a3b8;`)}>{t('Bạn chưa lưu use case nào.')}</div>
              ) : (
                <div style={css('display:flex; flex-direction:column; gap:12px; margin-bottom:24px;')}>
                  {savedUseCaseCards.map((c) => <UseCaseCard key={c.id} c={c} />)}
                </div>
              )}

              {/* always there, like Use case đã lưu: empty, it says so */}
              <h3 style={subHeading}>{t('Sự kiện đã lưu')}</h3>
              {savedEvents.length === 0 ? (
                <div style={css(`background:#fff; border:1px dashed #DDE3EC; border-radius:16px; padding:32px; text-align:center; margin-bottom:24px; font:600 13.5px ${FONT}; color:#94a3b8;`)}>{t('Bạn chưa lưu sự kiện nào.')}</div>
              ) : (
                <div style={css('background:#fff; border-radius:18px; box-shadow:0 14px 34px rgba(3,12,40,.3); padding:6px 16px 10px; margin-bottom:24px;')}>
                  {savedEvents.map((ev) => <EventRow key={ev.id} ev={ev} onOpen={() => navigate('/events?event=' + encodeURIComponent(ev.id))} />)}
                </div>
              )}
              {savedTopics.length > 0 && (<>
                <h3 style={subHeading}>{t('Chủ đề đã lưu')}</h3>
                <div style={css('display:flex; flex-direction:column; gap:12px; margin-bottom:24px;')}>
                  {savedTopics.map((tp) => (
                    <div key={tp.id} role="button" tabIndex={0} onClick={() => navigate('/events?topic=' + encodeURIComponent(tp.id))} onKeyDown={(e) => { if (e.key === 'Enter') navigate('/events?topic=' + encodeURIComponent(tp.id)) }}
                      className={'zp-card ' + hoverClass(CARD_HOVER)} style={css('cursor:pointer; background:#fff; border:1px solid transparent; border-radius:18px; padding:12px 14px; box-shadow:0 10px 26px rgba(0,0,0,.2);')}>
                      <div className="zp-card-title" style={css(`font:800 15px/1.38 ${FONT}; color:#0F172A;`)}>{tp.title}</div>
                      <div style={css('margin-top:3px; font-size:12.5px; color:#5B6B82;')}>{tp.votes} {t('người quan tâm')}{tp.commentCount ? ` · ${tp.commentCount} ${t('bình luận')}` : ''}</div>
                    </div>
                  ))}
                </div>
              </>)}
              {/* posts saved before posting was taken off the site */}
              {savedQuestionCards.length > 0 && (<>
                <h3 style={subHeading}>{t('Bài viết đã lưu')}</h3>
                <div style={css('display:flex; flex-direction:column; gap:12px;')}>
                  {savedQuestionCards.map((q) => <QuestionCard key={q.id} q={q} />)}
                </div>
              </>)}
            </div>
          </section>
        )}
      </div>
    </Layout>
  )
}

/** One event in "Sự kiện của tôi": the date as a little calendar leaf, name, when and where, my role. */
function EventRow({ ev, onOpen }) {
  const d = new Date(ev.startsAt)
  const role = ev.isMine ? 'Người tạo' : ev.isHost ? 'Đồng tổ chức' : ''
  return (
    <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter') onOpen() }} className={hoverClass('background:#F5F8FE !important;')}
      style={css(`display:flex; align-items:center; gap:14px; padding:12px 10px; margin:0 -10px; border-radius:12px; cursor:pointer; opacity:${ev.past ? 0.62 : 1}; border-bottom:1px solid #F1F4F9;`)}>
      <div style={css('flex:none; width:48px; border-radius:10px; overflow:hidden; text-align:center; border:1px solid #E6EBF3; background:#fff;')}>
        <div style={css(`background:${ev.past ? '#94a3b8' : '#D8232A'}; color:#fff; font:700 10px/18px ${FONT};`)}>TH {d.getMonth() + 1}</div>
        <div style={css(`font:800 18px/28px ${FONT}; color:#0F172A;`)}>{d.getDate()}</div>
      </div>
      <div style={css('flex:1; min-width:0;')}>
        <div style={css(`font:700 14.5px/1.35 ${FONT}; color:#0F172A; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;`)}>{ev.title}</div>
        <div style={css('margin-top:2px; font:400 12.5px/1.45 var(--zp-font-text); color:#64748b; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;')}>{ev.past ? 'Đã diễn ra · ' : ''}{whenLabel(ev)} · {ev.location}</div>
        <div style={css('margin-top:2px; font:400 12px var(--zp-font-text); color:#94a3b8;')}>{ev.interestCount ? `${ev.interestCount} người quan tâm` : 'Chưa ai quan tâm'}{ev.commentCount ? ` · ${ev.commentCount} bình luận` : ''}</div>
      </div>
      {role && <span style={css(`flex:none; height:24px; padding:0 10px; border-radius:999px; background:#EEF3FF; color:#2c5fff; display:inline-flex; align-items:center; font:700 11.5px ${FONT};`)}>{role}</span>}
    </div>
  )
}

// Status tabs, Shopee-style: equal tabs across the top of the white card, the current one in blue with a
// line under it; a count shows in brackets once the tab holds something. Used by "Use case của tôi".
function StatusTabs({ tabs, active, onPick }) {
  return (
    <div role="tablist" className="zp-noscrollbar" style={css('display:flex; overflow-x:auto; border-bottom:1px solid #EEF1F7;')}>
      {tabs.map((tab) => {
        const on = tab.key === active
        return (
          <button
            key={tab.key}
            role="tab"
            aria-selected={on}
            onClick={() => onPick(tab.key)}
            className={on ? undefined : hoverClass('color:#2c5fff !important;')}
            style={css(`flex:1 0 auto; height:52px; padding:0 12px; border:none; border-bottom:2px solid ${on ? '#2c5fff' : 'transparent'}; margin-bottom:-1px; background:transparent; cursor:pointer; white-space:nowrap; font:${on ? 700 : 600} 14px ${FONT}; color:${on ? '#2c5fff' : '#334155'}; transition:color .15s, border-color .15s;`)}
          >
            {tab.label}
            {tab.count > 0 && <span style={css(`margin-left:4px; color:${tab.key === 'all' ? (on ? '#2c5fff' : '#64748b') : tab.color};`)}>({tab.count})</span>}
          </button>
        )
      })}
    </div>
  )
}

/** ⋯ menu on a thread / use case card: copy link and (own posts) edit / delete with a confirm step; saving is on the card's action row. */
function QuestionMenu({ m, kind = 'post' }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setConfirm(false) } }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const item = (color) => `display:flex; align-items:center; gap:10px; width:100%; padding:9px 11px; border:none; background:transparent; cursor:pointer; border-radius:9px; font:600 13px ${FONT}; color:${color}; text-align:left;`
  const pick = (fn) => (e) => { e.stopPropagation(); setOpen(false); fn() }
  return (
    <div ref={ref} onClick={(e) => e.stopPropagation()} style={css('position:relative; flex:none;')}>
      <button onClick={() => { setOpen((o) => !o); setConfirm(false) }} title={t('Tuỳ chọn')} aria-label={t('Tuỳ chọn')} aria-haspopup="menu" aria-expanded={open} className={hoverClass('background:#EEF2F9 !important;')} style={css('width:30px; height:30px; border:1px solid #E6EBF3; border-radius:9px; background:#fff; color:#64748b; cursor:pointer; display:flex; align-items:center; justify-content:center; padding:0;')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="5" cy="12" r="1.3"></circle><circle cx="12" cy="12" r="1.3"></circle><circle cx="19" cy="12" r="1.3"></circle></svg>
      </button>
      {open && (
        <div role="menu" style={css('position:absolute; right:0; top:36px; width:210px; background:#fff; border:1px solid #E6EBF3; border-radius:12px; box-shadow:0 18px 40px rgba(15,23,42,.18); padding:5px; z-index:90;')}>
          {confirm ? (
            <div style={css('padding:8px;')}>
              <div style={css(`font:700 13px ${FONT}; color:#0F172A;`)}>{t('Xoá vĩnh viễn ' + kind + ' này?')}</div>
              <div style={css('display:flex; gap:6px; margin-top:10px;')}>
                <button onClick={() => setConfirm(false)} style={css(`flex:1; height:32px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font:700 12.5px ${FONT}; cursor:pointer;`)}>{t('Huỷ')}</button>
                <button onClick={pick(m.onDelete)} style={css(`flex:1; height:32px; border:none; border-radius:999px; background:#D8232A; color:#fff; font:700 12.5px ${FONT}; cursor:pointer;`)}>{t('Xoá')}</button>
              </div>
            </div>
          ) : (
            <>
              <button role="menuitem" onClick={pick(m.onCopy)} className={hoverClass('background:#F4F7FE;')} style={css(item('#0F172A'))}>{t('Sao chép link')}</button>
              {m.canEdit && <button role="menuitem" onClick={pick(m.onEdit)} className={hoverClass('background:#F4F7FE;')} style={css(item('#0F172A'))}>{t('Chỉnh sửa')}</button>}
              {m.canDelete && <button role="menuitem" onClick={(e) => { e.stopPropagation(); setConfirm(true) }} className={hoverClass('background:#FFF4F4;')} style={css(item('#D8232A'))}>{t('Xoá ' + kind)}</button>}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Profile header: photo, name and department (from Microsoft). */
function ProfileCard({ user }) {
  return (
    <div style={css('padding:22px 24px; border-radius:20px; background:#fff; border:1px solid #E6EBF3; box-shadow:0 14px 34px rgba(8,16,40,.25);')}>
      <div style={css('display:flex; align-items:center; gap:18px; flex-wrap:wrap;')}>
        <AvatarPhotoPicker size={76} bare />
        <div style={css('min-width:0;')}>
          <div style={css(`font:800 22px/1.2 ${FONT}; color:#0F172A;`)}>{user.domain || user.name}</div>
          <div style={css(`margin-top:3px; font:500 13.5px ${FONT}; color:#64748b;`)}>{[user.name, user.team].filter(Boolean).join(' · ')}</div>
          <div style={css(`margin-top:2px; font:500 12.5px ${FONT}; color:#94a3b8;`)}>{user.email}</div>
        </div>
      </div>
    </div>
  )
}
