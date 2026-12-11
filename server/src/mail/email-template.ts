import { config } from '../config.js'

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

/** How many templates one host can have. */
export const MAX_TEMPLATES_PER_HOST = 20
export const MAX_NAME_LENGTH = 60
export const MAX_SUBJECT_LENGTH = 150
export const MAX_BODY_LENGTH = 5000
/** The longest request a host can make of the AI that writes a message (ai/). */
export const MAX_PROMPT_LENGTH = 1000

/**
 * The picture at the top of the default template: a table set under flowers. It is a file of
 * the client (client/public/images.jpg), which serves it at its own address, so the email
 * links to it there. Like any image in an email it has to be reachable by the guest's mail
 * program: on a developer's machine the address is on localhost, and only the preview shows it.
 */
export const DEFAULT_TEMPLATE_IMAGE_URL = `${config.clientOrigin}/images.jpg`

/**
 * Where a new template starts: a picture, a headline and one paragraph, to use as it is or to
 * rewrite. Guests who are invited without a template get the built-in email
 * (invitation-email.ts).
 */
/** The name of the template every host is given to start with (db/email-templates-repo.ts). */
export const FIRST_TEMPLATE_NAME = 'Default invitation'

export const DEFAULT_INVITATION_TEMPLATE = {
  subject: "{{name}}, you're invited to {{event}}",
  body: [
    `![A table set for you](${DEFAULT_TEMPLATE_IMAGE_URL})`,
    '',
    "# You're invited, {{name}}!",
    '',
    "There's a seat saved for you at **{{event}}** on {{date}}, and it wouldn't be the same without you. Expect good company, easy conversation and the kind of moments you'll be glad you didn't miss. The details are just below: tell me you're coming, and I'll take care of the rest.",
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
