// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps, createFromOps } from '../../api/ops'
import { layLegend } from '../../commands/defs/legendOfLines'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import LegendColoursBody from './LegendColoursBody'
import { ADD, CHANGE } from './legendColoursWords'

vi.mock('../../commands/defs/legendOfLines', async (real) => ({ ...(await real<typeof import('../../commands/defs/legendOfLines')>()), layLegend: vi.fn() }))

/** A bakery: two shapes in teal, one in smoke, one in a colour of its own, and a text. */
const bakery = (): ArchDocument =>
  createFromOps('Bakery', [
    ...([['Bread', 'teal'], ['Cake', 'teal'], ['Milk', 'smoke'], ['Flour', '#2f7d5b']] as const).map(([label, fill], at) => ({ op: 'addShape' as const, kind: 'box' as const, id: label.toLowerCase(), label, style: { fill }, position: { x: at * 240, z: 0 } })),
    { op: 'addShape', kind: 'text', label: 'Open at six', position: { x: 0, z: 300 } },
  ]).doc

let host: HTMLDivElement
let root: Root
const fields = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>('.legend-colours input')]
const names = (): (string | null)[] => fields().map((field) => field.getAttribute('aria-label'))
const button = (name: string): HTMLButtonElement => [...document.querySelectorAll('button')].find((one) => one.textContent === name) as HTMLButtonElement
const type = (field: HTMLInputElement, text: string): void =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
const submit = async (): Promise<void> => {
  await act(async () => void document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
}
const open = (drawing: ArchDocument): void => {
  useDoc.getState().setDocument(drawing)
  useUI.getState().openDialog('legendColours')
  act(() => root.render(<LegendColoursBody />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.mocked(layLegend).mockReset().mockResolvedValue(true)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.getState().openDialog(null)
})

describe('the window "Legend of the colours"', () => {
  it('opens with a row for each fill in use, the most worn first, and an empty field for each', () => {
    open(bakery())
    expect(names()).toEqual(['What Teal means, 2 shapes', 'What Smoke means, 1 shape', 'What #2f7d5b means, 1 shape'])
    expect(fields().map((field) => field.value)).toEqual(['', '', ''])
    expect(button(ADD).disabled).toBe(true)
  })

  it('lays the colours that have words, and closes', async () => {
    open(bakery())
    type(fields()[0], ' We bake it ')
    type(fields()[2], 'We grow it')
    expect(button(ADD).disabled).toBe(false)
    await submit()
    expect(layLegend).toHaveBeenCalledWith({ colours: [{ colour: '#1fc8b8', words: 'We bake it' }, { colour: '#2f7d5b', words: 'We grow it' }], connectors: undefined })
    expect(useUI.getState().dialog).toBeNull()
  })

  it('opens with the words of the legend that stands, a colour that no shape wears among them, and lists no fill of the legend itself', () => {
    open(applyOps(bakery(), [{ op: 'addLegend', colours: { smoke: 'We buy it', violet: 'We rent it' } }]).doc)
    expect(names()).toEqual(['What Smoke means, 1 shape', 'What Violet means, no shape', 'What Teal means, 2 shapes', 'What #2f7d5b means, 1 shape'])
    expect(fields().map((field) => field.value)).toEqual(['We buy it', 'We rent it', '', ''])
    expect(button(CHANGE).disabled).toBe(false)
  })

  it('stays open with what was typed where no legend could be laid', async () => {
    vi.mocked(layLegend).mockResolvedValue(false)
    open(bakery())
    type(fields()[0], 'We bake it')
    await submit()
    expect([useUI.getState().dialog, fields()[0].value]).toEqual(['legendColours', 'We bake it'])
  })

  it('says how many words to clear where more than twelve colours have words, and lays nothing', async () => {
    const many = createFromOps('Many', Array.from({ length: 14 }, (_, at) => ({ op: 'addShape' as const, kind: 'box' as const, label: `Tin ${at}`, style: { fill: `#0000${10 + at}` }, position: { x: at * 240, z: 0 } }))).doc
    open(many)
    for (const field of fields()) type(field, 'Tea')
    expect(document.querySelector('[role="status"]')?.textContent).toBe('A legend lists 12 colours at the most: clear the words of 2.')
    await submit()
    expect([button(ADD).disabled, vi.mocked(layLegend).mock.calls.length]).toEqual([true, 0])
  })
})
