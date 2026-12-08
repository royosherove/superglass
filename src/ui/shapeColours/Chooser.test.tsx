// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode, PALETTE } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { Chooser } from './Chooser'
import { pairOf } from './pair'
import { CHIP } from './words'

/**
 * The chooser where the window has no room for every row at once: one row is open at a time under the rows'
 * words. Whether the window has room is the stand's (stand.test.ts) and is measured in the app; the chooser
 * with every row is held through the chip (ColoursChip.test.tsx).
 */

/** A box and a note, whose names stand on them, and a tile, whose name stands under it: three rows. And a free text: one. */
function sample(): ArchDocument {
  const doc = createDocument('One row at a time')
  doc.settings.shapeTheme = 'tiles'
  const layerId = doc.layers[0].id
  doc.nodes.box = createNode({ id: 'box', layerId, kind: 'roundedBox', label: 'Box' })
  doc.nodes.note = createNode({ id: 'note', layerId, kind: 'note', x: 200, label: 'Note' })
  doc.nodes.tile = createNode({ id: 'tile', layerId, concept: 'model', theme: 'tiles', x: 400 })
  doc.nodes.words = createNode({ id: 'words', layerId, kind: 'text', x: 600, label: 'Words' })
  return doc
}

function Open({ ids, oneRow }: { ids: ID[]; oneRow: boolean }) {
  const doc = useDoc((s) => s.doc)
  const nodes = ids.map((id) => doc.nodes[id])
  return <Chooser pair={pairOf(nodes, doc.settings.background)} oneRow={oneRow} quickFills={false} close={() => {}} />
}

let host: HTMLDivElement
let root: Root

const show = (ids: ID[], oneRow = true) => act(() => root.render(<Open ids={ids} oneRow={oneRow} />))
const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
const tab = (word: string) => tabs().find((t) => t.textContent === word)!
const selected = () => tabs().filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent)
const openRows = () => [...host.querySelectorAll('.shapecol__row .shapecol__name')].map((name) => name.textContent)
const colour = (name: string) => [...host.querySelectorAll<HTMLElement>('[role="radio"]')].find((c) => c.getAttribute('aria-label') === name)!
const white = PALETTE.find((s) => s.id === 'white')!.color.toLowerCase()
const textColours = () => ['box', 'note', 'tile'].map((id) => useDoc.getState().doc.nodes[id].style.textColor)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(sample())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the chooser with one row open at a time', () => {
  it('names every row in a line of tabs and opens the first', () => {
    show(['box', 'note', 'tile'])
    expect(host.querySelector('[role="tablist"]')!.getAttribute('aria-label')).toBe(CHIP)
    expect(tabs().map((t) => t.textContent)).toEqual(['Background', 'Text', 'Name under the shape'])
    expect(selected()).toEqual(['Background'])
    expect(openRows()).toEqual(['Background'])
  })

  it('a press on a word opens that row in place of the open one', () => {
    show(['box', 'note', 'tile'])
    act(() => tab('Text').click())
    expect(selected()).toEqual(['Text'])
    expect(openRows()).toEqual(['Text'])
  })

  it('a colour in the open row writes to the shapes that have the row, and the row stays open', () => {
    show(['box', 'note', 'tile'])
    act(() => tab('Text').click())
    act(() => colour('White').click())
    expect(textColours()).toEqual([white, white, 'auto'])
    expect(openRows()).toEqual(['Text'])
  })

  it('opens the first row again where the selection no longer has the one that was open', () => {
    show(['box', 'note', 'tile'])
    act(() => tab('Name under the shape').click())
    show(['box', 'note'])
    expect(selected()).toEqual(['Background'])
  })

  it('has no tabs where the selection has a single row to open', () => {
    show(['words'])
    expect(tabs()).toEqual([])
    expect(openRows()).toEqual(['Background', 'Text'])
  })

  it('has no tabs and every row where the window has room for them all', () => {
    show(['box', 'note', 'tile'], false)
    expect(tabs()).toEqual([])
    expect(openRows()).toEqual(['Background', 'Text', 'Name under the shape'])
  })
})
