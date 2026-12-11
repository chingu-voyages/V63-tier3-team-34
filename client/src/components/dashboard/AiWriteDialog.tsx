import { useId, useState } from 'react'
import { LoaderCircle, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ApiError } from '@/lib/events'
import { MAX_PROMPT_LENGTH, draftEmailMessage } from '@/lib/emailTemplates'

interface AiWriteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The message the host has now. The AI sees it, so they can ask for a change to it. */
  currentBody: string
  /** Called with the message the host chose to use. The dialog closes itself. */
  onUse: (body: string) => void
}

// Requests to start from: a click puts one in the box, to send as it is or to change first.
const suggestions = [
  'A warm, casual invitation for close friends',
  'A formal invitation for a work event',
  'Short and playful, with a bit of humour',
]

/**
 * Asks the AI to write the message of a template. The host says what they want, looks at what
 * comes back, and either uses it, asks again, or leaves. Nothing changes until they use it.
 */
export default function AiWriteDialog({
  open,
  onOpenChange,
  currentBody,
  onUse,
}: AiWriteDialogProps) {
  const id = useId()
  const [prompt, setPrompt] = useState('')
  const [draft, setDraft] = useState('')
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState('')

  const close = () => {
    setPrompt('')
    setDraft('')
    setError('')
    onOpenChange(false)
  }

  const write = async () => {
    if (writing || prompt.trim() === '') return
    setWriting(true)
    setError('')
    try {
      // Asking again is about the message in this dialog, once there is one.
      const { body } = await draftEmailMessage({ prompt, currentBody: draft || currentBody })
      setDraft(body)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.messages.join(' ')
          : 'Could not reach the AI. Check your connection and try again.',
      )
    } finally {
      setWriting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (writing) return
        if (next) onOpenChange(true)
        else close()
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            // The dialog is drawn inside the page's own elements as far as React is concerned.
            e.stopPropagation()
            void write()
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles size={18} className="text-indigo-600" />
              Write with AI
            </DialogTitle>
            <DialogDescription>
              Say what the message should be like. The AI writes it in Markdown, with the
              placeholders for the guest and the event. It is shown your current message, so you can
              also ask for a change, like “make it shorter”. Images in your message are kept, unless
              you ask for them to go; the AI adds none of its own.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-1.5">
            <label htmlFor={`${id}-prompt`} className="text-sm font-medium">
              What should it say?
            </label>
            <textarea
              id={`${id}-prompt`}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={MAX_PROMPT_LENGTH}
              rows={3}
              autoFocus
              placeholder="e.g. A friendly invitation to a birthday dinner, a little cheeky"
              className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            />
            {!draft && (
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setPrompt(suggestion)}
                    className="rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-xs text-indigo-700 transition hover:bg-indigo-100"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>

          {draft && (
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">The AI’s message</p>
              <pre
                data-testid="ai-draft"
                className={`max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-700 transition-opacity ${
                  writing ? 'opacity-50' : ''
                }`}
              >
                {draft}
              </pre>
              <p className="text-xs text-slate-500">
                Not what you wanted? Change your request above and ask again.
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={writing} onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={draft ? 'outline' : 'default'}
              disabled={writing || prompt.trim() === ''}
            >
              {writing && <LoaderCircle className="animate-spin" />}
              {writing ? 'Writing…' : draft ? 'Ask again' : 'Write message'}
            </Button>
            {draft && (
              <Button
                type="button"
                disabled={writing}
                onClick={() => {
                  onUse(draft)
                  close()
                }}
              >
                Use this message
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
