/**
 * The placeholders a host can put in their invitation email, and the template they start from.
 * A placeholder is a name in double braces, such as {{name}}, and is replaced for each guest.
 */

/** What each placeholder becomes, for one guest of one event. */
export interface PlaceholderValues {
  /** The guest's first name, when the host or the guest gave one. */
  name: string | null
  /** The event's title. */
  event: string
  /** When the event starts, as the email shows it: "Tuesday, December 1, 2026 at 6:00 PM EST". */
  date: string
}

export const placeholderNames = [
  'name',
  'event',
  'date',
] as const satisfies readonly (keyof PlaceholderValues)[]

/** What {{name}} becomes for a guest whose name nobody gave: "Hi {{name}}," reads "Hi there,". */
export const NAME_FALLBACK = 'there'

export const MAX_SUBJECT_LENGTH = 150
export const MAX_BODY_LENGTH = 5000

/**
 * Where a host starts when they have not written their own template yet. Until they save one,
 * their guests get the built-in email (invitation-email.ts).
 */
export const DEFAULT_INVITATION_TEMPLATE = {
  subject: "{{name}}, you're invited to {{event}}",
  body: [
    'Hi {{name}},',
    '',
    "I'd love for you to join me at **{{event}}** on {{date}}. Let me know if you can make it!",
  ].join('\n'),
}

// Spaces inside the braces are allowed: {{ name }} works too.
const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g

/** The placeholders in a text that do not exist, such as {{date}}, each once. */
export function unknownPlaceholders(text: string): string[] {
  const unknown = [...text.matchAll(PLACEHOLDER)]
    .map((match) => match[1]!)
    .filter((name) => !(placeholderNames as readonly string[]).includes(name))
  return [...new Set(unknown)]
}

/**
 * The text with every placeholder replaced. `escape` is applied to each value, so that a
 * guest's name goes into HTML as text. Unknown placeholders are left as they are.
 */
export function fillPlaceholders(
  text: string,
  values: PlaceholderValues,
  escape: (value: string) => string = (value) => value,
): string {
  const filled: Record<(typeof placeholderNames)[number], string> = {
    name: values.name || NAME_FALLBACK,
    event: values.event,
    date: values.date,
  }
  return text.replace(PLACEHOLDER, (whole, name: string) =>
    name in filled ? escape(filled[name as keyof typeof filled]) : whole,
  )
}

// {{name}} in a link's address, as Markdown writes it in HTML: %7B%7Bname%7D%7D.
const ENCODED_PLACEHOLDER = /%7B%7B(?:%20)*([^%{}]*?)(?:%20)*%7D%7D/gi

/**
 * The HTML of a rendered message with every placeholder filled in: as text (escaped) in the
 * text, and URL-encoded in a link's address.
 */
export function fillPlaceholdersInHtml(
  html: string,
  values: PlaceholderValues,
  escapeHtml: (value: string) => string,
): string {
  const encoded = html.replace(ENCODED_PLACEHOLDER, (whole, name: string) => {
    const filled = fillPlaceholders(`{{${name}}}`, values)
    return filled === `{{${name}}}` ? whole : encodeURIComponent(filled)
  })
  return fillPlaceholders(encoded, values, escapeHtml)
}
