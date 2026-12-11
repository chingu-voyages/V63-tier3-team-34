import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bold,
  ImagePlus,
  Italic,
  Link2,
  List,
  LoaderCircle,
  Mail,
  RotateCcw,
  UserRound,
} from 'lucide-react'
import { ApiError, EVENT_IMAGE_TYPES, eventImageProblem, uploadEventImage } from '@/lib/events'
import {
  MAX_BODY_LENGTH,
  MAX_SUBJECT_LENGTH,
  fetchInvitationTemplate,
  previewInvitationTemplate,
  resetInvitationTemplate,
  saveInvitationTemplate,
  type EmailPreview,
  type InvitationTemplateState,
} from '@/lib/emailTemplates'

// How long to wait after the last keystroke before asking for a new preview.
const PREVIEW_DELAY_MS = 400

/** What each placeholder becomes, as the page explains it. */
const placeholderHelp: Record<string, string> = {
  name: 'the guest’s first name, or “there” when you didn’t give one',
  event: 'the event’s title',
  date: 'when the event starts, e.g. “Tuesday, December 1, 2026 at 6:00 PM EST”',
}

/** The preview's HTML, with every link opening in a new tab. */
const withLinksInNewTab = (html: string): string => `<base target="_blank">${html}`

const messageOf = (err: unknown, fallback: string): string =>
  err instanceof ApiError ? err.messages.join(' ') : fallback

/**
 * Where a host writes the invitation email their guests get: a subject and a Markdown message,
 * with {{name}} for each guest's first name. The preview next to it comes from the server, so
 * it is the email as it will be sent.
 */
export default function EmailTemplates() {
  const [state, setState] = useState<InvitationTemplateState | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState<'saving' | 'resetting' | null>(null)
  const [uploading, setUploading] = useState(false)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let cancelled = false
    fetchInvitationTemplate()
      .then((loaded) => {
        if (cancelled) return
        const start = loaded.template ?? loaded.default
        setState(loaded)
        setSubject(start.subject)
        setBody(start.body)
        setLoadFailed(false)
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [loadAttempt])

  // The preview of what is typed, a moment after the typing stops. The answer to an older
  // request never replaces that of a newer one.
  const [preview, setPreview] = useState<{ key: string; email?: EmailPreview; error?: string }>()
  const previewKey = JSON.stringify([subject, body])
  useEffect(() => {
    if (!state) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      previewInvitationTemplate({ subject, body }, controller.signal)
        .then((email) => setPreview({ key: previewKey, email }))
        .catch((err: unknown) => {
          if (controller.signal.aborted) return
          setPreview({ key: previewKey, error: messageOf(err, 'Could not load the preview.') })
        })
    }, PREVIEW_DELAY_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [state, subject, body, previewKey])

  if (loadFailed) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-dashed border-red-200 bg-white p-10 text-center"
      >
        <h2 className="font-semibold text-slate-700">Could not load your email template</h2>
        <p className="mt-1 text-sm text-slate-500">
          Check that the server is running, then try again.
        </p>
        <button
          type="button"
          onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
        >
          Try again
        </button>
      </div>
    )
  }
  if (!state) {
    return (
      <section role="status" aria-label="Loading your email template">
        <PageHeading />
        <div className="h-96 animate-pulse rounded-2xl bg-white shadow-sm" />
      </section>
    )
  }

  const saved = state.template
  const baseline = saved ?? state.default
  const changed = subject !== baseline.subject || body !== baseline.body
  // Without a template of their own, saving the starting one is a change too: it takes the
  // place of the built-in email.
  const canSave = (changed || !saved) && subject.trim() !== '' && body.trim() !== '' && !busy

  const handleSave = async () => {
    setBusy('saving')
    setNotice(null)
    try {
      const next = await saveInvitationTemplate({ subject, body })
      setState(next)
      // As the server keeps them: trimmed.
      setSubject(next.template!.subject)
      setBody(next.template!.body)
      setNotice({ kind: 'success', text: 'Saved. Your next invitations will use this email.' })
    } catch (err) {
      setNotice({ kind: 'error', text: messageOf(err, 'Could not save the template. Try again.') })
    } finally {
      setBusy(null)
    }
  }

  const handleReset = async () => {
    if (!window.confirm('Delete your template? Your guests will get the standard email again.')) {
      return
    }
    setBusy('resetting')
    setNotice(null)
    try {
      await resetInvitationTemplate()
      setState({ ...state, template: null })
      setSubject(state.default.subject)
      setBody(state.default.body)
      setNotice({ kind: 'success', text: 'Your guests will get the standard email again.' })
    } catch (err) {
      setNotice({ kind: 'error', text: messageOf(err, 'Could not reset the template. Try again.') })
    } finally {
      setBusy(null)
    }
  }

  /** Puts Markdown around the selected text of the message, or `fallback` when none is. */
  const wrapSelection = (before: string, after: string, fallback: string) => {
    const textarea = bodyRef.current
    const start = textarea?.selectionStart ?? body.length
    const end = textarea?.selectionEnd ?? body.length
    const selected = body.slice(start, end) || fallback
    setBody(body.slice(0, start) + before + selected + after + body.slice(end))
    // Once React has put the new text in: the inserted words stay selected.
    requestAnimationFrame(() => {
      textarea?.focus()
      textarea?.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }

  const insertPlaceholder = (name: string) => wrapSelection('', '', `{{${name}}}`)

  /**
   * Uploads the picked image and puts it in the message where the cursor was, on a line of
   * its own. The upload gives it a public address, which is what an email needs.
   */
  const insertImage = async (file: File) => {
    const problem = eventImageProblem(file)
    if (problem) {
      setNotice({ kind: 'error', text: problem })
      return
    }
    const at = bodyRef.current?.selectionEnd ?? body.length
    setUploading(true)
    setNotice(null)
    try {
      const url = await uploadEventImage(file)
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '')
      setBody((current) => {
        const before = current.slice(0, at)
        const after = current.slice(at)
        const image = `![${alt}](${url})`
        return (
          before +
          (before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n') +
          image +
          (after.startsWith('\n') ? '' : '\n\n') +
          after
        )
      })
    } catch (err) {
      setNotice({ kind: 'error', text: messageOf(err, 'Could not upload the image. Try again.') })
    } finally {
      setUploading(false)
    }
  }

  const currentPreview = preview?.key === previewKey ? preview : undefined

  return (
    <section>
      <PageHeading />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* The template */}
        <div className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-indigo-100 p-2.5">
                <Mail className="text-indigo-700" size={20} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800">Invitation email</h3>
                <p className="text-xs text-slate-500">Sent to each guest you invite</p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                saved ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {saved ? 'Your template' : 'Standard email'}
            </span>
          </div>

          {!saved && (
            <p className="mb-5 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">
              Your guests get the standard invitation for now. Edit this one to your liking and save
              it to send yours instead.
            </p>
          )}

          <label htmlFor="template-subject" className="mb-1.5 block text-sm font-semibold">
            Subject
          </label>
          <input
            id="template-subject"
            type="text"
            value={subject}
            maxLength={MAX_SUBJECT_LENGTH}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          />
          <CharacterCount length={subject.length} max={MAX_SUBJECT_LENGTH} />

          <div className="mt-4 mb-1.5 flex flex-wrap items-end justify-between gap-2">
            <label htmlFor="template-body" className="block text-sm font-semibold">
              Message <span className="font-normal text-slate-500">(Markdown)</span>
            </label>
            <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Format">
              <ToolbarButton label="Bold" onClick={() => wrapSelection('**', '**', 'bold text')}>
                <Bold size={15} />
              </ToolbarButton>
              <ToolbarButton label="Italic" onClick={() => wrapSelection('*', '*', 'italic text')}>
                <Italic size={15} />
              </ToolbarButton>
              <ToolbarButton
                label="Link"
                onClick={() => wrapSelection('[', '](https://example.com)', 'link text')}
              >
                <Link2 size={15} />
              </ToolbarButton>
              <ToolbarButton label="List" onClick={() => wrapSelection('\n- ', '', 'item')}>
                <List size={15} />
              </ToolbarButton>
              <ToolbarButton
                label={uploading ? 'Uploading image…' : 'Insert image'}
                disabled={uploading}
                onClick={() => imageInputRef.current?.click()}
              >
                {uploading ? (
                  <LoaderCircle size={15} className="animate-spin" />
                ) : (
                  <ImagePlus size={15} />
                )}
              </ToolbarButton>
              <input
                ref={imageInputRef}
                type="file"
                accept={EVENT_IMAGE_TYPES.join(',')}
                className="hidden"
                data-testid="template-image-input"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  // So that the same file can be picked again.
                  e.target.value = ''
                  if (file) void insertImage(file)
                }}
              />
              {state.placeholders.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => insertPlaceholder(name)}
                  aria-label={`Insert {{${name}}}`}
                  title={`Insert {{${name}}}: ${placeholderHelp[name] ?? ''}`}
                  className="ml-1 inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  <UserRound size={13} />
                  {`{{${name}}}`}
                </button>
              ))}
            </div>
          </div>
          <textarea
            id="template-body"
            ref={bodyRef}
            value={body}
            maxLength={MAX_BODY_LENGTH}
            onChange={(e) => setBody(e.target.value)}
            rows={12}
            className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm leading-relaxed outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          />
          <CharacterCount length={body.length} max={MAX_BODY_LENGTH} />

          <div className="mt-4 space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
            <p>Placeholders, in the subject and the message:</p>
            <ul className="list-disc space-y-0.5 pl-5">
              {state.placeholders.map((name) => (
                <li key={name}>
                  <code className="font-semibold text-indigo-700">{`{{${name}}}`}</code>{' '}
                  {placeholderHelp[name] ?? ''}
                </li>
              ))}
            </ul>
            <p>
              Markdown, as on GitHub: <code>**bold**</code>, <code>*italic*</code>,{' '}
              <code>[link](https://…)</code>, <code>![image](https://…)</code>, <code>- list</code>,{' '}
              <code># heading</code>, tables, and HTML too.
            </p>
            <p>
              Images you insert are uploaded and linked by address. Some mail programs only show
              them once the guest allows images.
            </p>
            <p>
              Under your message, every invitation shows the event, when and where it is, and the
              guest&apos;s personal button to answer: no need to write those.
            </p>
          </div>

          {notice && (
            <p
              role={notice.kind === 'error' ? 'alert' : 'status'}
              className={`mt-4 rounded-lg p-3 text-sm ${
                notice.kind === 'error' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'
              }`}
            >
              {notice.text}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={!canSave}
              className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === 'saving' ? 'Saving…' : saved ? 'Save changes' : 'Save template'}
            </button>
            {changed && (
              <button
                type="button"
                onClick={() => {
                  setSubject(baseline.subject)
                  setBody(baseline.body)
                }}
                disabled={busy !== null}
                className="rounded-lg border border-indigo-100 bg-white px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-indigo-50 disabled:opacity-50"
              >
                Discard changes
              </button>
            )}
            {saved && (
              <button
                type="button"
                onClick={handleReset}
                disabled={busy !== null}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
              >
                <RotateCcw size={15} />
                {busy === 'resetting' ? 'Resetting…' : 'Use the standard email'}
              </button>
            )}
          </div>
        </div>

        {/* The preview */}
        <div className="flex flex-col rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-3">
            <h3 className="font-bold text-slate-800">Preview</h3>
            <p className="text-xs text-slate-500">
              As a guest named Alex would get it, for an example event.
            </p>
          </div>

          {currentPreview?.error ? (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {currentPreview.error}
            </p>
          ) : (
            <div
              aria-busy={!currentPreview}
              className={`flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 transition-opacity ${
                currentPreview ? '' : 'opacity-60'
              }`}
            >
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm">
                <span className="text-slate-500">Subject: </span>
                <span className="font-semibold text-slate-800" data-testid="preview-subject">
                  {(currentPreview ?? preview)?.email?.subject ?? '…'}
                </span>
              </div>
              {/* A whole email with its own styles, from the server. Sandboxed: no scripts, and
                  its links open in a new tab rather than inside the preview. */}
              <iframe
                title="Email preview"
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                srcDoc={withLinksInNewTab((currentPreview ?? preview)?.email?.html ?? '')}
                className="min-h-[480px] w-full flex-1 bg-white"
              />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function PageHeading() {
  return (
    <div className="mb-6">
      <h2 className="text-2xl font-extrabold tracking-tight">Email Templates</h2>
      <p className="mt-1 text-sm text-slate-500">
        Write the email your guests get when you invite them.
      </p>
    </div>
  )
}

function CharacterCount({ length, max }: { length: number; max: number }) {
  return (
    <p className={`mt-1 text-right text-xs ${length >= max ? 'text-red-600' : 'text-slate-400'}`}>
      {length}/{max}
    </p>
  )
}

function ToolbarButton({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-60"
    >
      {children}
    </button>
  )
}
