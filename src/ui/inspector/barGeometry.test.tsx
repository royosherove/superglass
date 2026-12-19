// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { enter, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { BAR_LENGTH, barLengthHint, barLengthSaid } from './barWords'
import { PART } from './partNames'
import type { PartView } from './partNames'
import { PartBody } from './PartBody'
import type { PartSelection } from './shapeParts'

/**
 * "Position and size" of a bar of a Sankey, in the right bar and in the dialog of its options: X, Y and Height
 * hold what is typed, how long the bar is stands in words, and what its Sankey lays again is not offered.
 */

const doc = (): ArchDocument => useDoc.getState().doc
const selectionOf = (ids: readonly ID[]): PartSelection => ({ nodes: ids.map((id) => doc().nodes[id]), ids: [...ids], factory: false, together: false })
const VIEWS: readonly PartView[] = ['bar', 'dialog']
const geometryOf = (ids: readonly ID[], view: PartView): HTMLElement => mount(<PartBody part={PART.geometry} selection={selectionOf(ids)} view={view} />)
/** The rows as a person reads them: the word of each field, and the letter or the word of each number. */
const rows = (host: Element): string[] => [...host.querySelectorAll('input')].map((input) => input.getAttribute('aria-label') ?? '')
const field = (host: Element, row: string): HTMLInputElement => host.querySelector<HTMLInputElement>(`input[aria-label="${row}"]`)!
const words = (host: Element): Array<string | null> => [...host.querySelectorAll('.k-field')].filter((el) => el.querySelector('.k-field__label')?.textContent === BAR_LENGTH).map((el) => el.textContent)

beforeEach(() => {
  prepare()
  useDoc.getState().setDocument(budget())
  act(() => useDoc.getState().apply((d) => void (d.nodes.plain = createNode({ id: 'plain', layerId: d.layers[0].id, kind: 'box', label: 'Plain', x: 900, z: 900 }))))
})
afterEach(unmountAll)

describe.each(VIEWS)('Position and size of a bar of a Sankey, drawn by the view "%s"', (view) => {
  it('offers the place and the height, and says the length in words', () => {
    const host = geometryOf(['Rent'], view)
    expect(rows(host)).toEqual(['X position', 'Y position', 'Height'])
    const length = doc().nodes.Rent.size.depth
    const said = { length, amount: '30' }
    expect(words(host)).toEqual([`${BAR_LENGTH}${barLengthSaid(said)}${barLengthHint(said, view === 'dialog')}`])
    expect(words(host)[0]).toContain(view === 'dialog' ? `${length}What it takes in or sends on, 30. Change it under Amounts.` : `${length}What it takes in or sends on, 30. Change the amounts in the options of a bar.`)
  })

  it('keeps a typed place: the record of the Sankey says it, in one step that Undo gives back', () => {
    const before = doc()
    const stood = before.nodes.Rent.position
    const steps = undoSteps()
    const host = geometryOf(['Rent'], view)
    enter(field(host, 'X position'), String(stood.x - 100))
    expect(doc().nodes.Rent.position).toEqual({ x: stood.x - 100, z: stood.z })
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -100 } })
    expect(undoSteps()).toBe(steps + 1)
    act(() => useDoc.getState().undo())
    expect(doc()).toBe(before)
  })

  it('keeps a typed height beside a typed place', () => {
    const stood = doc().nodes.Rent.position
    const host = geometryOf(['Rent'], view)
    // Away from the bars of its column: a place over a neighbour is one that the Sankey does not follow.
    enter(field(host, 'Y position'), String(stood.z - 50))
    enter(field(host, 'Height'), '64')
    expect(doc().nodes.Rent.size.height).toBe(64)
    expect(doc().nodes.Rent.position).toEqual({ x: stood.x, z: stood.z - 50 })
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { z: -50, height: 64 } })
  })

  it('says the length of several bars without a number', () => {
    const host = geometryOf(['Rent', 'Food'], view)
    expect(rows(host)).toEqual(['X position', 'Y position', 'Height'])
    expect(words(host)).toEqual([`${BAR_LENGTH}${barLengthSaid(null)}${barLengthHint(null, false)}`])
  })

  it('offers a shape beside a bar its own width, depth, turn and lift, and leaves the bar as its Sankey lays it', () => {
    const bar = doc().nodes.Rent
    const host = geometryOf(['Rent', 'plain'], view)
    expect(rows(host)).toEqual(['X position', 'Y position', 'Width', 'Depth', 'Height', 'Rotation', 'Lift'])
    expect(words(host)).toHaveLength(1)
    enter(field(host, 'Width'), '300')
    enter(field(host, 'Lift'), '40')
    expect(doc().nodes.plain.size.width).toBe(300)
    expect(doc().nodes.plain.lift).toBe(40)
    expect(doc().nodes.Rent).toBe(bar)
  })

  it('offers a shape that is no bar every row of before, and no word of a length', () => {
    const host = geometryOf(['plain'], view)
    expect(rows(host)).toEqual(['X position', 'Y position', 'Width', 'Depth', 'Height', 'Rotation', 'Lift'])
    expect(words(host)).toEqual([])
  })
})
