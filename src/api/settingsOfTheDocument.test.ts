import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import type { Op } from './ops'
import { describeDocument } from './outline'

/** The stage shows a pale colour in these rows, and no document of theirs says it. */
vi.mock('../model/backgroundOf', async (original) => ({ ...(await original<typeof import('../model/backgroundOf')>()), backgroundOf: () => '#f5d76e' }))

const SLATE = '#22303c'
const dock = applyOps(createDocument('Dock'), [
  { op: 'setSettings', background: SLATE },
  { op: 'addShape', id: 'gate', kind: 'box', label: 'Gate' },
]).doc

const answered = (doc: ArchDocument, op: Op): string | undefined => applyOps(doc, [op]).results[0].say

describe('what is said of the settings of a document, whatever the stage shows', () => {
  it('the outline lists the background of the document', () => {
    expect(describeDocument(dock)).toContain(`background ${SLATE}`)
  })

  it('the lines of what changed say a new background once, and nothing where it stands', () => {
    const repainted = applyOps(dock, [{ op: 'setSettings', background: '#0f5132' }]).doc
    expect(describeChanges(dock, repainted)).toEqual(['background is now #0f5132'])
    expect(describeChanges(dock, dock)).toEqual([])
  })

  it('a look that is laid says that the canvas of the document turned', () => {
    const { doc, results } = applyOps(dock, [{ op: 'setSettings', palette: 'dark' }])
    expect(doc.settings.paletteOver).toBe(SLATE)
    expect(results[0].say).toContain('the canvas')
    expect(answered(doc, { op: 'setSettings', palette: 'none' })).toContain('the canvas')
  })

  it('a gradient that is laid is answered with the middle that the document says now', () => {
    const { doc, results } = applyOps(dock, [{ op: 'setSettings', backgroundFrom: '#204060', backgroundTo: '#406080' }])
    expect(results[0].say).toContain(`the middle of the two colours, ${doc.settings.background},`)
  })

  it('a colour of the grid is held against the background of the document', () => {
    expect(answered(dock, { op: 'setSettings', gridColor: '#23313d' })).toContain('too close to the canvas colour to show')
    expect(answered(dock, { op: 'setSettings', gridColor: '#f5d76e' })).toBeUndefined()
  })
})
