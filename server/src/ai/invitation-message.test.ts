import { describe, expect, it } from 'vitest'
import { cleanInvitationMessage, invitationMessagePrompt } from './invitation-message.js'

describe('invitationMessagePrompt', () => {
  it('tells the model the rules, then passes on the host’s request', () => {
    const [system, user] = invitationMessagePrompt('Warm and short')
    expect(system!.role).toBe('system')
    expect(system!.content).toContain('{{name}}')
    expect(system!.content).toContain('{{event}}')
    expect(system!.content).toContain('{{date}}')
    expect(system!.content).toContain('add no images')
    // The host's own images are theirs to keep.
    expect(system!.content).toContain('keep every one of them')
    expect(user).toEqual({ role: 'user', content: 'My request: Warm and short' })
  })

  it('shows the model the message the host has, to change it', () => {
    const [, user] = invitationMessagePrompt('Shorter', '  Hi {{name}}, do come!  ')
    expect(user!.content).toBe(
      'This is my message now:\n\nHi {{name}}, do come!\n\nMy request: Shorter',
    )
  })

  it('leaves out a message that is empty', () => {
    const [, user] = invitationMessagePrompt('Shorter', '  ')
    expect(user!.content).toBe('My request: Shorter')
  })
})

describe('cleanInvitationMessage', () => {
  it('keeps a message that follows the rules as it is', () => {
    const message = 'Hi {{name}},\n\nJoin us at **{{event}}** on {{ date }}!'
    expect(cleanInvitationMessage(`\n${message}\n`)).toBe(message)
  })

  it('takes off a code fence around the whole answer', () => {
    expect(cleanInvitationMessage('```markdown\nHi {{name}},\n\nSee you!\n```')).toBe(
      'Hi {{name}},\n\nSee you!',
    )
  })

  it('takes out images the model added itself, whose addresses it made up', () => {
    expect(
      cleanInvitationMessage(
        'Hi!\n\n![Party](https://example.com/party.png)\n\n<img src="https://example.com/a.png" alt="x">\n\nSee you.',
      ),
    ).toBe('Hi!\n\nSee you.')
  })

  it('keeps the images of the host’s own message, in Markdown and in HTML', () => {
    const current =
      'Hi!\n\n![Our venue](https://cdn.example.com/venue.png "The hall")\n\n<img src="https://cdn.example.com/map.png" width="200">'
    const answer =
      'Dear {{name}},\n\n![The venue](https://cdn.example.com/venue.png)\n\nDo come!\n\n<img src="https://cdn.example.com/map.png" width="200">\n\n![Balloons](https://example.com/made-up.png)'
    expect(cleanInvitationMessage(answer, current)).toBe(
      'Dear {{name}},\n\n![The venue](https://cdn.example.com/venue.png)\n\nDo come!\n\n<img src="https://cdn.example.com/map.png" width="200">',
    )
  })

  it('takes the braces off placeholders that do not exist, which saving would refuse', () => {
    expect(cleanInvitationMessage('Hi {{name}}, see you at {{venue}}, {{ host_name }}')).toBe(
      'Hi {{name}}, see you at venue, host_name',
    )
  })

  it('is never longer than a template can be', () => {
    expect(cleanInvitationMessage('x'.repeat(6000))).toHaveLength(5000)
  })
})
