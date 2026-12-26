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

/** The two rows of the list of commands that set the prompt of a shape and take it off: what they write, their tick, what a greyed one says. Every word is of a made-up bakery. */

const SIGN = 'look.prompt.sign'
const NONE = 'look.prompt.none'

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!
const said = (id: string): [label: string, prompt: string | undefined] => [doc().nodes[id].label, doc().nodes[id].style.prompt]
const ticked = (id: string): boolean => command(id).checked?.() === true

/** A new Terminal, a mono note with no prompt, a note in the usual font, a box, and a box that a file gave a prompt. */
function bakery(): ArchDocument {
  const made = createDocument()
  const layerId = made.layers[0].id
  made.nodes.term = createNode({ id: 'term', layerId, concept: 'text-blocks-terminal', label: '$ bakery status' })
  made.nodes.mono = createNode({ id: 'mono', layerId, kind: 'note', label: 'two trays\nof rye', x: 500, style: { font: 'mono' } })
  made.nodes.plain = createNode({ id: 'plain', layerId, kind: 'note', label: 'Rye', x: 900 })
  made.nodes.box = createNode({ id: 'box', layerId, kind: 'box', label: 'Oven', x: 1300 })
  made.nodes.till = createNode({ id: 'till', layerId, kind: 'box', label: 'PAY NOW Till', x: 1700, style: { prompt: 'PAY NOW' } })
  return made
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp(bakery())
})

describe('the rows Prompt: $ and Prompt: None', () => {
  it('are titled by the sign of the Terminal and say what they do', () => {
    expect([command(SIGN).title, command(NONE).title]).toEqual(['Prompt: $', 'Prompt: None'])
    expect([commandHint(SIGN), commandHint(NONE)]).toEqual(['The first line always begins with $, whatever is typed over it', 'The first line is as it is typed; its sign goes'])
  })

  it('a mono note with no prompt: both offered, None ticked; the sign is laid before its first line in one step', () => {
    select(['mono'])
    expect([isEnabled(command(SIGN)), isEnabled(command(NONE)), ticked(SIGN), ticked(NONE)]).toEqual([true, true, false, true])
    const before = steps()
    runCommand(SIGN)
    expect(said('mono')).toEqual(['$ two trays\nof rye', '$'])
    expect([steps() - before, ticked(SIGN), ticked(NONE)]).toEqual([1, true, false])
    useDoc.getState().undo()
    expect(said('mono')).toEqual(['two trays\nof rye', undefined])
    expect('prompt' in doc().nodes.mono.style).toBe(false)
  })

  it('a Terminal: the sign is ticked; None takes the prompt and the sign off in one step', () => {
    select(['term'])
    expect([ticked(SIGN), ticked(NONE)]).toEqual([true, false])
    const before = steps()
    runCommand(NONE)
    expect(said('term')).toEqual(['bakery status', undefined])
    expect('prompt' in doc().nodes.term.style).toBe(false)
    expect([steps() - before, ticked(SIGN), ticked(NONE)]).toEqual([1, false, true])
    useDoc.getState().undo()
    expect(said('term')).toEqual(['$ bakery status', '$'])
  })

  it('a row that holds already makes no step', () => {
    select(['term'])
    const before = steps()
    runCommand(SIGN)
    expect(steps()).toBe(before)
  })

  it.each<[what: string, ids: string[], reason: string]>([
    ['nothing selected', [], 'Select a shape first'],
    ['a box', ['box'], 'Select a text or a note in the monospace font first'],
    ['a note in the usual font', ['plain'], 'Select a text or a note in the monospace font first'],
  ])('%s: both greyed with their reason', (_what, ids, reason) => {
    select(ids)
    expect([isEnabled(command(SIGN)), isEnabled(command(NONE))]).toEqual([false, false])
    expect([commandUnavailable(SIGN), commandUnavailable(NONE)]).toEqual([reason, reason])
  })

  it('a box that a file gave a prompt: None alone is offered and takes it off; the sign row stays greyed', () => {
    select(['till'])
    expect([isEnabled(command(SIGN)), isEnabled(command(NONE)), ticked(NONE)]).toEqual([false, true, false])
    runCommand(NONE)
    expect(said('till')).toEqual(['Till', undefined])
    expect(isEnabled(command(NONE))).toBe(false)
  })

  it('there and back by the rows: a name that begins with the sign and no blank keeps its sign through None', () => {
    const made = bakery()
    made.nodes.mono.label = '$5 fee'
    resetApp(made)
    select(['mono'])
    runCommand(SIGN)
    expect(said('mono')).toEqual(['$5 fee', '$'])
    runCommand(NONE)
    expect(said('mono')).toEqual(['$5 fee', undefined])
    runCommand(SIGN)
    useDoc.getState().updateNode('mono', { label: 'rye' })
    expect(said('mono')).toEqual(['$ rye', '$'])
    runCommand(NONE)
    expect(said('mono')).toEqual(['rye', undefined])
  })

  it('there and back by Change shape: a box that is made a Terminal and a box again has its words again', () => {
    useDoc.getState().becomeShape(['box'], { concept: 'text-blocks-terminal' })
    expect(said('box')).toEqual(['$ Oven', '$'])
    useDoc.getState().becomeShape(['box'], { kind: 'box' })
    expect(said('box')).toEqual(['Oven', undefined])
    expect('prompt' in doc().nodes.box.style).toBe(false)
  })

  it('Change shape into a Terminal lays the sign in the step of the change: one Undo takes both back', () => {
    const before = steps()
    useDoc.getState().becomeShape(['box'], { concept: 'text-blocks-terminal' })
    expect(said('box')).toEqual(['$ Oven', '$'])
    expect(steps() - before).toBe(1)
    useDoc.getState().undo()
    expect(said('box')).toEqual(['Oven', undefined])
  })

  it('among several selected shapes each row turns the ones it is for and leaves the rest', () => {
    select(['term', 'mono', 'box', 'till'])
    runCommand(NONE)
    expect([said('term'), said('mono'), said('box'), said('till')]).toEqual([['bakery status', undefined], ['two trays\nof rye', undefined], ['Oven', undefined], ['Till', undefined]])
    runCommand(SIGN)
    expect([said('term'), said('mono'), said('box'), said('till')]).toEqual([['$ bakery status', '$'], ['$ two trays\nof rye', '$'], ['Oven', undefined], ['Till', undefined]])
    expect(steps()).toBe(2)
  })
})
