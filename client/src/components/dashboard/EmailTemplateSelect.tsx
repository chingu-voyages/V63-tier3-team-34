import { useEffect, useId, useState } from 'react'
import {
  fetchEmailTemplates,
  readLastTemplateId,
  rememberLastTemplateId,
  type EmailTemplate,
} from '@/lib/emailTemplates'

interface EmailTemplateSelectProps {
  /** The id of the picked template, or null for the standard email. */
  value: string | null
  onChange: (templateId: string | null) => void
  className?: string
}

/**
 * Lets a host pick which of their email templates the guests they invite are emailed with, or
 * the standard email. It shows nothing for a host who has no templates: there is nothing to
 * pick, and their guests get the standard email.
 *
 * It starts on the template the host picked last time, if they still have it.
 */
export default function EmailTemplateSelect({
  value,
  onChange,
  className = '',
}: EmailTemplateSelectProps) {
  const id = useId()
  const [templates, setTemplates] = useState<EmailTemplate[]>([])

  useEffect(() => {
    let cancelled = false
    fetchEmailTemplates()
      .then((list) => {
        if (cancelled) return
        setTemplates(list.templates)
        const last = readLastTemplateId()
        if (last && list.templates.some((template) => template.id === last)) onChange(last)
      })
      // Without the list the guests get the standard email, which needs no picking.
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // Once, when the picker appears: `onChange` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (templates.length === 0) return null

  // A template that was deleted since it was picked: the standard email.
  const picked = templates.some((template) => template.id === value) ? value : null

  return (
    <div className={`grid gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-medium">
        Invitation email
      </label>
      <select
        id={id}
        value={picked ?? ''}
        onChange={(e) => {
          const next = e.target.value || null
          rememberLastTemplateId(next)
          onChange(next)
        }}
        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
      >
        <option value="">Standard email</option>
        {templates.map((template) => (
          <option key={template.id} value={template.id}>
            {template.name}
          </option>
        ))}
      </select>
    </div>
  )
}
