import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Bold,
  ImagePlus,
  Italic,
  Link2,
  List,
  LoaderCircle,
  Mail,
  Plus,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import AiWriteDialog from './AiWriteDialog'
import { ApiError, EVENT_IMAGE_TYPES, eventImageProblem, uploadEventImage } from '@/lib/events'
import {
  MAX_BODY_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SUBJECT_LENGTH,
  createEmailTemplate,
  deleteEmailTemplate,
  fetchEmailTemplates,
  previewEmailTemplate,
  updateEmailTemplate,
  type EmailContent,
  type EmailPreview,
  type EmailTemplate,
  type EmailTemplateList,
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
 * Where a host writes the invitation emails their guests get. They can have several, each with
 * a name, and pick one when inviting guests (EmailTemplateSelect.tsx).
 *
 * The page is a board of cards, one per template, each showing its email as a guest gets it.
 * "New template" puts an empty card on the board. Opening a card shows its editor.
 */
export default function EmailTemplates() {
  const [list, setList] = useState<EmailTemplateList | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  // The empty cards: templates that were started but not saved yet. They only exist on this
  // page, under an id of their own, until they are saved.
  const [drafts, setDrafts] = useState<string[]>([])
  const draftCount = useRef(0)
  // The card whose editor is open: the id of a template or of a draft. Null for the board.
  const [openId, setOpenId] = useState<string | null>(null)
  // Whether the open template has changes that are not saved: asked about before leaving it.
  const unsaved = useRef(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchEmailTemplates()
      .then((loaded) => {
        if (cancelled) return
        setList(loaded)
        setLoadFailed(false)
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [loadAttempt])

  if (loadFailed) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-dashed border-red-200 bg-white p-10 text-center"
      >
        <h2 className="font-semibold text-slate-700">Could not load your email templates</h2>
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
  if (!list) {
    return (
      <section role="status" aria-label="Loading your email templates">
        <PageHeading />
        <div className={BOARD_CLASS}>
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="h-72 animate-pulse rounded-2xl bg-white shadow-sm" />
          ))}
        </div>
      </section>
    )
  }

  const { templates } = list
  const full = templates.length + drafts.length >= list.maxTemplates

  const byName = (all: EmailTemplate[]) =>
    [...all].sort((one, other) => one.name.localeCompare(other.name))

  const addDraft = () => {
    draftCount.current += 1
    setDrafts([...drafts, `draft-${draftCount.current}`])
    setNotice('')
  }

  const openCard = (id: string) => {
    unsaved.current = false
    setNotice('')
    setOpenId(id)
  }

  const backToBoard = () => {
    if (unsaved.current && !window.confirm('Leave this template without saving your changes?')) {
      return
    }
    unsaved.current = false
    setNotice('')
    setOpenId(null)
  }

  const noticeLine = notice && (
    <p role="status" className="mb-5 rounded-lg bg-green-50 p-3 text-sm text-green-700">
      {notice}
    </p>
  )

  // The editor of the open card
  if (openId !== null) {
    return (
      <section>
        <PageHeading>
          <button
            type="button"
            onClick={backToBoard}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-100 bg-white px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-indigo-50"
          >
            <ArrowLeft size={16} />
            All templates
          </button>
        </PageHeading>

        {noticeLine}

        <TemplateEditor
          // A fresh editor for each card: nothing typed in one shows up in another.
          key={openId}
          // Null for a draft, which is not among the templates: a new one.
          template={templates.find((template) => template.id === openId) ?? null}
          start={list.default}
          placeholders={list.placeholders}
          aiEnabled={list.aiEnabled}
          onUnsavedChange={(changed) => {
            unsaved.current = changed
          }}
          onSaved={(saved) => {
            unsaved.current = false
            setList({
              ...list,
              templates: byName([...templates.filter((item) => item.id !== saved.id), saved]),
            })
            // A draft that is saved is a template now: its empty card goes.
            setDrafts(drafts.filter((draft) => draft !== openId))
            setOpenId(saved.id)
            setNotice(`“${saved.name}” is saved. Pick it when you invite guests.`)
          }}
          onDeleted={(deleted) => {
            unsaved.current = false
            setList({ ...list, templates: templates.filter((item) => item.id !== deleted.id) })
            setOpenId(null)
            setNotice(`“${deleted.name}” is deleted.`)
          }}
        />
      </section>
    )
  }

  // The board of cards
  return (
    <section>
      <PageHeading>
        <button
          type="button"
          onClick={addDraft}
          disabled={full}
          title={full ? `You can have at most ${list.maxTemplates} templates` : undefined}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={16} />
          New template
        </button>
      </PageHeading>

      {noticeLine}

      {templates.length === 0 && drafts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-indigo-200 bg-white p-10 text-center">
          <Mail size={36} className="mx-auto mb-3 text-slate-300" />
          <h3 className="font-semibold text-slate-700">No templates yet</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Your guests get the standard invitation. Press “New template” to write your own: you can
            make several, say one for friends and one for work, and pick one each time you invite
            guests.
          </p>
        </div>
      ) : (
        <div className={BOARD_CLASS}>
          {templates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              onOpen={() => openCard(template.id)}
            />
          ))}
          {drafts.map((draft) => (
            <DraftCard
              key={draft}
              onOpen={() => openCard(draft)}
              onRemove={() => setDrafts(drafts.filter((other) => other !== draft))}
            />
          ))}
        </div>
      )}
    </section>
  )
}

const BOARD_CLASS = 'grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3'
const CARD_CLASS =
  'group relative flex flex-col overflow-hidden rounded-2xl bg-white transition duration-200 focus-within:ring-2 focus-within:ring-indigo-300 hover:-translate-y-1 hover:shadow-md'
// The button with the card's name covers the whole card, so that a click anywhere opens it.
const CARD_BUTTON_CLASS =
  'block max-w-full truncate text-left font-bold text-slate-800 outline-none after:absolute after:inset-0'

/** A saved template on the board: its email as a guest gets it, small, over its name. */
function TemplateCard({ template, onOpen }: { template: EmailTemplate; onOpen: () => void }) {
  // The email of this card, from the server; `failed` when it could not be had.
  const [preview, setPreview] = useState<EmailPreview | 'failed' | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    previewEmailTemplate({ subject: template.subject, body: template.body }, controller.signal)
      .then(setPreview)
      .catch(() => {
        if (!controller.signal.aborted) setPreview('failed')
      })
    return () => controller.abort()
  }, [template.subject, template.body])

  return (
    <article className={`${CARD_CLASS} border border-indigo-100 shadow-sm`}>
      <div className="relative h-56 overflow-hidden bg-white" aria-busy={preview === null}>
        {preview === null ? (
          <div className="h-full animate-pulse bg-slate-50" />
        ) : preview === 'failed' ? (
          // Without the email itself: what the host wrote.
          <p className="p-4 text-xs leading-relaxed whitespace-pre-wrap text-slate-500">
            {template.body}
          </p>
        ) : (
          // The whole email at half its size. It is only to look at: clicks go to the card.
          <iframe
            title={`Preview of ${template.name}`}
            sandbox=""
            tabIndex={-1}
            srcDoc={preview.html}
            className="pointer-events-none absolute top-0 left-0 h-[200%] w-[200%] origin-top-left scale-50 border-0"
          />
        )}
        {/* Fades the email out where the card cuts it off. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-white" />
      </div>

      <div className="border-t border-slate-100 p-4">
        <h3>
          <button type="button" onClick={onOpen} className={CARD_BUTTON_CLASS}>
            {template.name}
          </button>
        </h3>
        <p className="mt-0.5 truncate text-xs text-slate-500">
          {preview && preview !== 'failed' ? preview.subject : template.subject}
        </p>
      </div>
    </article>
  )
}

/** A template that was started but not saved: an empty card, to open and fill in. */
function DraftCard({ onOpen, onRemove }: { onOpen: () => void; onRemove: () => void }) {
  return (
    <article className={`${CARD_CLASS} border-2 border-dashed border-indigo-200`}>
      <div className="flex h-56 flex-col items-center justify-center gap-2 text-slate-400">
        <Mail size={32} className="text-indigo-200" />
        <p className="text-sm">Empty template</p>
      </div>

      <div className="border-t border-dashed border-indigo-100 p-4">
        <h3>
          <button type="button" onClick={onOpen} className={CARD_BUTTON_CLASS}>
            Untitled template
          </button>
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">Not saved yet. Open it to write it.</p>
      </div>

      {/* Above the button that covers the card. */}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove the empty template"
        title="Remove"
        className="absolute top-2 right-2 z-10 rounded-full p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
      >
        <X size={16} />
      </button>
    </article>
  )
}

interface TemplateEditorProps {
  /** The template to change, or null to write a new one. */
  template: EmailTemplate | null
  /** The subject and message a new template starts with. */
  start: EmailContent
  placeholders: string[]
  /** Whether the server can write a message with AI: the button for it is only there then. */
  aiEnabled: boolean
  /** Told whenever there are, or no longer are, changes that are not saved. */
  onUnsavedChange: (unsaved: boolean) => void
  onSaved: (template: EmailTemplate) => void
  onDeleted: (template: EmailTemplate) => void
}

/**
 * One template: its name, a subject and a Markdown message with placeholders such as {{name}}.
 * The preview next to it comes from the server, so it is the email as it will be sent.
 */
function TemplateEditor({
  template: saved,
  start,
  placeholders,
  aiEnabled,
  onUnsavedChange,
  onSaved,
  onDeleted,
}: TemplateEditorProps) {
  const [aiOpen, setAiOpen] = useState(false)
  const baseline = saved ?? { name: '', ...start }
  const [name, setName] = useState(baseline.name)
  const [subject, setSubject] = useState(baseline.subject)
  const [body, setBody] = useState(baseline.body)
  const [busy, setBusy] = useState<'saving' | 'deleting' | null>(null)
  const [uploading, setUploading] = useState(false)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  // The preview of what is typed, a moment after the typing stops. The answer to an older
  // request never replaces that of a newer one.
  const [preview, setPreview] = useState<{ key: string; email?: EmailPreview; error?: string }>()
  const previewKey = JSON.stringify([subject, body])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      previewEmailTemplate({ subject, body }, controller.signal)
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
  }, [subject, body, previewKey])

  const changed = name !== baseline.name || subject !== baseline.subject || body !== baseline.body
  useEffect(() => {
    onUnsavedChange(changed)
    // Only when it flips: the parent's callback is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changed])

  // A new template can be saved as it starts, once it has a name.
  const canSave =
    (changed || !saved) &&
    name.trim() !== '' &&
    subject.trim() !== '' &&
    body.trim() !== '' &&
    !busy

  const handleSave = async () => {
    setBusy('saving')
    setNotice(null)
    try {
      const input = { name, subject, body }
      const next = saved
        ? await updateEmailTemplate(saved.id, input)
        : await createEmailTemplate(input)
      // As the server keeps them: trimmed.
      setName(next.name)
      setSubject(next.subject)
      setBody(next.body)
      onSaved(next)
    } catch (err) {
      setNotice({ kind: 'error', text: messageOf(err, 'Could not save the template. Try again.') })
    } finally {
      setBusy(null)
    }
  }

  const handleDelete = async () => {
    if (!saved) return
    if (
      !window.confirm(
        `Delete “${saved.name}”? Guests you invited with it get the standard email if you email them again.`,
      )
    ) {
      return
    }
    setBusy('deleting')
    setNotice(null)
    try {
      await deleteEmailTemplate(saved.id)
      onDeleted(saved)
    } catch (err) {
      setNotice({
        kind: 'error',
        text: messageOf(err, 'Could not delete the template. Try again.'),
      })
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
    <>
      <AiWriteDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        currentBody={body}
        onUse={(written) => {
          setBody(written)
          setNotice(null)
        }}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* The template */}
        <div className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm sm:p-6">
          <label htmlFor="template-name" className="mb-1.5 block text-sm font-semibold">
            Template name
          </label>
          <input
            id="template-name"
            type="text"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            placeholder="e.g. Friends, Work, Family"
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
          />
          <p className="mt-1 mb-4 text-xs text-slate-500">
            Only you see this: it is how you pick the template when inviting guests.
          </p>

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
              {aiEnabled && (
                <button
                  type="button"
                  onClick={() => setAiOpen(true)}
                  title="Have AI write the message"
                  className="mr-1 inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-indigo-600 to-violet-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm transition hover:from-indigo-700 hover:to-violet-700"
                >
                  <Sparkles size={13} />
                  Write with AI
                </button>
              )}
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
              {placeholders.map((placeholder) => (
                <button
                  key={placeholder}
                  type="button"
                  onClick={() => insertPlaceholder(placeholder)}
                  aria-label={`Insert {{${placeholder}}}`}
                  title={`Insert {{${placeholder}}}: ${placeholderHelp[placeholder] ?? ''}`}
                  className="ml-1 inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  <UserRound size={13} />
                  {`{{${placeholder}}}`}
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
              {placeholders.map((placeholder) => (
                <li key={placeholder}>
                  <code className="font-semibold text-indigo-700">{`{{${placeholder}}}`}</code>{' '}
                  {placeholderHelp[placeholder] ?? ''}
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
                  setName(baseline.name)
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
                onClick={handleDelete}
                disabled={busy !== null}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
              >
                <Trash2 size={15} />
                {busy === 'deleting' ? 'Deleting…' : 'Delete template'}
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
    </>
  )
}

function PageHeading({ children }: { children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">Email Templates</h2>
        <p className="mt-1 text-sm text-slate-500">
          Write the emails your guests get when you invite them, and pick one for each invitation.
        </p>
      </div>
      {children}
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
