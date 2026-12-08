// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { registerCommands } from '../../commands/registry'
import { conceptById } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import { CommandPalette } from '../CommandPalette'

/**
 * What the list of commands draws before the title of a row that adds a shape: AWS's own picture where the shape
 * wears one, the chip of its colour otherwise. Which rows have a picture is `awsRowArt`'s rule, held in
 * awsRowArt.test.ts; this is the list's wiring, on a registry of the two commands it needs.
 */

const run = () => {}
const adds = (conceptId: string): CommandDef => {
  const concept = conceptById(conceptId)!
  return { id: `insert.concept.${concept.id}`, title: concept.name, group: 'Insert', run, meta: { swatch: concept.style?.fill } }
}

beforeAll(() => {
  registerCommands(splitDefs([adds('aws-context'), adds('reviewer-agent')]))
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
})
