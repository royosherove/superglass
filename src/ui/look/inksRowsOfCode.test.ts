// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint } from '../../commands/meta'
import { getCommand, runCommand } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { INKS_HINTS } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The row Colours: By kind on a Code block: it lays on each shape the word of the inks of its own kind, and its second line says the rule that the selected shapes get. Every word is of a made-up bakery. */

const BY_KIND = 'look.inks.shell'
const ONE = 'look.inks.none'

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const inks = (id: string): string | undefined => doc().nodes[id].style.inks
const ticks = (): [byKind: boolean, one: boolean] => [getCommand(BY_KIND)!.checked?.() === true, getCommand(ONE)!.checked?.() === true]

/** A new Code block, a Code block of a drawing saved before, a new Terminal, and a note in the monospace font. */
function bakery(): ArchDocument {
  const made = createDocument()
  const layerId = made.layers[0].id
  made.nodes.code = createNode({ id: 'code', layerId, concept: 'text-blocks-code-block', label: 'trays = 12 // warm' })
  made.nodes.old = createNode({ id: 'old', layerId, concept: 'text-blocks-code-block', label: 'loaves = 7', x: 500 })
  delete made.nodes.old.style.inks
  made.nodes.term = createNode({ id: 'term', layerId, concept: 'text-blocks-terminal', label: '$ bakery status\ntwo ovens warm', x: 1000 })
  made.nodes.mono = createNode({ id: 'mono', layerId, kind: 'note', label: 'two trays\nof rye', x: 1500, style: { font: 'mono' } })
  return made
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp(bakery())
})

describe('the row Colours: By kind on a Code block', () => {
  it('a new Code block: By kind is ticked; One takes the word off and By kind lays code again, each in one step', () => {
    select(['code'])
    expect([inks('code'), ticks()]).toEqual(['code', [true, false]])
    const before = steps()
    runCommand(ONE)
    expect(['inks' in doc().nodes.code.style, steps() - before, ticks()]).toEqual([false, 1, [false, true]])
    runCommand(BY_KIND)
    expect([inks('code'), steps() - before, ticks()]).toEqual(['code', 2, [true, false]])
    useDoc.getState().undo()
    expect('inks' in doc().nodes.code.style).toBe(false)
  })

  it('a Code block of a drawing saved before: One is ticked, and By kind lays code on it', () => {
    select(['old'])
    expect(ticks()).toEqual([false, true])
    runCommand(BY_KIND)
    expect(inks('old')).toBe('code')
  })

  it('a press that changes nothing makes no step', () => {
    select(['code', 'term'])
    const before = steps()
    runCommand(BY_KIND)
    expect(steps()).toBe(before)
  })

  it('a Code block, a Terminal and a note selected together get each the word of its kind in one step', () => {
    select(['code', 'old', 'term', 'mono'])
    runCommand(ONE)
    const before = steps()
    expect(ticks()).toEqual([false, true])
    runCommand(BY_KIND)
    expect(['code', 'old', 'term', 'mono'].map(inks)).toEqual(['code', 'code', 'shell', 'shell'])
    expect([steps() - before, ticks()]).toEqual([1, [true, false]])
    useDoc.getState().undo()
    expect(['code', 'old', 'term', 'mono'].map(inks)).toEqual([undefined, undefined, undefined, undefined])
  })

  it('is not ticked while a Code block wears the inks of a shell, and lays code over them', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes.code.style.inks = 'shell'
    })
    select(['code'])
    expect(ticks()).toEqual([false, false])
    runCommand(BY_KIND)
    expect(inks('code')).toBe('code')
  })
})

describe('the second line of the row Colours: By kind', () => {
  it.each<[what: string, ids: string[], line: string]>([
    ['nothing selected', [], INKS_HINTS.byKind],
    ['a Code block', ['code'], INKS_HINTS.byKindOfCode],
    ['two Code blocks, one of a drawing saved before', ['code', 'old'], INKS_HINTS.byKindOfCode],
    ['a Code block and a Terminal', ['code', 'term'], INKS_HINTS.byKind],
    ['a note in the monospace font', ['mono'], INKS_HINTS.byKind],
  ])('with %s selected says the rule that those shapes get', (_what, ids, line) => {
    select(ids)
    expect(commandHint(BY_KIND)).toBe(line)
  })

  it.each([INKS_HINTS.byKind, INKS_HINTS.byKindOfCode])('"%s" has room beside its title: 62 letters at the most, a capital first, no full stop', (line) => {
    expect(line.length).toBeLessThanOrEqual(62)
    expect(line[0]).toBe(line[0].toUpperCase())
    expect(line.endsWith('.')).toBe(false)
  })

  it('says the rule of code in everyday words', () => {
    expect(INKS_HINTS.byKindOfCode).toBe('Comments, quoted text and numbers in colours of their own')
  })
})
