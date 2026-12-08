import { describe, expect, it } from 'vitest'
import { variableWritten } from '../../api/variables.mjs'
import { READ_AS_FIXED, RANKS } from '../ranks.ts'
import type { Axis, Cell } from './axes.ts'
import { AXES, AXIS_NAMES, FAULT_AXES, can, drawingOf } from './axes.ts'
import { cover, holds, wanted } from './cover.ts'
import { FAULTS, WALKED_ROWS } from './faults.ts'
import { KNOWN_ON_MAIN } from './known.ts'
import { PAIRS, ROWS, rowsShowing } from './rows.ts'
import { shownBy, shownIn } from './shown.ts'
import { sizeAsked } from './sizes.ts'

const things = [...RANKS, ...READ_AS_FIXED]

describe('the rows of the table of tries', () => {
  it('hold every four values of the six axes of the faults that can be together', () => {
    const fours = wanted(FAULT_AXES, 4).filter((together) => Object.keys(together).length === 4)
    expect(fours.length).toBeGreaterThan(3000)
    expect(fours.filter((together) => !ROWS.some((row) => holds(row, together)))).toEqual([])
  })

  it('hold every pair of values of all fourteen axes that can be together, in LONG and in the lot of SHORT', () => {
    expect(AXIS_NAMES).toHaveLength(14)
    const pairs = wanted(FAULT_AXES, 2)
    expect(pairs.filter((together) => !ROWS.some((row) => holds(row, together)))).toEqual([])
    expect(pairs.filter((together) => !PAIRS.some((row) => holds(row, together)))).toEqual([])
  })

  it('are only cells that can be', () => {
    expect([...ROWS, ...PAIRS].filter((row) => !can(row))).toEqual([])
  })

  it('are the same rows for the same seed', () => {
    expect(cover(FAULT_AXES, 2, 7)).toEqual(cover(FAULT_AXES, 2, 7))
    expect(cover(FAULT_AXES, 2, 7)).not.toEqual(cover(FAULT_AXES, 2, 8))
  })
})

describe('the sixteen fault rows', () => {
  it('stand by name, each once, each a cell that can be, each with its road in words', () => {
    expect(FAULTS).toHaveLength(16)
    expect(new Set(FAULTS.map((fault) => fault.name)).size).toBe(16)
    expect(WALKED_ROWS.filter((fault) => !can(fault.cell) || fault.did === '').map((fault) => fault.name)).toEqual([])
    expect(new Set(WALKED_ROWS.map((fault) => fault.name)).size).toBe(WALKED_ROWS.length)
  })

  it('and main\'s own beside them name only values of the axes', () => {
    const strange = WALKED_ROWS.flatMap((fault) => (Object.entries(fault.cell) as [Axis, string][]).filter(([axis, value]) => !(AXES[axis] as readonly string[]).includes(value)).map(([axis]) => `${fault.name}: ${axis}`))
    expect(strange).toEqual([])
  })
})

describe('every thing of the room is brought up by the table', () => {
  it.each(things.map((thing) => [thing.id] as const))('%s is shown by a value of an axis, and that value is in a row at each of the six windows', (id) => {
    const { axis, value } = shownBy(id)
    expect(AXES[axis] as readonly string[], `"${axis}" has no value "${value}": the axis in axes.ts and the row of ranks.ts must say the same word`).toContain(value)
    const windows = new Set(rowsShowing(id).map((row) => row.window))
    expect(AXES.window.filter((window) => !windows.has(window))).toEqual([])
  })
})

describe('the things a row brings up', () => {
  it('are those whose way of being shown is a value of its cell, the rest of the cell as the app opens', () => {
    expect(shownIn({ selection: 'a shape' })).toEqual(expect.arrayContaining(['selection-bar', 'here-marker', 'legend']))
    expect(shownIn({ selection: 'a shape' })).not.toContain('phases-bar')
    expect(shownIn({ view: 'Phases' })).toContain('phases-bar')
    expect(shownIn({ view: 'Phases' })).not.toContain('legend')
  })
})

describe('the size a run asks for', () => {
  it('is short for the fault rows, nothing where the variable is not set, and an error for a word that is no size or a size no case walks yet', () => {
    expect([sizeAsked('short'), sizeAsked(undefined)]).toEqual(['short', null])
    const name = variableWritten('ROOM')
    expect(() => sizeAsked('1')).toThrow(`${name} is "1": it is short, pairs, long, or not set.`)
    for (const word of ['pairs', 'long']) expect(() => sizeAsked(word)).toThrow(`${name} is "${word}": its rows are not walked yet`)
  })
})

describe('what cannot be, and the drawing of a cell', () => {
  it('is Basic with the dock, the microphone or the distraction-free build, a turn of a flat drawing, presenting with the side panel or the dock', () => {
    const cannot: Partial<Cell>[] = [{ view: 'Basic', dock: 'open' }, { view: 'Basic', microphone: 'on' }, { view: 'Basic', 'what is shown': 'the distraction-free build' }, { 'the camera': 'after a turn', 'flat or 3D': 'flat' }, { 'what is shown': 'presenting', 'side panel': 'open' }, { 'what is shown': 'presenting', dock: 'open' }]
    expect(cannot.filter(can)).toEqual([])
    expect(can({ view: 'Build', 'what is shown': 'the distraction-free build', 'the camera': 'after a turn', 'flat or 3D': '3D' })).toBe(true)
  })

  it('has a diagram inside wherever the cell is inside one, in the view "Phases" too', () => {
    expect(ROWS.filter((row) => row['the diagram in hand'] !== 'the top one' && drawingOf(row) !== 'ai-software-factory')).toEqual([])
    expect([drawingOf({ view: 'Phases', 'the diagram in hand': 'the top one' }), drawingOf({ view: 'Build', 'the diagram in hand': 'the top one' })]).toEqual(['ticket-in-three-phases', 'agent-platform-2027'])
  })
})

describe('what is known on main', () => {
  it('names only rows that are walked', () => {
    const walked = new Set(WALKED_ROWS.map((fault) => fault.name))
    expect(KNOWN_ON_MAIN.filter((entry) => !walked.has(entry.row)).map((entry) => entry.row)).toEqual([])
  })

  it('says how far, in px, wherever its rule measures (2, 3, 4 and 7)', () => {
    expect(KNOWN_ON_MAIN.filter((entry) => [2, 3, 4, 7].includes(entry.rule) !== (entry.px !== undefined)).map((entry) => entry.row)).toEqual([])
  })
})
