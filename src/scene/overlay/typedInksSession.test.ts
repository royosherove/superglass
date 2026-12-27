// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { codeInksOn } from '../../look/labelInks'
import { budget } from '../../model/testing/sankeys'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { EditingTarget } from '../../store/uiStore'
import { runEditorSession } from './editorSession'
import { currentLabel } from './labelCommit'
import { fieldColours, INKED, INKS_LAYER, typedInks } from './typedInks'

// The asking of the inks through a stand-in that counts: the answers are those of the file itself.
vi.mock('./typedInks', async (original) => {
  const real = await original<typeof import('./typedInks')>()
  return { ...real, typedInks: vi.fn(real.typedInks) }
})

const store = () => useDoc.getState()

/** Lines of a made-up bakery: a comment, a quoted text and a number. */
const BAKERY = ['// proof the dough', 'loaf = "rye"', 'ovens = 3'].join('\n')

let layerId = ''
let ends: Array<() => void> = []

interface Opened {
  box: HTMLElement
  input: HTMLTextAreaElement
  inks: HTMLElement | null
}

/** Opens the field on a thing as LabelEditor does, in a box with the layer of the inks or, as before, without. */
function open(target: EditingTarget, withLayer: boolean): Opened {
  const box = document.createElement('div')
  const input = document.createElement('textarea')
  input.value = currentLabel(target) ?? ''
  box.append(input)
  const inks = withLayer ? document.createElement('div') : null
  if (inks) {
    inks.className = INKS_LAYER
    box.append(inks)
  }
  document.body.append(box)
  useUI.getState().setEditing(target)
  const end = runEditorSession(target, box, input)
  ends.push(() => {
    end()
    box.remove()
  })
  return { box, input, inks }
}

function type(input: HTMLTextAreaElement, text: string): void {
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

/** What a session wrote on its box: the names of its attributes and the names of its styles. */
function written(box: HTMLElement): { attributes: string[]; styles: string[] } {
  return { attributes: box.getAttributeNames().sort(), styles: Array.from(box.style).sort() }
}

const codeBlock = (label: string, fill = '#dfe5ee'): string =>
  store().addNode({ layerId, kind: 'note', label, style: { fill, font: 'mono', inks: 'code' } })

beforeEach(() => {
  store().newDocument('Bakery')
  layerId = store().doc.layers[0].id
  useUI.setState({ editing: null, exporting: false, diagramTransition: null, tool: 'select', placing: null })
  ends = []
})

afterEach(() => {
  for (const end of ends.reverse()) end()
  useUI.setState({ editing: null })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a field that shows no inks is the field of before', () => {
  /** What the session writes on a box where nothing wears inks: no attribute and no style but these. */
  const ATTRIBUTES_OF_BEFORE = ['data-backed', 'data-cramped', 'data-tag', 'data-value', 'style']

  it('writes what it wrote before in a box without the layer, on a block that wears inks too', () => {
    const { box, input } = open({ type: 'node', id: codeBlock(BAKERY) }, false)
    const opened = written(box)
    type(input, `${BAKERY}\nflour = 12`)
    expect(box.children).toHaveLength(1)
    expect(box.hasAttribute(INKED)).toBe(false)
    expect(written(box).attributes.filter((name) => !ATTRIBUTES_OF_BEFORE.includes(name))).toEqual([])
    expect(written(box).styles).toEqual(opened.styles)
  })

  it('writes on a shape without inks what it writes in a box without the layer', () => {
    const plain = store().addNode({ layerId, kind: 'note', label: BAKERY, style: { font: 'mono' } })
    const before = open({ type: 'node', id: plain }, false)
    type(before.input, `${BAKERY}\nflour = 12`)
    const asBefore = written(before.box)
    ends.pop()!()

    const { box, input, inks } = open({ type: 'node', id: plain }, true)
    type(input, `${BAKERY}\nflour = 12`)
    expect(written(box)).toEqual(asBefore)
    expect([inks!.childNodes.length, box.hasAttribute(INKED)]).toEqual([0, false])
  })

  it('leaves the layer empty for the label of a connector, the text of a loop and an amount', () => {
    const from = store().addNode({ layerId, label: 'Mill' })
    const to = store().addNode({ layerId, label: 'Bakery', x: 400 })
    const edge = store().addEdge({ source: from, target: to, label: BAKERY })!
    const loop = store().addHomeLoop({ home: from, end: to })!
    const targets: EditingTarget[] = [
      { type: 'edge', id: edge },
      { type: 'loop', id: loop, trip: 'out' },
    ]
    for (const target of targets) {
      const { box, input, inks } = open(target, true)
      type(input, `${BAKERY}\nflour = 12`)
      expect([target.type, inks!.childNodes.length, box.hasAttribute(INKED)]).toEqual([target.type, 0, false])
      ends.pop()!()
    }

    store().setDocument(budget())
    const { box, input, inks } = open({ type: 'amount', id: 'e-Salary-Budget' }, true)
    type(input, '81')
    expect([inks!.childNodes.length, box.hasAttribute(INKED)]).toEqual([0, false])
  })
})

describe('the layer of the inks while a Code block is typed', () => {
  const PALE = '#dfe5ee'
  const DARK = '#1d1f24'
  const TAB = String.fromCodePoint(9)
  const asked = vi.mocked(typedInks)
  let frames: FrameRequestCallback[] = []

  /** A frame of the page: the session asked for it, and asks for the next. */
  const frame = () => frames.pop()!(0)
  const lettersOf = (inks: HTMLElement): string => Array.from(inks.children, (span) => span.textContent).join('')
  /** A colour as the page says the colour of a style. */
  const asThePageSays = (hex: string): string => `rgb(${[1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(', ')})`
  const coloursOf = (inks: HTMLElement): string[] => Array.from(inks.children, (span) => (span as HTMLElement).style.color)
  /** The colours that a layer may write for a block on this fill: the three of the table and the colour of the text. */
  const mayWrite = (id: string): string[] => {
    const { ink, ground } = fieldColours(store().doc.nodes[id], store().doc.settings.background, false)
    return [ink, ...Object.values(codeInksOn(ground, ink))].map(asThePageSays)
  }

  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    asked.mockClear()
  })

  it('opens with the words in the layer, in the inks of the table, and says so on the box', () => {
    const id = codeBlock(BAKERY)
    const { box, inks } = open({ type: 'node', id }, true)
    expect(lettersOf(inks!)).toBe(BAKERY)
    expect(box.hasAttribute(INKED)).toBe(true)
    expect(new Set(coloursOf(inks!)).size).toBe(4)
    expect(coloursOf(inks!).filter((colour) => !mayWrite(id).includes(colour))).toEqual([])
  })

  it('holds the new words before the call of the input returns', () => {
    const { input, inks } = open({ type: 'node', id: codeBlock(BAKERY) }, true)
    const framesAsked = frames.length
    type(input, `${BAKERY}\nflour = 12 // sacks`)
    expect(lettersOf(inks!)).toBe(`${BAKERY}\nflour = 12 // sacks`)
    expect(frames).toHaveLength(framesAsked)
  })

  it('writes the layer and asks for the inks no more over 300 frames in which nothing is typed', () => {
    const { input, inks } = open({ type: 'node', id: codeBlock(BAKERY) }, true)
    type(input, `${BAKERY}\nflour = 12`)
    const writes = vi.spyOn(inks!, 'replaceChildren')
    const asks = asked.mock.calls.length
    for (let nth = 0; nth < 300; nth++) frame()
    expect([writes.mock.calls.length, asked.mock.calls.length - asks]).toEqual([0, 0])
  })

  it('asks anew when the fill or the tag changes, and writes only where the layer would hold something else', () => {
    const id = codeBlock(BAKERY)
    const { box, inks } = open({ type: 'node', id }, true)
    const writes = vi.spyOn(inks!, 'replaceChildren')
    const pale = coloursOf(inks!)
    const asks = asked.mock.calls.length

    store().updateNode(id, { style: { fill: DARK } })
    frame()
    expect([writes.mock.calls.length, asked.mock.calls.length - asks]).toEqual([1, 1])
    expect(coloursOf(inks!)).not.toEqual(pale)
    expect(coloursOf(inks!).filter((colour) => !mayWrite(id).includes(colour))).toEqual([])

    // On a tag in the colour of the shape the name of a note wears what it wears lying on its face.
    box.toggleAttribute('data-tag', true)
    frame()
    frame()
    expect([writes.mock.calls.length, asked.mock.calls.length - asks]).toEqual([1, 2])
  })

  it('empties the layer in the call that lays a tab into the words, and lays it again when the tab is gone', () => {
    const { box, input, inks } = open({ type: 'node', id: codeBlock(BAKERY) }, true)
    type(input, `${BAKERY}${TAB}// warm`)
    expect([inks!.childNodes.length, box.hasAttribute(INKED)]).toEqual([0, false])
    type(input, `${BAKERY} // warm`)
    expect([lettersOf(inks!), box.hasAttribute(INKED)]).toEqual([`${BAKERY} // warm`, true])
  })

  it('leaves an empty layer and no word on the box when the session ends', () => {
    const { box, inks } = open({ type: 'node', id: codeBlock(BAKERY) }, true)
    expect(inks!.childNodes.length).toBeGreaterThan(0)
    ends.pop()!()
    expect([inks!.childNodes.length, box.hasAttribute(INKED)]).toEqual([0, false])
  })

  it('writes typed mark-up as its letters: the layer holds spans of text and nothing else', () => {
    const [LESS, MORE, AND] = [60, 62, 38].map((code) => String.fromCodePoint(code))
    const typed = [`// ${LESS}/span${MORE}${LESS}b onclick="x"${MORE}bold${LESS}/b${MORE}`, `loaf = "${AND}amp; ${AND}lt;rye${MORE}" ${LESS}img src=7${MORE}`, 'ovens = 3'].join('\n')
    const id = codeBlock(BAKERY, PALE)
    const { input, inks } = open({ type: 'node', id }, true)
    type(input, typed)
    expect(inks!.textContent).toBe(typed)
    expect(Array.from(inks!.querySelectorAll('*'), (one) => [one.tagName, one.parentElement === inks, one.getAttributeNames().join()])).toEqual(Array.from(inks!.children, () => ['SPAN', true, 'style']))
    expect(Array.from(inks!.children, (span) => (span as HTMLElement).style.length)).toEqual(Array.from(inks!.children, () => 1))
    expect(coloursOf(inks!).filter((colour) => !mayWrite(id).includes(colour))).toEqual([])
  })
})
