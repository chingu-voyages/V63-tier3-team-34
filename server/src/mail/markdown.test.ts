import { describe, expect, it } from 'vitest'
import { fillPlaceholdersInHtml } from './email-template.js'
import { renderMarkdown } from './markdown.js'

// The styles on each element are not what most of these tests are about.
const bare = (html: string): string => html.replace(/ style="[^"]*"/g, '')

describe('renderMarkdown', () => {
  it('makes paragraphs of the text between blank lines, and keeps line breaks', () => {
    expect(bare(renderMarkdown('Hi Grace,\n\nSee you there.\nAda'))).toBe(
      '<p>Hi Grace,</p>\n<p>See you there.<br>Ada</p>',
    )
  })

  it('knows GitHub-flavoured Markdown: tables, strikethrough and bare links', () => {
    const html = bare(
      renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |\n\n~~old~~ https://example.com'),
    )
    expect(html).toContain('<table>')
    expect(html).toContain('<td>1</td>')
    expect(html).toContain('<del>old</del>')
    expect(html).toContain('<a href="https://example.com">https://example.com</a>')
  })

  it('shows images, no wider than the email', () => {
    const html = renderMarkdown('![Our venue](https://example.com/venue.png)')
    expect(html).toContain('<img src="https://example.com/venue.png" alt="Our venue" style="')
    expect(html).toContain('max-width:100%')
  })

  it('gives every element its style, as mail programs ignore stylesheets', () => {
    const html = renderMarkdown('# Party\n\n[Map](https://example.com)\n\n---')
    expect(html).toMatch(/^<h1 style="[^"]+">Party<\/h1>/)
    expect(html).toContain('<a href="https://example.com" style="color:#4f46e5">Map</a>')
    expect(html).toMatch(/<hr style="[^"]+">$/)
  })

  it('lets HTML through, and keeps the style the host gave it', () => {
    const html = renderMarkdown(
      '<p style="color:red">Red</p>\n\n<img src="https://example.com/a.png" />',
    )
    expect(html).toContain('<p style="color:red">Red</p>')
    expect(html).toMatch(/<img src="https:\/\/example.com\/a.png" style="[^"]+" \/>/)
  })
})

describe('fillPlaceholdersInHtml', () => {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

  it('puts the name in the text as text, and in link addresses URL-encoded', () => {
    const html = renderMarkdown('Hi **{{name}}**, [your page](https://example.com/?who={{name}})')
    const filled = fillPlaceholdersInHtml(html, { name: 'Ann & <Bo>' }, escape)
    expect(bare(filled)).toBe(
      '<p>Hi <strong>Ann &amp; &lt;Bo></strong>, <a href="https://example.com/?who=Ann%20%26%20%3CBo%3E">your page</a></p>',
    )
  })
})
