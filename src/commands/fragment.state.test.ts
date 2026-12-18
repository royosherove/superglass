// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { duplicateOf } from '../docTabs/duplicate'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { isState, STATE_MAX_LENGTH } from '../model/shapeState'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { clearClipboard, copySelection, duplicateSelection, pasteText } from './clipboard'
import { doc, node, resetApp, select, ui } from './defs/testkit'
import { buildFragment, parseFragment, retargetFragment, serializeFragment } from './fragment'

/*
 * The state of a shape (src/model/shapeState.ts) in a copy: every copy of a shape keeps it, and a copied text
 * that somebody else wrote brings the state that a file with the same value would bring.
 */

function drawing(state?: unknown): ArchDocument {
  const made = createDocument('Test')
  made.layers = [createLayer('Base', 0, 'base')]
  made.groundLayerId = 'base'
  made.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0, label: 'Client' })
  if (state !== undefined) (made.nodes.a as { state?: unknown }).state = state
  return made
}

/** The copied text of the shape `a` with `state` written into it as it is, by whoever wrote the text. */
function copiedWith(state: unknown): string {
  const written = JSON.parse(serializeFragment(buildFragment(drawing(), ['a'], 'base')!))
  written.nodes[0].state = state
  return JSON.stringify(written)
}

/** What a paste of that text reads as the state, and what a file with the same value reads. */
const byPaste = (state: unknown) => parseFragment(copiedWith(state))!.nodes[0].state
function byFile(state: unknown): string | undefined {
  const written = JSON.parse(serializeDocument(drawing()))
  written.nodes.a.state = state
  return parseDocument(written).doc.nodes.a.state
}

const from = (...codes: number[]) => String.fromCodePoint(...codes)
const RIGHT_TO_LEFT = 0x202e
const NO_WIDTH = 0x200b
const ENGLAND = from(0x1f3f4, 0xe0067, 0xe0062, 0xe0065, 0xe006e, 0xe0067, 0xe007f)

/** Values that somebody else may write as a state, each with what it shows. */
const WRITTEN: Array<[string, unknown]> = [
  ['a ready word', 'planned'],
  ['a word in capitals', 'BUILT'],
  ['a number', 7],
  ['an object', { is: 'open' }],
  ['a list', ['open']],
  ['true', true],
  ['null', null],
  ['an empty text', ''],
  ['blanks alone', '   '],
  ['marks of no width alone', from(NO_WIDTH, NO_WIDTH)],
  ['a direction mark alone', from(RIGHT_TO_LEFT)],
  ['blanks around a word', '  open  '],
  ['a word with controls', `o${from(0)}p${from(0x1b)}e${from(0x7f)}n`],
  ['a word with a direction mark', `op${from(RIGHT_TO_LEFT)}en`],
  ['two lines', `built${from(0x0a)}tested`],
  ['a tab and a return', `built${from(0x09)}${from(0x0d)}tested`],
  ['tag letters', `open${from(0xe0041, 0xe0042)}`],
  ['a line separator', `built${from(0x2028)}tested`],
  ['markup', '<b onclick=x>'],
  ['as long as a state may be', 'x'.repeat(STATE_MAX_LENGTH)],
  ['one letter over', 'x'.repeat(STATE_MAX_LENGTH + 1)],
  ['a megabyte', 'x'.repeat(1_000_000)],
  ['a megabyte of blanks, then a word', `${' '.repeat(1_000_000)}built`],
  ['a blank where the cut falls', `${'x'.repeat(STATE_MAX_LENGTH - 1)} yz`],
  ['a pair of surrogates over the cut', `${'x'.repeat(STATE_MAX_LENGTH - 1)}${from(0x1f600)}`],
  ['a flag over the cut', `${'x'.repeat(STATE_MAX_LENGTH - 4)}${ENGLAND}`],
  ['the first half of a pair', `open${from(0xd83d)}`],
]

/** A text of up to 40 units drawn from what a cleaner looks at, the same for the same seed. */
function drawn(seed: number): string {
  const UNITS = [0x61, 0x62, 0x20, 0x20, 0x09, 0x0a, 0x0d, 0x00, 0x1b, 0x7f, 0x85, 0xad, 0x200b, 0x200d, 0x200e, 0x202e, 0x2028, 0x2060, 0xfeff, 0xd83d, 0xde00, 0xdb40, 0xdc41, 0xdc7f, 0xd83c, 0xdff4, 0x3c, 0x4e00]
  let state = seed
  const next = (below: number) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0
    return (state >>> 8) % below
  }
  return String.fromCharCode(...Array.from({ length: next(41) }, () => UNITS[next(UNITS.length)]))
}

describe('the state of a shape in a copied text', () => {
  it('is written with the shape and read again', () => {
    const copied = parseFragment(serializeFragment(buildFragment(drawing('planned'), ['a'], 'base')!))!
    expect(copied.nodes[0].state).toBe('planned')
  })

  it('goes with the copy into another drawing, in its look or without its artwork', () => {
    const copied = parseFragment(serializeFragment(buildFragment(drawing('built'), ['a'], 'base')!))!
    expect(retargetFragment(copied, drawing(), 'base').nodes[0].state).toBe('built')
    const lost = parseFragment(copiedWith('built').replace('"kind":"box"', '"kind":"art"'))!
    expect(retargetFragment(lost, drawing(), 'base').nodes[0].state).toBe('built')
  })

  it('leaves a shape with no state as it was: no state is written and none is read', () => {
    const text = serializeFragment(buildFragment(drawing(), ['a'], 'base')!)
    expect(text).not.toContain('"state"')
    expect(Object.hasOwn(parseFragment(text)!.nodes[0], 'state')).toBe(false)
  })

  it.each(WRITTEN)('reads %s as a file reads it', (_shows, written) => {
    const read = byPaste(written)
    expect(read).toBe(byFile(written))
    expect(read === undefined || isState(read)).toBe(true)
  })

  it('names no state where the written one is no text or says nothing', () => {
    for (const written of [{ is: 'open' }, ['open'], null, '', '   ', from(NO_WIDTH, NO_WIDTH), from(RIGHT_TO_LEFT)]) {
      expect(Object.hasOwn(parseFragment(copiedWith(written))!.nodes[0], 'state')).toBe(false)
    }
  })

  it('reads a number and a yes or no as their text, as a file does', () => {
    expect(byPaste(7)).toBe('7')
    expect(byPaste(true)).toBe('true')
  })

  it('cuts a megabyte to what a drawing keeps', () => {
    expect(byPaste('x'.repeat(1_000_000))).toBe('x'.repeat(STATE_MAX_LENGTH))
    expect(byPaste(`${' '.repeat(1_000_000)}built`)).toBe('built')
  })

  it('reads 3,000 drawn texts as a file reads them', () => {
    let kept = 0
    for (let seed = 1; seed <= 3000; seed++) {
      const written = drawn(seed)
      const read = byPaste(written)
      expect(read, `seed ${seed}`).toBe(byFile(written))
      if (read !== undefined) kept++
    }
    expect(kept).toBeGreaterThan(1000)
  })
})

describe('a copy that a person makes keeps the state', () => {
  const copies = (of: string) => Object.values(doc().nodes).filter((shape) => shape.id !== of && shape.label === node(of).label)
  /** The first shape of the drawing in hand, which wears `state`. */
  function wearing(state: string): string {
    resetApp()
    clearClipboard()
    const id = Object.keys(doc().nodes)[0]
    useDoc.getState().apply((draft) => {
      draft.nodes[id].state = state
    })
    select([id])
    return id
  }

  beforeEach(() => clearClipboard())

  it('copy and paste', () => {
    const id = wearing('tested')
    expect(pasteText(copySelection()!)).toBe(true)
    expect(copies(id).map((shape) => shape.state)).toEqual(['tested'])
  })

  it('duplicate', () => {
    const id = wearing('open')
    expect(duplicateSelection()).toBe(true)
    expect(copies(id).map((shape) => shape.state)).toEqual(['open'])
    expect(node(id).state).toBe('open')
  })

  it('copy, then paste into another drawing', () => {
    const id = wearing('closed')
    const label = node(id).label
    const text = copySelection()!
    resetApp(drawing())
    expect(pasteText(text)).toBe(true)
    expect(Object.values(doc().nodes).filter((shape) => shape.id !== 'a' && shape.label === label).map((shape) => shape.state)).toEqual(['closed'])
    expect(ui().selection.nodeIds).toHaveLength(1)
  })

  it('a copy of the whole drawing in a new tab', () => {
    const id = wearing('planned')
    expect(duplicateOf(doc(), []).nodes[id].state).toBe('planned')
  })
})
