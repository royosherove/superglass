// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { registerCommands } from '../../commands/registry'
import { conceptById } from '../../model/defaults'
import { shapeThemeOf } from '../../model/themes'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { CommandPalette } from '../CommandPalette'
import { KEEPS_THE_CHIP, PRODUCTS_WITH_A_MARK, productRowArt, ROW_PICTURE } from './productRowArt'

/**
 * What the list of commands draws before the title of a row that adds a shape: AWS's own picture where the shape
 * wears one, the drawing that recalls a product's logo where that reads, the chip of its colour otherwise. Which
 * rows have a picture is the rule of `awsRowArt` and of `productRowArt`, each held in its own test file; this is
 * the list's wiring, on a registry of the four commands it needs.
 */

/** The icon set of the drawing that the list stands over. */
const iconSet = (): string => shapeThemeOf(useDoc.getState().doc)

/** A product whose row shows its mark in that icon set, and one whose row keeps its chip. */
const DRAWN = PRODUCTS_WITH_A_MARK.find((id) => productRowArt(id, iconSet()) !== null) as string
const KEPT = Object.keys(KEEPS_THE_CHIP)[0]

const run = () => {}
const adds = (conceptId: string): CommandDef => {
  const concept = conceptById(conceptId)!
  return { id: `insert.concept.${concept.id}`, title: concept.name, group: 'Insert', run, meta: { swatch: concept.style?.fill } }
}

beforeAll(() => {
  registerCommands(splitDefs([adds('aws-context'), adds('reviewer-agent'), adds(DRAWN), adds(KEPT)]))
})

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<CommandPalette />))
  act(() => useUI.getState().openDialog('palette'))
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  act(() => root.unmount())
  host.remove()
})

/** Types into the list's field, as a person does. */
function type(text: string): void {
  const field = document.querySelector<HTMLInputElement>('.palette [role="combobox"]')
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field, text)
    field?.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** What stands before the title of the row that adds a concept, once its name is typed. */
function leadOf(conceptId: string): HTMLElement | null {
  type(conceptById(conceptId)!.name)
  return document.querySelector<HTMLElement>(`.palette [data-command="insert.concept.${conceptId}"] .palette__lead`)
}

/** A colour as the page says it back once it is laid into a style. */
function asLaid(colour: string): string {
  const probe = document.createElement('span')
  probe.style.background = colour
  return probe.style.background
}

describe('before the title of a row of the list of commands', () => {
  it('the row that adds “AWS context” draws AWS’s own icon: the purple square with its white sign, and no chip', () => {
    const lead = leadOf('aws-context')
    expect(lead).not.toBeNull()
    expect(lead!.querySelector('.palette__swatch')).toBeNull()
    const picture = lead!.querySelector('svg')
    expect(picture).not.toBeNull()
    expect(picture!.querySelector('rect')?.getAttribute('fill')).toBe('#825cf6')
    expect([...picture!.querySelectorAll('path')].map((path) => path.getAttribute('fill'))).toEqual(['#ffffff', '#ffffff', '#ffffff'])
  })

  it('a row that adds a shape with no picture of AWS’s keeps the chip of its colour', () => {
    const lead = leadOf('reviewer-agent')
    expect(lead).not.toBeNull()
    expect(lead!.querySelector('svg')).toBeNull()
    expect(lead!.querySelector<HTMLElement>('.palette__swatch')?.style.background).toBe('rgb(247, 168, 163)')
  })

  it('the row that adds a product whose mark reads draws that mark on a square of the colour of its tile, and no chip', () => {
    const picture = productRowArt(DRAWN, iconSet())!
    const lead = leadOf(DRAWN)
    expect(lead).not.toBeNull()
    expect(lead!.querySelector('.palette__swatch')).toBeNull()
    const square = lead!.querySelector<HTMLElement>('.palette__mark')
    expect(square).not.toBeNull()
    expect([square!.style.width, square!.style.height]).toEqual([`${ROW_PICTURE}px`, `${ROW_PICTURE}px`])
    expect(square!.style.background).toBe(asLaid(picture.ground))
    const drawing = lead!.querySelector('svg')
    // Inside the square, never a child of the lead itself: the lead sizes such a one as it sizes the tick.
    expect(drawing?.parentElement).toBe(square)
    expect([drawing?.getAttribute('width'), drawing?.getAttribute('height')]).toEqual([String(ROW_PICTURE), String(ROW_PICTURE)])
    expect(drawing!.children.length).toBeGreaterThan(0)
    expect(drawing!.children.length).toBe(picture.markup.split('<').length - 1)
  })

  it('the row of a product that keeps the chip holds the chip of its colour and no drawing', () => {
    const lead = leadOf(KEPT)
    expect(lead).not.toBeNull()
    expect(lead!.querySelector('svg')).toBeNull()
    expect(lead!.querySelector('.palette__mark')).toBeNull()
    expect(lead!.querySelector<HTMLElement>('.palette__swatch')?.style.background).toBe(asLaid(conceptById(KEPT)!.style!.fill!))
  })
})
