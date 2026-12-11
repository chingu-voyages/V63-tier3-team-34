import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EmailTemplateSelect from './EmailTemplateSelect'

const template = (id: string, name: string) => ({ id, name, subject: 'Hi', body: 'Hi' })

function stubTemplates(templates: ReturnType<typeof template>[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        templates,
        default: { subject: '', body: '' },
        placeholders: [],
        maxTemplates: 20,
        aiEnabled: false,
      }),
    ),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('EmailTemplateSelect', () => {
  it('offers the standard email and the host’s templates', async () => {
    stubTemplates([template('a', 'Friends'), template('b', 'Work')])
    const onChange = vi.fn()
    render(<EmailTemplateSelect value={null} onChange={onChange} />)

    const picker = (await screen.findByLabelText('Invitation email')) as HTMLSelectElement
    expect([...picker.options].map((option) => option.text)).toEqual([
      'Standard email',
      'Friends',
      'Work',
    ])
    expect(picker.value).toBe('')

    fireEvent.change(picker, { target: { value: 'b' } })
    expect(onChange).toHaveBeenLastCalledWith('b')
    fireEvent.change(picker, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('starts on the template the host picked last time', async () => {
    stubTemplates([template('a', 'Friends'), template('b', 'Work')])
    const first = render(<EmailTemplateSelect value={null} onChange={() => {}} />)
    fireEvent.change(await screen.findByLabelText('Invitation email'), { target: { value: 'b' } })
    first.unmount()

    const onChange = vi.fn()
    render(<EmailTemplateSelect value={null} onChange={onChange} />)
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('b'))
  })

  it('does not start on a template that is gone', async () => {
    window.localStorage.setItem('invitation-email-template', 'deleted')
    stubTemplates([template('a', 'Friends')])
    const onChange = vi.fn()
    render(<EmailTemplateSelect value="deleted" onChange={onChange} />)

    const picker = (await screen.findByLabelText('Invitation email')) as HTMLSelectElement
    expect(picker.value).toBe('')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows nothing to a host without templates, or when they cannot be loaded', async () => {
    stubTemplates([])
    const { container, unmount } = render(<EmailTemplateSelect value={null} onChange={() => {}} />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container.innerHTML).toBe('')
    unmount()

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const failed = render(<EmailTemplateSelect value={null} onChange={() => {}} />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(failed.container.innerHTML).toBe('')
  })
})
