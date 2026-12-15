// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readIconSet } from '../../../art/check'
import { shapeThemes } from '../../../art/registry'
import { DRAWABLE } from '../../../art/testing/setSizes'
import blueprintGrammar from '../../../extend/icons/examples/blueprint-grammar.superglass-ext.json'
import blueprintPictures from '../../../extend/icons/examples/blueprint-pictures.superglass-ext.json'
import blueprint from '../../../extend/icons/examples/blueprint.superglass-ext.json'
import { Sheet } from './Sheet'

/** The sheet: a set tried on every concept, and nothing added by looking. */

/** An example's content as the door reads it. */
const read = (example: { content: unknown }) => readIconSet(example.content).content!
const cells = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[data-icons-sheet-body] [data-concept]')]
const button = (name: string): HTMLButtonElement => [...document.querySelectorAll('button')].find((one) => one.textContent === name)!

let host: HTMLDivElement
let root: Root
const answers = { onClose: vi.fn(), onNotNow: vi.fn(), onAdd: vi.fn() }

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.clearAllMocks()
})

describe('the sheet of an icon set', () => {
  it('draws every concept a set can draw on the dark and the light ground, and tells the set\'s own pictures from what stands in', () => {
    const sets = shapeThemes().length
    act(() => root.render(<Sheet name="Blueprint" content={read(blueprint)} {...answers} />))
    expect(document.body.textContent).toContain(`12 pictures of its own, ${DRAWABLE - 12} from its grammar. Nothing is added by looking.`)
    expect(cells()).toHaveLength(DRAWABLE)
    expect(cells().filter((cell) => cell.hasAttribute('data-own'))).toHaveLength(12)
    for (const cell of cells().slice(0, 20)) expect([...cell.querySelectorAll<HTMLElement>('[data-ground]')].map((ground) => ground.dataset.ground)).toEqual(['blueprint', 'paper'])
    // Drawn from its content alone: the registry has no set more.
    expect(shapeThemes()).toHaveLength(sets)
  })

  it('leaves the set\'s own pictures with the switch "Only its own pictures"', () => {
    act(() => root.render(<Sheet name="Blueprint" content={read(blueprint)} {...answers} />))
    act(() => document.querySelector<HTMLInputElement>('[role="dialog"] input[type="checkbox"]')!.click())
    expect(cells()).toHaveLength(12)
    expect(cells().every((cell) => cell.hasAttribute('data-own'))).toBe(true)
  })

  it('says "from Icon tiles" of a set with no grammar, and "0 pictures of its own" of a grammar alone', () => {
    act(() => root.render(<Sheet name="Blueprint pictures" content={read(blueprintPictures)} {...answers} />))
    expect(document.body.textContent).toContain(`12 pictures of its own, ${DRAWABLE - 12} from Icon tiles.`)
    expect(cells()).toHaveLength(DRAWABLE)
    act(() => root.render(<Sheet name="Blueprint grammar" content={read(blueprintGrammar)} {...answers} />))
    expect(document.body.textContent).toContain(`0 pictures of its own, ${DRAWABLE} from its grammar.`)
    expect(cells().filter((cell) => cell.hasAttribute('data-own'))).toHaveLength(0)
  })

  it('carries the two answers', () => {
    act(() => root.render(<Sheet name="Blueprint" content={read(blueprint)} {...answers} />))
    act(() => button('Add to my app').click())
    act(() => button('Not now').click())
    expect(answers.onAdd).toHaveBeenCalledTimes(1)
    expect(answers.onNotNow).toHaveBeenCalledTimes(1)
  })
})
