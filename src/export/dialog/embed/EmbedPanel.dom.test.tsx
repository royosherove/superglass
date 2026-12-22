// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BLOCK_BOUND } from '../../../embed/block/blockForm'
import { blockPage } from '../../../embed/block/blockPage'
import { HOSTILE } from '../../../embed/block/blockTestkit'
import { makeBlock } from '../../../embed/block/makeBlock'
import { SHAPES_BOUND } from '../../../embed/viewer/stillBound'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { COPIED, NOT_COPIED } from '../../../ui/kit/useCopy'
import { downloadBlob, exportFileName } from '../../download'
import { FIELDS_AT_REST, fieldsAsk, VIEW_CHOICES } from './embedFields'
import { EmbedPanel } from './EmbedPanel'
import { useEmbedRow } from './embedRow'
import { embedSaid, FIELD_SHOWS } from './embedSaid'
import type { EmbedMade } from './embedSaid'
import { EMBED_STACK, EMBED_WORDS } from './embedWords'

/** Whether the viewer is published, as a row sets it. The rows of the panel of a published viewer run with it true. */
const viewer = vi.hoisted(() => ({ published: true }))
vi.mock('../../../embed/block/blockAddress.mjs', async (original) => ({
  ...(await original<typeof import('../../../embed/block/blockAddress.mjs')>()),
  get VIEWER_IS_PUBLISHED() {
    return viewer.published
  },
}))
vi.mock('../../download', async (original) => ({ ...(await original<typeof import('../../download')>()), downloadBlob: vi.fn() }))
vi.mock('../../../embed/block/makeBlock', async (original) => {
  const real = await original<typeof import('../../../embed/block/makeBlock')>()
  return { ...real, makeBlock: vi.fn(real.makeBlock) }
})

/** The panel of the row Embed in HTML as a window draws it: the stack of the block and its two parts, what a press copies, and the page that is saved. */

let host: HTMLDivElement
let root: Root
/** What the clipboard of the test holds, and whether it takes a text. */
let clipboard: { held: string | null; takes: boolean }

/** A made-up drawing of two shapes, with a name of so many letters. */
function quay(name = 'Quay at dawn'): ArchDocument {
  const doc = createDocument(name)
  for (const id of ['crane', 'barge']) doc.nodes[id] = createNode({ id, kind: 'box', layerId: doc.layers[0].id })
  return doc
}

function draw(doc: ArchDocument): EmbedMade {
  act(() => useDoc.setState({ doc }))
  act(() => root.render(<EmbedPanel />))
  return embedSaid(doc) as EmbedMade
}

const field = () => host.querySelector<HTMLElement>(`[aria-label="${EMBED_WORDS.field}"]`)
/** The three buttons that copy, in the order of the stack, then the one that saves a page: the choices of Opens in are buttons too, and are asked for apart. */
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button:not([role="radio"])')]
const choices = () => [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
/** The sentences of the panel, without what stands under a field. */
const sentences = () => [...host.querySelectorAll('p:not(.k-field__hint)')].map((p) => p.textContent)
const height = () => host.querySelector<HTMLInputElement>('input[type="text"]')!
const underHeight = () => host.querySelector('.k-field__hint')
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
/** Types a text into Height, as a person does: the field holds it at once. */
const type = (text: string) =>
  act(() => {
    setValue.call(height(), text)
    height().dispatchEvent(new Event('input', { bubbles: true }))
  })
const button = (index: number) => buttons()[index]
const press = async (index: number) => {
  await act(async () => {
    button(index).click()
    await Promise.resolve()
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  clipboard = { held: null, takes: true }
  const writeText = (text: string): Promise<void> => {
    if (!clipboard.takes) return Promise.reject(new Error('refused'))
    clipboard.held = text
    return Promise.resolve()
  }
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  Element.prototype.scrollIntoView ??= () => {}
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  window.getSelection()?.removeAllRanges()
  useEmbedRow.getState().rest()
  viewer.published = true
  vi.mocked(makeBlock).mockClear()
  vi.mocked(downloadBlob).mockClear()
})

describe('the panel of the block', () => {
  it('says its lead and its two sentences, then draws the block as its div and its script line in a field with a name', () => {
    const made = draw(quay())
    expect(sentences().slice(0, 3)).toEqual([EMBED_WORDS.lead, EMBED_WORDS.loads, EMBED_WORDS.holds])
    expect([...field()!.querySelectorAll('code')].map((part) => part.textContent)).toEqual([made.div, made.scriptLine])
    expect([field()!.getAttribute('role'), field()!.getAttribute('aria-readonly'), field()!.tabIndex]).toEqual(['textbox', 'true', 0])
    expect(buttons().map((one) => one.textContent)).toEqual([...EMBED_STACK.map((card) => card.copy), EMBED_WORDS.savePage])
  })

  it('copies with each button its part to the letter, and the button says so', async () => {
    const made = draw(quay())
    for (const [index, part] of [made.block, made.div, made.scriptLine].entries()) {
      await press(index)
      expect(clipboard.held).toBe(part)
      expect(button(index).textContent).toBe(COPIED)
    }
  })

  it('selects the part of a button where the clipboard refuses, and says the sentence of the kit', async () => {
    const made = draw(quay())
    clipboard.takes = false
    for (const [index, part] of [`${made.div}${made.scriptLine}`, made.div, made.scriptLine].entries()) {
      await press(index)
      expect(window.getSelection()!.toString()).toBe(part)
      expect(button(index).textContent).toBe(NOT_COPIED.selected)
    }
    expect(clipboard.held).toBeNull()
  })

  it('draws the lines that hold under the stack, before what is said of the page', () => {
    const doc = quay()
    doc.files = { f_gull: { name: 'gull.png', type: 'image/png', bytes: 5120, hash: '7'.repeat(64) } }
    doc.nodes.crane = { ...doc.nodes.crane, file: 'f_gull' }
    const made = draw(doc)
    expect(made.lines).toHaveLength(1)
    expect(sentences().slice(3)).toEqual([...EMBED_STACK.map((card) => card.goes), ...made.lines, EMBED_WORDS.pageIs])
  })
})

describe('the stack of the panel', () => {
  const cards = () => [...host.querySelectorAll<HTMLElement>('.xd__embed-card')]

  it('stands in the order of a page: each card with its number, its name, where it goes, its own field and its own button', () => {
    const made = draw(quay())
    const drawn = cards().map((card) => ({
      number: card.querySelector('.xd__embed-number')?.textContent ?? null,
      name: card.querySelector('.xd__embed-name')!.textContent,
      goes: card.querySelector('.xd__embed-goes')!.textContent,
      field: card.querySelector('[role="textbox"]')!.getAttribute('aria-label'),
      text: card.querySelector('[role="textbox"]')!.textContent,
      button: card.querySelector('button')!.textContent,
    }))
    const stack = EMBED_STACK.map((card) => ({
      number: card.number === null ? null : String(card.number),
      name: card.name,
      goes: card.goes,
      field: card.field,
      text: card.part === 'block' ? `${made.div}${made.scriptLine}` : made[card.part],
      button: card.copy,
    }))
    expect(drawn).toEqual(stack)
  })

  it('draws a small page beside it that marks the places of the numbered parts in their order, for the eye alone', () => {
    draw(quay())
    const sheet = host.querySelector('.xd__embed-sheet')!
    expect(sheet.getAttribute('aria-hidden')).toBe('true')
    expect([...sheet.querySelectorAll('.xd__embed-number')].map((mark) => mark.textContent)).toEqual(['1', '2'])
    expect(sheet.querySelectorAll('img, svg, canvas, button, [tabindex]')).toHaveLength(0)
  })
})

describe('the button that saves a whole page', () => {
  const save = () => button(3)
  const textOf = (blob: Blob) =>
    new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(blob)
    })
  const saved = async (): Promise<[text: string, name: string, type: string]> => {
    act(() => save().click())
    const [blob, name] = vi.mocked(downloadBlob).mock.calls.at(-1)!
    return [await textOf(blob), name, blob.type]
  }

  it('hands the browser the page of the block, named after the drawing with the ending of a page', async () => {
    const made = draw(quay())
    expect([save().textContent, save().disabled]).toEqual([EMBED_WORDS.savePage, false])
    expect(await saved()).toEqual([blockPage('Quay at dawn', made.block), exportFileName('Quay at dawn', 'html'), 'text/html'])
    expect(downloadBlob).toHaveBeenCalledTimes(1)
  })

  it('saves the block with the options of the two fields', async () => {
    const doc = quay()
    draw(doc)
    act(() => choices()[2].click())
    type('480')
    const made = embedSaid(doc, { view: '3d', height: 480 }) as EmbedMade
    expect((await saved())[0]).toBe(blockPage('Quay at dawn', made.block))
  })

  it('rests where the drawing has no block, with the sentence that says why', () => {
    draw(quay('k'.repeat(BLOCK_BOUND)))
    expect([save().disabled, host.querySelectorAll('[role="alert"]').length]).toEqual([true, 1])
    act(() => save().click())
    expect(downloadBlob).not.toHaveBeenCalled()
  })

  it('has one sentence beside it, the last of the panel', () => {
    draw(quay())
    expect([sentences().at(-1), [...save().parentElement!.querySelectorAll('p')].map((p) => p.textContent)]).toEqual([EMBED_WORDS.pageIs, [EMBED_WORDS.pageIs]])
  })
})

describe('the two fields of the panel', () => {
  it('stand between the sentences and the block: Opens in on the view of the diagram itself, and Height empty', () => {
    draw(quay())
    expect([...host.querySelectorAll('.k-field__label')].map((label) => label.textContent)).toEqual([EMBED_WORDS.opensIn, EMBED_WORDS.height])
    expect(choices().map((choice) => [choice.textContent, choice.getAttribute('aria-checked')])).toEqual(VIEW_CHOICES.map((choice, index) => [choice.label, String(index === 0)]))
    expect([height().value, underHeight()!.textContent]).toEqual(['', fieldsAsk(FIELDS_AT_REST).underHeight!.says])
    const places = [...host.querySelectorAll('p:not(.k-field__hint), .k-field, [role="textbox"]')].map((part) => part.className.split(' ')[0])
    expect(places).toEqual(['xd__lead', 'xd__embed-says', 'xd__embed-says', 'k-field', 'k-field', ...EMBED_STACK.flatMap(() => ['xd__embed-goes', 'xd__embed-field']), 'xd__embed-says'])
  })

  it('write a chosen view and a typed height into the block: the field draws it and the buttons copy it', async () => {
    const doc = quay()
    const bare = draw(doc)
    act(() => choices()[2].click())
    type('480')
    const made = embedSaid(doc, { view: '3d', height: 480 }) as EmbedMade
    expect(made.div).not.toBe(bare.div)
    expect([field()!.textContent, underHeight()]).toEqual([`${made.div}${made.scriptLine}`, null])
    await press(0)
    expect(clipboard.held).toBe(made.block)
    await press(1)
    expect(clipboard.held).toBe(made.div)
  })

  it('say a height outside its bounds under the field, and the block is written without it', async () => {
    const bare = draw(quay())
    type('4001')
    expect(underHeight()!.textContent).toBe(fieldsAsk({ ...FIELDS_AT_REST, height: '4001' }).underHeight!.says)
    expect([height().value, height().getAttribute('aria-invalid'), height().getAttribute('aria-describedby')]).toEqual(['4001', 'true', underHeight()!.id])
    expect(field()!.textContent).toBe(`${bare.div}${bare.scriptLine}`)
    await press(0)
    expect(clipboard.held).toBe(bare.block)
  })

  it('stand with a height in the store that is no text: it is read as an empty field and the block is drawn', () => {
    const made = draw(quay())
    act(() => useEmbedRow.getState().fill({ height: 480 as unknown as string }))
    expect(underHeight()!.textContent).toBe(fieldsAsk(FIELDS_AT_REST).underHeight!.says)
    expect(field()!.textContent).toBe(made.div + made.scriptLine)
  })

  it('bring what is said of a refused height into sight, once for as long as it is said, and nothing for a height that is written', () => {
    draw(quay())
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    type('480')
    expect(scrolled).not.toHaveBeenCalled()
    type('4001')
    type('40011')
    expect(scrolled).toHaveBeenCalledTimes(1)
    expect((scrolled.mock.contexts[0] as Element).contains(underHeight())).toBe(true)
    scrolled.mockRestore()
  })

  it('rest where the drawing has no block', () => {
    draw(quay('k'.repeat(BLOCK_BOUND)))
    expect([choices().map((choice) => choice.disabled), height().disabled]).toEqual([[true, true, true], true])
  })
})

describe('a drawing past what the embedded viewer draws', () => {
  it('is said in one sentence above the block, and the block is shown and copied all the same', async () => {
    const doc = quay()
    for (let index = 0; index <= SHAPES_BOUND; index++) doc.nodes[`buoy_${index}`] = createNode({ id: `buoy_${index}`, kind: 'box', layerId: doc.layers[0].id, x: index })
    const made = draw(doc)
    const places = [...host.querySelectorAll('p:not(.k-field__hint), .k-field, [role="textbox"]')].map((part) => [part.className.split(' ')[0], part.textContent])
    expect(places.slice(3, 7).map(([place]) => place)).toEqual(['k-field', 'k-field', 'xd__embed-says', 'xd__embed-goes'])
    expect(places[5][1]).toBe(EMBED_WORDS.pastViewer)
    await press(0)
    expect(clipboard.held).toBe(made.block)
  })

  it('is not said of a small drawing', () => {
    draw(quay())
    expect(sentences()).not.toContain(EMBED_WORDS.pastViewer)
  })
})

describe('the panel while the viewer is not published', () => {
  const save = () => button(3)

  beforeEach(() => {
    viewer.published = false
  })

  it('says so at its head, in the place of the sentence that says where the viewer is loaded from', () => {
    draw(quay())
    expect(sentences().slice(0, 3)).toEqual([EMBED_WORDS.lead, EMBED_WORDS.notYet, EMBED_WORDS.holds])
    expect(sentences()).not.toContain(EMBED_WORDS.loads)
  })

  it('says by the button that saves a page that the page shows no diagram, as the one sentence there and the last of the panel', () => {
    draw(quay())
    expect([sentences().at(-1), [...save().parentElement!.querySelectorAll('p')].map((p) => p.textContent)]).toEqual([EMBED_WORDS.pageNotYet, [EMBED_WORDS.pageNotYet]])
    expect(sentences()).not.toContain(EMBED_WORDS.pageIs)
  })

  it('says both as the sentences that they stand for are said: no alert, no icon, no class of their own', () => {
    draw(quay())
    const said = [...host.querySelectorAll('p')].filter((p) => [EMBED_WORDS.notYet, EMBED_WORDS.pageNotYet].includes(p.textContent as never))
    expect(said.map((p) => [p.className, p.children.length, p.getAttribute('role')])).toEqual(Array(2).fill(['xd__embed-says', 0, null]))
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(0)
  })

  it('leaves every button live: the block is copied and the page is saved as they are', async () => {
    const made = draw(quay())
    expect(buttons().map((one) => one.disabled)).toEqual([false, false, false, false])
    await press(0)
    expect(clipboard.held).toBe(made.block)
    act(() => save().click())
    expect(downloadBlob).toHaveBeenCalledTimes(1)
  })
})

describe('a block longer than the field shows', () => {
  it('is cut in the field and whole in the clipboard', async () => {
    const made = draw(quay('k'.repeat(FIELD_SHOWS * 3)))
    const drawn = field()!.textContent
    expect(drawn.length).toBeLessThan(FIELD_SHOWS + 400)
    expect(drawn).toContain('letters in the middle are not shown here. The button copies all of it.')
    expect([drawn.startsWith(made.div.slice(0, FIELD_SHOWS / 2)), drawn.endsWith(made.scriptLine)]).toEqual([true, true])
    await press(0)
    expect(clipboard.held).toBe(made.block)
    await press(1)
    expect(clipboard.held).toBe(made.div)
  })

  it('is never taken for the block: a refused copy selects nothing and says that the browser did not allow it', async () => {
    const made = draw(quay('k'.repeat(FIELD_SHOWS * 3)))
    clipboard.takes = false
    for (const index of [0, 1]) {
      await press(index)
      expect([window.getSelection()!.toString(), button(index).textContent]).toEqual(['', NOT_COPIED.refused])
    }
    await press(2)
    expect([window.getSelection()!.toString(), button(2).textContent]).toEqual([made.scriptLine, NOT_COPIED.selected])
  })
})

describe('a drawing past the bound of a block', () => {
  it('shows no block: the sentence stands as an alert and every button rests', async () => {
    const said = embedSaid(quay('k'.repeat(BLOCK_BOUND)))
    draw(quay('k'.repeat(BLOCK_BOUND)))
    expect(host.querySelectorAll('[role="textbox"]')).toHaveLength(0)
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('refused' in said ? said.refused : '')
    expect(buttons().map((one) => one.disabled)).toEqual([true, true, true, true])
    await press(0)
    expect(clipboard.held).toBeNull()
  })
})

describe('the cost of the block', () => {
  it('is one call of the maker for twenty drawings of the panel over one document, and one more when the document changes', () => {
    act(() => useDoc.setState({ doc: quay() }))
    for (let again = 0; again < 20; again++) act(() => root.render(<EmbedPanel />))
    expect(makeBlock).toHaveBeenCalledTimes(1)
    act(() => useDoc.setState({ doc: quay('Quay at dusk') }))
    expect(makeBlock).toHaveBeenCalledTimes(2)
    expect(field()!.textContent).toContain('Quay at dusk')
  })

  it('is one more call for an option that changes, and none while the height that is typed is none that a block takes', () => {
    act(() => useDoc.setState({ doc: quay() }))
    act(() => root.render(<EmbedPanel />))
    for (const typed of ['6', '64']) type(typed)
    expect(makeBlock).toHaveBeenCalledTimes(1)
    type('640')
    expect(makeBlock).toHaveBeenCalledTimes(2)
    act(() => choices()[1].click())
    expect(makeBlock).toHaveBeenCalledTimes(3)
    expect(makeBlock).toHaveBeenLastCalledWith(expect.anything(), { view: '2d', height: 640 })
  })
})

describe('names of a stranger in the drawing', () => {
  it.each(HOSTILE)('%s: the field holds the block as text alone, and a press copies it whole', async (_what, text) => {
    const doc = quay(text)
    doc.nodes.crane = { ...doc.nodes.crane, label: text }
    const made = draw(doc)
    expect(field()!.querySelectorAll('*')).toHaveLength(2)
    expect(field()!.textContent).toBe(`${made.div}${made.scriptLine}`)
    expect(host.querySelectorAll('img, script, iframe, a')).toHaveLength(0)
    await press(0)
    expect(clipboard.held).toBe(made.block)
  })
})
