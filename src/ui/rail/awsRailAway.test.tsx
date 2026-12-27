// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { helpCommands } from '../../commands/defs/help'
import { splitDefs } from '../../commands/meta'
import { registerCommands } from '../../commands/registry'
import { CONCEPT_GROUPS, CONCEPTS, createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { chooseShapeGrouping } from '../../store/shapeGrouping'
import { ToolRail } from '../ToolRail'
import { AWS_SECTION } from './aws'
import { libraryEntries } from './library'
import { CLOUD_AREA, cloudMakerPacks } from './packGroups'

/*
 * The rail and the Library of a copy of the app that does not hold the pack of AWS: the door of the packs hands
 * the model no table and no list of resource types of AWS, in every row of this file. What they draw with the pack
 * is held by their own rows (../ToolRail.test.tsx, ./ConceptLibrary.test.tsx, ./AwsDoor.test.tsx).
 */

vi.mock('../../packs/shipped', async (original) => {
  const real = await original<typeof import('../../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' ? undefined : real.shippedResourceTypes(folder)),
  }
})

let host: HTMLDivElement
let root: Root

const library = () => document.querySelector<HTMLElement>('.rail-library')
const index = () => [...(library()?.querySelectorAll<HTMLButtonElement>('[data-section-jump]') ?? [])].map((row) => row.getAttribute('data-section-jump'))
const areas = () => [...(library()?.querySelectorAll<HTMLElement>('.rail-library__index .rail-library__area') ?? [])]
const field = () => document.querySelector<HTMLInputElement>('input[aria-label="Search concepts"]')!

/** Letters typed into the Library's field, as React hears them. */
function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => undefined
  Element.prototype.hasPointerCapture = () => false
  registerCommands(splitDefs(helpCommands()))
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  chooseShapeGrouping('pack')
  useDoc.getState().setDocument(createDocument('No pack of AWS'))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ToolRail />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the rail and the Library where the pack of AWS brought no shape', () => {
  it('draws no button of AWS on the rail, beside the Library’s', () => {
    expect(host.querySelector('[data-rail="aws"]')).toBeNull()
    expect(host.querySelector('[data-rail="library"]')).not.toBeNull()
  })

  it('lays no row of AWS in the index of the Library, and the words of the area of cloud services stand once, before the first pack of a cloud maker', () => {
    act(() => host.querySelector<HTMLButtonElement>('[data-rail="library"]')!.click())
    const makers = cloudMakerPacks().map((pack) => pack.group)
    expect(makers.length).toBeGreaterThan(0)
    expect(index()).not.toContain(AWS_SECTION)
    expect(index().slice(-makers.length)).toEqual(makers)
    expect(areas().map((area) => area.textContent)).toEqual([CLOUD_AREA])
    expect(areas()[0].nextElementSibling?.querySelector('[data-section-jump]')?.getAttribute('data-section-jump') ?? areas()[0].nextElementSibling?.getAttribute('data-section-jump')).toBe(makers[0])
  })

  it('keeps those words once while a word is typed', () => {
    act(() => host.querySelector<HTMLButtonElement>('[data-rail="library"]')!.click())
    type('bedrock')
    expect(areas().map((area) => area.textContent)).toEqual([CLOUD_AREA])
  })

  it('lists the three shapes of AWS that are shapes of the app under their own families', () => {
    const family = (id: string) => libraryEntries(CONCEPTS, CONCEPT_GROUPS, 'tiles').find((entry) => entry.id === id)?.group
    expect(['bedrock', 'codepipeline', 'sagemaker-endpoint'].map(family)).toEqual(['Models', 'CI/CD', 'Models'])
  })
})
