import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { css, hoverClass } from '../lib/style.js'
import { api } from '../lib/api.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { useDialog } from '../hooks/useDialog.js'
import { playSound } from '../lib/sound.js'

// "Tạo bài viết" (the first item of the sidebar, and the composer on top of the home feed): a choice of
// "Chia sẻ use case" (the 4-step share form, reviewed by the admins before it is published) or
// "Đặt câu hỏi" (a question, on the feed straight away with a "Câu hỏi" tag; answered on /questions/<id>).
// <CreatePostHost /> sits once in Layout; anything opens it with openCreatePost().

const FONT = '"Aeonik Pro","Geist","Be Vietnam Pro",sans-serif'
const OPEN = 'zp-create-post'
export const QUESTION_POSTED = 'zp-question-posted'
export const openCreatePost = (what = 'choose') => window.dispatchEvent(new CustomEvent(OPEN, { detail: what }))
// the topics a question is filed under (the same list the old Hỏi đáp page used)
export const QUESTION_TOPICS = ['Hỏi đáp về AI', 'Mẹo & prompt', 'Công cụ AI', 'Ý tưởng ứng dụng AI', 'Tin tức & xu hướng', 'Bảo mật & dữ liệu', 'Khác']

function Overlay({ onClose, children }) {
  return createPortal(
    <div className="zp-overlay-in" onClick={onClose} style={css('position:fixed; inset:0; z-index:4200; background:rgba(4,10,26,.66); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px); display:flex; align-items:center; justify-content:center; padding:24px 16px;')}>
      {children}
    </div>,
    document.body,
  )
}

const CloseX = ({ onClick }) => (
  <button onClick={onClick} aria-label="Đóng" style={css('position:absolute; top:12px; right:12px; width:34px; height:34px; border:none; border-radius:50%; background:#F1F4FA; color:#334155; cursor:pointer; font-size:16px;')}>✕</button>
)

function Chooser({ onClose, onPick }) {
  const dialog = useDialog(true, onClose, 'Tạo bài viết')
  const opt = (key, icon, title, text) => (
    <button onClick={() => onPick(key)} className={hoverClass('border-color:#9FB6F5 !important; background:#F5F8FF !important;')}
      style={css(`display:flex; align-items:flex-start; gap:14px; width:100%; padding:16px; border:1.5px solid #E3E8F2; border-radius:16px; background:#fff; cursor:pointer; text-align:left; transition:border-color .15s, background .15s;`)}>
      <span style={css('flex:none; width:42px; height:42px; border-radius:12px; background:#EEF3FF; color:#2c5fff; display:flex; align-items:center; justify-content:center;')}>{icon}</span>
      <span style={css('min-width:0;')}>
        <span style={css(`display:block; font:800 15px ${FONT}; color:#0F172A;`)}>{title}</span>
        <span style={css('display:block; margin-top:3px; font:400 13px/1.5 var(--zp-font-text); color:#64748b;')}>{text}</span>
      </span>
    </button>
  )
  return (
    <Overlay onClose={onClose}>
      <div ref={dialog.ref} {...dialog.dialogProps} className="zp-dialog-in" onClick={(e) => e.stopPropagation()} style={css('position:relative; width:440px; max-width:100%; background:#fff; border-radius:22px; box-shadow:0 30px 80px rgba(0,0,0,.45); padding:22px;')}>
        <CloseX onClick={onClose} />
        <div style={css(`font:800 19px ${FONT}; color:#0F172A;`)}>Tạo bài viết</div>
        <div style={css('margin-top:4px; font:400 13px var(--zp-font-text); color:#64748b;')}>Bạn muốn đăng gì?</div>
        <div style={css('margin-top:16px; display:flex; flex-direction:column; gap:10px;')}>
          {opt('usecase',
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v3M18.4 5.6l-2.1 2.1M21 12h-3M5.6 5.6l2.1 2.1M3 12h3"></path><circle cx="12" cy="14" r="4"></circle><path d="M10 21h4"></path></svg>,
            'Chia sẻ use case', 'Cách bạn dùng AI trong công việc. Admin duyệt xong thì bài lên AI Space.')}
          {opt('question',
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M9.2 9.3a3 3 0 0 1 5.6 1.2c0 2-2.8 2.5-2.8 4"></path><path d="M12 17.5h.01"></path></svg>,
            'Đặt câu hỏi', 'Hỏi mọi người về AI, công cụ, cách làm. Câu hỏi hiện ngay trên AI Space.')}
        </div>
      </div>
    </Overlay>
  )
}

function AskDialog({ onClose, onPosted }) {
  const dialog = useDialog(true, onClose, 'Đặt câu hỏi')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [topic, setTopic] = useState(QUESTION_TOPICS[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = title.trim() && body.trim()
  const post = () => {
    if (!ready || busy) { if (!ready) setError('Cần ghi câu hỏi và nội dung.'); return }
    setBusy(true); setError('')
    api.postQuestion({ title: title.trim(), body: body.trim(), category: ['Khác'], topics: [topic] })
      .then((d) => onPosted(d.question))
      .catch(() => setError('Chưa đăng được, thử lại nhé.'))
      .finally(() => setBusy(false))
  }
  const field = 'width:100%; box-sizing:border-box; border:1.5px solid #E3E8F2; border-radius:12px; padding:10px 12px; font:400 14px/1.5 var(--zp-font-text); color:#0F172A; outline:none; background:#fff;'
  return (
    <Overlay onClose={onClose}>
      <div ref={dialog.ref} {...dialog.dialogProps} className="zp-dialog-in" onClick={(e) => e.stopPropagation()} style={css('position:relative; width:560px; max-width:100%; max-height:calc(100vh - 48px); overflow-y:auto; background:#fff; border-radius:22px; box-shadow:0 30px 80px rgba(0,0,0,.45); padding:22px;')}>
        <CloseX onClick={onClose} />
        <div style={css(`font:800 19px ${FONT}; color:#0F172A;`)}>Đặt câu hỏi</div>
        <div style={css('margin-top:4px; font:400 13px var(--zp-font-text); color:#64748b;')}>Câu hỏi hiện ngay trên AI Space với tag "Câu hỏi". Gõ @ trong nội dung để nhắc tên đồng nghiệp.</div>
        <label style={css(`display:block; margin-top:16px; font:700 13px ${FONT}; color:#0F172A;`)}>Câu hỏi</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} autoFocus placeholder="Ví dụ: Dùng AI nào để tóm tắt file Excel dài?" style={css(field + 'margin-top:6px;')} />
        <label style={css(`display:block; margin-top:14px; font:700 13px ${FONT}; color:#0F172A;`)}>Nội dung</label>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={5000} placeholder="Bạn đang làm gì, đã thử gì, cần mọi người giúp điều gì…" style={css(field + 'margin-top:6px; resize:vertical;')} />
        <div style={css(`margin-top:14px; font:700 13px ${FONT}; color:#0F172A;`)}>Chủ đề</div>
        <div style={css('margin-top:8px; display:flex; flex-wrap:wrap; gap:7px;')}>
          {QUESTION_TOPICS.map((x) => (
            <button key={x} onClick={() => setTopic(x)} aria-pressed={topic === x}
              style={css(`height:32px; padding:0 13px; border-radius:999px; cursor:pointer; font:600 12.5px ${FONT}; ${topic === x ? 'background:#2c5fff; color:#fff; border:1.5px solid #2c5fff;' : 'background:#fff; color:#3A4757; border:1.5px solid #E3E8F2;'}`)}>{x}</button>
          ))}
        </div>
        {error && <div style={css('margin-top:12px; font:600 13px var(--zp-font-text); color:#D8232A;')}>{error}</div>}
        <div style={css('margin-top:18px; display:flex; justify-content:flex-end; gap:10px;')}>
          <button onClick={onClose} style={css(`height:42px; padding:0 18px; border:1.5px solid #DDE3EC; border-radius:999px; background:#fff; color:#3A4757; font:700 14px ${FONT}; cursor:pointer;`)}>Huỷ</button>
          <button onClick={post} disabled={busy} style={css(`height:42px; padding:0 22px; border:none; border-radius:999px; background:${ready ? 'linear-gradient(180deg,#4480ff,#2c5fff)' : '#E3E8F2'}; color:${ready ? '#fff' : '#94a3b8'}; font:700 14px ${FONT}; cursor:pointer; opacity:${busy ? 0.6 : 1};`)}>{busy ? 'Đang đăng…' : 'Đăng câu hỏi'}</button>
        </div>
      </div>
    </Overlay>
  )
}

/** Mounted once (Layout): the chooser and the question form, opened by openCreatePost(). */
export function CreatePostHost() {
  const navigate = useNavigate()
  const { requireLogin } = useAuth()
  const [open, setOpen] = useState(null) // null | 'choose' | 'question'
  useEffect(() => {
    const on = (e) => requireLogin(() => setOpen(e.detail || 'choose'))
    window.addEventListener(OPEN, on)
    return () => window.removeEventListener(OPEN, on)
  }, [requireLogin])
  const pick = (what) => {
    if (what === 'usecase') { setOpen(null); navigate('/?share=1') }
    else setOpen('question')
  }
  if (open === 'choose') return <Chooser onClose={() => setOpen(null)} onPick={pick} />
  if (open === 'question') return <AskDialog onClose={() => setOpen(null)} onPosted={(q) => {
    setOpen(null); playSound()
    window.dispatchEvent(new CustomEvent(QUESTION_POSTED, { detail: q }))
    if (window.location.pathname !== '/') navigate('/')
  }} />
  return null
}
