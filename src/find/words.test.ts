import { describe, expect, it } from 'vitest'
import { conceptById } from '../model/defaults'
import { expectNameSaidSafely } from '../testing/namesSaid'
import { findElsewhere, findItems } from './find'
import { indexItems } from './items'
import { drawingOf, explain, indexOf, SAID, withInside } from './testkit'
import { ALL_LISTS_HERE, allOfThem, allOfThemHere, countSays, elsewhereSays, inFull, IN_OTHER_DRAWINGS, INSIDE_SHAPES, namedAloud, NO_NAME, onThisDrawing, rowSays, SHOW_ALL } from './words'
import type { RowSays } from './words'

/** What the row of a found item says, and the list's sentences about what is on the drawing. */

const says = (shapes: Parameters<typeof indexOf>[0], typed: string, reason?: string, connectors?: Parameters<typeof indexOf>[1]): RowSays[] =>
  findItems(indexOf(shapes, connectors), typed, { limit: 10, away: () => false }).rows.map((row) => rowSays(row, reason))

describe('what the row of an item says', () => {
  it('its name with the typed part, then what it is and its layer', () => {
    const shapes = [{ id: 'a', concept: 'queue', label: 'Inbox' }, { id: 'b', concept: 'queue', label: 'Other', layerId: 'two' }]
    expect(says(shapes, 'inb')).toEqual([{ name: 'Inbox', runs: [[0, 3]], about: 'Queue · Layer one' }])
  })

  it('what it is once: a shape that kept its concept’s name says only where it stands', () => {
    expect(says([{ id: 'a', concept: 'queue', label: 'Queue' }], 'que')[0].about).toBe('')
  })

  it('"also:" with the words that found it where the name does not show why, and then not what it is a second time', () => {
    expect(says([{ id: 'a', concept: 'durable-workflow', label: 'Month-end close' }], 'workflow')[0]).toMatchObject({ also: 'Durable workflow', about: '' })
    expect(says([{ id: 'a', concept: 'database', label: 'Ledger' }], 'db')[0]).toMatchObject({ also: 'db', about: 'Database' })
  })

  it('a shape with no name: called by what it is, and it says so', () => {
    expect(says([{ id: 'a', concept: 'queue', label: '' }], 'queue')).toEqual([{ name: 'Queue', runs: [], about: NO_NAME }])
  })

  it('two rows that would say the same words: each adds its place in the order a person reads', () => {
    const twins = says([{ id: 'a', concept: 'queue', label: 'Build' }, { id: 'b', concept: 'queue', label: 'Build' }, { id: 'c', concept: 'queue', label: 'Build' }], 'build')
    expect(twins.map((row) => row.about)).toEqual(['Queue · 1st of 3', 'Queue · 2nd of 3', 'Queue · 3rd of 3'])
  })

  it('two rows that would say the same words: each also says what leads into it, where something does', () => {
    const shapes = [{ id: 'plan', concept: 'reviewer', label: 'Plan' }, { id: 'a', concept: 'queue', label: 'Build' }, { id: 'b', concept: 'queue', label: 'Build' }]
    const twins = says(shapes, 'build', undefined, [['plan', 'b']])
    expect(twins.map((row) => row.about)).toEqual(['Queue · 1st of 2', 'Queue · 2nd of 2 · after “Plan”'])
    expectNameSaidSafely((label) => says([{ ...shapes[0], label }, ...shapes.slice(1)], 'build', undefined, [['plan', 'b']])[1].about, { whole: true })
  })

  it('why it is out of hand, last', () => {
    expect(says([{ id: 'a', concept: 'queue', label: 'Inbox' }], 'inbox', 'On a locked layer')[0].about).toBe('Queue · On a locked layer')
  })

  it('its name for a screen reader: the shape’s name and its kind; the kind alone where it has no name or kept its kind’s', () => {
    const shapes = [{ id: 'a', concept: 'queue', label: 'Inbox' }, { id: 'b', concept: 'queue', label: 'Queue' }, { id: 'c', concept: 'queue', label: '' }]
    const aloud = findItems(indexOf(shapes), 'queue', { limit: 10, away: () => false }).rows.map((row) => `${row.item.id}: ${namedAloud(row)}`)
    expect(aloud.sort()).toEqual(['a: Inbox, Queue', 'b: Queue', 'c: Queue'])
  })

  it('read out with why it cannot be gone to as usual, as a sentence after its name: a greyed row says why to the ear too', () => {
    const [found] = findItems(indexOf([{ id: 'a', concept: 'queue', label: 'Inbox' }]), 'inbox', { limit: 10, away: () => true }).rows
    expect(namedAloud(found, rowSays(found, 'On a hidden layer').why)).toBe('Inbox, Queue. On a hidden layer')
    expect(rowSays(found).why).toBeUndefined()
  })

  it('in full, for the line under the list', () => {
    expect(inFull({ name: 'Ledger', runs: [], also: 'db', about: 'Database · Data' })).toBe('Ledger · also: db · Database · Data')
  })
})

describe('the list’s sentences', () => {
  it('the heading says how many of those found are listed, where not all are', () => {
    expect(onThisDrawing(3, 3)).toBe('On this drawing')
    expect(onThisDrawing(5, 23)).toBe('On this drawing: 5 of 23')
    expect(allOfThem(23)).toBe('All 23: Go to…')
  })

  it('at rest the count says nothing; typed, it says how many match, and what is found on this drawing beside the commands', () => {
    expect(countSays(39, 0, true)).toBe('39 matches')
    expect(countSays(1, 0, true)).toBe('1 match')
    expect(countSays(1070, 0, false)).toBe('')
    expect(countSays(39, 3, true)).toBe('39 commands, 3 on this drawing')
  })
})

describe('what the row of an item found by its explanation says', () => {
  it('the run of words round the typed word after “explanation:”, then what it is', () => {
    const doc = explain(drawingOf([{ id: 'a', concept: 'database', label: 'Product' }]), 'a', 'Holds the quokka ledger of every order')
    const [row] = findItems(indexItems(doc, SAID), 'quokka', { limit: 10, away: () => false }).rows
    expect(rowSays(row)).toEqual({ name: 'Product', runs: [], explained: { said: 'Holds the quokka ledger of every…', runs: [[10, 16]] }, about: 'Database' })
    expect(inFull(rowSays(row))).toBe('Product · explanation: “Holds the quokka ledger of every…” · Database')
  })
})

describe('what is said of a shape found in another drawing of the document', () => {
  const [row] = findElsewhere(indexItems(withInside(drawingOf([{ id: 'a', concept: 'queue', label: 'Always-on agent' }]), 'a', 'Inside an agent', [{ id: 'x', concept: 'agent', label: 'Guardrail' }]), SAID), 'guard', 3).rows
  const agent = conceptById('agent')!.name

  it('its row: “in” and the name of its drawing first, then what it is', () => {
    expect(rowSays(row)).toEqual({ name: 'Guardrail', runs: [[0, 5]], about: `in Inside an agent · ${agent}` })
    expect(inFull(rowSays(row))).toBe(`Guardrail · in Inside an agent · ${agent}`)
  })

  it('its name for a screen reader: with the drawing it is in', () => {
    expect(namedAloud(row)).toBe(`Guardrail, ${agent}, in Inside an agent`)
  })

  it('the heading over such rows: “Inside shapes” from the top drawing, “In other drawings” from a diagram inside; how many are listed where not all are', () => {
    expect([INSIDE_SHAPES, IN_OTHER_DRAWINGS]).toEqual(['Inside shapes', 'In other drawings'])
    expect(elsewhereSays({ total: 3, fromInside: false }, 3)).toBe('Inside shapes')
    expect(elsewhereSays({ total: 7, fromInside: false }, 3)).toBe('Inside shapes: 3 of 7')
    expect(elsewhereSays({ total: 2, fromInside: true }, 2)).toBe('In other drawings')
  })

  it('the last row under them where more are found than are listed: how many there are, what the row does, and what Enter does to it', () => {
    expect([allOfThemHere(7), ALL_LISTS_HERE, SHOW_ALL]).toEqual(['All 7…', 'Lists every one of them here', 'Show all'])
  })

  it('the list’s count says both: what is on this drawing and what is in the others', () => {
    expect(countSays(2, 1, true, { total: 3, fromInside: false })).toBe('2 commands, 1 on this drawing, 3 inside shapes')
    expect(countSays(2, 0, true, { total: 1, fromInside: false })).toBe('2 commands, 1 inside a shape')
    expect(countSays(1, 2, true, { total: 4, fromInside: true })).toBe('1 command, 2 on this drawing, 4 in other drawings')
    expect(countSays(0, 0, true, { total: 1, fromInside: true })).toBe('0 commands, 1 in another drawing')
  })
})
