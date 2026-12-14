import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { copyWithToast } from '../lib/clipboard.js'
import { fold } from '../lib/fold.js'
import { parseUseCaseDocx, TEMPLATE_URL } from '../lib/docxImport.js'
import { rememberReturn, hasReturn, useScrollReturn } from '../lib/scrollReturn.js'
import { useUrlFilters } from '../hooks/useUrlFilters.js'
import { useTitle } from '../hooks/useTitle.js'
import RichText from '../components/RichText.jsx'
import { listUcDrafts, saveUcDraft, removeUcDraft, newDraftId, ucDraftTitle, ucDraftWhen } from '../lib/ucDrafts.js'
import { AI_TOOLS, OTHER, categoryOf, toolGroup, CATEGORIES, renameCategories } from '../lib/taxonomy.js'
import { renderMentions } from '../components/MentionField.jsx'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useDialog } from '../hooks/useDialog.js'
import { useSidebarLayout } from '../hooks/useSidebarCollapsed.js'
import { markOtherPick, focusIfJustPicked } from '../lib/focusOther.js'
import { css, hoverClass, CARD_HOVER } from '../lib/style.js'
import { useI18n } from '../i18n/I18nContext.jsx'
import { useAuth } from '../auth/AuthContext.jsx'
import CommentMenu, { InlineEdit, useCommentModals, LikeButton, ReplyButton, RepliesToggle } from '../components/CommentMenu.jsx'
import { api, relativeTime } from '../lib/api.js'
import { usePublishedUseCases, loadPublishedUseCases } from '../lib/publishedUseCases.js'
import Layout from '../components/Layout.jsx'
import SpaceBackdrop, { BLEED } from '../components/SpaceBackdrop.jsx'
import HeroWordmark from '../components/HeroWordmark.jsx'
import CardActions from '../components/CardActions.jsx'
import RichArea from '../components/RichArea.jsx'
import FilterPill from '../components/FilterPill.jsx'
import { DETAIL_COL, DetailHero, Toc, FloatingBack } from '../components/UseCaseDetailParts.jsx'
import { DetailSections, detailLayout } from '../components/UseCaseDetailView.jsx'
import { buildTemplate } from '../data/useCaseTemplate.js'
import { submissionTpl } from '../data/submissionTpl.js'
import AnonTag from '../components/AnonTag.jsx'
import { alertIfAliasTaken } from '../components/AnonToggle.jsx'
import { cropCover } from '../lib/cover.js'
import { useCommentAttachments, PendingAttachments, CommentFiles } from '../components/CommentAttachments.jsx'
import { askRemovalReason } from '../components/RemovalReason.jsx'
import MentionInput from '../components/MentionInput.jsx'
import PageActionBar from '../components/PageActionBar.jsx'
import EventsPanel from '../components/Events.jsx'
import Avatar from '../components/Avatar.jsx'
import MoreMenu, { MENU_ICON } from '../components/MoreMenu.jsx'
import { openCreatePost, QUESTION_POSTED } from '../components/CreatePost.jsx'
import { avatarPhotoCss } from '../components/Avatar.jsx'
import {
  allCases, prdMeta, caseDetail, teamsData, authorInfoFor,
  avatarColor, avatarPhoto, statusMeta, kindOf, statusOf, levelMeta, levelChip,
  newestFirst, postedLabel, pendingCases, pendingCard, boothDone, renameFlags,
} from '../data/useCases.js'
import { BoothInterest, BoothOwnerBar, ExhibitionCarousel } from '../components/PendingCases.jsx'
import { toneObj } from '../lib/theme.js'

// AI Exhibition categories → the share form's (a booth's write-up starts in the closest one)
const BOOTH_CATS = { 'Software Development': 'Coding & Development', 'Test Automation': 'Coding & Development', 'Chatbot & Knowledge Search': 'Research & Knowledge',
  'Config & Operations Automation': 'Automation & Workflow', 'Data Analytics & Monitoring': 'Data & Analysis', 'Docs, Content & Design': 'Content & Creative' }
// the share form's Chủ đề list is the filter's (lib/taxonomy.js), so the two always match
const CATS = CATEGORIES
const TOPICS = ['Prompting', 'Tài liệu dài', 'Tóm tắt', 'Bảo mật dữ liệu', 'Tiếng Việt', 'Ticket & CSKH', 'Code review', 'Báo cáo', 'Khác']
const TOOLS = [...AI_TOOLS, OTHER]
const SORT_OPTS = [{ label: 'Mới nhất', val: 'new' }, { label: 'Đang được bàn luận', val: 'talk' }, { label: 'Được yêu thích nhất', val: 'helpful' }]
// Số liệu & hình ảnh as a table: three empty rows to start with
// a Category as the form names it ("Other" reads Khác)
const categoryLabel = (raw) => { const k = categoryOf(raw); return k === 'Other' ? 'Khác' : k }
const EMPTY_METRICS = { rows: [['', '', ''], ['', '', ''], ['', '', '']], note: '' }
const metricsOf = (m) => {
  const rows = (m && Array.isArray(m.rows) ? m.rows : []).map((r) => [0, 1, 2].map((k) => String((r || [])[k] || '')))
  return { rows: rows.length ? rows : EMPTY_METRICS.rows, note: String((m && m.note) || '') }
}
const EMPTY_SHARE_FORM = { title: '', oneLine: '', audience: '', problem: '', solution: '', prep: '', prompt: '', result: '', limits: '', contact: '', link: '', team: '', fitYes: '', fitNo: '', pitfalls: '', tech: '', success: '', safety: '', access: '' }
// One step of Tự áp dụng: its name, what to do, an optional prompt / command, an optional red warning.
const EMPTY_STEP = { title: '', text: '', prompt: '', note: '', files: [] }
// The steps as plain text, for the old Prompt column (review page, older readers).
const stepsAsText = (steps) => steps.map((x, i) => [`Bước ${i + 1}. ${x.title}`, x.text, x.prompt && 'Prompt / lệnh mẫu:\n' + x.prompt, x.note && 'Lưu ý: ' + x.note].filter(Boolean).join('\n')).join('\n\n')
const EMPTY_HIGHLIGHTS = [{ value: '', label: '' }, { value: '', label: '' }, { value: '', label: '' }]
const padHighlights = (list) => EMPTY_HIGHLIGHTS.map((h, i) => ({ ...h, ...((list || [])[i] || {}) }))
// Share form = the 9 parts of the detail page, in order. `need` = required keys on that step.
// One step per part of the published page, in the page's order: header, then sections 1–3.
const SHARE_STEPS = [
  // Bài toán & Giải pháp are filled here too (their fields keep step 'ps', shown after the chips)
  { key: 'intro', label: 'Tổng quan', part: 'Phần Tổng quan: tên, Owner, ảnh bìa, Phù hợp với ai, Độ khó, Chủ đề (chọn Team thì thêm Thành viên cùng làm), Bài toán & giải pháp; Công cụ AI không bắt buộc' },
  { key: 'apply', label: 'Hướng dẫn áp dụng', part: 'Phần Hướng dẫn áp dụng' },
  { key: 'safety', label: 'Trách nhiệm & lưu ý', part: 'Phần Trách nhiệm & lưu ý (không bắt buộc)' },
  { key: 'more', label: 'Thông tin bổ sung', part: 'Thông tin bổ sung (không bắt buộc): thêm phần riêng của bạn' },
]
// "Điền bằng Word" (template download / upload a filled one) is put away for now; flip to bring it back.
const WORD_IMPORT = false

/** On top of the share form: how a use case goes up (in place of "Điền bằng Word" for now). */
function ApprovalFlow({ t }) {
  const steps = [
    'Hoàn thiện và gửi duyệt', 'Admin kiểm duyệt', 'Chỉnh sửa, bổ sung (nếu cần)', 'Đăng bài',
  ]
  return (
    <div style={css('margin-bottom:16px; padding:14px 16px; border-radius:18px; background:linear-gradient(180deg,#F3F7FF,#EEF3FF); border:1px solid #D5E2FC;')}>
      <div style={css('font-size:13px; font-weight:800; color:#0F172A;')}>{t('Quy trình duyệt')}</div>
      {/* one line, like a progress bar: numbered dots joined by dashed lines (scrolls sideways when too narrow) */}
      <div style={css('display:flex; align-items:center; margin-top:12px; overflow-x:auto;')}>
        {steps.map((title, i) => (
          <Fragment key={title}>
            {i > 0 && <span aria-hidden="true" style={css('flex:1 1 24px; min-width:24px; margin:0 12px; border-top:2px dashed #9DB5F5;')}></span>}
            <div style={css('flex:none; display:flex; align-items:center; gap:8px;')}>
              <span style={css('flex:none; width:22px; height:22px; border-radius:50%; background:#2c5fff; color:#fff; font-size:11.5px; font-weight:800; display:flex; align-items:center; justify-content:center;')}>{i + 1}</span>
              <span style={css('font-size:12.5px; font-weight:800; color:#1E3A7A; white-space:nowrap;')}>{t(title)}</span>
            </div>
          </Fragment>
        ))}
      </div>
    </div>
  )
}

// Inputs in the share form (kept small so a step fits without much scrolling).
const FIELD_INPUT = 'width:100%; margin-top:8px; border:1px solid #E6EBF3; border-radius:10px; padding:9px 12px; font-family:inherit; font-size:13.5px; color:#0f172a; background:#fff; outline:none; box-sizing:border-box;'
const FIELD_AREA = FIELD_INPUT + ' line-height:1.6; resize:vertical;'
// A required field left empty, once "Xem trước & gửi" has pointed it out: red border, and a red line under it.
// the amber "Need your review" tag, and the buttons on the bars under a use case's header
const REVIEW_TAG = 'display:inline-flex; align-items:center; height:20px; padding:0 9px; border-radius:999px; background:#FFF1D6; border:1px solid #F3C97A; color:#9A5B00; font-size:11px; font-weight:800; white-space:nowrap;'
// "Cần đổi tên": red-orange, so it isn't mistaken for the review tag
const RENAME_TAG = 'display:inline-flex; align-items:center; height:20px; padding:0 9px; border-radius:999px; background:#FFE9E3; border:1px solid #F7B3A1; color:#B4321B; font-size:11px; font-weight:800; white-space:nowrap;'
const BAR_BTN = 'display:inline-flex; align-items:center; gap:7px; height:34px; padding:0 15px; border:1px solid rgba(130,170,255,.45); border-radius:999px; background:rgba(60,110,255,.18); color:#dbe8ff; font-family:inherit; font-size:12.5px; font-weight:800; cursor:pointer;'
const MISS_FIELD = 'border-color:#E0353F; background:#FFF8F8; box-shadow:0 0 0 3px rgba(224,53,63,.12);'
function MissLine({ text }) {
  return (
    <div data-miss="" className="zp-miss" style={css('display:flex; align-items:center; gap:6px; margin-top:6px; font-size:12px; font-weight:700; color:#D8232A;')}>
      <span style={css('flex:none; width:15px; height:15px; border-radius:50%; background:#E0353F; color:#fff; display:flex; align-items:center; justify-content:center; font-size:10px; font-weight:800;')}>!</span>
      {text}
    </div>
  )
}

const chip = (on) => ({ bg: on ? '#E7ECFB' : '#fff', border: on ? '#B9CCF8' : '#DDE3EC', color: on ? '#2c5fff' : '#3A4757' })



// the wordmark's intro (UFO flies in, logo lights up, AI logos pop in) plays once per page load, on the list
let introPlayed = false

export default function UseCaseLibraryPage() {
  const { id } = useParams()
  const [playIntro] = useState(() => !introPlayed && !id)
  useEffect(() => { if (!id) introPlayed = true }, [id])
  const { version: pubV, loaded: pubLoaded } = usePublishedUseCases()
  useScrollReturn(!id && pubLoaded ? pubV + 1 : false) // back from a use case -> same place in the list
  useTitle(id ? (allCases.find((x) => x.id === id) || {}).title || 'Use case' : 'AI Space')
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useI18n()
  // the AI Space page's topics column (EventsPage: RAIL_W 272, shown when 640px are left for the events)
  const { width: vw, offset: sideOff } = useSidebarLayout()
  const LIB_RAIL = 272
  const libRail = vw - sideOff - LIB_RAIL >= 640
  const { user, requireLogin } = useAuth()
  const isDetail = !!id

  // ---- shared interaction state (mirrors the .dc.html Logic class' `state`) ----
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') || '')
  const [ucMeta, setUcMeta] = useState({}) // id -> { helpful, iHelped, saved, comments: [] }
  const [dDraft, setDDraft] = useState('')
  const dBoxRef = useRef(null)
  const replyBoxRef = useRef(null)
  const [replyTarget, setReplyTarget] = useState(null) // { parentId, authorName } | null
  const [replyDraft, setReplyDraft] = useState('')
  const att = useCommentAttachments() // files picked for a comment / reply before sending
  const [editingCmt, setEditingCmt] = useState(null) // comment id being edited
  const ucModals = useCommentModals(api)
  const [expandedThreads, setExpandedThreads] = useState(() => new Set())
  const [openMenuId, setOpenMenuId] = useState(null)
  // the feed: use cases and questions together; "Câu hỏi" are posted from Tạo bài viết (CreatePost.jsx)
  const [questions, setQuestions] = useState([])
  const [feedType, setFeedType] = useState(() => new URLSearchParams(window.location.search).get('type') || 'all')
  const loadQuestions = () => api.listQuestions().then((d) => setQuestions(d.questions || [])).catch(() => {})
  useEffect(() => { if (user) loadQuestions() }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = () => loadQuestions()
    window.addEventListener(QUESTION_POSTED, on)
    return () => window.removeEventListener(QUESTION_POSTED, on)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const putQuestion = (x) => x && setQuestions((list) => list.map((y) => (y.id === x.id ? x : y)))
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const [libCat, setLibCat] = useState(() => new URLSearchParams(window.location.search).get('cat'))
  const [libTopic, setLibTopic] = useState(null)
  const [libGroup, setLibGroup] = useState(null)
  const [libTool, setLibTool] = useState(() => new URLSearchParams(window.location.search).get('tool'))
  const [libKind, setLibKind] = useState(null)
  const [libSort, setLibSort] = useState(() => new URLSearchParams(window.location.search).get('sort') || 'new')
  // Filters, sort and search live in the URL (?q=&cat=&tool=&sort=) so a view can be shared and Back restores it.
  // Page number too (?page=2), so the link always matches the page shown and can be opened directly.
  useUrlFilters({ q: [query, setQuery, ''], cat: [libCat, setLibCat, null], tool: [libTool, setLibTool, null], sort: [libSort, setLibSort, 'new'], type: [feedType, setFeedType, 'all'] }, !id)
  const [openDrop, setOpenDrop] = useState(null)

  const [shareOpen, setShareOpen] = useState(false)
  // Required cover image, always 1920×1080 (16:9): { url } for display; `data` only when the author picked
  // a new file (centre-cropped to 16:9, scaled to 1920×1080, sent as a JPEG data URL); `cleared` when removed.
  const [shareCover, setShareCover] = useState(null)
  const [coverError, setCoverError] = useState('')
  const [coverNote, setCoverNote] = useState('')
  const pickCover = (file) => {
    setCoverError(''); setCoverNote('')
    cropCover(file).then(({ data, note }) => { setCoverNote(note); setShareCover({ url: data, data }) }).catch((e) => setCoverError(e.message))
  }
  const [shareStage, setShareStage] = useState('form')
  const [shareStep, setShareStep] = useState(0)
  const [shareType, setShareType] = useState('')
  // comments go up under your name (anonymous posting was taken off the site)
  const cmtAnonOpts = () => ({})
  const [shareAnon, setShareAnon] = useState(false)
  const [shareAlias, setShareAlias] = useState('')
  // Posted for myself or for a team; a team post shows every member ("a, b, c") instead of me.
  const [sharePostAs, setSharePostAs] = useState('personal')
  const [shareMembers, setShareMembers] = useState('')
  // The AI Exhibition booth this post writes up (its owners open the form from the booth's page)
  const [shareBooth, setShareBooth] = useState('')
  const [shareSteps, setShareSteps] = useState([EMPTY_STEP])
  // An admin editing one of the use cases already on the site (not a submission): its id
  const [editingCase, setEditingCase] = useState(null)
  const [shareHighlights, setShareHighlights] = useState(EMPTY_HIGHLIGHTS)
  // Fill the form from the Word template instead of typing: { name, filled, missing } | null
  const [docxInfo, setDocxInfo] = useState(null)
  const [docxError, setDocxError] = useState('')
  const [shareForm, setShareForm] = useState(EMPTY_SHARE_FORM)
  const [shareKind, setShareKind] = useState('')
  const [shareStatus, setShareStatus] = useState('')
  const [shareLevel, setShareLevel] = useState('')
  const [shareCategory, setShareCategory] = useState([])
  // "Other" category: the author's own category name, saved in its place
  const [shareCatOther, setShareCatOther] = useState('')
  const [shareCustom, setShareCustom] = useState([]) // "Phần khác": [{ title, text }]
  const [shareMetrics, setShareMetrics] = useState(EMPTY_METRICS) // Số liệu: { rows: [[chỉ số, trước, sau]], note }
  const [shareFigures, setShareFigures] = useState({}) // field → pictures under it: [{ ref | data, name, url, caption }]
  // after "Xem trước & gửi" finds gaps: required fields left empty turn red, and the form scrolls to the first one
  const [showMissing, setShowMissing] = useState(false)
  const [missTick, setMissTick] = useState(0)
  useEffect(() => {
    if (!missTick) return
    const id = requestAnimationFrame(() => { document.querySelector('[data-miss]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }) })
    return () => cancelAnimationFrame(id)
  }, [missTick])
  const [shareTopicSel, setShareTopicSel] = useState([])
  const [shareTopicOtherText, setShareTopicOtherText] = useState('')
  const [shareToolSel, setShareToolSel] = useState([])
  const [shareToolOtherText, setShareToolOtherText] = useState('')
  const [shareFileList, setShareFileList] = useState([])
  const [shareError, setShareError] = useState('')
  // Editing a submission the admin sent back ("Yêu cầu chỉnh sửa"): { id, note } | null
  const [editing, setEditing] = useState(null)
  // Open review comments on the post being edited, shown under the fields they're about.
  const [editReviewNotes, setEditReviewNotes] = useState([])
  useEffect(() => {
    if (!editing?.id) { setEditReviewNotes([]); return }
    api.getReview(editing.id).then((d) => setEditReviewNotes((d.comments || []).filter((c) => !c.resolved))).catch(() => setEditReviewNotes([]))
  }, [editing?.id])
  const [draftSavedAt, setDraftSavedAt] = useState('')
  const [hasDraft, setHasDraft] = useState(false)

  const closeDrop = () => setOpenDrop(null)

  // click-outside closes any open dropdown/menu
  useEffect(() => {
    const onClick = () => setOpenDrop(null)
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  const importDocx = (file) => {
    setDocxError(''); setDocxInfo(null)
    if (!file) return
    parseUseCaseDocx(file, { cats: CATS, kinds: ['By tech', 'By non-tech'], statuses: ['Ý tưởng', 'Prototype', 'Đang dùng thật'], levels: ['Dễ', 'Trung bình', 'Khó'] })
      .then((r) => {
        if (!r.filled) { setDocxError('Không tìm thấy nội dung theo mẫu trong file này. Hãy dùng đúng file template và giữ nguyên tên các mục.'); return }
        setShareForm((f) => ({ ...f, ...Object.fromEntries(Object.entries(r.form).filter(([, v]) => v)) }))
        if (r.form.prompt) setShareSteps([{ ...EMPTY_STEP, title: 'Prompt / quy trình', prompt: r.form.prompt }])
        if (r.kind) setShareKind(r.kind)
        if (r.status) setShareStatus(r.status)
        if (r.level) setShareLevel(r.level)
        if (r.category.length) setShareCategory(renameCategories(r.category))
        const pick = (list, all) => { const known = list.filter((x) => all.some((a) => a.toLowerCase() === x.toLowerCase())).map((x) => all.find((a) => a.toLowerCase() === x.toLowerCase())); const extra = list.filter((x) => !all.some((a) => a.toLowerCase() === x.toLowerCase())); return [known, extra] }
        if (r.topics.length) { const [k, e] = pick(r.topics, TOPICS.filter((x) => x !== 'Khác')); setShareTopicSel([...k, ...(e.length ? ['Khác'] : [])].slice(0, 3)); setShareTopicOtherText(e.join(', ')) }
        if (r.tools.length) { const [k, e] = pick(r.tools, TOOLS.filter((x) => x !== OTHER)); setShareToolSel([...k, ...(e.length ? [OTHER] : [])]); setShareToolOtherText(e.join(', ')) }
        setDocxInfo({ name: file.name, filled: r.filled, missing: r.missing })
      })
      .catch((e) => setDocxError(e?.message === 'not_docx' ? 'Chỉ nhận file Word .docx (không nhận .doc cũ hay PDF).' : 'Không đọc được file này. Hãy lưu lại dưới dạng .docx rồi thử lại.'))
  }

  // ?edit=<id>: reopen my submission, prefilled, to fix what the admin asked for and resubmit.
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const editId = params.get('edit')
    if (!editId) return
    // &step=<n>: the review page's "Sửa phần này" opens the form on that part
    const startStep = Math.min(Math.max(Number(params.get('step')) || 0, 0), SHARE_STEPS.length - 1)
    // an admin may open a booth team's write-up too (they act for the team): it's in the full list
    api.listSubmissions('?mine=1').then((d) => ((d.submissions || []).some((x) => x.id === editId) || !user?.isAdmin ? d : api.listSubmissions(''))).then((d) => {
      const s = (d.submissions || []).find((x) => x.id === editId)
      if (!s) return
      const ex = s.extra || {}
      setShareForm({ title: s.title || '', oneLine: ex.oneLine || '', audience: s.audience || '', problem: s.problem || '', solution: s.solution || '', prep: s.prep || '', prompt: s.prompt || '', result: s.result || '', limits: s.limits || '', contact: s.contact || '', link: s.link || '', team: s.team || '', fitYes: ex.fitYes || '', fitNo: ex.fitNo || '', pitfalls: ex.pitfalls || '', tech: ex.tech || '' , success: ex.success || '', safety: ex.safety || '', access: ex.access || '' })
      // older posts had one Prompt box: it becomes step 1
      setShareSteps(ex.steps && ex.steps.length ? ex.steps.map((x) => ({ ...EMPTY_STEP, ...x })) : s.prompt ? [{ ...EMPTY_STEP, title: 'Prompt / quy trình', prompt: s.prompt }] : [EMPTY_STEP])
      setShareType(ex.type || ''); setShareHighlights(padHighlights(ex.highlights)); setShareStep(startStep)
      setShareAnon(!!s.anonymous); setShareAlias(s.anonymous && s.alias && !/^Anonymous( \d+)?$/.test(s.alias) ? s.alias : '')
      setSharePostAs(ex.postAs === 'team' ? 'team' : 'personal'); setShareMembers((ex.members || []).join(', ')); setShareBooth(ex.booth || '')
      setShareKind(s.kind || ''); setShareStatus(s.status || ''); setShareLevel(s.level || '')
      { const cats = renameCategories([].concat(s.category || [])), own = cats.filter((x) => !CATS.includes(x)); setShareCategory([...cats.filter((x) => CATS.includes(x)), ...(own.length ? ['Other'] : [])]); setShareCatOther(own.join(', ')) }
      setShareCustom((ex.customSections || []).map((x) => ({ title: x.title || '', text: x.text || '' })))
      setShareFigures(ex.figures || {})
      setShareMetrics(metricsOf(ex.metrics))
      const known = (list, all) => list.filter((x) => all.includes(x))
      const extra = (list, all) => list.filter((x) => !all.includes(x))
      const tps = s.topics || [], tls = s.tools || []
      setShareTopicSel([...known(tps, TOPICS), ...(extra(tps, TOPICS).length ? ['Khác'] : [])]); setShareTopicOtherText(extra(tps, TOPICS).join(', '))
      setShareToolSel([...known(tls, TOOLS), ...(extra(tls, TOOLS).length ? ['Khác'] : [])]); setShareToolOtherText(extra(tls, TOOLS).join(', '))
      setEditing({ id: s.id, note: s.adminNote || '', status: s.reviewStatus })
      setShareCover(s.coverUrl ? { url: s.coverUrl } : null)
      setShareStage('form'); setShareError(''); setShareOpen(true)
    }).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search])

  // open the share modal via ?share=1 (used by other pages' "Share a Use Case" CTAs) — also when
  // the link is clicked while already on this page, since the page doesn't remount.
  useEffect(() => {
    const qs = new URLSearchParams(location.search)
    if (qs.get('share') != null) {
      setShareOpen(true)
      setShareStage((st) => (st === 'submitted' ? 'form' : st))
      const d = qs.get('draft') && listUcDrafts().find((x) => x.id === qs.get('draft'))
      if (d) continueDraft(d)
      else if (!qs.get('booth')) offerDrafts()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search])
  // ?share=1&booth=ex6: a booth's owner writing it up — start from what the AI Exhibition already has
  useEffect(() => {
    const bid = new URLSearchParams(location.search).get('booth')
    const p = bid && pendingCases.find((x) => x.id === bid)
    if (!p || shareBooth === bid) return
    const busy = shareForm.title.trim() || shareForm.problem.trim() || shareForm.solution.trim()
    if (busy && !window.confirm(t('Bạn đang có bản nháp khác. Thay bằng nội dung của booth') + ` "${p.title}"?`)) return
    const plain = (x) => String(x || '').replace(/\*\*(.+?)\*\*/g, '$1').trim()
    setShareForm({ ...EMPTY_SHARE_FORM, title: p.title, problem: plain(p.problem), solution: plain(p.solution) })
    setSharePostAs('team'); setShareMembers((p.members || []).join(', ')); setShareAnon(false)
    setShareCategory(BOOTH_CATS[p.category] ? [BOOTH_CATS[p.category]] : [])
    setShareBooth(bid); setShareSteps([EMPTY_STEP]); setShareStep(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, pubV])
  // Closing keeps the autosaved draft; ?share / ?edit are dropped so the same link opens it again.
  const closeShare = () => {
    setShareOpen(false); setShareError('')
    if (editing) { setEditing(null); resetShareForm() }
    if (editingCase) { setEditingCase(null); resetShareForm() }
    const qs = new URLSearchParams(location.search)
    if (qs.has('share') || qs.has('edit') || qs.has('booth') || qs.has('draft')) { qs.delete('share'); qs.delete('edit'); qs.delete('booth'); qs.delete('draft'); navigate({ pathname: location.pathname, search: qs.toString() ? '?' + qs : '' }, { replace: true }) }
  }
  const shareDialog = useDialog(shareOpen, () => closeShare(), 'Chia sẻ Use Case')
  const delDialog = useDialog(!!confirmDeleteId, () => setConfirmDeleteId(null), t('Xác nhận xoá'))

  // an old "/#search" link: the search box is in the sidebar now
  useEffect(() => {
    if (location.hash === '#search') document.querySelector('[data-tour="search"] input')?.focus()
  }, [location.hash])

  // real helpful-vote counts + comments for each use case, backed by the API
  const refreshMeta = (ucId) => api.useCaseMeta(ucId).then((d) => setUcMeta((s) => ({ ...s, [ucId]: d }))).catch(() => {})
  // every listed use case's likes, saves and comments in one request (not one each)
  useEffect(() => { if (allCases.length) api.useCaseMetaBatch(allCases.map((c) => c.id)).then((d) => setUcMeta((s) => ({ ...s, ...(d.meta || {}) }))).catch(() => {}) }, [pubV])
  useEffect(() => { if (id) refreshMeta(id) }, [id])
  useEffect(() => {
    if (!id || location.hash !== '#comments') return
    const tm = setTimeout(() => document.getElementById('comments')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250)
    return () => clearTimeout(tm)
  }, [id, location.hash])

  useEffect(() => {
    if (!openMenuId) return
    const close = () => setOpenMenuId(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [openMenuId])

  const copyCardLink = (e, ucId) => {
    e.stopPropagation()
    const url = window.location.origin + '/use-cases/' + ucId
    copyWithToast(url, 'Đã sao chép link')
    setOpenMenuId(null)
  }

  const deleteUseCase = (ucId, reason) => {
    api.deleteUseCase(ucId, reason).then(() => {
      loadPublishedUseCases(true)
      if (id === ucId) navigate('/')
      setUcMeta((m) => { const n = { ...m }; delete n[ucId]; return n })
      setConfirmDeleteId(null)
    }).catch(() => setConfirmDeleteId(null))
  }

  const toggleThread = (pid) => setExpandedThreads((s) => { const n = new Set(s); if (n.has(pid)) n.delete(pid); else n.add(pid); return n })
  const startReply = (topId, authorName, replyToId) => { setReplyTarget({ parentId: topId, authorName, replyToId }); setReplyDraft(''); setExpandedThreads((s) => new Set(s).add(topId)) }
  const cancelReply = () => { setReplyTarget(null); setReplyDraft('') }
  const submitReply = (ucId) => {
    const text = (replyBoxRef.current ? replyBoxRef.current.expand(replyDraft) : replyDraft).trim()
    if (!replyTarget) return
    const key = 'rep:' + replyTarget.parentId
    if (!text && !att.files(key).length) return
    requireLogin(() => api.commentUseCase(ucId, text, replyTarget.parentId, (allCases.find((x) => x.id === ucId) || {}).title, { ...cmtAnonOpts(), replyToId: replyTarget.replyToId, ownerHandle: (allCases.find((x) => x.id === ucId) || {}).author, files: att.payload(key) }).then(() => { refreshMeta(ucId); att.clear(key); cancelReply() }).catch(alertIfAliasTaken))
  }

  // ---- draft restore + autosave ----
  const restoredRef = useRef(false)
  const draftJsonRef = useRef(null)
  const draftTimerRef = useRef(null)
  // a draft keeps files already uploaded, not new ones (their data would fill the browser's storage)
  const draftPayload = () => ({ shareForm, shareType, shareHighlights, shareAnon, shareAlias, sharePostAs, shareMembers, shareBooth, shareSteps: shareSteps.map((x) => ({ ...x, files: (x.files || []).filter((f) => f.ref != null) })), shareKind, shareStatus, shareLevel, shareCategory, shareCatOther, shareCustom, shareTopicSel, shareTopicOtherText, shareToolSel, shareToolOtherText, shareFileList , shareFigures: Object.fromEntries(Object.entries(shareFigures).map(([k, l]) => [k, l.filter((f) => f.ref != null)])), shareMetrics })

  // Drafts left from before aren't poured into the form on their own: opening the form lists them
  // (go on with one, or start a new one; the others stay). draftIdRef = the draft being written now.
  const [pendingDrafts, setPendingDrafts] = useState([])
  const draftIdRef = useRef(null)
  const applyDraft = (d) => {
    try {
      setShareForm({ ...EMPTY_SHARE_FORM, ...(d.shareForm || {}) })
      setShareType(d.shareType || '')
      // a new post goes up under your name (anonymous posting was taken off the form)
      setShareAnon(false); setShareAlias('')
      setSharePostAs(d.sharePostAs === 'team' ? 'team' : 'personal'); setShareMembers(d.shareMembers || ''); setShareBooth(d.shareBooth || ''); setShareSteps(Array.isArray(d.shareSteps) && d.shareSteps.length ? d.shareSteps : d.shareForm?.prompt ? [{ ...EMPTY_STEP, title: 'Prompt / quy trình', prompt: d.shareForm.prompt }] : [EMPTY_STEP])
      setShareHighlights(padHighlights(d.shareHighlights))
      setShareKind(d.shareKind || '')
      setShareStatus(d.shareStatus || '')
      setShareLevel(d.shareLevel || '')
      setShareCategory(renameCategories(Array.isArray(d.shareCategory) ? d.shareCategory : d.shareCategory ? [d.shareCategory] : []))
      setShareCatOther(d.shareCatOther || '')
      setShareCustom(Array.isArray(d.shareCustom) ? d.shareCustom : [])
      setShareFigures(d.shareFigures && typeof d.shareFigures === 'object' ? d.shareFigures : {})
      setShareMetrics(metricsOf(d.shareMetrics))
      setShareTopicSel(d.shareTopicSel || [])
      setShareTopicOtherText(d.shareTopicOtherText || '')
      setShareToolSel(d.shareToolSel || [])
      setShareToolOtherText(d.shareToolOtherText || '')
      setShareFileList(d.shareFileList || [])
      setDraftSavedAt(d.savedAt || '')
      setHasDraft(true)
    } catch { /* ignore */ }
  }
  useEffect(() => {
    if (restoredRef.current) return
    // the drafts are offered when the form opens (offerDrafts), or one opens straight from Hồ sơ (?draft=)
    restoredRef.current = true
  }, [])

  useEffect(() => {
    if (!restoredRef.current || editing || editingCase) return
    const payload = draftPayload()
    const json = JSON.stringify(payload)
    if (json === draftJsonRef.current) return
    clearTimeout(draftTimerRef.current)
    draftTimerRef.current = setTimeout(() => {
      const empty = !Object.values(payload.shareForm).some((v) => (v || '').trim()) && !payload.shareCategory.length && !payload.shareTopicSel.length && !payload.shareToolSel.length && !payload.shareFileList.length
      if (empty) return
      draftJsonRef.current = json
      if (!draftIdRef.current) draftIdRef.current = newDraftId()
      const saved = saveUcDraft(draftIdRef.current, payload)
      setDraftSavedAt(saved.savedAt)
      setHasDraft(true)
    }, 500)
    return () => clearTimeout(draftTimerRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareForm, shareType, shareHighlights, shareAnon, shareAlias, sharePostAs, shareMembers, shareBooth, shareSteps, shareFigures, shareMetrics, shareKind, shareStatus, shareLevel, shareCategory, shareCatOther, shareCustom, shareTopicSel, shareTopicOtherText, shareToolSel, shareToolOtherText, shareFileList])

  const continueDraft = (d) => { applyDraft(d); draftIdRef.current = d.id; setPendingDrafts([]) }
  // a new use case: the form empties, every draft stays where it is
  const startNewDraft = () => {
    clearTimeout(draftTimerRef.current)
    resetShareForm(); setShareStep(0)
    draftIdRef.current = null; draftJsonRef.current = null
    setHasDraft(false); setDraftSavedAt(''); setPendingDrafts([])
  }
  const deleteDraft = (d) => {
    removeUcDraft(d.id)
    if (draftIdRef.current === d.id) { draftIdRef.current = null; draftJsonRef.current = null; setHasDraft(false) }
    setPendingDrafts(listUcDrafts())
  }
  // opening the form again lists the drafts again (not while editing something already sent)
  const offerDrafts = () => { if (!editing && !editingCase) setPendingDrafts(listUcDrafts()) }
  const clearDraft = () => {
    clearTimeout(draftTimerRef.current)
    removeUcDraft(draftIdRef.current)
    draftIdRef.current = null
    draftJsonRef.current = null
    setHasDraft(false)
    setDraftSavedAt('')
  }

  const submissionPayload = () => ({
        title: shareForm.title.trim(), audience: shareForm.audience.trim(), team: shareForm.team.trim(),
        problem: shareForm.problem.trim(), solution: shareForm.solution.trim(), prep: shareForm.prep.trim(),
        prompt: stepsAsText(shareStepList), result: shareForm.result.trim(), limits: shareForm.limits.trim(),
        contact: shareForm.contact.trim(), link: shareForm.link.trim(),
        kind: shareKind, status: shareStatus, level: shareLevel,
        category: shareCategoryList, topics: previewTopics, tools: previewTools,
        extra: shareExtra(),
        anonymous: shareAnon && !teamPost, alias: shareAnon && !teamPost ? shareAlias.trim() : '',
  })
  const coverPayload = () => (shareCover?.data ? { cover: shareCover.data } : shareCover?.cleared ? { cover: null } : {})
  // Editing (a post or a built-in case): what the form held when it opened, to ask before saving changes
  const caseEditPayload = () => ({
      title: shareForm.title, oneLine: shareForm.oneLine, audience: shareForm.audience, level: shareLevel, tools: previewTools,
      members: teamPost ? shareMemberList : [], problem: shareForm.problem, solution: shareForm.solution, result: shareForm.result,
      prep: shareForm.prep, fitYes: shareForm.fitYes, fitNo: shareForm.fitNo, success: shareForm.success, pitfalls: shareForm.pitfalls,
      safety: shareForm.safety, limits: shareForm.limits, steps: shareStepList,
  })
  const editSnap = () => JSON.stringify([editingCase ? caseEditPayload() : submissionPayload(), shareCover?.data ? 'new:' + shareCover.data.length : shareCover?.cleared ? 'cleared' : 'kept'])
  const editStart = useRef(null)
  useEffect(() => {
    editStart.current = shareOpen && (editing || editingCase) ? editSnap() : null
  }, [shareOpen, editing?.id, editingCase]) // eslint-disable-line react-hooks/exhaustive-deps
  const confirmChanges = () => editStart.current == null || editStart.current === editSnap() || window.confirm('Bạn có chắc muốn cập nhật các thay đổi này?')

  const submitShare = () => {
    if (!valid) { setShareError('Còn thiếu thông tin bắt buộc — điền đủ các mục có dấu * trước khi gửi duyệt.'); return }
    if (editing && !confirmChanges()) return
    requireLogin(async () => {
      // the same title as another of your own posts (waiting, being fixed or published): ask before sending a second one
      const dup = await api.checkUseCaseTitle(shareForm.title.trim(), editing?.id || '').then((d) => d.duplicates || []).catch(() => [])
      if (dup.length && !window.confirm(`Bạn đã có use case cùng tên "${dup[0].title}". Vẫn gửi bài này?`)) return
      ;(editing ? (p) => api.updateSubmission(editing.id, p) : api.submitUseCase)({ ...submissionPayload(), ...coverPayload() }).then(() => { setShareStage('submitted'); setShareError(''); if (!editing) clearDraft(); if (shareBooth) loadPublishedUseCases(true); if (editing?.status === 'approved') { loadPublishedUseCases(true); refreshMeta(editing.id) } })
        .catch((e) => setShareError(e?.data?.message || 'Không gửi được use case, thử lại.'))
    })
  }

  // "Chỉnh sửa" (its owners, or an admin) on a use case AI Space wrote: the share form, filled with what the page shows now.
  const openCaseEdit = (c) => {
    const m = (caseDetail[c.id] || {}).tpl
    if (!m) return
    const a = m.apply || {}
    const join = (xs) => (xs || []).join('\n')
    const own = (part) => [part?.text, ...(part?.bullets || []).map((b) => '- ' + b), ...(part?.steps || []).map((x, i) => `${i + 1}. ${x}`)].filter(Boolean).join('\n')
    setShareForm({
      ...EMPTY_SHARE_FORM, title: m.title || '', oneLine: m.desc || '', audience: m.audience || '',
      problem: m.exhibition?.problem ?? own(m.problem), solution: m.exhibition?.solution ?? own(m.solution),
      result: join(m.result?.bullets), prep: join(a.prep), fitYes: join(a.fit?.yes), fitNo: join(a.fit?.no), success: join(a.success),
      pitfalls: (a.pitfalls || []).filter((x) => x.meet && !/cần bổ sung/.test(x.meet)).map((x) => (x.fix ? `${x.meet} → ${x.fix}` : x.meet)).join('\n'),
      safety: join(m.safety?.rules), limits: join(m.safety?.limits),
    })
    // a step's own words: its untitled text, first prompt or command, first warning (pictures and tables stay put)
    const stepOf = (sec) => {
      const b = sec.blocks || []
      const pr = b.find((x) => x.type === 'prompt' || x.type === 'code')
      const nt = b.find((x) => x.type === 'note' && (x.tone === 'warn' || x.tone === 'danger'))
      return { title: sec.title || '', text: b.filter((x) => x.type === 'text' && !x.title).map((x) => x.text).join('\n\n'), prompt: pr ? pr.text || pr.code || '' : '', note: nt ? nt.text || '' : '' }
    }
    setShareSteps((a.stepSections || []).length ? a.stepSections.map(stepOf) : [EMPTY_STEP])
    setShareLevel(m.difficulty || '')
    const tools = m.tools || []
    setShareToolSel(tools.filter((x) => TOOLS.includes(x)).concat(tools.some((x) => !TOOLS.includes(x)) ? [OTHER] : [])); setShareToolOtherText(tools.filter((x) => !TOOLS.includes(x)).join(', '))
    setSharePostAs((m.members || []).length ? 'team' : 'personal'); setShareMembers((m.members || []).join(', '))
    setShareCover(m.cover ? { url: m.cover } : null); setShareBooth(''); setEditing(null)
    setEditingCase(c.id); setShareStep(0); setShareStage('form'); setShareError(''); setShareOpen(true)
  }
  const saveCaseEdit = () => {
    if (!shareForm.title.trim() || !shareForm.problem.trim() || !shareForm.solution.trim()) { setShareError('Cần có Tên use case, Bài toán và Giải pháp.'); return }
    if (!confirmChanges()) return
    const id = editingCase
    api.adminEditCase(id, caseEditPayload())
      .then(() => (shareCover?.data ? api.adminSetCover(id, shareCover.data) : shareCover?.cleared ? api.adminRemoveCover(id) : null))
      .then(() => loadPublishedUseCases(true))
      .then(() => { setShareOpen(false); setEditingCase(null); resetShareForm() })
      .catch((e) => setShareError(e?.data?.message || 'Chưa lưu được, thử lại nhé.'))
  }

  const resetShareForm = () => {
    setShareForm(EMPTY_SHARE_FORM); setShareFigures({}); setShareMetrics(EMPTY_METRICS); setShareType(''); setShareAnon(false); setShareAlias(''); setSharePostAs('personal'); setShareMembers(''); setShareBooth(''); setShareSteps([EMPTY_STEP]); setShareHighlights(EMPTY_HIGHLIGHTS); setShareStep(0); setShareKind(''); setShareStatus(''); setShareLevel('')
    setShareCategory([]); setShareCatOther(''); setShareCustom([]); setShareTopicSel([]); setShareTopicOtherText('')
    setShareToolSel([]); setShareToolOtherText(''); setShareFileList([]); setShareError(''); setShareStage('form'); setShowMissing(false)
    setShareCover(null); setCoverError(''); setCoverNote(''); setDocxInfo(null); setDocxError('')
  }

  // "Need your review": a use case AI Space wrote from the team's docs whose owners haven't confirmed it yet.
  // Only they and the admins see it (they're the ones who can do something about it).
  const showcaseTpl = (c) => { const tp = (caseDetail[c.id] || {}).tpl; return !c.submitted && !c.pending && tp && tp.id === c.id ? tp : null }
  // its owners (the team) may confirm it and edit it through the share form; admins only where the server
  // lets them see it as its owners do (isOwner, ADMIN_AS_OWNER in server/src/routes/showcase.js)
  const canEditShowcase = (c) => { const tp = showcaseTpl(c); return !!user && !!tp && !!tp.isOwner }
  const needsReview = (c) => canEditShowcase(c) && !showcaseTpl(c).review
  // "Cần đổi tên": its owners (and the admins) see it until the name says what the use case does
  const canFixTitle = (c) => (showcaseTpl(c) ? canEditShowcase(c) : !!user && !c.pending && (!!user.isAdmin || !!c.canEdit || (!!c.authorId && c.authorId === user.id)))
  const needsRename = (c) => renameFlags.has(c.id) && canFixTitle(c)
  // the one who can change the name right away: an owner, or an admin on a built-in case (a post is edited by its author)
  const canRenameNow = (c) => (showcaseTpl(c) ? canEditShowcase(c) : !!user && (!!c.canEdit || (!!c.authorId && c.authorId === user.id)))
  const renameNow = (c) => (showcaseTpl(c) ? openCaseEdit(c) : navigate('/?edit=' + encodeURIComponent(c.id)))
  const toggleRename = (id, on) => api.setRenameFlag(id, on).then(() => loadPublishedUseCases(true)).catch(() => {})
  const [confirming, setConfirming] = useState(false)
  const confirmReview = (id) => { setConfirming(true); api.confirmCaseReview(id).then(() => loadPublishedUseCases(true)).catch(() => {}).finally(() => setConfirming(false)) }

  // ---- card mapper shared by grid + list views ----
  const mapCard = (c) => {
    const cd = caseDetail[c.id] || {}
    const live = ucMeta[c.id]
    const saved = live ? live.saved : false
    const voted = live ? live.iHelped : false
    return {
      ...c,
      avInitial: c.author.slice(0, 1).toUpperCase(),
      posted: postedLabel(c),
      avStyle: `width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;flex:none;background:${avatarColor(c.author)};${avatarPhotoCss(avatarPhoto(c.author))}`,
      avStyleL: `width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;color:#fff;flex:none;background:${avatarColor(c.author)};${avatarPhotoCss(avatarPhoto(c.author))}`,
      toolsR: c.tools.map((name) => ({ name })),
      kindLabel: c.kind === 'tech' ? 'By tech' : 'By non-tech',
      levelLabel: levelMeta(cd.level).label,
      levelChipLight: levelChip(cd.level, false),
      levelChipDark: levelChip(cd.level, true),
      canDelete: !!user && !!c.authorId && (c.authorId === user.id || !!user.isAdmin),
      // the author, or (for a booth's write-up) its owners and admins: the server says so per post
      canEdit: !!user && (c.canEdit || (!!c.authorId && c.authorId === user.id)),
      // an admin edits a use case already on the site (not a submission) right from its card
      canEditCase: canEditShowcase(c),
      statusLabel: statusMeta(c.status).label,
      statusColor: statusMeta(c.status).color,
      onOpen: () => { rememberReturn(c.id); navigate(`/use-cases/${c.id}`) },
      onOpenComments: () => { rememberReturn(c.id); navigate(`/use-cases/${c.id}#comments`) },
      saves: live ? live.saves || 0 : 0,
      saveFill: saved ? 'currentColor' : 'none',
      saveColor: saved ? '#2c5fff' : '#59667A',
      saveColorD: saved ? '#9fd0ff' : '#c3c3d4',
      onSave: (e) => { e.stopPropagation(); requireLogin(() => api.saveUseCase(c.id).then(() => refreshMeta(c.id)).catch(() => {})) },
      helpBg: voted ? '#EAF1FF' : '#fff',
      helpBorder: voted ? '#B9CCF8' : '#DDE3EC',
      helpColor: voted ? '#2c5fff' : '#3A4757',
      helpFill: voted ? '#2c5fff' : 'none',
      helped: voted,
      onHelpful: (e) => { e.stopPropagation(); requireLogin(() => api.reactUseCase(c.id).then(() => refreshMeta(c.id)).catch(() => {})) },
    }
  }

  // ---- library filter/sort/derivations ----
  const q = fold(query.trim())
  const meta = prdMeta
  // Filters list the form's own categories and the AI tools actually used, each with how many use cases have it
  // (built-in labels and booth categories are filed under the form's categories; "Claude Code" counts as Claude).
  const catCount = useMemo(() => { const n = {}; for (const c of [...allCases, ...pendingCases]) { const k = categoryOf(c.category); n[k] = (n[k] || 0) + 1 } return n }, [pubV])
  const toolCount = useMemo(() => { const n = {}; for (const c of allCases) for (const tl of new Set((c.tools || []).map(toolGroup))) n[tl] = (n[tl] || 0) + 1; return n }, [pubV])
  const toolList = Object.keys(toolCount).sort((a, b) => toolCount[b] - toolCount[a] || a.localeCompare(b))

  const libCases = useMemo(() => {
    let list = allCases.map((c) => {
      const m = meta[c.id] || { problem: '', result: '', topics: [], helpful: 0, comments: 0 }
      const live = ucMeta[c.id]
      return { ...c, kind: kindOf(c.id), status: statusOf(c.id), ...m, ...(live ? { helpful: live.helpful, comments: live.comments.length, lastTalk: live.comments.reduce((t, x) => (x.time > t ? x.time : t), '') } : {}) }
    })
    if (libCat) list = list.filter((c) => categoryOf(c.category) === libCat)
    if (libTopic) list = list.filter((c) => (c.topics || []).indexOf(libTopic) >= 0)
    if (libGroup) {
      const lt = teamsData.find((x) => x.name === libGroup)
      const lm = lt ? lt.match : [libGroup]
      list = list.filter((c) => lm.some((k) => c.category.toLowerCase().includes(k.toLowerCase())))
    }
    if (libTool) list = list.filter((c) => c.tools.some((tl) => toolGroup(tl) === libTool))
    if (libKind) list = list.filter((c) => c.kind === libKind)
    if (q) list = list.filter((c) => fold([c.title, c.desc, c.author, c.team, authorInfoFor(c.author).name, c.category, c.tools.join(' '), (c.topics || []).join(' ')].join(' ')).includes(q))
    if (libSort === 'helpful') list = list.slice().sort((a, b) => (b.helpful || 0) - (a.helpful || 0))
    // "Đang được bàn luận": the latest comment first; the ones nobody has commented on after, newest first
    else if (libSort === 'talk') list = newestFirst(list).sort((a, b) => (b.lastTalk || '').localeCompare(a.lastTalk || ''))
    // Newest first: approved community submissions (already newest-first), then the built-ins.
    else list = newestFirst(list)
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libCat, libTopic, libGroup, libTool, libKind, libSort, q, ucMeta, pubV])

  // A filter/search change goes back to page 1 — but not when the change came from the URL itself
  // (first load, Back/Forward), or "?page=2" would never open on page 2.
  // "Thông tin đang được cập nhật" booth tiles follow the search box and Category; they have no tools, topics or
  // kind, so any of those filters hides them.
  const pendingList = (libTool || libTopic || libKind || libGroup) ? [] : pendingCases.filter((p) =>
    (!libCat || categoryOf(p.category) === libCat) && (!q || fold([p.title, p.team, p.label, p.category, ...(p.members || [])].join(' ')).includes(q)))
  // every written-up use case goes in the feed (no paging while the library is small); the AI Exhibition
  // booths still waiting for their write-up are the carousel (pendingList)
  const allCards = libCases.map(mapCard)
  const isAgentBase = (c) => c.id === 'c4' || fold(c.title || '').includes('zalopay agent base')
  // ---- the feed: use cases + questions, one list ----
  const tsOf = (raw) => { if (!raw) return 0; const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw + 'T00:00:00' : String(raw).replace(' ', 'T') + (/[zZ+]/.test(String(raw)) ? '' : 'Z')); return Number.isNaN(d.getTime()) ? 0 : d.getTime() }
  // questions follow the search box and the AI tool filter; a Chủ đề (use case category) filter is for use cases
  const questionsShown = (feedType === 'usecase' || libCat || libTopic || libGroup || libKind) ? [] : questions.filter((x) =>
    (!libTool || (x.tools || []).some((tl) => toolGroup(tl) === libTool)) && (!q || fold([x.title, x.body, x.author, x.fullName, ...(x.topics || [])].join(' ')).includes(q)))
  const feed = (() => {
    const ucs = feedType === 'question' ? [] : allCards.map((c) => ({ kind: 'uc', id: c.id, c, ts: tsOf(c.publishedAt || c.postedAt), likes: c.helpful || 0, talk: c.lastTalk || '' }))
    const qs = questionsShown.map((x) => ({ kind: 'q', id: x.id, x, ts: tsOf(x.time), likes: x.qHelpful || 0, talk: (x.answers || []).reduce((m, a) => (a.time > m ? a.time : m), '') }))
    const all = [...ucs, ...qs]
    if (libSort === 'helpful') return all.sort((a, b) => b.likes - a.likes || b.ts - a.ts)
    if (libSort === 'talk') return all.sort((a, b) => (b.talk || '').localeCompare(a.talk || '') || b.ts - a.ts)
    // newest first, Zalopay Agent Base pinned on top
    all.sort((a, b) => b.ts - a.ts)
    const pin = all.findIndex((it) => it.kind === 'uc' && isAgentBase(it.c))
    if (pin > 0) all.unshift(...all.splice(pin, 1))
    return all
  })()
  const activeFilterCount = [libCat, libTopic, libTool, libGroup, libKind].filter(Boolean).length

  // every Chủ đề the share form offers, in its order (an empty one shows 0), so the two lists match
  const catOptions = [{ label: 'Tất cả chủ đề', val: null }, ...CATEGORIES.map((c) => ({ label: `${c === 'Other' ? 'Khác' : c} (${catCount[c] || 0})`, val: c }))]
    .map((o) => ({ label: t(o.label), active: (libCat || null) === (o.val || null), onClick: () => { setLibCat(o.val); closeDrop() } }))
  const toolOptions = [{ label: 'Tất cả công cụ AI', val: null }, ...toolList.map((tl) => ({ label: `${tl} (${toolCount[tl]})`, val: tl }))]
    .map((o) => ({ label: t(o.label), active: (libTool || null) === (o.val || null), onClick: () => { setLibTool(o.val); closeDrop() } }))
  const sortOptions = SORT_OPTS.map((o) => ({ label: t(o.label), active: libSort === o.val, onClick: () => { setLibSort(o.val); closeDrop() } }))
  const libFilters = (
    <>
      <FilterPill label={libCat ? categoryLabel(libCat) : t('Chủ đề')} active={!!libCat} onClear={() => setLibCat(null)} name="cat" openDrop={openDrop} setOpenDrop={setOpenDrop} options={catOptions} width={240} />
      <FilterPill label={libTool || t('Công cụ AI')} active={!!libTool} onClear={() => setLibTool(null)} name="tool" openDrop={openDrop} setOpenDrop={setOpenDrop} options={toolOptions} width={200} />
      <FilterPill label={t((SORT_OPTS.find((o) => o.val === libSort) || SORT_OPTS[0]).label)} name="sort" openDrop={openDrop} setOpenDrop={setOpenDrop} options={sortOptions} width={200} align="right" />
    </>
  )

  // ---- share form derivations ----
  const setField = (k) => (e) => setShareForm((f) => ({ ...f, [k]: e.target.value }))
  // [key, label, required, hint, placeholder, input|area, rows, step] — in the order the page shows them.
  // The hint (a short example at its end) sits right under the label, above the box. ('apply2' fields sit in Tự áp dụng after the steps;
  // 'ps' ones, Bài toán & Giải pháp, in Overview after the chips.)
  const fieldDefs = [
    ['title', 'Tên use case', 'Required', 'Đặt tên ngắn gọn, giúp người đọc hiểu ngay use case giải quyết công việc gì và dành cho ai. Ưu tiên cấu trúc: Tên công cụ – Công dụng chính – Đối tượng sử dụng.', 'Ví dụ: GRC Assistant – Tra cứu chính sách, quy trình, tiêu chuẩn và tài liệu ISMS của Zalopay', 'input', 0, 'intro'],
    ['problem', 'Bài toán', 'Required', 'Mô tả vấn đề hoặc khó khăn trong công việc mà use case này hướng đến giải quyết. Tập trung vào 3 nội dung:\n• Vấn đề: đang phải làm thủ công, lặp đi lặp lại, chờ đợi hoặc phụ thuộc vào người khác như thế nào?\n• Đối tượng ảnh hưởng: Dev, QC, PO, Biz, Ops, HR…\n• Tác động: tốn bao nhiêu thời gian, công sức hoặc gây ra rủi ro, sai sót gì?\nNếu có số liệu thực tế, hãy bổ sung để làm rõ mức độ ảnh hưởng.\nIn đậm tên ý (bôi đen rồi bấm Ctrl/⌘+B hoặc nút B), xuống dòng giữa các ý.', '', 'area', 6, 'ps'],
    ['solution', 'Giải pháp', 'Required', 'Mô tả ngắn gọn cách AI được ứng dụng để giải quyết vấn đề trên, tập trung vào 3 ý:\n• Giải pháp là gì: đây là tool, AI agent, skill, chatbot… và đang được sử dụng ở đâu?\n• AI làm được gì: chọn 2–3 điểm nổi bật nhất mà người đọc cần biết, ưu tiên mô tả bằng ngôn ngữ dễ hiểu thay vì liệt kê tính năng hoặc thuật ngữ kỹ thuật.\n• Kết quả: nêu impact / kết quả đạt được, ưu tiên số liệu trước – sau. Nếu chưa có số liệu thực tế, có thể ghi rõ trạng thái hiện tại như MVP / pilot / đang triển khai / đã go-live và phạm vi sử dụng.', '', 'area', 6, 'ps'],
    ['fitYes', 'Phù hợp với ai?', 'Required', 'Mỗi dòng mô tả một nhóm đối tượng hoặc trường hợp có thể áp dụng use case này. Ví dụ: PO, HR, Marketing, Business Development hoặc những người muốn xây dựng Mini App không liên quan đến thanh toán.', '', 'area', 3, 'intro'],
    ['prep', 'Cần chuẩn bị gì', 'Required', 'Liệt kê các công cụ, tài khoản, dữ liệu và quyền truy cập cần có trước khi bắt đầu. Nếu có tài liệu hướng dẫn hoặc đường dẫn liên quan, hãy đính kèm để người đọc dễ dàng truy cập. Mỗi dòng ghi một mục và nêu rõ cách lấy quyền truy cập nếu cần. Ví dụ: Tài khoản O365 để đăng nhập MCP Platform.', '', 'area', 4, 'apply'],
    ['pitfalls', 'Lỗi thường gặp', 'Optional', 'Liệt kê các lỗi hoặc khó khăn có thể gặp khi thực hiện và cách xử lý tương ứng. Mỗi dòng ghi theo cấu trúc: Lỗi gặp phải → Cách khắc phục. Ví dụ: Không tìm thấy tài nguyên cần dùng → Nhờ Owner cấp quyền hoặc thêm bạn làm Co-owner trên Gear.', '', 'area', 3, 'apply2'],
    ['safety', 'Trách nhiệm của người dùng', 'Optional', 'Nêu rõ những việc người dùng cần tự thực hiện, kiểm tra hoặc đưa ra quyết định khi sử dụng AI trong use case này. Mỗi dòng một ý, ví dụ:\n• Kiểm tra nội dung trước khi sử dụng\n• Không đưa dữ liệu nhạy cảm vào công cụ AI\n• Người dùng chịu trách nhiệm về quyết định cuối cùng\n• (Nếu có) 1 dòng "Dữ liệu đi qua AI: …", dòng này hiện riêng bên dưới', '', 'area', 4, 'safety'],
  ]
  const shareFields = fieldDefs.map(([k, label, req, hint, placeholder, kind, rows, step, example]) => ({
    key: k, label, req, hint, placeholder, rows, step, example,
    reqColor: req === 'Required' ? '#E0353F' : '#94a3b8',
    isInput: kind === 'input', isArea: kind === 'area',
    value: shareForm[k] || '', onChange: setField(k),
  }))
  const teamPost = sharePostAs === 'team'
  const shareMemberList = shareMembers.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)
  const catOtherOn = shareCategory.includes('Other')
  const shareCategoryList = shareCategory.flatMap((c) => (c === 'Other' ? (shareCatOther.trim() ? shareCatOther.split(',').map((x) => x.trim()).filter(Boolean) : []) : [c]))
  // files: kept ones go back as { ref } (plus what the preview shows), new ones carry their data
  const shareStepList = shareSteps.map((x) => ({ title: x.title.trim(), text: x.text.trim(), prompt: x.prompt.trim(), note: x.note.trim(), files: x.files || [] })).filter((x) => x.title || x.text || x.prompt)
  // every step needs a name and something to do (or a prompt)
  const stepsReady = shareStepList.length > 0 && shareStepList.every((x) => x.title && (x.text || x.prompt))
  const shareExtra = () => ({
    type: shareType, oneLine: shareForm.oneLine.trim(),
    highlights: shareHighlights.map((h) => ({ value: h.value.trim(), label: h.label.trim() })).filter((h) => h.value || h.label),
    fitYes: shareForm.fitYes.trim(), fitNo: shareForm.fitNo.trim(), pitfalls: shareForm.pitfalls.trim(), tech: shareForm.tech.trim(),
    ...(teamPost ? { postAs: 'team', showAs: 'members', members: shareMemberList } : {}),
    ...(shareBooth ? { booth: shareBooth } : {}),
    steps: shareStepList, success: shareForm.success.trim(), safety: shareForm.safety.trim(), access: shareForm.access.trim(),
    // Số liệu as a Trước / Sau table: the rows with something in them, and where the numbers come from
    metrics: { rows: shareMetrics.rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean)), note: shareMetrics.note.trim() },
    customSections: shareCustom.map((x) => ({ title: x.title.trim(), text: x.text.trim() })).filter((x) => x.title && x.text),
    // pictures under a section: kept ones by { ref } (the preview also uses their url), new ones with their data
    figures: Object.fromEntries(Object.entries(shareFigures).filter(([, l]) => l.length)),
  })
  // Every required item of each step and whether it's filled: drives the green "Đã điền" ticks, the
  // "x/y" progress line and the stepper's counts. missingByStep = the labels still empty.
  const reqByStep = Object.fromEntries(SHARE_STEPS.map((st) => [st.key, [
    ...shareFields.filter((f) => (f.step === st.key || (st.key === 'intro' && f.step === 'ps')) && f.req === 'Required').map((f) => ({ label: f.label, done: !!f.value.trim() })),
    ...(st.key === 'apply' ? [{ label: 'Các bước (mỗi bước cần tên và nội dung)', done: stepsReady }] : []),
    ...(st.key === 'intro' ? [
      { label: 'Ảnh bìa', done: !!(shareCover && !shareCover.cleared) }, { label: 'Độ khó', done: !!shareLevel }, { label: 'Chủ đề', done: !!shareCategory.length },
      ...(catOtherOn ? [{ label: 'Tên chủ đề khác', done: !!shareCatOther.trim() }] : []),
      ...(teamPost ? [{ label: 'Thành viên cùng làm', done: !!shareMemberList.length }] : []),
    ] : []),
  ]]))
  const missingByStep = Object.fromEntries(Object.entries(reqByStep).map(([k, list]) => [k, list.filter((x) => !x.done).map((x) => x.label)]))
  // Forward only once every required item of the steps on the way is in (an admin editing a live case: anywhere);
  // back, always. Blocked: the missing fields turn red and the line under the buttons names them.
  const goStep = (to) => {
    if (to <= shareStep || editingCase) { setShareStep(to); return }
    const stuck = SHARE_STEPS.slice(shareStep, to).findIndex((st) => missingByStep[st.key].length)
    if (stuck < 0) { setShareStep(to); setShareError(''); return }
    const at = shareStep + stuck
    setShareStep(at); setShowMissing(true); setMissTick((n) => n + 1)
    setShareError(t('Điền đủ các mục có dấu * ở bước này trước khi sang bước tiếp') + ': ' + missingByStep[SHARE_STEPS[at].key].join(', '))
  }
  // Sendable only with every required item filled: the same list the form marks (missingByStep), plus
  // what the server insists on.
  const valid = Object.values(missingByStep).every((l) => !l.length) && !!(shareForm.title.trim() && shareForm.problem.trim() && shareForm.solution.trim() && shareForm.prep.trim() && stepsReady && shareCategory.length && (!catOtherOn || shareCatOther.trim()) && shareLevel && (!teamPost || shareMemberList.length) && shareCover && !shareCover.cleared)
  const missCover = showMissing && !(shareCover && !shareCover.cleared)
  const missMembers = showMissing && teamPost && !shareMemberList.length
  const missCatOther = showMissing && catOtherOn && !shareCatOther.trim()
  const oneOf = (val, setVal, opts, labels = {}) => opts.map((o) => ({ label: labels[o] || o, ...chip(val === o), onPick: () => setVal(val === o ? '' : o) }))

  const shareCategories = CATS.map((c) => ({ label: c === 'Other' ? 'Khác' : c, ...chip(shareCategory.indexOf(c) >= 0), onPick: () => setShareCategory((s) => (s.indexOf(c) >= 0 ? s.filter((x) => x !== c) : s.concat([c]))) }))
  const shareTools = TOOLS.map((tl) => ({ label: tl, ...chip(shareToolSel.indexOf(tl) >= 0), onPick: () => setShareToolSel((s) => (s.indexOf(tl) >= 0 ? s.filter((x) => x !== tl) : [...s, tl])) }))
  const shareLevels = oneOf(shareLevel, setShareLevel, ['Dễ', 'Trung bình', 'Khó'])

  const previewTitle = shareForm.title || 'Chưa có tiêu đề'
  const previewTopics = shareTopicSel.filter((t2) => t2 !== 'Khác').concat((shareTopicOtherText || '').split(',').map((x) => x.trim()).filter(Boolean))
  const previewTools = shareToolSel.filter((t2) => t2 !== 'Khác').concat((shareToolOtherText || '').split(',').map((x) => x.trim()).filter(Boolean))

  // "Xem trước" renders the submission through the same template + components as the real page.
  const previewTpl = () => {
    const sub = {
      title: previewTitle, audience: shareForm.audience, team: shareForm.team, problem: shareForm.problem, solution: shareForm.solution,
      prep: shareForm.prep, prompt: stepsAsText(shareStepList), result: shareForm.result, limits: shareForm.limits, contact: shareForm.contact, link: shareForm.link,
      status: shareStatus, level: shareLevel, author: shareAnon && !teamPost ? (shareAlias.trim() || 'Anonymous') : user?.name || '', team: shareAnon && !teamPost ? '' : shareForm.team, extra: shareExtra(),
    }
    const c = { id: 'preview', title: previewTitle, desc: '', coverUrl: shareCover && !shareCover.cleared ? shareCover.url : null, author: shareAnon && !teamPost ? (shareAlias.trim() || 'Anonymous') : user?.domain || user?.name || 'Bạn', anonymous: shareAnon && !teamPost, alias: shareAlias.trim() || 'Anonymous', authorId: user?.id, realAuthor: shareAnon ? (user?.domain || user?.name) : null, team: shareForm.team, category: shareCategoryList[0] || 'Khác', tools: previewTools }
    const tp = buildTemplate(c, { tpl: submissionTpl(sub) }, { name: user?.name || '', role: shareForm.team })
    return { c, tp, layout: detailLayout(tp, t) }
  }

  // ================= DETAIL VIEW =================
  function renderDetail() {
    // a booth that has been written up and approved now lives at its use case's link
    if (boothDone[id] && !allCases.some((x) => x.id === id)) return <Navigate to={`/use-cases/${encodeURIComponent(boothDone[id])}`} replace />
    // an AI Exhibition booth (ex6…) opens the same page, its unwritten parts marked "Thông tin đang được cập nhật"
    const dsel = allCases.find((x) => x.id === id) || pendingCard(id)
    if (!dsel && !pubLoaded) return <div style={css('min-height:60vh; display:flex; align-items:center; justify-content:center; color:#94a3b8; font-size:14px;')}>Đang tải use case…</div>
    if (!dsel) return (
      <div style={css('min-height:60vh; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; padding:40px var(--zp-gutter); text-align:center; color:#fff;')}>
        <div style={css('font-size:26px; font-weight:800;')}>{t('Không tìm thấy use case')}</div>
        <div style={css('max-width:460px; font-size:14.5px; line-height:1.6; color:#a9b8dc;')}>{t('Link này không còn đúng: use case có thể đã bị xoá, chưa được duyệt, hoặc địa chỉ bị gõ sai.')}</div>
        <button onClick={() => navigate('/')} style={css('margin-top:6px; height:44px; padding:0 22px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:14px; font-weight:700; cursor:pointer;')}>{t('Về AI Space')}</button>
      </div>
    )
    const dinfo = authorInfoFor(dsel.author)
    const cd = caseDetail[dsel.id] || {}
    const tp = buildTemplate(dsel, cd, dinfo)
    const live = ucMeta[dsel.id]
    const base = live ? live.helpful : (prdMeta[dsel.id] || {}).helpful || 0
    const voted = live ? live.iHelped : false
    const commentsList = live ? live.comments : []
    const postDComment = () => {
      const text = (dBoxRef.current ? dBoxRef.current.expand(dDraft) : dDraft).trim()
      const key = 'cmt:' + dsel.id
      if (text || att.files(key).length) requireLogin(() => api.commentUseCase(dsel.id, text, null, dsel.title, { ...cmtAnonOpts(), ownerHandle: dsel.author, files: att.payload(key) }).then(() => { refreshMeta(dsel.id); att.clear(key); setDDraft('') }).catch(alertIfAliasTaken))
    }

    // Which of the 9 parts have data — the rest are hidden, numbered in order, and listed in the TOC.
    const layout = detailLayout(tp, t, !!dsel.pending)
    const has = layout.has
    const toc = layout.toc

    return (
      <div>
        <FloatingBack t={t} onBack={() => (hasReturn() ? navigate(-1) : navigate('/'))} />
        {/* Hero and body share one grid, so the TOC sits right beside the overview box and then
            stays in view (sticky) down the whole page. overflow-x:clip keeps sticky working. */}
        <div style={css('position:relative; background:#07070c; color:#fff; overflow-x:clip;' + BLEED)}>
          <SpaceBackdrop arcTop={300} />
          <div style={css('position:relative; z-index:3; padding:18px var(--zp-gutter) 60px;')}>
          <div className="zp-detail-wrap" style={css(DETAIL_COL)}>
            <div className="zp-detail-grid">
            <div style={{ minWidth: 0 }}>
              <DetailHero
                tldr={tp.tldr}
                fit={tp.apply.fit}
                t={t}
                c={dsel}
                h={{ ...tp.hero, posted: postedLabel(dsel) }}
                onBack={() => (hasReturn() ? navigate(-1) : navigate('/'))}
                // the owners add the missing cover of their case or booth right here (the server checks too)
                onUploadCover={user && (dsel.pending ? dsel.pending.owner : (caseDetail[dsel.id]?.tpl && !dsel.submitted && caseDetail[dsel.id].tpl.isOwner))
                  ? (file) => cropCover(file).then(({ data }) => api.adminSetCover(dsel.id, data)).then(() => loadPublishedUseCases(true))
                  : null}
              />
            {/* who may change a use case, said on every one of them */}
            <div style={css('display:flex; align-items:center; gap:8px; margin-top:14px; font-size:12.5px; line-height:1.5; color:#8fa0c4;')}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>
              {t('Chỉ có owner mới chỉnh sửa được Use Case của chính mình.')}
              {/* an admin asks the owners for a name that says what the use case does */}
              {user?.isAdmin && !dsel.pending && !renameFlags.has(dsel.id) && (
                <button onClick={() => toggleRename(dsel.id, true)} style={css('margin-left:auto; border:none; background:none; padding:0; cursor:pointer; font-family:inherit; font-size:12.5px; font-weight:700; color:#ffb199;')}>{t('Yêu cầu owner đổi tên')}</button>
              )}
            </div>
            {needsRename(dsel) && (
              <div style={css('display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-top:16px; padding:12px 16px; border-radius:14px; background:rgba(255,120,90,.08); border:1px solid rgba(255,140,110,.45);')}>
                <span style={css('flex:1; min-width:240px; font-size:12.5px; line-height:1.55; color:#ffd9cf;')}>
                  <span style={css(RENAME_TAG + 'margin-right:8px;')}>{t('Cần đổi tên')}</span>
                  {t('Cần chỉnh lại tên Use Case để người đọc đọc vào là biết use case về gì. Gợi ý: Tên công cụ – làm được gì, cho ai.')}
                </span>
                {user?.isAdmin && <button onClick={() => toggleRename(dsel.id, false)} style={css(BAR_BTN + 'background:transparent;')}>{t('Bỏ yêu cầu')}</button>}
                {canRenameNow(dsel) && <button onClick={() => renameNow(dsel)} style={css(BAR_BTN + 'border-color:#FF8C6E; background:rgba(255,120,90,.2); color:#ffe1d9;')}>✎ {t('Đổi tên')}</button>}
              </div>
            )}
            {/* a use case AI Space wrote from the team's docs: its owners confirm the content (admins may too), or fix it */}
            {needsReview(dsel) && (
              <div style={css('display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-top:16px; padding:12px 16px; border-radius:14px; background:rgba(255,176,32,.08); border:1px solid rgba(255,176,32,.4);')}>
                <span style={css('flex:1; min-width:240px; font-size:12.5px; line-height:1.55; color:#f3dcb4;')}>
                  <span style={css(REVIEW_TAG + 'margin-right:8px;')}>{t('Need your review')}</span>
                  {t('AI Space viết use case này từ tài liệu của team. Owner xem lại giúp: nội dung đúng thì bấm "Nội dung đã đúng"; cần sửa chỗ nào thì bấm Chỉnh sửa (lưu là trang cập nhật ngay).')}
                </span>
                <button onClick={() => openCaseEdit(dsel)} style={css(BAR_BTN)}>✎ {t('Chỉnh sửa')}</button>
                <button onClick={() => confirmReview(dsel.id)} disabled={confirming} style={css(BAR_BTN + 'border-color:#22C55E; background:rgba(34,197,94,.18); color:#bff5d2;' + (confirming ? 'opacity:.6;' : ''))}>✓ {t('Nội dung đã đúng')}</button>
              </div>
            )}
            {canEditShowcase(dsel) && !needsReview(dsel) && (
              <div style={css('display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-top:16px; padding:12px 16px; border-radius:14px; background:rgba(255,255,255,.05); border:1px solid rgba(130,170,255,.22);')}>
                <span style={css('flex:1; min-width:220px; font-size:12.5px; line-height:1.55; color:#a9b8dc;')}>
                  {t('Bạn là owner của use case này:')} {t('bấm Chỉnh sửa để sửa nội dung (mở form đăng bài, điền sẵn nội dung hiện tại). Lưu là trang cập nhật ngay, không qua bước duyệt.')}
                  {showcaseTpl(dsel).review?.by ? ' ' + t('Đã review bởi') + ' ' + showcaseTpl(dsel).review.by + '.' : ''}
                </span>
                <button onClick={() => openCaseEdit(dsel)} style={css(BAR_BTN)}>✎ {t('Chỉnh sửa')}</button>
              </div>
            )}
            {dsel.pending && <BoothOwnerBar p={dsel.pending} t={t} />}
            {dsel.pending && !dsel.pending.owner && <BoothInterest p={dsel.pending} t={t} requireLogin={requireLogin} />}
            <DetailSections id={dsel.id} tp={tp} t={t} layout={layout} />

            {/* a booth with no write-up yet isn't a post: nothing to like or comment on until it's published */}
            {!dsel.pending && (
            <div id="comments" data-toc style={css('scroll-margin-top:90px; border:1px solid #E6EBF3; border-radius:16px; padding:16px 20px; margin:20px 0 28px; background:#ffffff; box-shadow:0 14px 34px rgba(8,16,40,.30);')}>
              {ucModals.modals}
              {/* The same like · comment · save row as the use case cards, top-left of the comment box; comment jumps to the box. */}
              {!dsel.pending && <div style={css('display:inline-flex;')}>
                <CardActions
                  helpful={base}
                  helped={voted}
                  onHelpful={() => requireLogin(() => api.reactUseCase(dsel.id).then(() => refreshMeta(dsel.id)).catch(() => {}))}
                  replies={commentsList.length}
                  onReply={() => document.querySelector('#comments textarea, #comments [contenteditable="true"]')?.focus()}
                  saved={!!(ucMeta[dsel.id] || {}).saved}
                  saves={(ucMeta[dsel.id] || {}).saves || 0}
                  onSave={() => requireLogin(() => api.saveUseCase(dsel.id).then(() => refreshMeta(dsel.id)).catch(() => {}))}
                />
              </div>}

              <div style={css('display:flex; gap:10px; margin-top:14px; align-items:flex-start;')}>
                <span style={css(`width:30px; height:30px; border-radius:50%; flex:none; background:${user?.avatarColor || '#2c5fff'}; color:#fff; display:flex; align-items:center; justify-content:center; font-size:11.5px; font-weight:800;${avatarPhotoCss(user?.avatarUrl)}`)}>{user?.initials || '?'}</span>
                <div style={{ flex: 1 }}>
                  <MentionInput
                    ref={dBoxRef}
                    multiline
                    rows={2}
                    popupWidth={340}
                    value={dDraft}
                    onChange={setDDraft}
                    onEnter={postDComment}
                    placeholder={t('Viết bình luận về use case này... Gõ @ để mention đồng nghiệp.')}
                    style={css('width:100%; border:1px solid #E6EBF3; border-radius:10px; padding:9px 12px; font-family:inherit; font-size:13px; line-height:1.5; color:#0f172a; background:#fff; outline:none; resize:vertical; display:block; box-sizing:border-box;')}
                  />
                  <PendingAttachments files={att.files('cmt:' + dsel.id)} onRemove={(x) => att.remove('cmt:' + dsel.id, x)} error={att.errorFor('cmt:' + dsel.id)} />
                  <div style={css('display:flex; align-items:center; justify-content:flex-end; gap:10px; flex-wrap:wrap; margin-top:8px;')}>
                    <div style={css('margin-right:auto;')} />
                    <button
                      onClick={postDComment}
                      style={css(`height:32px; padding:0 16px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:12.5px; font-weight:700; cursor:pointer; opacity:${dDraft.trim() ? 1 : 0.5};`)}
                    >
                      {t('Gửi bình luận')}
                    </button>
                  </div>
                </div>
              </div>

              <div style={css('display:flex; flex-direction:column; gap:10px; margin-top:6px;')}>
                {commentsList.filter((c) => !c.parentId).map((c) => {
                  const replies = commentsList.filter((r) => r.parentId === c.id)
                  const expanded = replies.length <= 1 || expandedThreads.has(c.id)
                  return (
                    <div key={c.id} style={css('padding-top:10px; border-top:1px solid #EEF1F7;')}>
                      <div className="zp-cmt" style={css('display:flex; gap:12px;')}>
                        <span style={css(`width:30px; height:30px; border-radius:50%; flex:none; background:#EAF1FF; color:#2c5fff; display:flex; align-items:center; justify-content:center; font-size:11.5px; font-weight:800;${avatarPhotoCss(c.avatarUrl)}`)}>{c.initials}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={css('display:flex; align-items:center; gap:8px;')}>
                            <div style={css('flex:1; min-width:0; font-size:13px; font-weight:600; color:#0F172A;')}>{c.author} <AnonTag p={c} /> <span style={css('font-weight:500; color:#94a3b8;')}>· {relativeTime(c.time)}</span></div>
                            <CommentMenu isOwner={!!user && c.authorId === user.id} isAdmin={!!user?.isAdmin} onEdit={() => setEditingCmt(c.id)} onDelete={() => (user && c.authorId === user.id ? ucModals.askDelete(() => api.deleteUseCaseComment(dsel.id, c.id).then(() => refreshMeta(dsel.id)).catch(() => {})) : askRemovalReason({ what: 'bình luận', title: String(c.body || '').slice(0, 80) }).then((why) => why && api.deleteUseCaseComment(dsel.id, c.id, why).then(() => refreshMeta(dsel.id)).catch(() => {})))} onReport={() => ucModals.askReport('uc_comment', c.id)} />
                          </div>
                          {editingCmt === c.id
                            ? <InlineEdit initial={c.body} onSave={(b) => api.editUseCaseComment(dsel.id, c.id, b).then(() => { refreshMeta(dsel.id); setEditingCmt(null) }).catch(() => {})} onCancel={() => setEditingCmt(null)} />
                            : <div style={css('margin-top:2px; font-size:14px; line-height:1.5; color:#1E293B;')}>{renderMentions(c.body)}</div>}
                          <CommentFiles files={c.files} />
                          {/* ♡ · 💬, as on Threads */}
                          <div style={css('display:flex; align-items:center; gap:2px; margin:4px 0 0 -8px;')}>
                            <LikeButton r={c.reactions} onLike={() => requireLogin(() => api.reactUseCaseComment(dsel.id, c.id).then(() => refreshMeta(dsel.id)).catch(() => {}))} />
                            <ReplyButton count={replies.length} onClick={() => startReply(c.id, c.author, c.id)} />
                          </div>
                        </div>
                      </div>

                      {replies.length > 1 && (
                        <RepliesToggle people={replies.map((r) => ({ ...r, avatarBg: r.avatarColor }))} count={replies.length} open={expanded} onClick={() => toggleThread(c.id)} style={{ margin: '8px 0 0 42px' }} />
                      )}

                      {expanded && replies.map((r) => (
                        <div key={r.id} className="zp-cmt" style={css('display:flex; gap:10px; margin:12px 0 0 48px;')}>
                          <span style={css(`width:30px; height:30px; border-radius:50%; flex:none; background:#EAF1FF; color:#2c5fff; display:flex; align-items:center; justify-content:center; font-size:11.5px; font-weight:800;${avatarPhotoCss(r.avatarUrl)}`)}>{r.initials}</span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={css('display:flex; align-items:center; gap:8px;')}>
                              <div style={css('flex:1; min-width:0; font-size:13px; font-weight:600; color:#0F172A;')}>{r.author} <AnonTag p={r} /> <span style={css('font-weight:500; color:#94a3b8;')}>· {relativeTime(r.time)}</span></div>
                              <CommentMenu isOwner={!!user && r.authorId === user.id} isAdmin={!!user?.isAdmin} onEdit={() => setEditingCmt(r.id)} onDelete={() => (user && r.authorId === user.id ? ucModals.askDelete(() => api.deleteUseCaseComment(dsel.id, r.id).then(() => refreshMeta(dsel.id)).catch(() => {})) : askRemovalReason({ what: 'bình luận', title: String(r.body || '').slice(0, 80) }).then((why) => why && api.deleteUseCaseComment(dsel.id, r.id, why).then(() => refreshMeta(dsel.id)).catch(() => {})))} onReport={() => ucModals.askReport('uc_comment', r.id)} />
                            </div>
                            {editingCmt === r.id
                              ? <InlineEdit initial={r.body} onSave={(b) => api.editUseCaseComment(dsel.id, r.id, b).then(() => { refreshMeta(dsel.id); setEditingCmt(null) }).catch(() => {})} onCancel={() => setEditingCmt(null)} />
                              : <div style={css('margin-top:2px; font-size:14px; line-height:1.5; color:#1E293B;')}>{renderMentions(r.body)}</div>}
                            <CommentFiles files={r.files} />
                            <div style={css('display:flex; align-items:center; gap:2px; margin:2px 0 0 -8px;')}>
                              <LikeButton r={r.reactions} onLike={() => requireLogin(() => api.reactUseCaseComment(dsel.id, r.id).then(() => refreshMeta(dsel.id)).catch(() => {}))} />
                              <ReplyButton onClick={() => startReply(c.id, r.author, r.id)} />
                            </div>
                          </div>
                        </div>
                      ))}

                      {replyTarget?.parentId === c.id && (
                        <div style={css('display:flex; gap:10px; margin:12px 0 0 48px;')}>
                          <span style={css(`width:30px; height:30px; border-radius:50%; flex:none; background:${user?.avatarColor || '#2c5fff'}; color:#fff; display:flex; align-items:center; justify-content:center; font-size:11.5px; font-weight:800;${avatarPhotoCss(user?.avatarUrl)}`)}>{user?.initials || '?'}</span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <MentionInput
                              ref={replyBoxRef}
                              autoFocus
                              multiline
                              rows={1}
                              value={replyDraft}
                              onChange={setReplyDraft}
                              onEnter={() => submitReply(dsel.id)}
                              onKeyDown={(e) => { if (e.key === 'Escape') cancelReply() }}
                              placeholder={t('Trả lời') + ' ' + replyTarget.authorName + ', ' + t('gõ @ để mention...')}
                              style={css('width:100%; border:1px solid #E6EBF3; border-radius:12px; padding:9px 12px; font-family:inherit; font-size:13px; line-height:1.5; color:#0f172a; background:#fff; outline:none; resize:vertical; display:block; box-sizing:border-box;')}
                            />
                            <PendingAttachments files={att.files('rep:' + replyTarget.parentId)} onRemove={(x) => att.remove('rep:' + replyTarget.parentId, x)} error={att.errorFor('rep:' + replyTarget.parentId)} />
                            <div style={css('display:flex; justify-content:flex-end; align-items:center; gap:8px; margin-top:8px; flex-wrap:wrap;')}>
                              {/* same switch as the comment box above: replies follow it too */}
                              <div style={css('margin-right:auto;')} />
                              <button onClick={cancelReply} style={css('height:32px; padding:0 14px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font:700 12.5px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; cursor:pointer;')}>{t('Hủy')}</button>
                              <button onClick={() => submitReply(dsel.id)} style={css(`height:32px; padding:0 16px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font:700 12.5px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; cursor:pointer; opacity:${replyDraft.trim() ? 1 : 0.5};`)}>{t('Gửi')}</button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
            )}
            </div>
            <Toc items={toc} t={t} alignTo="uc-overview" />
            </div>
          </div>
          </div>
        </div>
      </div>
    )
  }

  // ================= LIBRARY VIEW (the home feed) =================
  // A news feed in the middle (use cases and questions, newest first); on a wide screen a column on the right
  // with the AI Exhibition booths (a carousel) and the coming events. Search lives in the sidebar, "Tạo bài
  // viết" in the sidebar and the composer on top.
  const plainText = (x) => String(x || '').replace(/<[^>]+>/g, ' ').replace(/\*\*(.+?)\*\*/g, '$1').replace(/[ \t]+/g, ' ').trim()
  const STATUS_TAG = (inUse) => `display:inline-flex; align-items:center; gap:5px; height:22px; padding:0 9px; border-radius:999px; font-size:11px; font-weight:800; white-space:nowrap; ${inUse ? 'background:#E7F9F0; color:#00723C;' : 'background:#FFF4DE; color:#9A5B00;'}`
  const TYPE_TAG = (bg, fg) => `display:inline-flex; align-items:center; height:22px; padding:0 9px; border-radius:999px; background:${bg}; color:${fg}; font-size:11px; font-weight:800; white-space:nowrap;`
  const FEED_CARD = 'position:relative; display:flex; flex-direction:column; border:1px solid transparent; border-radius:18px; background:#ffffff; cursor:pointer; padding:14px 16px 10px; box-shadow:0 10px 26px rgba(0,0,0,.2); transition:transform .18s ease, box-shadow .18s ease, border-color .18s ease;'
  const seeMore = (label, onClick) => (
    <button onClick={(e) => { e.stopPropagation(); onClick() }} className={hoverClass('gap:9px;')} style={css('flex:none; margin-left:auto; display:inline-flex; align-items:center; gap:6px; border:none; background:transparent; padding:0; cursor:pointer; font-family:inherit; font-size:12.5px; font-weight:800; color:#2c5fff; white-space:nowrap; transition:gap .16s;')}>
      {label}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>
    </button>
  )

  function renderUcCard(c, pinned) {
    const full = allCases.find((x) => x.id === c.id) || c
    const inUse = c.status === 'inuse'
    const problem = plainText(c.problem)
    return (
      <article key={'uc:' + c.id} data-card-id={c.id} onClick={c.onOpen} className={'zp-card ' + hoverClass(CARD_HOVER)}
        style={css((openMenuId === c.id ? 'z-index:5; ' : '') + FEED_CARD)}>
        <div style={css('position:absolute; top:12px; right:12px; z-index:2;')}>
                        <div style={css('position:relative; flex:none;')}>
                          <button onClick={(e) => { e.stopPropagation(); setOpenMenuId((mid) => (mid === c.id ? null : c.id)) }} title={t('Thêm')} aria-label={t('Tuỳ chọn khác')} aria-haspopup="menu" style={css('width:32px; height:32px; border-radius:10px; background:#fff; border:1px solid #E6EBF3; display:flex; align-items:center; justify-content:center; cursor:pointer; padding:0; color:#5B6675;')}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="5" cy="12" r="1.4"></circle><circle cx="12" cy="12" r="1.4"></circle><circle cx="19" cy="12" r="1.4"></circle></svg>
                          </button>
                          {openMenuId === c.id && (
                            <div onClick={(e) => e.stopPropagation()} style={css('position:absolute; right:0; top:38px; width:220px; background:#fff; border:1px solid #E6EBF3; border-radius:14px; box-shadow:0 20px 46px rgba(15,23,42,.2); overflow:hidden; z-index:60; padding:6px;')}>
                              <button onClick={(e) => copyCardLink(e, c.id)} style={css('display:flex; align-items:center; gap:11px; width:100%; padding:10px 12px; border:none; background:transparent; cursor:pointer; border-radius:10px; font:600 13.5px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; color:#0F172A; text-align:left;')}>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1 1"></path><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1-1"></path></svg>
                                {t('Sao chép link')}
                              </button>
                              {(c.canEdit || c.canEditCase) && (
                                <button onClick={(e) => { e.stopPropagation(); setOpenMenuId(null); if (c.canEdit) navigate('/?edit=' + c.id); else openCaseEdit(c) }} style={css('display:flex; align-items:center; gap:11px; width:100%; padding:10px 12px; border:none; background:transparent; cursor:pointer; border-radius:10px; font:600 13.5px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; color:#0F172A; text-align:left;')}>
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>
                                  {t('Chỉnh sửa Use Case')}
                                </button>
                              )}
                              {c.canDelete && (
                                <button onClick={(e) => { e.stopPropagation(); setOpenMenuId(null); if (c.authorId && c.authorId === user?.id) setConfirmDeleteId(c.id); else askRemovalReason({ what: 'use case', title: c.title }).then((why) => why && deleteUseCase(c.id, why)) }} style={css('display:flex; align-items:center; gap:11px; width:100%; padding:10px 12px; border:none; background:transparent; cursor:pointer; border-radius:10px; font:600 13.5px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; color:#D8232A; text-align:left;')}>
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path></svg>
                                  {t('Xoá bài viết')}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
        </div>
        {/* who and when, then what it is: Use case, how far it got (In Use / Experimenting), its category */}
        <div style={css('display:flex; align-items:center; gap:10px; padding-right:40px;')}>
          <span style={css(c.avStyleL)}>{avatarPhoto(c.author) ? '' : c.avInitial}</span>
          <div style={css('min-width:0;')}>
            <div style={css('font-size:13.5px; font-weight:800; color:#0F172A; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;')}>{c.byline || c.author}<AnonTag p={c} /></div>
            <div style={css('font-size:12px; color:#94a3b8;')}>{[postedLabel(c), categoryLabel(c.category)].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <div style={css('display:flex; flex-wrap:wrap; gap:6px; margin-top:10px;')}>
          {pinned && <span style={css(TYPE_TAG('#EEF1F6', '#475569'))}>{t('Ghim')}</span>}
          <span style={css(TYPE_TAG('#EEF3FF', '#2c5fff'))}>Use case</span>
          <span style={css(STATUS_TAG(inUse))}><span style={css(`width:6px; height:6px; border-radius:50%; background:${inUse ? '#16c47f' : '#f59e0b'};`)}></span>{inUse ? 'In Use' : 'Experimenting'}</span>
          {needsReview(c) && <span title={t('AI Space viết use case này từ tài liệu của team: owner xem lại và xác nhận nội dung')} style={css(REVIEW_TAG + 'height:22px;')}>{t('Need your review')}</span>}
          {needsRename(c) && <span title={t('Tên chưa nói được use case làm gì: owner đổi lại tên')} style={css(RENAME_TAG + 'height:22px;')}>{t('Cần đổi tên')}</span>}
        </div>
        <h3 className="zp-card-title" style={css('margin:8px 0 0; font-size:16px; font-weight:800; line-height:1.38; color:#0F172A; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;')}>{c.title}</h3>
        {/* the problem it solves, so the feed can be scanned */}
        {problem && (
          <div style={css('margin-top:6px; font-size:13.5px; line-height:1.55; color:#334155; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word;')}>
            <span style={css('font-weight:700; color:#0F172A;')}>{t('Bài toán')}: </span>{problem}
          </div>
        )}
        {full.coverUrl && (
          <div style={css('margin-top:10px; aspect-ratio:16/9; border-radius:12px; overflow:hidden; background:#F4F7FE; border:1px solid #E6EBF3; display:flex; align-items:center; justify-content:center;')}>
            <img src={full.coverUrl} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
          </div>
        )}
        <div style={css('display:flex; align-items:center; gap:8px; margin-top:10px; padding-top:6px; border-top:1px solid #EEF1F7;')}>
          <CardActions compact helpful={c.helpful} helped={c.helped} onHelpful={c.onHelpful} replies={c.comments} onReply={c.onOpenComments} saved={c.saveFill === 'currentColor'} saves={c.saves} onSave={c.onSave} />
          {seeMore(t('Xem Use Case'), c.onOpen)}
        </div>
      </article>
    )
  }

  function renderQuestionCard(x) {
    const open = () => navigate(`/questions/${encodeURIComponent(x.id)}`)
    const like = (e) => { e.stopPropagation(); requireLogin(() => api.reactQuestion(x.id).then((d) => putQuestion(d.question)).catch(() => {})) }
    const save = (e) => { e.stopPropagation(); requireLogin(() => api.saveQuestion(x.id).then((d) => putQuestion(d.question)).catch(() => {})) }
    const topic = (x.topics || [])[0]
    // the ⋯ menu, as on the use case cards: the poster (or an admin, with a reason) deletes it, others report it
    const mine = !!user && !!x.authorId && x.authorId === user.id
    const removed = () => setQuestions((list) => list.filter((y) => y.id !== x.id))
    const menu = [
      { label: t('Sao chép link'), icon: MENU_ICON.link, onClick: () => copyWithToast(window.location.origin + '/questions/' + x.id, 'Đã sao chép link') },
      { label: x.saved ? t('Bỏ lưu') : t('Lưu'), icon: MENU_ICON.save, onClick: () => save({ stopPropagation() {} }) },
      ...(mine ? [] : [{ label: t('Báo cáo'), icon: MENU_ICON.report, onClick: () => requireLogin(() => ucModals.askReport('thread', x.id)) }]),
      ...(mine ? [{ label: t('Xoá bài viết'), icon: MENU_ICON.del, danger: true, onClick: () => { if (window.confirm(t('Xoá câu hỏi này? Các câu trả lời bên dưới cũng bị xoá, không thể hoàn tác.'))) api.deleteQuestion(x.id).then(removed).catch(() => window.alert(t('Chưa xoá được, thử lại nhé.'))) } }]
        : user?.isAdmin ? [{ label: t('Xoá bài viết'), icon: MENU_ICON.del, danger: true, onClick: () => askRemovalReason({ what: 'câu hỏi', title: x.title }).then((why) => why && api.deleteQuestion(x.id, why).then(removed).catch(() => {})) }] : []),
    ]
    return (
      <article key={'q:' + x.id} onClick={() => open()} className={'zp-card ' + hoverClass(CARD_HOVER)} style={css(FEED_CARD)}>
        <div style={css('position:absolute; top:12px; right:12px; z-index:2;')}><MoreMenu items={menu} /></div>
        <div style={css('display:flex; align-items:center; gap:10px; padding-right:40px;')}>
          <Avatar user={x} size={34} />
          <div style={css('min-width:0;')}>
            <div style={css('font-size:13.5px; font-weight:800; color:#0F172A; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;')}>{x.author}</div>
            <div style={css('font-size:12px; color:#94a3b8;')}>{relativeTime(x.time)}</div>
          </div>
        </div>
        <div style={css('display:flex; flex-wrap:wrap; gap:6px; margin-top:10px;')}>
          <span style={css(TYPE_TAG('#F3EBFF', '#6F0CE2'))}>{t('Câu hỏi')}</span>
          {topic && <span style={css(TYPE_TAG('#EEF1F6', '#475569'))}>{topic}</span>}
          {x.resolved && <span style={css(STATUS_TAG(true))}>{t('Đã giải đáp')}</span>}
        </div>
        {x.hasTitle && <h3 className="zp-card-title" style={css('margin:8px 0 0; font-size:16px; font-weight:800; line-height:1.38; color:#0F172A; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word;')}>{x.title}</h3>}
        <div style={css(`margin-top:${x.hasTitle ? 6 : 8}px; font-size:13.5px; line-height:1.55; color:#334155; white-space:pre-line; display:-webkit-box; -webkit-line-clamp:4; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word;`)}>{x.body}</div>
        {x.images?.[0] && (
          <div style={css('margin-top:10px; max-height:320px; border-radius:12px; overflow:hidden; background:#F4F7FE; border:1px solid #E6EBF3; display:flex; justify-content:center;')}>
            <img src={x.images[0]} alt="" loading="lazy" style={{ maxWidth: '100%', maxHeight: 320, objectFit: 'contain', display: 'block' }} />
          </div>
        )}
        <div style={css('display:flex; align-items:center; gap:8px; margin-top:10px; padding-top:6px; border-top:1px solid #EEF1F7;')}>
          <CardActions compact helpful={x.qHelpful} helped={x.iHelpedQ} onHelpful={like} replies={(x.answers || []).length} onReply={() => open()} saved={x.saved} saves={x.saves} onSave={save} />
          {seeMore(t('Trả lời'), () => open())}
        </div>
      </article>
    )
  }

  function renderLibrary() {
    const typeChip = (val, label) => (
      <button key={val} onClick={() => setFeedType(val)} aria-pressed={feedType === val}
        className={feedType === val ? undefined : hoverClass('background:rgba(255,255,255,.14) !important;')}
        style={css(`flex:none; height:34px; padding:0 14px; border-radius:999px; cursor:pointer; font:700 13px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; white-space:nowrap; ${feedType === val ? 'background:#fff; color:#0F172A; border:1px solid #fff;' : 'background:rgba(255,255,255,.07); color:#dbe6ff; border:1px solid rgba(160,196,255,.25);'}`)}>{t(label)}</button>
    )
    return (
      <div style={css('background:#07070c; color:#fff;' + BLEED)}>
        <div style={libRail ? { paddingRight: LIB_RAIL, '--zp-rail-r': LIB_RAIL + 'px' } : undefined}>
        {libRail && (
          // the right column, fixed under the top bar: the AI Exhibition booths, then the coming events
          <div className="zp-thinscroll" style={{ ...css('position:fixed; top:58px; right:0; bottom:0; z-index:40; overflow-y:auto; box-sizing:border-box; padding:22px 18px 24px 4px; display:flex; flex-direction:column; gap:26px;'), width: LIB_RAIL }}>
            <ExhibitionCarousel items={pendingList} t={t} requireLogin={requireLogin} />
            <EventsPanel layout="rail" limit={2} />
          </div>
        )}
        <section style={css('position:relative; overflow:hidden; padding-bottom:260px; margin-bottom:-260px;' + BLEED)}>
          <SpaceBackdrop arcTop={190} className={playIntro ? 'zp-backdrop-intro' : undefined} />
          {/* the home page's title: the animated Zalopay AI Space wordmark (UFO, AI logos) */}
          <div className={playIntro ? 'zp-intro' : undefined} style={css('position:relative; z-index:4; padding:22px var(--zp-gutter) 0; text-align:center; overflow:visible;')}>
            <HeroWordmark width={361} />
            <p className="zp-tagline" style={css('position:relative; margin:0 auto; max-width:680px; font:400 15px/1.5 var(--zp-font-text); color:rgba(206,219,245,.72); text-wrap:pretty;')}>{t('Tổng hợp những cách ứng dụng AI vào công việc thực tế tại Zalopay, cùng chia sẻ để học hỏi và áp dụng.')}</p>
          </div>
          {/* the composer: Tạo bài viết (a use case or a question) */}
          <PageActionBar tour="lib-compose" prompt="Bạn có use case hay câu hỏi về AI muốn chia sẻ?" cta="Tạo bài viết" onCompose={() => openCreatePost()} searchHidden maxWidth={680} />
        </section>

        <section style={css('position:relative; z-index:5; background:transparent; padding:16px var(--zp-gutter) 28px;')}>
          <div style={css('max-width:680px; margin:0 auto;')}>
            {/* no room for the right column (laptop, phone): the events and the booths in rows over the feed */}
            {!libRail && <EventsPanel layout="strip" limit={6} />}
            {!libRail && <ExhibitionCarousel items={pendingList} t={t} requireLogin={requireLogin} layout="strip" />}

            {/* what to show (everything, use cases, questions) on the left; the filters and the order on the right */}
            <div style={css('display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:14px;')}>
              {typeChip('all', 'Tất cả')}{typeChip('usecase', 'Use case')}{typeChip('question', 'Câu hỏi')}
              <div style={css('flex:1;')} />
              {libFilters}
            </div>
            {(activeFilterCount > 0 || query) && (
              <div style={css('display:flex; align-items:center; gap:8px; margin:-4px 0 12px; font-size:13px; color:#a9b8dc;')}>
                <span>{feed.length} {t('bài phù hợp')}{query ? ` "${query}"` : ''}</span><span style={{ color: '#56607E' }}>·</span>
                <button
                  onClick={() => { setLibCat(null); setLibTopic(null); setLibTool(null); setLibGroup(null); setLibKind(null); setOpenDrop(null); setQuery('') }}
                  style={css('height:28px; padding:0 4px; border:none; background:transparent; color:#8fb4ff; font-size:13px; font-weight:700; cursor:pointer; font-family:inherit;')}
                >
                  {t('Xoá bộ lọc')}
                </button>
              </div>
            )}

            {ucModals.modals}
            <div id="lib-grid" style={css('display:flex; flex-direction:column; gap:14px;')}>
              {feed.length === 0 && (
                <div style={css('padding:74px 0; text-align:center; color:#8a8a9e; font-size:15px;')}>{t('Không tìm thấy bài phù hợp. Thử đổi bộ lọc hoặc từ khóa khác nhé.')}</div>
              )}
              {feed.map((it, i) => (it.kind === 'uc' ? renderUcCard(it.c, i === 0 && libSort === 'new' && isAgentBase(it.c)) : renderQuestionCard(it.x)))}
            </div>
          </div>
        </section>


        {confirmDeleteId && (
          <div onClick={() => setConfirmDeleteId(null)} style={css('position:fixed; inset:0; z-index:5000; background:rgba(4,10,26,.66); backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:24px;')}>
            <div ref={delDialog.ref} {...delDialog.dialogProps} onClick={(e) => e.stopPropagation()} style={css('width:360px; max-width:100%; background:#fff; border-radius:20px; padding:26px 24px; box-shadow:0 30px 70px rgba(3,12,40,.5); text-align:center;')}>
              <div style={css('width:52px; height:52px; margin:0 auto; border-radius:50%; background:#FFECEC; color:#D8232A; display:flex; align-items:center; justify-content:center;')}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path></svg>
              </div>
              <div style={css('margin-top:16px; font:800 16px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; color:#0F172A;')}>{t('Bạn muốn xoá vĩnh viễn bài viết này?')}</div>
              <div style={css('margin-top:8px; font:400 13.5px/1.5 var(--zp-font-text); color:#64748b;')}>{t('Hành động này không thể hoàn tác.')}</div>
              <div style={css('display:flex; gap:10px; margin-top:22px;')}>
                <button onClick={() => setConfirmDeleteId(null)} style={css('flex:1; height:44px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font:700 14px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; cursor:pointer;')}>{t('Quay lại')}</button>
                <button onClick={() => deleteUseCase(confirmDeleteId)} style={css('flex:1; height:44px; border:none; border-radius:999px; background:#D8232A; color:#fff; font:700 14px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; cursor:pointer;')}>{t('Đồng ý')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    )
  }

  // ================= SHARE MODAL =================
  function renderShareModal() {
    // Every edit goes back to review; a published one leaves the library until it is approved again.
    const liveEdit = editing?.status === 'approved'
    // a booth's owner filling it in ("Bổ sung thông tin"): the heading names the use case
    const boothTitle = shareBooth && !editingCase && shareStage === 'form' ? (pendingCases.find((x) => x.id === shareBooth) || {}).title : ''
    const shareHeading = boothTitle ? `${t('Bạn đang bổ sung thông tin cho')} “${boothTitle}”` : editingCase ? (shareStage === 'preview' ? 'Xem trước bản chỉnh sửa' : 'Chỉnh sửa use case (Admin)') : shareStage === 'submitted' ? (editing ? 'Đã gửi lại use case' : 'Use case đã được gửi') : shareStage === 'preview' ? 'Xem trước use case' : editing ? 'Chỉnh sửa & gửi lại use case' : t('Chia sẻ Use Case')
    const shareSubhead = editingCase ? 'Sửa nội dung của use case đang đăng. Lưu xong trang cập nhật ngay, không cần duyệt; ảnh, bảng và lệnh mẫu trong từng bước được giữ nguyên.' : shareStage === 'submitted' ? 'Admin sẽ xem xét và bạn nhận được thông báo về kết quả.' : liveEdit ? 'Bài đang đăng sẽ tạm ẩn khỏi AI Space cho đến khi Admin duyệt lại bản chỉnh sửa.' : 'Mô tả cách bạn dùng AI để người khác làm lại được. Bài sẽ qua bước Admin duyệt.'
    const shareHint = shareError || (editingCase ? 'Bấm Lưu thay đổi để cập nhật ngay trên trang.' : (liveEdit ? 'Sau khi gửi lại, bài tạm ẩn khỏi AI Space cho đến khi được duyệt lại.' : 'Sau khi gửi, use case sẽ chuyển sang trạng thái Chờ duyệt và chỉ hiển thị trên AI Space sau khi Admin phê duyệt.'))
    const shareHintColor = shareError ? '#D8232A' : '#94a3b8'

    return (
      <div
        className="zp-overlay-in"
        onClick={closeShare}
        style={css('position:fixed; inset:0; z-index:4000; background:rgba(4,8,20,.66); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px); display:flex; align-items:flex-start; justify-content:center; padding:48px 24px; overflow-y:auto; font-family:"Aeonik Pro","Geist","Be Vietnam Pro",sans-serif;')}
      >
        <div ref={shareDialog.ref} {...shareDialog.dialogProps} className="zp-dialog-in" onClick={(e) => e.stopPropagation()} style={css('width:880px; max-width:100%; background:#eef1f9; border-radius:24px; outline:none; box-shadow:0 44px 110px rgba(2,8,30,.6); overflow:hidden;')}>
          <div style={css('position:relative; background:linear-gradient(180deg,#0c1533 0%,#070b1c 100%); padding:20px 24px 22px;')}>
            <button onClick={closeShare} title="Đóng" aria-label="Đóng" style={css('position:absolute; top:22px; right:22px; width:36px; height:32px; border-radius:11px; border:1px solid rgba(255,255,255,.2); background:rgba(255,255,255,.08); color:#dbe6ff; display:flex; align-items:center; justify-content:center; cursor:pointer; padding:0;')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>
            </button>
            <h1 style={css('margin:0; padding-right:56px; font-size:26px; font-weight:800; line-height:1.25; letter-spacing:-.01em; color:#fff;')}>{shareHeading}</h1>
            {/* no line under the heading on the form itself */}
            {(shareStage !== 'form' || editingCase) && <p style={css('margin:9px 0 0; padding-right:56px; font-size:13px; line-height:1.6; color:rgba(206,219,245,.72);')}>{shareSubhead}</p>}
            <div style={css('display:flex; align-items:center; gap:12px; margin-top:16px; flex-wrap:wrap;')}>
              <span style={css('display:inline-flex; align-items:center; gap:8px; height:30px; padding:0 13px; border-radius:999px; background:rgba(22,214,140,.14); border:1px solid rgba(22,214,140,.34); font-size:11.5px; font-weight:700; color:#6fe3aa;')}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg>
                {editing ? 'Sửa xong bấm "Gửi lại để duyệt"' : hasDraft ? 'Nháp đã lưu lúc ' + draftSavedAt : 'Tự động lưu khi bạn nhập'}
              </span>
              {hasDraft && (
                <button onClick={clearDraft} style={css('height:30px; padding:0 13px; border-radius:999px; border:1px solid rgba(255,255,255,.2); background:transparent; color:#c3d0f5; font-family:inherit; font-size:11.5px; font-weight:700; cursor:pointer;')}>{t('Xoá nháp')}</button>
              )}
            </div>
          </div>

          <div style={css('padding:20px 24px 26px;')}>
            <div style={css('display:flex; flex-direction:column; gap:16px;')}>
              {shareStage === 'submitted' && (
                <div style={css('background:#fff; border:1px solid #E6EBF3; border-radius:20px; padding:26px 24px; box-shadow:0 10px 24px rgba(30,50,90,.06); text-align:center;')}>
                  <div style={css('width:56px; height:56px; margin:0 auto; border-radius:18px; background:#FFF1E0; display:flex; align-items:center; justify-content:center;')}>
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#B45300" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>
                  </div>
                  <div style={css('margin-top:16px; font-size:19px; font-weight:800; color:#0F172A;')}>{t('Đã gửi để Admin duyệt')}</div>
                  <div style={css('margin-top:8px; font-size:13px; line-height:1.6; color:#64748b;')}>Use case ở trạng thái <strong style={toneObj({ color: '#B45300' })}>Chờ duyệt</strong>. Bạn sẽ nhận thông báo khi được duyệt hoặc bị từ chối kèm lý do. Trong lúc chờ, bài chưa xuất hiện trong Library.</div>
                  <div style={css('display:flex; justify-content:center; gap:12px; margin-top:22px;')}>
                    <a href="/profile#usecase" onClick={(e) => { e.preventDefault(); navigate('/profile#usecase') }} style={css('display:inline-flex; align-items:center; height:38px; padding:0 20px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font-size:12.5px; font-weight:700; text-decoration:none;')}>{t('Xem trong Use case của tôi')}</a>
                    <button onClick={closeShare} style={css('height:38px; padding:0 22px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:12.5px; font-weight:700; cursor:pointer;')}>{t('Về AI Space')}</button>
                  </div>
                </div>
              )}

              {shareStage === 'preview' && (() => {
                const pv = previewTpl()
                return (
                <div>
                  <div style={css('display:flex; align-items:center; gap:10px; background:#EEF3FF; border:1px solid #CFE0FF; border-radius:14px; padding:13px 18px; font-size:12.5px; font-weight:700; color:#1E44A8;')}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#2c5fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7"></path></svg>
                    {t('Xem trước: đây đúng là trang chi tiết người đọc sẽ thấy sau khi bài được duyệt.')}
                  </div>
                  <div className="zp-detail-wrap" style={css('margin-top:16px; border-radius:20px; overflow:hidden; background:#07070c; color:#fff; padding:22px 22px 30px;')}>
                    <DetailHero tldr={pv.tp.tldr} fit={pv.tp.apply.fit} t={t} c={pv.c} h={{ ...pv.tp.hero, posted: '' }} />
                    <DetailSections id="preview" tp={pv.tp} t={t} layout={pv.layout} />
                  </div>
                  <div style={css('display:flex; align-items:center; gap:12px; margin-top:12px; flex-wrap:wrap;')}>
                    <button onClick={() => setShareStage('form')} style={css('height:40px; padding:0 22px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font-family:inherit; font-size:13px; font-weight:700; cursor:pointer; white-space:nowrap;')}>{t('Quay lại chỉnh sửa')}</button>
                    <button
                      onClick={editingCase ? saveCaseEdit : submitShare}
                      style={css('margin-left:auto; height:40px; padding:0 26px; white-space:nowrap; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:13px; font-weight:700; cursor:pointer; box-shadow:0 12px 26px rgba(44,95,255,.4);')}
                    >
                      {editingCase ? t('Lưu thay đổi') : editing ? 'Gửi lại để duyệt' : t('Gửi duyệt')}
                    </button>
                  </div>
                  {shareError && <div style={css('margin-top:10px; font-size:12px; font-weight:600; color:#D8232A;')}>{shareError}</div>}
                </div>
                )
              })()}

              {shareStage === 'form' && pendingDrafts.length > 0 && !editing && !editingCase && (
                <div style={css('background:#fff; border:1px solid #E6EBF3; border-radius:20px; padding:26px 24px; box-shadow:0 10px 24px rgba(30,50,90,.06);')}>
                  <div style={css('text-align:center;')}>
                    <div style={css('width:52px; height:52px; margin:0 auto; border-radius:16px; background:#EEF3FF; color:#2c5fff; display:flex; align-items:center; justify-content:center;')}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"></path><path d="M14 2v4a2 2 0 0 0 2 2h4"></path><path d="M9 15h6"></path></svg>
                    </div>
                    <div style={css('margin-top:14px; font-size:18px; font-weight:800; color:#0F172A;')}>{t('Bạn có')} {pendingDrafts.length} {t('use case đang nháp')}</div>
                    <div style={css('margin-top:6px; font-size:13px; line-height:1.6; color:#64748b;')}>{t('Điền tiếp một bản nháp, hoặc bắt đầu use case mới. Các bản nháp khác vẫn được giữ lại.')}</div>
                  </div>
                  <div style={css('display:flex; flex-direction:column; gap:8px; margin-top:18px;')}>
                    {pendingDrafts.map((d) => (
                      <div key={d.id} style={css('display:flex; align-items:center; gap:12px; padding:12px 14px; border:1px solid #E6EBF3; border-radius:14px; background:#F7F9FD;')}>
                        <div style={css('flex:1; min-width:0;')}>
                          <div style={css('font-size:14px; font-weight:800; color:#0F172A; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;')}>{ucDraftTitle(d) || t('Chưa đặt tên')}</div>
                          <div style={css('margin-top:2px; font-size:12px; color:#94a3b8;')}>{ucDraftWhen(d)}</div>
                        </div>
                        <button onClick={() => deleteDraft(d)} title={t('Xoá bản nháp này')} aria-label={t('Xoá bản nháp này')} className={hoverClass('color:#D8232A !important; border-color:#F5C9CB !important;')} style={css('flex:none; height:34px; padding:0 12px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#64748b; font-family:inherit; font-size:12.5px; font-weight:700; cursor:pointer;')}>{t('Xoá')}</button>
                        <button onClick={() => continueDraft(d)} style={css('flex:none; height:34px; padding:0 16px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:12.5px; font-weight:800; cursor:pointer;')}>{t('Tiếp tục điền')}</button>
                      </div>
                    ))}
                  </div>
                  <div style={css('display:flex; justify-content:center; margin-top:18px;')}>
                    <button onClick={startNewDraft} style={css('height:40px; padding:0 20px; border:1px solid #B9CCF8; border-radius:999px; background:#fff; color:#2c5fff; font-family:inherit; font-size:13px; font-weight:800; cursor:pointer;')}>+ {t('Bắt đầu use case mới')}</button>
                  </div>
                </div>
              )}
              {shareStage === 'form' && !(pendingDrafts.length > 0 && !editing && !editingCase) && (
                <div>
                  {(editing?.note || editReviewNotes.length > 0) && (
                    <div style={css('display:flex; gap:12px; margin-bottom:16px; padding:14px 18px; border-radius:16px; background:#FFF7E8; border:1px solid #F3DCB4;')}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9A5B00" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none', marginTop: 2 }}><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>
                      <div>
                        <div style={css('font:800 13px "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; color:#7A4700;')}>Admin cần bạn chỉnh sửa / bổ sung</div>
                        {editing.note && <div style={css('margin-top:4px; font:500 13.5px/1.6 "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; color:#5C3A00; white-space:pre-wrap;')}>{editing.note}</div>}
                        {editReviewNotes.length > 0 && <div style={css('margin-top:4px; font:500 13px/1.6 "Aeonik Pro","Geist","Be Vietnam Pro",sans-serif; color:#5C3A00;')}>{editReviewNotes.length} góp ý chưa xử lý, hiện ngay dưới từng mục cần sửa. <a href={'/review/' + encodeURIComponent(editing.id)} target="_blank" rel="noopener" style={css('color:#2c5fff; font-weight:700;')}>Xem trên bài ↗</a></div>}
                      </div>
                    </div>
                  )}
                  {!editing && !editingCase && (
                    <ApprovalFlow t={t} />
                  )}
                  {WORD_IMPORT && !editing && !editingCase && (
                    <div style={css('margin-bottom:16px; padding:16px 18px; border-radius:18px; background:linear-gradient(180deg,#F3F7FF,#EEF3FF); border:1px solid #D5E2FC;')}>
                      <div style={css('display:flex; align-items:flex-start; gap:12px; flex-wrap:wrap;')}>
                        <span style={css('flex:none; width:38px; height:34px; border-radius:11px; background:#2B579A; color:#fff; display:flex; align-items:center; justify-content:center; font-size:13.5px; font-weight:900;')}>W</span>
                        <div style={css('flex:1; min-width:220px;')}>
                          <div style={css('font-size:13px; font-weight:800; color:#0F172A;')}>{t('Điền bằng Word')}</div>
                          {/* the template is a guide, not a rule: authors write it their way, admins review before it goes up */}
                          <div style={css('margin-top:3px; font-size:12px; line-height:1.55; color:#475569;')}>{t('Không cần theo đúng 100% template hay các bài mẫu đã đăng. Bạn cứ viết theo cách của mình, đội ngũ Admin sẽ duyệt lại và gửi bạn bản review trước khi bài được đăng.')}</div>
                        </div>
                        <div style={css('display:flex; gap:8px; flex-wrap:wrap;')}>
                          <a href={TEMPLATE_URL} download className={hoverClass('background:#F2F6FF !important;')} style={css('display:inline-flex; align-items:center; gap:7px; height:34px; padding:0 14px; border:1px solid #B9CCF8; border-radius:999px; background:#fff; color:#2c5fff; font-size:12.5px; font-weight:700; text-decoration:none; white-space:nowrap;')}>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12"></path><path d="m7 10 5 5 5-5"></path><path d="M5 21h14"></path></svg>
                            {t('Tải template Word')}
                          </a>
                          <label className={hoverClass('filter:brightness(1.06) !important;')} style={css('display:inline-flex; align-items:center; gap:7px; height:34px; padding:0 14px; border:none; border-radius:999px; background:#2c5fff; color:#fff; font-size:12.5px; font-weight:700; cursor:pointer; white-space:nowrap;')}>
                            <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={(e) => { importDocx(e.target.files?.[0]); e.target.value = '' }} />
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21V9"></path><path d="m7 14 5-5 5 5"></path><path d="M5 3h14"></path></svg>
                            {t('Tải lên file Word đã điền')}
                          </label>
                        </div>
                      </div>
                      {docxError && <div style={css('margin-top:10px; font-size:12px; font-weight:600; color:#D8232A;')}>{docxError}</div>}
                      {docxInfo && (
                        <div role="status" style={css(`margin-top:10px; padding:10px 12px; border-radius:12px; background:${docxInfo.missing.length ? '#FFF8E8' : '#F2FBF6'}; border:1px solid ${docxInfo.missing.length ? '#F3E0B0' : '#CFEEDE'}; font-size:12px; line-height:1.55; color:${docxInfo.missing.length ? '#5A4522' : '#1F4B33'};`)}>
                          <b>✓ {t('Đã điền')} {docxInfo.filled} {t('mục từ')} "{docxInfo.name}".</b> {docxInfo.missing.length ? t('Còn thiếu mục bắt buộc') + ': ' + docxInfo.missing.join(', ') + '. ' + t('Điền thêm bên dưới rồi gửi.') : t('Kiểm tra lại nội dung bên dưới rồi bấm Gửi duyệt.')}
                        </div>
                      )}
                    </div>
                  )}
                  {/* Stepper: one step per part of the detail page; click any step to jump. */}
                  <div role="tablist" aria-label={t('Các bước')} style={css('display:flex; gap:6px; flex-wrap:wrap; margin-bottom:14px;')}>
                    {SHARE_STEPS.map((st, i) => {
                      const on = i === shareStep
                      const miss = missingByStep[st.key].length
                      return (
                        <button key={st.key} role="tab" aria-selected={on} onClick={() => goStep(i)} style={css(`display:inline-flex; align-items:center; gap:8px; height:34px; padding:0 14px 0 6px; border-radius:999px; border:1px solid ${on ? '#2c5fff' : '#DDE3EC'}; background:${on ? '#2c5fff' : '#fff'}; color:${on ? '#fff' : '#3A4757'}; font-family:inherit; font-size:12.5px; font-weight:700; cursor:pointer; white-space:nowrap;`)}>
                          <span style={css(`width:22px; height:22px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:11.5px; font-weight:800; background:${on ? 'rgba(255,255,255,.22)' : miss ? '#EEF1F7' : '#E7F9F0'}; color:${on ? '#fff' : miss ? '#64748b' : '#00893F'};`)}>{miss ? i + 1 : '✓'}</span>
                          {t(st.label)}
                          {miss > 0 && <span title={t('Còn thiếu') + ': ' + missingByStep[st.key].join(', ')} style={css(`min-width:18px; height:18px; padding:0 5px; margin-left:-2px; border-radius:999px; background:${showMissing ? '#E0353F' : '#F59E0B'}; color:#fff; display:flex; align-items:center; justify-content:center; font-size:10.5px; font-weight:800; box-sizing:border-box;`)}>{miss}</span>}
                        </button>
                      )
                    })}
                  </div>
                  {/* MS Forms look: a light page with each question on its own numbered white card (index.css .zp-msform) */}
                  <div className="zp-msform" style={css('background:#F3F6FB; border:1px solid #E6EBF3; border-radius:20px; padding:20px 22px; box-shadow:0 10px 24px rgba(30,50,90,.06);')}>
                    {(() => {
                      // how far this step's required items are: green when all are in
                      const req = reqByStep[SHARE_STEPS[shareStep].key], done = req.filter((x) => x.done).length
                      if (!req.length) return null
                      const all = done === req.length
                      return (
                        <div className="zp-msform-plain" style={css(`margin:-12px 0 18px; display:flex; align-items:center; gap:8px; font-size:12px; font-weight:700; color:${all ? '#00893F' : '#B45300'};`)}>
                          <span style={css('flex:none; width:120px; height:6px; border-radius:999px; background:#DCE3EE; overflow:hidden;')}><span style={css(`display:block; height:100%; width:${Math.round((done / req.length) * 100)}%; background:${all ? '#00A352' : '#F59E0B'};`)}></span></span>
                          {all ? `✓ ${t('Đã hoàn thành tất cả mục bắt buộc')}` : `${t('Đã hoàn thành')} ${done}/${req.length} ${t('mục bắt buộc')}`}
                        </div>
                      )
                    })()}
                    {showMissing && missingByStep[SHARE_STEPS[shareStep].key].length > 0 && (
                      <div key={missTick} className="zp-miss zp-msform-plain" role="alert" style={css('margin:-8px 0 18px; display:flex; align-items:flex-start; gap:9px; padding:10px 13px; border-radius:12px; background:#FFF1F1; border:1px solid #F6C1C4; color:#B4141B; font-size:12.5px; line-height:1.5; font-weight:600;')}>
                        <span style={css('flex:none; width:20px; height:20px; border-radius:50%; background:#E0353F; color:#fff; display:flex; align-items:center; justify-content:center; font-size:12px; font-weight:800;')}>!</span>
                        <span><b>{t('Còn')} {missingByStep[SHARE_STEPS[shareStep].key].length} {t('chỗ chưa điền ở bước này')}</b>{t(', đã tô đỏ bên dưới')}: {missingByStep[SHARE_STEPS[shareStep].key].join(', ')}</span>
                      </div>
                    )}
                    {SHARE_STEPS[shareStep].key === 'intro' && (
                      <>
                        <div style={css('margin-bottom:16px;')}>
                          <div style={css('display:flex; align-items:center; gap:8px;')}>
                            <span style={css('font-size:13px; font-weight:800; color:#2c5fff;')}>{t('Ảnh bìa')}</span>
                            <ReqTag done={!!(shareCover && !shareCover.cleared)} required t={t} />
                          </div>
                          <div style={css('display:flex; align-items:center; gap:14px; margin-top:10px; flex-wrap:wrap;')}>
                            {/* 16:9 preview, the exact frame the cover is saved in */}
                            <span style={css(`flex:none; width:192px; height:108px; border-radius:12px; overflow:hidden; background:${missCover ? '#FFF6F6' : '#F4F7FE'}; border:1px dashed ${missCover ? '#E0353F' : '#C9D5EC'};`+' display:flex; align-items:center; justify-content:center; color:#94a3b8; font-size:11.5px; font-weight:600;')}>
                              {shareCover && !shareCover.cleared ? <img src={shareCover.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : '1920 × 1080'}
                            </span>
                            <label className={hoverClass('background:#F2F6FF !important; border-color:#B9CCF8 !important;')} style={css('display:inline-flex; align-items:center; gap:8px; height:34px; padding:0 16px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font-size:12.5px; font-weight:700; cursor:pointer; white-space:nowrap;')}>
                              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { pickCover(e.target.files?.[0]); e.target.value = '' }} />
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"></rect><circle cx="9" cy="9" r="1.6"></circle><path d="m21 15-5-5L5 21"></path></svg>
                              {shareCover && !shareCover.cleared ? t('Đổi ảnh') : t('Tải ảnh lên')}
                            </label>
                            {shareCover && !shareCover.cleared && (
                              <button type="button" onClick={() => setShareCover(editing || editingCase ? { cleared: true } : null)} style={css('border:none; background:none; padding:0; cursor:pointer; font-size:12.5px; font-weight:700; color:#D8232A; font-family:inherit;')}>{t('Bỏ ảnh')}</button>
                            )}
                          </div>
                          {missCover && <MissLine text={t('Chưa có ảnh bìa: bấm Tải ảnh lên')} />}
                          {coverError && <div style={css('margin-top:8px; font-size:12px; font-weight:600; color:#D8232A;')}>{coverError}</div>}
                          {!coverError && coverNote && <div style={css('margin-top:8px; font-size:12px; color:#9A5B00;')}>{coverNote}</div>}
                        </div>
                        <div>
                          <div style={css('font-size:13px; font-weight:800; color:#2c5fff;')}>{t('Use case này thuộc về ai?')}</div>
                          <div style={css('display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;')}>
                            {[['personal', 'Cá nhân'], ['team', 'Team']].map(([v, label]) => {
                              const ch = chip(sharePostAs === v)
                              return <button key={v} type="button" onClick={() => setSharePostAs(v)} aria-pressed={sharePostAs === v} style={css(`height:30px; padding:0 13px; border:1px solid ${ch.border}; border-radius:999px; background:${ch.bg}; color:${ch.color}; font-family:inherit; font-size:12.5px; font-weight:700; cursor:pointer;`)}>{t(label)}</button>
                            })}
                          </div>
                          {/* use cases go up under your name (or the team's); no anonymous posting here */}
                          {teamPost && (
                            <div style={css('margin-top:12px;')}>
                              <label htmlFor="sf-members" style={css('font-size:12.5px; font-weight:800; color:#2c5fff;')}>{t('Thành viên cùng làm')}</label>
                              <ReqTag done={!!shareMemberList.length} required t={t} style={{ marginLeft: 8 }} />
                              <input id="sf-members" value={shareMembers} onChange={(e) => setShareMembers(e.target.value)} placeholder={t('Tên các thành viên, cách nhau bằng dấu phẩy')} style={css(FIELD_INPUT + (missMembers ? MISS_FIELD : ''))} />
                              {missMembers && <MissLine text={t('Chưa điền tên thành viên')} />}
                              <div style={css('margin-top:5px; font-size:11.5px; color:#94a3b8;')}>{shareMemberList.length ? t('Hiện trên bài') + ': ' + shareMemberList.join(', ') : t('Bài sẽ hiện tên toàn bộ thành viên thay cho tên bạn.')}</div>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                    {(() => {
                      const key = SHARE_STEPS[shareStep].key
                      const field = (f) => {
                      const miss = showMissing && f.req === 'Required' && !String(f.value || '').trim()
                      return (
                      <div key={f.key} style={css('margin-bottom:16px;')}>
                        <div style={css('display:flex; align-items:center; gap:8px;')}>
                          <label htmlFor={'sf-' + f.key} style={css('font-size:13px; font-weight:800; color:#2c5fff;')}>{f.label}</label>
                          <ReqTag done={!!String(f.value || '').trim()} required={f.req === 'Required'} t={t} />
                        </div>
                        {/* above the box, not as its placeholder: it stays in view while the person writes */}
                        <div style={css('margin-top:5px; font-size:12px; line-height:1.55; color:#94a3b8; white-space:pre-line;')}>{f.hint}</div>
                        {f.example && (
                          <div style={css('margin-top:6px; padding:8px 11px; border-radius:10px; background:#F7F9FD; border:1px dashed #DCE3F0; font-size:12px; line-height:1.55; color:#475569; white-space:pre-wrap;')}>
                            <span style={css('font-weight:800; color:#475569;')}>{t('Ví dụ')}{f.key === 'title' ? ` (${t('tên hay')})` : ''}:</span>{'\n'}{/\*\*/.test(f.example) ? <RichText text={f.example} /> : f.example}
                          </div>
                        )}
                        {editReviewNotes.filter((c) => c.field === f.key).map((c) => (
                          <div key={c.id} style={css('margin-top:8px; padding:8px 12px; border-radius:10px; background:#FFF8E1; border-left:3px solid #F5C542; font-size:12.5px; line-height:1.55; color:#5C3A00;')}>
                            <b>Góp ý của {c.author.name}:</b> {c.quote ? <i>“{c.quote}” </i> : null}{c.body}
                          </div>
                        ))}
                        {f.isInput && (
                          <input id={'sf-' + f.key} value={f.value} onChange={f.onChange} placeholder={f.placeholder} style={css(FIELD_INPUT + (miss ? MISS_FIELD : ''))} />
                        )}
                        {f.isArea && (
                          <RichArea id={'sf-' + f.key} value={f.value} onChange={f.onChange} rows={f.rows} placeholder={f.placeholder} ariaLabel={f.label} style={css(FIELD_AREA + (miss ? MISS_FIELD : ''))}
                            tools={FIGURE_FIELDS.includes(f.key) && !editingCase ? <FigureButton files={shareFigures[f.key] || []} onChange={(l) => setShareFigures((m) => ({ ...m, [f.key]: l }))} t={t} /> : null} />
                        )}
                        {miss && <MissLine text={t('Chưa điền: mục này bắt buộc')} />}
                        {/* pictures with a caption under this section (shown under it on the page); not on an admin edit of a built-in case.
                            They're added with the 📎 next to B / I above the box. */}
                        {f.isArea && FIGURE_FIELDS.includes(f.key) && !editingCase && (shareFigures[f.key] || []).length > 0 && (
                          <AttachRows files={shareFigures[f.key]} onChange={(l) => setShareFigures((m) => ({ ...m, [f.key]: l }))} t={t} />
                        )}
                      </div>
                      )
                      }
                      return (
                        <>
                          {key === 'safety' && (
                            <div className="zp-msform-plain" style={css('margin-bottom:16px; padding:10px 13px; border-radius:10px; background:#EEF3FF; border:1px solid #D6E1FF; font-size:12.5px; line-height:1.55; color:#1D3A8F;')}>
                              {t('Chỉ cần điền phần này nếu use case có sử dụng dữ liệu thật (ví dụ: dữ liệu khách hàng, hệ thống PROD, thông tin xác thực...) hoặc có những giới hạn cần lưu ý khi sử dụng AI.')}
                            </div>
                          )}
                          {shareFields.filter((f) => f.step === key).map(field)}
                          {key === 'intro' && (
                      <>
                        <ChipGroup title="Độ khó" required done={!!shareLevel} t={t} options={shareLevels} last miss={showMissing && !shareLevel && t('Chưa chọn độ khó')} />
                        <div>
                        <div style={css('display:flex; align-items:center; gap:8px;')}>
                          <label style={css('font-size:13px; font-weight:800; color:#2c5fff;')}>{t('Chủ đề')}</label>
                          <ReqTag done={!!shareCategory.length && (!catOtherOn || !!shareCatOther.trim())} required t={t} />
                        </div>
                        <div style={css('display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;')}>
                          {shareCategories.map((c) => (
                            <button key={c.label} onClick={() => { if (c.label === 'Khác') markOtherPick(); c.onPick() }} style={css(`height:32px; padding:0 13px; border:1px solid ${c.border}; border-radius:999px; background:${c.bg}; color:${c.color}; font-family:inherit; font-size:12.5px; font-weight:700; cursor:pointer;`)}>{c.label}</button>
                          ))}
                          {catOtherOn && (
                            <input ref={focusIfJustPicked} value={shareCatOther} onChange={(e) => setShareCatOther(e.target.value)} aria-label={t('Tên chủ đề khác')} placeholder={t('Nhập chủ đề khác, ví dụ: Legal & Compliance')} style={css('flex:1 1 220px; min-width:180px; height:32px; box-sizing:border-box; padding:0 14px; border:1px solid #B9CCF8; border-radius:999px; background:#fff; color-scheme:light; font-family:inherit; font-size:12.5px; color:#0F172A; outline:none;' + (missCatOther ? MISS_FIELD : ''))} />
                          )}
                        </div>
                        {showMissing && !shareCategory.length && <MissLine text={t('Chưa chọn chủ đề')} />}
                        {missCatOther && <MissLine text={t('Chưa điền tên chủ đề khác')} />}
                        </div>

                        <div>
                        <div style={css('display:flex; align-items:center; gap:8px;')}>
                          <label style={css('font-size:13px; font-weight:800; color:#2c5fff;')}>{t('Công cụ AI')}</label>
                          <ReqTag done={!!shareToolSel.length} t={t} />
                        </div>
                        <div style={css('display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;')}>
                          {shareTools.map((tl) => (
                            <button key={tl.label} onClick={() => { if (tl.label === 'Khác') markOtherPick(); tl.onPick() }} style={css(`height:32px; padding:0 13px; border:1px solid ${tl.border}; border-radius:999px; background:${tl.bg}; color:${tl.color}; font-family:inherit; font-size:12.5px; font-weight:700; cursor:pointer;`)}>{tl.label}</button>
                          ))}
                          {shareToolSel.indexOf('Khác') >= 0 && (
                            <input ref={focusIfJustPicked} value={shareToolOtherText} onChange={(e) => setShareToolOtherText(e.target.value)} aria-label="Công cụ AI khác" placeholder="Nhập công cụ AI khác, ví dụ: NotebookLM" style={css('flex:1 1 220px; min-width:180px; height:32px; box-sizing:border-box; padding:0 14px; border:1px solid #B9CCF8; border-radius:999px; background:#fff; color-scheme:light; font-family:inherit; font-size:12.5px; color:#0F172A; outline:none;')} />
                          )}
                        </div>
                        </div>

                      </>
                    )}
                          {key === 'intro' && shareFields.filter((f) => f.step === 'ps').map(field)}
                          {key === 'intro' && (
                      <div style={css('margin-bottom:8px;')}>
                        <div style={css('display:flex; align-items:center; gap:8px;')}>
                          <span style={css('font-size:13px; font-weight:800; color:#2c5fff;')}>{t('Kết quả nổi bật')}</span>
                        </div>
                        <div style={css('margin-top:5px; font-size:12px; line-height:1.55; color:#94a3b8;')}>{t('Chia sẻ tối đa 3 kết quả nổi bật mà use case mang lại. Ưu tiên số liệu cụ thể để thể hiện hiệu quả thực tế.')}</div>
                        {shareHighlights.map((h, i) => (
                          <div key={i} style={css('display:flex; gap:8px; margin-top:10px;')}>
                            <input aria-label={t('Con số') + ' ' + (i + 1)} value={h.value} onChange={(e) => setShareHighlights((l) => l.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))} placeholder={['2 ngày → 5 phút', '−80%', '12 team'][i]} style={css('flex:0 0 34%; min-width:0; border:1px solid #E6EBF3; border-radius:12px; padding:11px 13px; font-family:inherit; font-size:13px; font-weight:700; color:#0f172a; outline:none; box-sizing:border-box;')} />
                            <input aria-label={t('Ý nghĩa') + ' ' + (i + 1)} value={h.label} onChange={(e) => setShareHighlights((l) => l.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} placeholder={['thời gian làm báo cáo tuần', 'lỗi nhập liệu', 'đang dùng hằng tuần'][i]} style={css('flex:1; min-width:0; border:1px solid #E6EBF3; border-radius:12px; padding:11px 13px; font-family:inherit; font-size:13px; color:#0f172a; outline:none; box-sizing:border-box;')} />
                          </div>
                        ))}
                      </div>
                    )}
                          {key === 'apply' && <StepsEditor steps={shareSteps} onChange={setShareSteps} t={t} showMissing={showMissing} ready={stepsReady} allowFiles={!editingCase} />}
                          {key === 'more' && <CustomSections list={shareCustom} onChange={setShareCustom} t={t} adminEdit={!!editingCase} />}
                          {key === 'apply' && shareFields.filter((f) => f.step === 'apply2').map(field)}
                        </>
                      )
                    })()}
                  </div>

                  <div style={css('display:flex; align-items:center; gap:12px; margin-top:16px; flex-wrap:wrap;')}>
                    <button onClick={() => { setHasDraft(true); if (!draftIdRef.current) draftIdRef.current = newDraftId(); saveUcDraft(draftIdRef.current, draftPayload()); closeShare() }} style={css('height:40px; padding:0 22px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font-family:inherit; font-size:13px; font-weight:700; cursor:pointer; white-space:nowrap;')}>{t('Lưu bản nháp & đóng')}</button>
                    <div style={css('margin-left:auto; display:flex; gap:12px; flex:none;')}>
                      {shareStep > 0 && <button onClick={() => setShareStep(shareStep - 1)} style={css('height:40px; padding:0 20px; border:1px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font-family:inherit; font-size:13px; font-weight:700; cursor:pointer; white-space:nowrap;')}>← {t('Quay lại')}</button>}
                      {/* an admin editing a published case can save from any step */}
                      {editingCase && <button onClick={saveCaseEdit} style={css('height:40px; padding:0 22px; border:none; border-radius:999px; background:linear-gradient(180deg,#22b573 0%,#00893F 100%); color:#fff; font-family:inherit; font-size:13px; font-weight:800; cursor:pointer; white-space:nowrap;')}>{t('Lưu thay đổi')}</button>}
                      {shareStep < SHARE_STEPS.length - 1
                        ? <button onClick={() => goStep(shareStep + 1)} style={css('height:40px; padding:0 24px; border:none; border-radius:999px; background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; font-family:inherit; font-size:13px; font-weight:700; cursor:pointer; white-space:nowrap; box-shadow:0 12px 26px rgba(44,95,255,.4);')}>{t('Tiếp')}: {t(SHARE_STEPS[shareStep + 1].label)} →</button>
                        : (
                          <button
                            onClick={() => {
                              if (!valid && !editingCase) {
                                const first = SHARE_STEPS.findIndex((st) => missingByStep[st.key].length)
                                setShareError(t('Còn thiếu') + ': ' + SHARE_STEPS.filter((st) => missingByStep[st.key].length).map((st) => t(st.label) + ' (' + missingByStep[st.key].join(', ') + ')').join(' · '))
                                if (first >= 0) setShareStep(first)
                                setShowMissing(true); setMissTick((n) => n + 1)
                                return
                              }
                              setShareStage('preview'); setShareError('')
                            }}
                            aria-disabled={!valid && !editingCase}
                            title={!valid && !editingCase ? t('Còn mục bắt buộc chưa điền, bấm để xem') : undefined}
                            // grey until every required item is in: a click then only shows what's missing
                            style={css(`height:40px; padding:0 26px; border:none; border-radius:999px; ${valid || editingCase ? 'background:linear-gradient(180deg,#4480ff 0%,#2c5fff 100%); color:#fff; box-shadow:0 12px 26px rgba(44,95,255,.4);' : 'background:#E3E8F2; color:#64748b;'} font-family:inherit; font-size:13px; font-weight:700; cursor:pointer; white-space:nowrap;`)}
                          >
                            {t('Xem trước & gửi duyệt')}
                          </button>
                        )}
                    </div>
                  </div>
                  <div style={css(`margin-top:10px; font-size:12px; font-weight:600; color:${shareHintColor};`)}>{shareError || (missingByStep[SHARE_STEPS[shareStep].key].length ? t('Bước này còn thiếu') + ': ' + missingByStep[SHARE_STEPS[shareStep].key].join(', ') : shareHint)}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <Layout active="usecase" railRight={!isDetail && libRail ? LIB_RAIL : 0}>
      {isDetail ? renderDetail() : renderLibrary()}
      {shareOpen && createPortal(renderShareModal(), document.body)}
    </Layout>
  )
}

/** Tự áp dụng, step by step, the way the published page shows it (a horizontal journey, one step at a
 *  time): each step has a name, what to do, an optional prompt / command and an optional red warning. */
// The sections that take pictures with a caption (Bài toán, Giải pháp…), up to 3 each, 10 MB each.
const FIGURE_FIELDS = ['problem', 'solution', 'prep', 'success', 'pitfalls', 'limits'] // not Trách nhiệm & lưu ý
const MAX_FIGURES = 3
const IMAGE_TYPE = /^image\/(png|jpeg|gif|webp)$/

/** Attached pictures / files as rows: a picture with its caption box, any other file as a chip. */
function AttachRows({ files, onChange, t }) {
  const set = (k, patch) => onChange(files.map((f, j) => (j === k ? { ...f, ...patch } : f)))
  const drop = (k) => onChange(files.filter((_, j) => j !== k))
  const x = (f, k) => <button type="button" onClick={() => drop(k)} aria-label={t('Bỏ file') + ' ' + f.name} title={t('Bỏ')} style={css('flex:none; border:none; background:none; cursor:pointer; color:#94a3b8; font-size:18px; line-height:1; padding:0 6px;')}>×</button>
  return (
    <div style={css('display:flex; flex-direction:column; gap:8px; margin-top:10px;')}>
      {files.map((f, k) => (f.image ? (
        <div key={k} style={css('display:flex; align-items:center; gap:10px; padding:6px 6px 6px 6px; border:1px solid #E1E8F5; border-radius:12px; background:#F7F9FD;')}>
          <img src={f.url || f.data} alt="" style={toneObj({ flex: 'none', width: 72, height: 50, objectFit: 'cover', borderRadius: 8, border: '1px solid #E1E8F5', background: '#fff' })} />
          <input value={f.caption || ''} onChange={(e) => set(k, { caption: e.target.value })} maxLength={300} aria-label={t('Chú thích hình') + ' ' + f.name}
            placeholder={t('Chú thích hình (không bắt buộc), ví dụ: Bài AI viết: human score 6%, AI score 94%')}
            style={css(FIELD_INPUT + 'margin-top:0; flex:1; min-width:0; padding:7px 10px; font-size:12.5px;')} />
          {x(f, k)}
        </div>
      ) : (
        <span key={k} style={css('align-self:flex-start; display:inline-flex; align-items:center; gap:7px; max-width:100%; height:30px; padding:0 4px 0 8px; border:1px solid #DDE3EC; border-radius:999px; background:#F7F9FD; font-size:12px; font-weight:600; color:#3A4757;')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"></path><path d="M14 2v4a2 2 0 0 0 2 2h4"></path></svg>
          <span style={css('max-width:220px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;')}>{f.name}</span>
          {x(f, k)}
        </span>
      )))}
    </div>
  )
}

/** The 📎 next to B / I above a section's box: adds pictures (captioned under the box, and under the section on the page). */
function FigureButton({ files, onChange, t }) {
  const [err, setErr] = useState('')
  const add = async (list) => {
    const imgs = list.filter((f) => IMAGE_TYPE.test(f.type))
    const tooBig = imgs.filter((f) => f.size > 10 * 1024 * 1024)
    const ok = imgs.filter((f) => f.size <= 10 * 1024 * 1024).slice(0, Math.max(0, MAX_FIGURES - files.length))
    const added = await Promise.all(ok.map(async (f) => ({ name: f.name, size: f.size, image: true, data: await readFile(f), caption: '' })))
    onChange([...files, ...added])
    setErr(imgs.length < list.length ? t('Chỉ nhận hình (PNG, JPG, GIF, WebP)') : tooBig.length ? t('Hình lớn hơn 10 MB nên chưa thêm') + ': ' + tooBig.map((f) => f.name).join(', ') : imgs.length > ok.length ? t('Mỗi mục tối đa') + ' ' + MAX_FIGURES + ' ' + t('hình') : '')
  }
  const full = files.length >= MAX_FIGURES
  const label = full ? t('Mỗi mục tối đa') + ' ' + MAX_FIGURES + ' ' + t('hình') : t('Thêm hình minh họa')
  return (
    <>
      <label title={label} aria-label={label} className={full ? undefined : hoverClass('background:#F1F4FA !important; color:#2c5fff !important;')} style={css(`width:26px; height:24px; margin-left:2px; border-radius:7px; display:inline-flex; align-items:center; justify-content:center; color:#64748b; cursor:${full ? 'default' : 'pointer'}; opacity:${full ? 0.4 : 1};`)}>
        <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden disabled={full} onChange={(e) => { add([...(e.target.files || [])]); e.target.value = '' }} />
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>
      </label>
      {err && <span style={css('margin-left:6px; font-size:11.5px; font-weight:600; color:#D8232A;')}>{err}</span>}
    </>
  )
}

// The steps of "Tự áp dụng" as a numbered path: each step is a card on a line from 1 to the last, with its
// name and what to do; the prompt and the warning are added only when the step needs them.
// A step's pictures / files: up to 3, 10 MB each, read in as data URLs until the form is sent.
const MAX_STEP_FILES = 3
const readFile = (file) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file) })

function StepsEditor({ steps, onChange, t, showMissing, ready, allowFiles = true }) {
  const [example, setExample] = useState(false)
  const [fileErr, setFileErr] = useState({}) // step index → why a file wasn't added
  const setFiles = (i, files) => onChange(steps.map((x, j) => (j === i ? { ...x, files } : x)))
  const addFiles = async (i, list) => {
    const have = steps[i].files || []
    const room = MAX_STEP_FILES - have.length
    const tooBig = list.filter((f) => f.size > 10 * 1024 * 1024)
    const ok = list.filter((f) => f.size <= 10 * 1024 * 1024).slice(0, Math.max(0, room))
    const added = await Promise.all(ok.map(async (f) => ({ name: f.name, size: f.size, image: IMAGE_TYPE.test(f.type), data: await readFile(f), caption: '' })))
    setFiles(i, [...have, ...added])
    setFileErr((e) => ({ ...e, [i]: tooBig.length ? t('File lớn hơn 10 MB nên chưa thêm') + ': ' + tooBig.map((f) => f.name).join(', ') : list.length > ok.length ? t('Mỗi bước tối đa') + ' ' + MAX_STEP_FILES + ' ' + t('file') : '' }))
  }
  const set = (i, k) => (e) => onChange(steps.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))
  const flag = (i, k) => onChange(steps.map((x, j) => (j === i ? { ...x, [k]: true } : x)))
  const move = (i, d) => { const n = [...steps]; [n[i], n[i + d]] = [n[i + d], n[i]]; onChange(n) }
  // an empty step is skipped when sending; with nothing filled at all, step 1 is the one to fill
  const filled = (x) => !!(x.title.trim() || x.text.trim() || x.prompt.trim())
  const anyFilled = steps.some(filled)
  const checked = (x, i) => showMissing && (filled(x) || (!anyFilled && i === 0))
  const icon = 'width:28px; height:28px; display:flex; align-items:center; justify-content:center; border:none; border-radius:8px; background:transparent; color:#64748b; font-family:inherit; font-size:14px; font-weight:800; cursor:pointer;'
  const lbl = (text, req, done) => <div style={css('margin-top:12px; font-size:12px; font-weight:800; color:#2c5fff;')}>{t(text)} <ReqTag done={done} required={req} t={t} /></div>
  const addBtn = (text, onClick, red) => (
    <button type="button" onClick={onClick} className={hoverClass(`background:${red ? '#FFF1F1' : '#EEF3FF'} !important;`)} style={css(`height:28px; padding:0 11px; border:1px dashed ${red ? '#F2A6AA' : '#B9CCF8'}; border-radius:999px; background:#fff; color:${red ? '#D8232A' : '#2c5fff'}; font-family:inherit; font-size:12px; font-weight:700; cursor:pointer;`)}>+ {t(text)}</button>
  )
  return (
    <div style={css('margin-bottom:18px;')}>
      <div style={css('display:flex; align-items:center; gap:8px;')}>
        <span style={css('font-size:13px; font-weight:800; color:#2c5fff;')}>{t('Các bước thực hiện')}</span>
        <ReqTag done={ready} required t={t} />
        <span style={{ flex: 1 }}></span>
        <button type="button" onClick={() => setExample((v) => !v)} style={css('border:none; background:none; padding:0; cursor:pointer; font-family:inherit; font-size:12px; font-weight:700; color:#2c5fff;')}>{example ? t('Ẩn ví dụ') : t('Xem ví dụ')}</button>
      </div>
      {example && (
        <div style={css('margin-top:8px; padding:9px 12px; border-radius:10px; background:#F7F9FD; border:1px dashed #DCE3F0; font-size:12px; line-height:1.6; color:#475569; white-space:pre-wrap;')}>
          <b>{t('Tên bước')}:</b> Tạo 1 khoá cho nhiều tài nguyên{'\n'}<b>{t('Hướng dẫn thực hiện')}:</b> Vào mục "MCP keys", đặt tên khoá, tích chọn các tài nguyên cần dùng, bấm "Create key".{'\n'}<b>{t('Prompt / lệnh mẫu')}:</b> codex mcp add mcp-platform --url "…/mcp" --bearer-token-env-var MCP_PLATFORM_KEY{'\n'}<b>{t('Lưu ý (hiện màu đỏ)')}:</b> Khoá chỉ hiện một lần: chép ngay, không gửi cho người khác.
        </div>
      )}
      <div style={css('margin-top:14px;')}>
        {steps.map((x, i) => {
          const missTitle = checked(x, i) && !x.title.trim()
          const missText = checked(x, i) && !x.text.trim() && !x.prompt.trim()
          const last = i === steps.length - 1
          return (
            <div key={i} style={css('display:flex; gap:12px;')}>
              {/* the number, and the line down to the next step */}
              <div style={css('flex:none; width:32px; display:flex; flex-direction:column; align-items:center;')}>
                <span style={css(`width:32px; height:32px; border-radius:50%; background:${missTitle || missText ? '#E0353F' : 'linear-gradient(180deg,#4480ff,#2c5fff)'}; color:#fff; display:flex; align-items:center; justify-content:center; font-size:14px; font-weight:800; box-shadow:0 6px 14px rgba(44,95,255,.28);`)}>{i + 1}</span>
                <span style={css(`flex:1; width:2px; min-height:16px; margin:4px 0; background:${last ? 'transparent' : '#D5E0F7'};`)}></span>
              </div>
              <div style={css(`flex:1; min-width:0; margin-bottom:${last ? 4 : 14}px; padding:12px 14px 14px; border:1px solid ${missTitle || missText ? '#F2A6AA' : '#E1E8F5'}; border-radius:14px; background:#fff; box-shadow:0 4px 14px rgba(15,23,42,.05);`)}>
                <div style={css('display:flex; align-items:center; gap:6px;')}>
                  <span style={css('flex:none; font-size:11px; font-weight:800; letter-spacing:.04em; text-transform:uppercase; color:#2c5fff;')}>{t('Bước')} {i + 1}</span>
                  <span style={{ flex: 1 }}></span>
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} title={t('Lên trên')} aria-label={t('Lên trên')} className={hoverClass('background:#F1F4FA !important;')} style={css(icon + `opacity:${i === 0 ? 0.3 : 1};`)}>↑</button>
                  <button type="button" onClick={() => move(i, 1)} disabled={last} title={t('Xuống dưới')} aria-label={t('Xuống dưới')} className={hoverClass('background:#F1F4FA !important;')} style={css(icon + `opacity:${last ? 0.3 : 1};`)}>↓</button>
                  <button type="button" onClick={() => onChange(steps.length > 1 ? steps.filter((_, j) => j !== i) : [{ ...EMPTY_STEP }])} title={t('Xoá bước')} aria-label={t('Xoá bước')} className={hoverClass('background:#FFF1F1 !important; color:#D8232A !important;')} style={css(icon)}>✕</button>
                </div>
                <input value={x.title} onChange={set(i, 'title')} aria-label={t('Tên bước') + ' ' + (i + 1)} placeholder={t('Tên bước, ví dụ: Cài bộ skill vào Codex')} style={css(FIELD_INPUT + 'margin-top:6px; font-size:14.5px; font-weight:700;' + (missTitle ? MISS_FIELD : ''))} />
                {missTitle && <MissLine text={t('Chưa điền tên bước')} />}
                {lbl('Hướng dẫn thực hiện', true, !!(x.text.trim() || x.prompt.trim()))}
                <RichArea value={x.text} onChange={set(i, 'text')} rows={3} ariaLabel={t('Hướng dẫn thực hiện') + ' · ' + t('Bước') + ' ' + (i + 1)} placeholder={t('Người đọc làm gì ở bước này, bấm vào đâu, chọn gì…')} style={css(FIELD_AREA + (missText ? MISS_FIELD : ''))} />
                {missText && <MissLine text={t('Chưa điền bước này làm gì')} />}
                {(x.prompt || x.withPrompt) && (
                  <>
                    {lbl('Prompt / lệnh mẫu', false, !!x.prompt.trim())}
                    <textarea value={x.prompt} onChange={set(i, 'prompt')} rows={3} autoFocus={!x.prompt} placeholder={t('Prompt để copy dán vào công cụ AI, hoặc lệnh cần gõ')} style={css(FIELD_AREA + 'font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12.5px; background:#F6F8FC;')} />
                  </>
                )}
                {(x.note || x.withNote) && (
                  <>
                    <div style={css('margin-top:12px; font-size:12px; font-weight:800; color:#B4141B;')}>{t('Lưu ý ở bước này')} <span style={css('font-weight:700; color:#94a3b8;')}>{t('hiện màu đỏ trên bài')}</span></div>
                    <input value={x.note} onChange={set(i, 'note')} autoFocus={!x.note} placeholder={t('Điều dễ sai hoặc nguy hiểm khi cài / dùng AI ở bước này')} style={css(FIELD_INPUT + 'border-color:#F6C9CB; background:#FFF8F8; color:#B4141B;')} />
                  </>
                )}
                {/* pictures / files already added to this step (shown under it on the use case page), pictures with a caption */}
                {allowFiles && (x.files || []).length > 0 && <AttachRows files={x.files} onChange={(l) => setFiles(i, l)} t={t} />}
                {/* the three optional extras of a step, side by side */}
                {(!(x.prompt || x.withPrompt) || !(x.note || x.withNote) || (allowFiles && (x.files || []).length < MAX_STEP_FILES)) && (
                  <div style={css('display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:12px;')}>
                    {!(x.prompt || x.withPrompt) && addBtn('Thêm prompt / câu lệnh mẫu', () => flag(i, 'withPrompt'))}
                    {!(x.note || x.withNote) && addBtn('Thêm lưu ý', () => flag(i, 'withNote'), true)}
                    {allowFiles && (x.files || []).length < MAX_STEP_FILES && (
                      <label className={hoverClass('background:#EEF3FF !important;')} style={css('display:inline-flex; align-items:center; gap:6px; height:28px; padding:0 11px; border:1px dashed #B9CCF8; border-radius:999px; background:#fff; color:#2c5fff; font-size:12px; font-weight:700; cursor:pointer;')}>
                        <input type="file" multiple hidden onChange={(e) => { addFiles(i, [...(e.target.files || [])]); e.target.value = '' }} />
                        + {t('Thêm hình minh họa hoặc file đính kèm')}
                      </label>
                    )}
                  </div>
                )}
                {fileErr[i] && <div style={css('margin-top:6px; font-size:12px; font-weight:600; color:#D8232A;')}>{fileErr[i]}</div>}
              </div>
            </div>
          )
        })}
      </div>
      <button type="button" onClick={() => onChange([...steps, { title: '', text: '', prompt: '', note: '' }])} className={hoverClass('background:#EEF3FF !important;')} style={css('margin:4px 0 0 44px; height:36px; padding:0 16px; border:1px dashed #9FB6E8; border-radius:999px; background:#fff; color:#2c5fff; font-family:inherit; font-size:12.5px; font-weight:800; cursor:pointer;')}>+ {t('Thêm bước')}</button>
    </div>
  )
}

// Next to a field's name: a red * when it must be filled (as in Microsoft Forms); nothing when it's optional.
function ReqTag({ required, style }) {
  if (!required) return null
  return <span aria-label="bắt buộc" style={toneObj({ ...css('margin-left:-4px; font-size:14px; line-height:1; font-weight:800; color:#E0353F;'), ...style })}>*</span>
}

// "Phần khác": parts of the author's own after the template's (e.g. Chi phí, Kế hoạch tiếp theo), each a
// title + text that shows as a numbered part of the page.
function CustomSections({ list, onChange, t, adminEdit }) {
  const set = (i, k) => (e) => onChange(list.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))
  return (
    <div style={css('margin-bottom:16px;')}>
      <div style={css('font-size:12px; line-height:1.55; color:#94a3b8;')}>{t('Thêm thông tin khác mà bạn muốn chia sẻ để giúp người đọc hiểu rõ hơn về use case.')}</div>
      {adminEdit && <div style={css('margin-top:10px; font-size:12px; font-weight:600; color:#B45300;')}>{t('Thông tin bổ sung chỉ lưu được cho bài đăng qua form, chưa áp dụng khi Admin sửa use case có sẵn.')}</div>}
      {list.map((x, i) => (
        <div key={i} style={css('margin-top:14px; padding:12px 14px 14px; border:1px solid #E1E8F5; border-radius:14px; background:#fff;')}>
          <div style={css('display:flex; align-items:center; gap:8px;')}>
            <span style={css('font-size:11px; font-weight:800; letter-spacing:.04em; text-transform:uppercase; color:#2c5fff;')}>{t('Phần')} {i + 1}</span>
            <ReqTag done={!!(x.title.trim() && x.text.trim())} t={t} />
            <span style={{ flex: 1 }}></span>
            <button type="button" onClick={() => onChange(list.filter((_, j) => j !== i))} title={t('Xoá phần này')} aria-label={t('Xoá phần này')} className={hoverClass('background:#FFF1F1 !important; color:#D8232A !important;')} style={css('width:28px; height:28px; border:none; border-radius:8px; background:transparent; color:#64748b; font-size:14px; font-weight:800; cursor:pointer;')}>✕</button>
          </div>
          <input value={x.title} onChange={set(i, 'title')} maxLength={120} aria-label={t('Tên phần') + ' ' + (i + 1)} placeholder={t('Tên phần, ví dụ: Chi phí sử dụng')} style={css(FIELD_INPUT + 'margin-top:6px; font-size:14.5px; font-weight:700;')} />
          <RichArea value={x.text} onChange={set(i, 'text')} rows={4} ariaLabel={t('Nội dung phần') + ' ' + (i + 1)} placeholder={t('Nội dung phần này. Mỗi ý một dòng.')} style={css(FIELD_AREA)} />
        </div>
      ))}
      {list.length < 8 && (
        <button type="button" onClick={() => onChange([...list, { title: '', text: '' }])} className={hoverClass('background:#EEF3FF !important;')} style={css('margin-top:14px; height:36px; padding:0 16px; border:1px dashed #9FB6E8; border-radius:999px; background:#fff; color:#2c5fff; font-family:inherit; font-size:12.5px; font-weight:800; cursor:pointer;')}>+ {t('Thêm nội dung bổ sung')}</button>
      )}
    </div>
  )
}

function ChipGroup({ title, required, options, last, miss, done, t = (x) => x }) {
  return (
    <div>
      <div style={css('display:flex; align-items:center; gap:8px; margin-bottom:10px;')}>
        <label style={css('font-size:13px; font-weight:800; color:#2c5fff;')}>{title}</label>
        <ReqTag required={required} />
      </div>
      <div style={css(`display:flex; flex-wrap:wrap; gap:8px; margin-bottom:${miss ? 6 : 24}px;`)}>
        {options.map((o) => (
          <button key={o.label} onClick={o.onPick} style={css(`height:32px; padding:0 13px; border:1px solid ${o.border}; border-radius:999px; background:${o.bg}; color:${o.color}; font-family:inherit; font-size:12.5px; font-weight:700; cursor:pointer;`)}>{o.label}</button>
        ))}
      </div>
      {miss && <div style={css('margin:-2px 0 20px;')}><MissLine text={miss} /></div>}
    </div>
  )
}
