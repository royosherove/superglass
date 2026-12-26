// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The two rows of the list of commands that set the colours of a label and take them off: what they write, their tick, what a greyed one says. Every word is of a made-up bakery. */

const BY_KIND = 'look.inks.shell'
const ONE = 'look.inks.none'

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!
const inks = (id: string): string | undefined => doc().nodes[id].style.inks
const ticked = (id: string): boolean => command(id).checked?.() === true
const offered = (): [byKind: boolean, one: boolean] => [isEnabled(command(BY_KIND)), isEnabled(command(ONE))]
const ticks = (): [byKind: boolean, one: boolean] => [ticked(BY_KIND), ticked(ONE)]

/** A new Terminal, a mono note, a mono text, a note in the usual font, a box, a box that a file gave inks, and a mono note with a word of a later build. */
function bakery(): ArchDocument {
  const made = createDocument()
  const layerId = made.layers[0].id
  made.nodes.term = createNode({ id: 'term', layerId, concept: 'text-blocks-terminal', label: '$ bakery status\ntwo ovens warm' })
  made.nodes.mono = createNode({ id: 'mono', layerId, kind: 'note', label: 'two trays\nof rye', x: 500, style: { font: 'mono' } })
  made.nodes.words = createNode({ id: 'words', layerId, kind: 'text', label: 'bake rye\n12 loaves', x: 900, style: { font: 'mono' } })
  made.nodes.plain = createNode({ id: 'plain', layerId, kind: 'note', label: 'Rye', x: 1300 })
  made.nodes.box = createNode({ id: 'box', layerId, kind: 'box', label: 'Oven', x: 1700 })
  made.nodes.till = createNode({ id: 'till', layerId, kind: 'box', label: 'Till\nopen', x: 2100, style: { inks: 'shell' } })
  made.nodes.later = createNode({ id: 'later', layerId, kind: 'note', label: 'Scale', x: 2500, style: { font: 'mono', inks: 'by-weight' } })
  return made
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp(bakery())
})

describe('the rows Colours: By kind and Colours: One', () => {
  it('say what they do', () => {
    expect([command(BY_KIND).title, command(ONE).title]).toEqual(['Colours: By kind', 'Colours: One'])
    expect([commandHint(BY_KIND), commandHint(ONE)]).toEqual(['Commands in the text colour with a green sign, answers in grey', 'Every line in the colour of the text'])
  })

  it.each(['mono', 'words'])('a note or a text in the monospace font (%s): both offered, One ticked; By kind lays the word in one step and no label changes', (id) => {
    select([id])
    expect([offered(), ticks()]).toEqual([[true, true], [false, true]])
    const before = steps()
    const label = doc().nodes[id].label
    runCommand(BY_KIND)
    expect([inks(id), doc().nodes[id].label]).toEqual(['shell', label])
    expect([steps() - before, ticks()]).toEqual([1, [true, false]])
    useDoc.getState().undo()
    expect('inks' in doc().nodes[id].style).toBe(false)
  })

  it('a new Terminal: By kind is ticked; One takes the word off in one step and leaves the prompt', () => {
    select(['term'])
    expect(ticks()).toEqual([true, false])
    const before = steps()
    runCommand(ONE)
    expect('inks' in doc().nodes.term.style).toBe(false)
    expect([doc().nodes.term.style.prompt, doc().nodes.term.label]).toEqual(['$', '$ bakery status\ntwo ovens warm'])
    expect([steps() - before, ticks()]).toEqual([1, [false, true]])
    useDoc.getState().undo()
    expect(inks('term')).toBe('shell')
  })

  it('a row that holds already makes no step', () => {
    select(['term'])
    const before = steps()
    runCommand(BY_KIND)
    expect(steps()).toBe(before)
    select(['mono'])
    runCommand(ONE)
    expect(steps()).toBe(before)
  })

  it.each<[what: string, ids: string[], reason: string]>([
    ['nothing selected', [], 'Select a shape first'],
    ['a box', ['box'], 'Select a text or a note in the monospace font first'],
    ['a note in the usual font', ['plain'], 'Select a text or a note in the monospace font first'],
  ])('%s: both greyed with their reason', (_what, ids, reason) => {
    select(ids)
    expect(offered()).toEqual([false, false])
    expect([commandUnavailable(BY_KIND), commandUnavailable(ONE)]).toEqual([reason, reason])
  })

  it('a box that a file gave inks: One alone is offered and takes them off; By kind stays greyed', () => {
    select(['till'])
    expect([offered(), ticked(ONE)]).toEqual([[false, true], false])
    runCommand(ONE)
    expect('inks' in doc().nodes.till.style).toBe(false)
    expect(isEnabled(command(ONE))).toBe(false)
  })

  it('a word of a later build: neither row is ticked; By kind lays its own word over it, One takes it off', () => {
    select(['later'])
    expect([offered(), ticks()]).toEqual([[true, true], [false, false]])
    runCommand(BY_KIND)
    expect(inks('later')).toBe('shell')
    useDoc.getState().undo()
    expect(inks('later')).toBe('by-weight')
    runCommand(ONE)
    expect('inks' in doc().nodes.later.style).toBe(false)
  })

  it('among several selected shapes each row turns the ones it is for and leaves the rest', () => {
    select(['term', 'mono', 'plain', 'box', 'till'])
    runCommand(ONE)
    expect(['term', 'mono', 'plain', 'box', 'till'].map(inks)).toEqual([undefined, undefined, undefined, undefined, undefined])
    runCommand(BY_KIND)
    expect(['term', 'mono', 'plain', 'box', 'till'].map(inks)).toEqual(['shell', 'shell', undefined, undefined, undefined])
    expect(steps()).toBe(2)
  })
})
