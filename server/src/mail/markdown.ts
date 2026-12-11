import { Marked } from 'marked'

/**
 * Markdown to HTML for emails: GitHub-flavoured Markdown, by `marked`. Images, tables, code
 * blocks, strikethrough, links typed as bare URLs, and HTML typed in the Markdown all work.
 * Single line breaks stay line breaks, as people expect in a letter.
 *
 * Mail programs ignore stylesheets, so every element gets its style on itself (`STYLES`).
 */
const marked = new Marked({ gfm: true, breaks: true, async: false })

const STYLES: Record<string, string> = {
  p: 'margin:0 0 16px',
  h1: 'margin:0 0 12px;font-size:24px;line-height:1.3',
  h2: 'margin:0 0 12px;font-size:20px;line-height:1.3',
  h3: 'margin:0 0 12px;font-size:17px;line-height:1.3',
  h4: 'margin:0 0 12px;font-size:16px',
  h5: 'margin:0 0 12px;font-size:15px',
  h6: 'margin:0 0 12px;font-size:14px;color:#475569',
  a: 'color:#4f46e5',
  img: 'max-width:100%;height:auto;border:0;border-radius:8px',
  ul: 'margin:0 0 16px;padding-left:24px',
  ol: 'margin:0 0 16px;padding-left:24px',
  li: 'margin:0 0 4px',
  blockquote: 'margin:0 0 16px;padding:0 0 0 12px;border-left:3px solid #c7d2fe;color:#475569',
  pre: 'margin:0 0 16px;padding:12px;background:#f1f5f9;border-radius:6px;overflow-x:auto;font-size:13px',
  code: 'font-family:Menlo,Consolas,monospace;background:#f1f5f9;padding:1px 4px',
  hr: 'border:none;border-top:1px solid #e2e8f0;margin:24px 0',
  table: 'border-collapse:collapse;margin:0 0 16px',
  th: 'border:1px solid #e2e8f0;padding:6px 10px;background:#f8fafc;text-align:left',
  td: 'border:1px solid #e2e8f0;padding:6px 10px',
}

const STYLED_TAG = new RegExp(`<(${Object.keys(STYLES).join('|')})(\\s[^>]*)?>`, 'gi')

/**
 * Gives each element its style. An element that already has one keeps it: that is HTML the
 * host typed with a style of their own.
 */
function inlineStyles(html: string): string {
  return html.replace(STYLED_TAG, (tag, name: string, attributes: string = '') => {
    if (/\sstyle\s*=/i.test(attributes)) return tag
    // <img ... /> and <hr /> keep their slash at the end.
    const [, rest, slash] = /^(.*?)(\s*\/)?$/s.exec(attributes)!
    return `<${name}${rest} style="${STYLES[name.toLowerCase()]}"${slash ?? ''}>`
  })
}

/** The Markdown as HTML, styled for an email. */
export function renderMarkdown(markdown: string): string {
  return inlineStyles(marked.parse(markdown) as string).trim()
}
