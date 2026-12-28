import { describe, expect, it, vi } from 'vitest'
import { themeText } from './text'

// A stand-in of the shipped sets: Quill says that its lines are drawn by hand. No set of the build says it yet.
vi.mock('../src/art/shippedSets', async (original) => ({ ...(await original<typeof import('../src/art/shippedSets')>()), FREEHAND_SETS: new Set(['quill']) }))

const set = (id: string, name: string) => ({ id, name, description: '' })

describe('the list of shape themes that an agent is given', () => {
  it('says of a set that draws lines by hand, beside its name, that it does', () => {
    const text = themeText({ theme: 'classic', themes: [set('classic', 'Classic shapes'), set('quill', 'Quill'), set('slate', 'Slate')] })
    expect(text.split('\n')[1]).toMatch(/: classic \(Classic shapes\), quill \(Quill; lines and names drawn by hand too\), slate \(Slate\)\.$/)
  })

  it('says nothing more of a list in which no set does', () => {
    const text = themeText({ theme: 'classic', themes: [set('classic', 'Classic shapes'), set('slate', 'Slate')] })
    expect(text).not.toContain('by hand')
    expect(text.split('\n')[1]).toMatch(/: classic \(Classic shapes\), slate \(Slate\)\.$/)
  })
})
