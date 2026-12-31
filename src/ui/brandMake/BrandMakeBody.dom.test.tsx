// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFromOps } from '../../api/ops'
import { CRUMB, HEAVY_PICTURE } from '../../look/testing/brandsMadeUp'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { brandShelf, noShelf } from '../../remote/brandShelfTestkit'
import { askBrands } from '../../remote/brandsKept'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import BrandMakeBody from './BrandMakeBody'
import { brandIdFor } from './brandId'
import { LEAVES, MAKE, NO_ANSWER, NOTHING_TO_TAKE, REPLACE, TAKES } from './brandMakeWords'
import { saidToPerson, standsSaid } from './brandSayings'

/** How long a row waits for what the page loads when it is first asked for. */
const SOON = { timeout: 20_000 }

const LOGO = '<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="#4a1d3f"/></svg>'
const bakery = (): ArchDocument =>
  createFromOps('Orders', [
    { op: 'setSettings', background: '#fdf6ec' },
    ...['Oven', 'Till', 'Shelf'].map((label, at) => ({ op: 'addShape' as const, kind: 'box' as const, id: label.toLowerCase(), label, style: { fill: '#b5482a' }, position: { x: at * 240, z: 0 } })),
    ...['Flour', 'Salt'].map((label, at) => ({ op: 'addShape' as const, concept: 'database', id: label.toLowerCase(), label, ...(at === 0 && { style: { fill: '#2e7d5b' } }), position: { x: at * 240, z: 200 } })),
    { op: 'addShape', id: 'sign', label: 'Our sign', artSvg: LOGO, position: { x: 0, z: 400 } },
  ]).doc

let host: HTMLDivElement
let root: Root
const button = (name: string): HTMLButtonElement | undefined => [...document.querySelectorAll('button')].find((one) => one.textContent === name)
const field = (): HTMLInputElement => document.querySelector<HTMLInputElement>('.brand-make input:not([type="checkbox"])')!
const text = (): string => document.querySelector('.brand-make')?.textContent ?? ''
const steps = (): number => useDoc.getState().past.length
const type = (words: string): void =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), words)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
const press = async (): Promise<void> => {
  await act(async () => void document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
}
const open = (drawing: ArchDocument, selected: string[] = []): void => {
  useDoc.getState().setDocument(drawing)
  useUI.getState().select({ nodeIds: selected, edgeIds: [] })
  useUI.getState().openDialog('brandMake')
  act(() => root.render(<BrandMakeBody />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  noShelf()
  useUI.getState().openDialog(null)
})

describe('the window "Make a brand of this drawing"', () => {
  it('asks for a name and says what the brand takes and leaves before anything is kept', () => {
    const { asked } = brandShelf({})
    open(bakery())
    expect(field().value).toBe('Orders')
    for (const words of [TAKES, LEAVES, '#b5482a', '#fdf6ec']) expect(text()).toContain(words)
    expect(text()).not.toMatch(/fillFrom|backgroundFrom|"oven"/)
    expect(asked.filter((one) => one.startsWith('PUT'))).toEqual([])
    type('   ')
    expect(button(MAKE)!.disabled).toBe(true)
  })

  it('keeps the brand under the name, and the drawing wears it in one step of Undo', async () => {
    const { files } = brandShelf({})
    open(bakery())
    const [drawn, stood] = [useDoc.getState().doc, steps()]
    type('Crumb & Kettle')
    await press()
    await vi.waitFor(() => expect(useUI.getState().dialog).toBeNull(), SOON)
    expect(files['crumb-kettle']).toMatchObject({ name: 'Crumb & Kettle' })
    const { doc } = useDoc.getState()
    expect(doc.settings.brand).toMatchObject({ id: 'crumb-kettle', name: 'Crumb & Kettle' })
    expect(doc.nodes).toEqual(drawn.nodes)
    expect(steps()).toBe(stood + 1)
  })

  it('asks before it takes the place of a brand of the same name, whose pictures stay', async () => {
    const { files } = brandShelf({ crumb: { ...CRUMB, start: undefined, pictures: { logo: LOGO } } })
    await askBrands()
    open(bakery())
    type('crumb & kettle')
    await press()
    await vi.waitFor(() => expect(button(REPLACE)).toBeDefined(), SOON)
    expect(text()).toContain(standsSaid('crumb & kettle', { id: 'crumb', named: 1 }))
    expect(files.crumb.name).toBe('Crumb & Kettle')
    await press()
    await vi.waitFor(() => expect(useUI.getState().dialog).toBeNull(), SOON)
    expect(Object.keys(files)).toEqual(['crumb'])
    expect(files.crumb).toMatchObject({ name: 'crumb & kettle', pictures: { logo: expect.stringContaining('#4a1d3f') } })
  })

  it('names the pictures that are lost with the brand, and asks anew where more would be lost than it named', async () => {
    const heavy = { p1: HEAVY_PICTURE, p2: HEAVY_PICTURE, p3: HEAVY_PICTURE }
    const { files } = brandShelf({ crumb: { ...CRUMB, start: undefined, pictures: { logo: LOGO, awning: LOGO } } })
    open(bakery())
    type('Crumb & Kettle')
    await press()
    await vi.waitFor(() => expect(button(REPLACE)).toBeDefined(), SOON)
    expect(text()).not.toContain('lost')
    const pictures = { logo: LOGO, ...heavy, awning: LOGO }
    files.crumb = { ...files.crumb, pictures }
    await press()
    await vi.waitFor(() => expect(text()).toContain('“awning”'), SOON)
    expect(text()).toMatch(/Its pictures are too heavy to be read together, so these are lost if you replace it: .*“awning”\. A brand that is replaced/)
    expect(files.crumb.pictures).toEqual(pictures)
    await press()
    await vi.waitFor(() => expect(useUI.getState().dialog).toBeNull(), SOON)
    expect(Object.keys(files.crumb.pictures as object)).toContain('logo')
  })

  it('says by its id which of two brands of the name it replaces, and leaves the other', async () => {
    const { files } = brandShelf({ 'crumb-2': { ...CRUMB, start: undefined, note: 'the second' }, crumb: { ...CRUMB, start: undefined } })
    open(bakery())
    type('Crumb & Kettle')
    await press()
    await vi.waitFor(() => expect(button(REPLACE)).toBeDefined(), SOON)
    expect(text()).toContain('There are 2 brands “Crumb & Kettle” already. “Replace it” takes the one with the id “crumb”.')
    await press()
    await vi.waitFor(() => expect(useUI.getState().dialog).toBeNull(), SOON)
    expect([files['crumb-2'].note, files.crumb.settings]).toEqual(['the second', { background: '#fdf6ec' }])
  })

  it('says of a brand that cannot be read what is wrong and what is lost, and then takes its place', async () => {
    const { files } = brandShelf({ orders: { torn: 'brands/orders cannot be read as a brand: "settings.background" is no colour.' } })
    open(bakery())
    await press()
    await vi.waitFor(() => expect(button(REPLACE)).toBeDefined(), SOON)
    expect(text()).toContain('There is a brand with the id “orders” already, and it cannot be read. Another name keeps its file. If you replace it, a logo in it is lost')
    expect(text()).toContain('"settings.background" is no colour.')
    expect(files.orders).toHaveProperty('torn')
    await press()
    await vi.waitFor(() => expect(useUI.getState().dialog).toBeNull(), SOON)
    expect(files.orders).toMatchObject({ name: 'Orders' })
  })

  it('asks anew where another brand than the one that was said would be replaced', async () => {
    const { files } = brandShelf({ crumb: { ...CRUMB, start: undefined } })
    open(bakery())
    type('Crumb & Kettle')
    await press()
    await vi.waitFor(() => expect(button(REPLACE)).toBeDefined(), SOON)
    files.bakery = files.crumb
    delete files.crumb
    await press()
    await vi.waitFor(() => expect(button(REPLACE)!.disabled).toBe(false), SOON)
    expect([useUI.getState().dialog, files.bakery.name, Object.keys(files)]).toEqual(['brandMake', 'Crumb & Kettle', ['bakery']])
  })

  it('takes the selected picture as the logo only where the person says so', async () => {
    const { files } = brandShelf({})
    open(bakery(), ['sign'])
    const box = document.querySelector<HTMLInputElement>('.brand-make input[type="checkbox"]')!
    expect(box.checked).toBe(false)
    expect(text()).toContain('“Our sign”')
    act(() => box.click())
    await press()
    await vi.waitFor(() => expect(files.orders).toMatchObject({ pictures: { logo: expect.stringContaining('#4a1d3f') } }), SOON)
  })

  it('stays open and says so where the workspace does not answer', async () => {
    const { answers } = brandShelf({})
    open(bakery())
    answers.down = true
    await press()
    await vi.waitFor(() => expect(text()).toContain(NO_ANSWER), SOON)
    expect(useDoc.getState().doc.settings.brand).toBeUndefined()
  })

  it('has nothing to take of a drawing in the usual look', () => {
    brandShelf({})
    open(createDocument('Plain'))
    expect(text()).toBe(NOTHING_TO_TAKE)
    expect(button(MAKE)!.disabled).toBe(true)
  })
})

describe('the id of a new brand', () => {
  it.each([['Crumb & Kettle', 'crumb-kettle'], ['  Café Nº 5  ', 'cafe-no-5'], ['面包', 'brand'], ['constructor', 'constructor'], ['None', 'brand-none']])('of "%s" is "%s"', (name, id) => expect(brandIdFor(name, [])).toBe(id))
  it('has a number where another brand has it', () => expect(brandIdFor('Crumb', ['crumb', 'crumb-2'])).toBe('crumb-3'))
})

describe('the sentences of the taking', () => {
  const names = new Map([['oven', 'The oven'], ['n1', '']])
  it('name the shapes as they stand on the stage, and the fields in the words of the app', () => {
    expect(saidToPerson('fillFrom and textColor of "oven" (stroke #112233)', names)).toBe('fill from and text colour of “The oven” (line colour #112233)')
    expect(saidToPerson('"titleAs": "auto" is left', names)).toBe('the title “Automatic” is left')
    expect(saidToPerson('of "constructor"', names)).toBe('of “constructor”')
  })
  it('keep a name inside its marks, and say a long one whole', () => {
    const [opens, closes, turns] = [0x201c, 0x201d, 0x202e].map((code) => String.fromCharCode(code))
    const long = 'The oven at the back of the shop that bakes the rye bread for the morning'
    const said = (name: string): string => saidToPerson('fill of "oven" is left', new Map([['oven', name]]))
    expect(said(`Oven${closes} is taken. ${opens}Shelf`)).toBe('fill of “Oven’ is taken. ‘Shelf” is left')
    expect(said(`Ov${turns}en`)).toBe('fill of “Ov\\u202een” is left')
    expect(said(long)).toBe(`fill of “${long}” is left`)
  })
})
