// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLayer } from '../../model/defaults'
import { fromOutside } from '../../model/neighbours'
import type { ArchDocument } from '../../model/types'
import { outsideRows } from './outside'
import { OutsideTile } from './OutsideTile'
import type { OutsideTileProps } from './OutsideTile'
import { openInside, through } from './testing/insideDiagram'

/*
 * The tile of a shape outside the open diagram, on a page without layout: what it wears, what it says and what
 * is a button. Its double edge and its sizes are the sheet's (./neighbours.css.test.ts) and the running app's.
 */

let host: HTMLDivElement
let root: Root
const leave = vi.fn()

/** "before" of the diagram above leads in at "entry" of the open one, by one connector that says `label`. */
const oneWayIn = (label = ''): ArchDocument => openInside(['entry'], [], ['before'], [{ ...through('in', 'before', 'door', 'target', 'entry'), label }])

/** The tile of the first shape outside that leads in at "entry", as a card the pointer brought draws it unless `props` say otherwise. */
function show(doc: ArchDocument, props: Partial<OutsideTileProps> = {}): HTMLElement {
  const above = doc.trail![0]
  const row = outsideRows(fromOutside(doc, 'entry')).in[0]
  act(() => root.render(createElement(OutsideTile, { row, above, aboveName: 'Top', background: '#ffffff', slim: false, press: leave, read: false, ...props })))
  return host.firstElementChild as HTMLElement
}

const text = (tile: HTMLElement, part: string) => tile.querySelector(part)?.textContent

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  leave.mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the tile of a shape outside the open diagram', () => {
  it('is a button of its own kind, marked with its side and never as a shape of this diagram', () => {
    const tile = show(oneWayIn())

    expect([tile.tagName, tile.getAttribute('data-outside'), tile.hasAttribute('data-shape'), tile.hasAttribute('data-not-shown')]).toEqual(['BUTTON', 'in', false, false])
  })

  it('says “outside” three ways: the arrow directly after its name, the first word of its small line, and what it is called', () => {
    const tile = show(oneWayIn())

    expect(text(tile, '.neighbours__name')).toBe('before')
    expect(tile.querySelector('.neighbours__name + svg')).not.toBeNull()
    expect(text(tile, '.neighbours__says')).toBe('outside, in “Top”')
    expect(tile.getAttribute('aria-label')).toBe('before, outside this diagram, in “Top”. Leave and go to it.')
  })

  it('says after “outside” what its connector says, read in the diagram above', () => {
    expect(text(show(oneWayIn('on push')), '.neighbours__says')).toBe('outside · on push')
  })

  it('says how many connectors they are where two lead from the one shape', () => {
    const doc = openInside(['entry'], [], ['before'], [through('in', 'before', 'door', 'target', 'entry'), through('again', 'before', 'door', 'target', 'entry')])

    expect(text(show(doc), '.neighbours__says')).toBe('outside · 2 connectors')
  })

  it('hands its press the click', () => {
    const tile = show(oneWayIn())

    act(() => tile.click())

    expect(leave).toHaveBeenCalledTimes(1)
    expect(leave.mock.calls[0][0].nativeEvent).toBeInstanceOf(MouseEvent)
  })

  it('wears the colour of its layer in the diagram above where that is another layer than the door’s', () => {
    const doc = oneWayIn()
    const above = doc.trail![0]
    const people = { ...createLayer('People', 1, 'people'), color: '#123456' }
    above.layers.push(people)
    above.nodes.before.layerId = people.id

    const tile = show(doc)

    expect([tile.hasAttribute('data-layer'), tile.style.getPropertyValue('--neighbours-layer')]).toEqual([true, '#123456'])
    expect(show(oneWayIn()).hasAttribute('data-layer')).toBe(false)
  })

  it('ends its small line “not shown” where its layer is hidden in the diagram above, and is a button all the same', () => {
    const doc = oneWayIn()
    doc.trail![0].layers[0].visible = false

    const tile = show(doc)

    expect(text(tile, '.neighbours__says')).toBe('outside, in “Top” · not shown')
    expect([tile.tagName, tile.getAttribute('aria-disabled')]).toEqual(['BUTTON', null])
  })
})

describe('where no press leaves the diagram (in front of a room)', () => {
  it('is drawn to read: a button that says it is disabled, with no arrow, and called without its last sentence', () => {
    const tile = show(oneWayIn(), { press: null })

    expect([tile.tagName, tile.getAttribute('aria-disabled')]).toEqual(['BUTTON', 'true'])
    expect(tile.querySelector('svg.lucide')).toBeNull()
    expect(tile.getAttribute('aria-label')).toBe('before, outside this diagram, in “Top”.')
    expect(text(tile, '.neighbours__says')).toBe('outside, in “Top”')
  })
})

describe('on a card that is to read (keys brought it)', () => {
  it('is no button', () => {
    const tile = show(oneWayIn(), { press: null, read: true })

    expect([tile.tagName, tile.getAttribute('role'), tile.getAttribute('data-outside')]).toEqual(['SPAN', 'group', 'in'])
  })
})

describe('the slim tile, where the side has no row free', () => {
  it('is the name and the arrow alone: no picture and no small line, with the same name for a screen reader', () => {
    const tile = show(oneWayIn(), { slim: true })

    expect(tile.hasAttribute('data-slim')).toBe(true)
    expect([tile.querySelector('.neighbours__picture'), tile.querySelector('.neighbours__says')]).toEqual([null, null])
    expect(text(tile, '.neighbours__name')).toBe('before')
    expect(tile.querySelector('.neighbours__name + svg')).not.toBeNull()
    expect(tile.getAttribute('aria-label')).toBe('before, outside this diagram, in “Top”. Leave and go to it.')
  })
})
