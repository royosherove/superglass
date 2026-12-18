import { beforeEach, describe, expect, it } from 'vitest'
import { designDocument } from '../../api/document'
import { createDocument } from '../../model/defaults'
import { loadSample } from '../../samples'
import { useUI } from '../../store/uiStore'
import { deliverCommands, DOCUMENT_OPEN, DOCUMENT_SAVE } from './commands'
import { documentFileName, formatToSave } from './save'
import { useDeliver, wantedSections } from './store'
import { holdsLine, running, savedSays, saveHint } from './words'

const MADE = '2026-11-27T04:00:00.000Z'

describe('the two commands of the design document', () => {
  beforeEach(() => useUI.getState().openDialog(null))

  it('are the one press and the dialog, in the file\'s group', () => {
    expect(deliverCommands().map(({ id, title, group }) => [id, title, group])).toEqual([
      [DOCUMENT_SAVE, 'Save the design document', 'File'],
      [DOCUMENT_OPEN, 'Design document…', 'File'],
    ])
  })

  it('say in a hint what will happen', () => {
    for (const { meta } of deliverCommands()) expect(typeof meta?.hint === 'function' ? meta.hint() : meta?.hint).toMatch(/^[A-Z].{40,}/)
  })

  it('says in the row of the one press which format it will save', () => {
    expect([saveHint('html'), saveHint('md')]).toEqual([
      'One file a client opens in a browser, with the pictures inside',
      'Its text alone (Markdown), with no picture: the format last saved from "Design document…"',
    ])
  })

  it('opens the dialog', () => {
    deliverCommands().find((command) => command.id === DOCUMENT_OPEN)?.run()
    expect(useUI.getState().dialog).toBe('document')
  })
})

describe('the file a design document is saved as', () => {
  it('is named after the drawing, with what it is', () => {
    expect(documentFileName('AI software factory', 'html')).toBe('AI software factory - design document.html')
  })

  it('keeps out of its name what a file\'s name may not hold', () => {
    expect(documentFileName('A/B: plan?', 'md')).not.toMatch(/[/:?]/)
  })

  it('is HTML until another format was saved in this browser', () => {
    expect(formatToSave()).toBe('html')
  })
})

describe('the sections of this session', () => {
  it('are all wanted at first, and one that is unticked is left out, in the document\'s order', () => {
    expect(wantedSections(useDeliver.getState().off)).toHaveLength(10)
    useDeliver.getState().setWanted('scenarios', false)
    useDeliver.getState().setWanted('title', false)
    expect(wantedSections(useDeliver.getState().off)).toEqual(['short', 'glance', 'layers', 'inside', 'threats', 'check', 'decisions', 'made'])
    useDeliver.getState().setWanted('scenarios', true)
    useDeliver.getState().setWanted('title', true)
    expect(useDeliver.getState().off).toEqual([])
  })
})

describe('what the dialog and the message say', () => {
  const example = loadSample('ai-software-factory')
  if (!example) throw new Error('no example')
  const made = designDocument(example, { made: MADE })

  it('says in one line what the document holds and what it lacks', () => {
    expect(holdsLine(made)).toBe('42 shapes on 4 layers and 38 in 3 diagrams inside, 2 scenarios, no decision, nothing to fix. 60 shapes have nothing written on them.')
  })

  it('says nothing of a check where nothing runs, and of nothing that is not there', () => {
    expect(holdsLine(designDocument(createDocument('Nothing yet'), { made: MADE }))).toBe('0 shapes on 1 layer, no scenario, no decision.')
  })

  it('says what was saved', () => {
    expect(savedSays(made, 'html')).toBe('Saved the design document as one file (HTML): 8 sections, 2 scenarios run.')
    expect(savedSays(made, 'md')).toBe('Saved the design document as text (Markdown), with no picture: 8 sections, 2 scenarios run.')
  })

  it('says what a button is doing while the scenarios run', () => {
    expect([running(2), running(1), running(0)]).toEqual(['Running 2 scenarios…', 'Running 1 scenario…', 'Making the document…'])
  })
})
