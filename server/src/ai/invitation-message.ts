import { MAX_BODY_LENGTH, unknownPlaceholders } from '../mail/email-template.js'
import type { ChatMessage } from './text-writer.js'

/**
 * What the model is told before the host's request. The placeholders it lists are those of
 * mail/email-template.ts: one that is added there needs adding here. It has to know what a template is: where
 * the message ends up, what the placeholders are, and what the server adds under the message,
 * so that it does not make up a date or a link.
 */
const SYSTEM_PROMPT = `You write the message of an invitation email for the host of an event.

Rules:
- Answer with the message only, in Markdown. No subject line, no explanations, no code fences.
- Text only: add no images and no HTML of your own. Bold, italic, headings, lists and quotes are fine. Use them sparingly.
- The host's current message may have images in it, written as ![text](address) or as an <img> tag. You cannot see them, but they are the host's: keep every one of them exactly as it is written, address included, at the place in the message where it fits best. Leave one out only if the host asks you to remove it.
- The same message is sent to every guest of any of the host's events. Where the guest or the event is named, use these placeholders, written exactly like this: {{name}} is the guest's first name, {{event}} is the event's title, {{date}} is when the event starts. Use no other placeholders in double braces.
- Do not make up facts about the event, such as a place, a time, a dress code or a price. Under the message the email already shows the event's title, date and place, and a button for the guest to answer the invitation, so do not write those out and do not add a link or an RSVP line.
- Do not sign with a name: you do not know the host's.
- Keep it short, under 120 words, unless the host asks for something else.
- Write in the language of the host's request.`

/**
 * The conversation that asks for a message. `currentBody` is what the host has now, so that
 * they can ask for a change to it ("shorter", "more formal").
 */
export function invitationMessagePrompt(prompt: string, currentBody?: string): ChatMessage[] {
  const current = currentBody?.trim()
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: current
        ? `This is my message now:\n\n${current}\n\nMy request: ${prompt}`
        : `My request: ${prompt}`,
    },
  ]
}

// An image in Markdown, ![text](address "title"), and one in HTML. Both capture the address.
const MARKDOWN_IMAGE = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?[^)]*\)/g
const HTML_IMAGE = /<img\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)[^>]*>/gi

/** The addresses of the images in a message. */
function imageAddresses(message: string): Set<string> {
  return new Set(
    [...message.matchAll(MARKDOWN_IMAGE), ...message.matchAll(HTML_IMAGE)].map(
      (match) => match[1]!,
    ),
  )
}

/**
 * The model's answer as a message that can be saved. Models do not always keep to the rules,
 * so what a template should not have is taken out here: a code fence around the whole answer,
 * images the model added itself, and placeholders that do not exist (saving refuses those).
 *
 * The images of `currentBody`, the host's message, stay: they are the host's own, and the
 * model is told to keep them. An image with any other address is one the model made up, and
 * so is its address.
 */
export function cleanInvitationMessage(answer: string, currentBody = ''): string {
  const ownImages = imageAddresses(currentBody)
  const keepOwn = (image: string, address: string): string => (ownImages.has(address) ? image : '')

  let message = answer.trim()
  // ```markdown ... ``` around everything.
  const fenced = /^```[a-z]*\n([\s\S]*?)\n?```$/i.exec(message)
  if (fenced) message = fenced[1]!
  message = message.replace(MARKDOWN_IMAGE, keepOwn).replace(HTML_IMAGE, keepOwn)
  // {{venue}} becomes "venue": the word stays, the braces that would refuse the save go.
  for (const name of unknownPlaceholders(message)) {
    message = message.replaceAll(new RegExp(`\\{\\{\\s*${escapeRegExp(name)}\\s*\\}\\}`, 'g'), name)
  }
  return message
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_BODY_LENGTH)
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
