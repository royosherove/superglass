import { describe, expect, it } from 'vitest'
import { lookGround, LOOKS } from '../look/palette'
import { canvasGradientSays } from '../look/words'
import { BACKGROUNDS, createDocument } from '../model/defaults'
import { canvasRun, FILL_DIRECTION_USUAL, withCanvasRun, withoutCanvasRun } from '../model/fillRun'
import type { FillDirection } from '../model/fillRun'
import type { ArchDocument, DocSettings } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * A gradient of the canvas by the operation `setSettings`: the two colours and the direction are three fields of
 * it. Every laying goes through the writer of the canvas and every taking off through its remover
 * (../model/fillRun.ts), so the settings are key for key what those two leave.
 */

const MIST = '#e8eef4'
const RUN_WORDS = ['backgroundFrom', 'backgroundTo', 'backgroundDirection'] as const

/** A drawing whose canvas is one colour. */
function drawing(background: string = MIST): ArchDocument {
  const doc = createDocument('Canvas')
  return { ...doc, settings: { ...doc.settings, background } }
}

/** A drawing whose canvas shows a gradient. */
function running(direction?: FillDirection): ArchDocument {
  const doc = drawing()
  return { ...doc, settings: withCanvasRun(doc.settings, { from: '#12355b', to: '#f4a261', direction }) }
}

const settingsAfter = (doc: ArchDocument, ...ops: object[]): DocSettings => applyOps(doc, ops.map((op) => ({ op: 'setSettings', ...op }))).doc.settings
const said = (doc: ArchDocument, op: object): string | undefined => applyOps(doc, [{ op: 'setSettings', ...op }]).results[0].say

/** What the door answers an operation that it refuses, without the place and the name of the operation in front. */
function refused(doc: ArchDocument, op: object): string {
  const before = JSON.stringify(doc)
  const message = refusal(doc, { op: 'setSettings', ...op })
  expect(JSON.stringify(doc)).toBe(before)
  const head = 'ops[0] (setSettings): '
  expect(message.startsWith(head)).toBe(true)
  return message.slice(head.length)
}

const colourOf = (id: string): string => BACKGROUNDS.find((ready) => ready.id === id)?.color ?? 'no such ready colour'

/** What is sent at each end and which way, and the two ends as the settings then hold them. */
const LAID: ReadonlyArray<[name: string, from: string, to: string, direction: FillDirection | undefined, first: string, last: string]> = [
  ['six digits', '#12355b', '#f4a261', undefined, '#12355b', '#f4a261'],
  ['three digits', '#1a5', '#fd8', 'right', '#1a5', '#fd8'],
  ['capitals', '#0B3C5D', '#D9B310', 'up', '#0B3C5D', '#D9B310'],
  ['blanks round them', '  #328cc1 ', '\t#fff\n', 'left', '#328cc1', '#fff'],
  ['the id of a ready colour', 'paper', ' Graphite ', undefined, colourOf('paper'), colourOf('graphite')],
  ['down sent', 'BLUEPRINT', '#7fb7be', 'down', colourOf('blueprint'), '#7fb7be'],
]

describe('setSettings lays a gradient on a canvas of one colour', () => {
  it.each(LAID)('%s: the settings are those that the writer of the canvas gives, key for key and as text', (_name, from, to, direction, first, last) => {
    const doc = drawing()
    const wanted = withCanvasRun(doc.settings, { from: first, to: last, direction: direction ?? FILL_DIRECTION_USUAL })
    const after = settingsAfter(doc, { backgroundFrom: from, backgroundTo: to, ...(direction && { backgroundDirection: direction }) })
    expect(after).toEqual(wanted)
    expect(JSON.stringify(after)).toBe(JSON.stringify(wanted))
    expect(canvasRun(after)?.direction).toBe(direction ?? FILL_DIRECTION_USUAL)
    expect(after.backgroundFrom).toBe(first)
    expect(after.backgroundTo).toBe(last)
  })

  it.each(LAID)('%s: a file keeps what was laid, and says no repair', (_name, from, to, direction) => {
    const laid = applyOps(drawing(), [{ op: 'setSettings', backgroundFrom: from, backgroundTo: to, ...(direction && { backgroundDirection: direction }) }]).doc
    const text = serializeDocument(laid)
    const read = parseDocument(JSON.parse(text))
    expect(read.warnings).toEqual([])
    expect(serializeDocument(read.doc)).toBe(text)
    expect(canvasRun(read.doc.settings)).toEqual(canvasRun(laid.settings))
  })

  it('the answer names the canvas colour that the app wrote, as six digits', () => {
    const doc = drawing()
    const answer = said(doc, { backgroundFrom: '#000', backgroundTo: 'white' })
    const middle = settingsAfter(doc, { backgroundFrom: '#000', backgroundTo: 'white' }).background
    expect(middle).toMatch(/^#[0-9a-f]{6}$/)
    expect(answer).toBe(`A gradient was laid on the canvas: its "background" is now the middle of the two colours, ${middle}, written by the app.`)
    expect(answer).toBe(canvasGradientSays.laid(middle))
  })

  it('ends that the canvas no longer draws are written over, and a direction that stood unseen goes off', () => {
    const stale = { ...running('left').settings, background: '#345678' }
    expect(canvasRun(stale)).toBeUndefined()
    const after = settingsAfter({ ...drawing(), settings: stale }, { backgroundFrom: '#345678', backgroundTo: '#89abcd' })
    expect(after).toEqual(withCanvasRun(stale, { from: '#345678', to: '#89abcd', direction: FILL_DIRECTION_USUAL }))
    expect(after.backgroundDirection).toBeUndefined()
  })
})

describe('setSettings changes a gradient that the canvas shows', () => {
  it.each(['down', 'right', 'up', 'left'] as const)('a direction alone turns it %s, as an arrow of the row Canvas colour', (direction) => {
    const doc = running('right')
    const { backgroundFrom, backgroundTo } = doc.settings
    const after = settingsAfter(doc, { backgroundDirection: direction })
    expect(after).toEqual(withCanvasRun(doc.settings, { from: backgroundFrom ?? '', to: backgroundTo ?? '', direction }))
    expect(after.background).toBe(doc.settings.background)
    expect(canvasRun(after)?.direction).toBe(direction)
    expect(said(doc, { backgroundDirection: direction })).toBe(`The gradient of the canvas now runs ${direction}ward.`)
  })

  it('both colours with one of them changed leave what a colour field of the row leaves: the direction stays', () => {
    const doc = running('up')
    const after = settingsAfter(doc, { backgroundFrom: doc.settings.backgroundFrom, backgroundTo: '#2a9d8f' })
    expect(after).toEqual(withCanvasRun(doc.settings, { from: doc.settings.backgroundFrom ?? '', to: '#2a9d8f' }))
    expect(after.backgroundDirection).toBe('up')
    expect(canvasRun(after)?.direction).toBe('up')
  })
})

describe('setSettings takes the gradient off the canvas by null at backgroundTo', () => {
  it('a gradient that the canvas shows: the canvas has its first colour again and the settings of before', () => {
    const before = drawing('#F4E9D8')
    const laid = applyOps(before, [{ op: 'setSettings', backgroundFrom: '#F4E9D8', backgroundTo: '#c9b79c', backgroundDirection: 'right' }]).doc
    const off = applyOps(laid, [{ op: 'setSettings', backgroundTo: null }])
    expect(off.doc.settings).toEqual(withoutCanvasRun(laid.settings))
    expect(serializeDocument(off.doc)).toBe(serializeDocument(before))
    expect(off.results[0].say).toBe('The gradient was taken off the canvas.')
  })

  it('words that the canvas does not draw: they go off and the canvas colour that is shown stays', () => {
    const stale = { ...running('left').settings, background: '#345678' }
    const off = applyOps({ ...drawing(), settings: stale }, [{ op: 'setSettings', backgroundTo: null }])
    for (const word of RUN_WORDS) expect(off.doc.settings).not.toHaveProperty(word)
    expect(off.doc.settings.background).toBe('#345678')
    expect(off.results[0].say).toBe('The gradient was taken off the canvas.')
  })

  it('no word stands: nothing is written, and the answer says that the canvas has no gradient', () => {
    const doc = drawing()
    const off = applyOps(doc, [{ op: 'setSettings', backgroundTo: null }])
    expect(off.doc.settings).toEqual(doc.settings)
    expect(JSON.stringify(off.doc.settings)).toBe(JSON.stringify(doc.settings))
    expect(off.results[0].say).toBe('The canvas has no gradient: nothing was written.')
  })

  it('beside a canvas colour: the three words go off and the canvas has the colour that was sent', () => {
    const after = settingsAfter(running('up'), { backgroundTo: null, background: '#0a0b0c' })
    for (const word of RUN_WORDS) expect(after).not.toHaveProperty(word)
    expect(after.background).toBe('#0a0b0c')
  })

  it('laid and taken off in one batch: the settings of before', () => {
    const doc = drawing()
    expect(settingsAfter(doc, { backgroundFrom: MIST, backgroundTo: '#405060' }, { backgroundTo: null })).toEqual(doc.settings)
  })
})

/** A text of a stranger: a terminal escape, a line break and a mark that no answer may hold. Every hidden character by its number. */
const MARK = 'ZQ-MARK-71'
const HOSTILE_TEXT = `${String.fromCharCode(27)}[31m${MARK}${String.fromCharCode(10)}${MARK}${String.fromCharCode(7)}`
const NOT_TAKEN: ReadonlyArray<[name: string, value: unknown]> = [
  ['a marked text', HOSTILE_TEXT],
  ['a number', 7],
  ['a list', ['#ffffff']],
  ['an object', { color: '#ffffff' }],
  ['true', true],
  ['a text of 100,000 letters', MARK.repeat(10_000)],
  ['__proto__', '__proto__'],
  ['constructor', 'constructor'],
  ['toString', 'toString'],
  ['hasOwnProperty', 'hasOwnProperty'],
]

const NO_COLOUR = '"backgroundFrom" and "backgroundTo" each take a colour: # and three or six hex digits, like "#3d6dff", or one of "blueprint", "paper", "graphite", "white", "black".'
const NO_DIRECTION = '"backgroundDirection" takes one of "down", "right", "up", "left".'
const TOGETHER = '"backgroundFrom" and "backgroundTo" are sent together: the two colours lay a gradient on the canvas, and "backgroundDirection" alone turns a gradient that the canvas shows.'
const BESIDE_BACKGROUND = '"background" is not sent beside "backgroundFrom", "backgroundTo" or "backgroundDirection": the canvas colour of a gradient is the middle of its two colours and is written by the app. Leave "background" out.'
const OFF_ALONE = '"backgroundTo": null takes the gradient off: leave "backgroundFrom" and "backgroundDirection" out with it.'
const noNull = (word: string): string => `"${word}" takes no null: "backgroundTo": null takes the gradient off, and "backgroundFrom" and "backgroundDirection" go with it.`

describe('what setSettings refuses of a gradient of the canvas: a fixed sentence, and no letter of what was sent', () => {
  it.each(NOT_TAKEN)('%s is no colour, at either end', (_name, value) => {
    for (const doc of [drawing(), running()]) {
      expect(refused(doc, { backgroundFrom: value, backgroundTo: '#405060' })).toBe(NO_COLOUR)
      expect(refused(doc, { backgroundFrom: '#405060', backgroundTo: value })).toBe(NO_COLOUR)
      expect(refused(doc, { backgroundFrom: value })).toBe(NO_COLOUR)
      expect(refused(doc, { backgroundTo: value })).toBe(NO_COLOUR)
    }
  })

  it.each(NOT_TAKEN)('%s is no direction', (_name, value) => {
    for (const doc of [drawing(), running()]) {
      expect(refused(doc, { backgroundDirection: value })).toBe(NO_DIRECTION)
      expect(refused(doc, { backgroundFrom: '#405060', backgroundTo: '#8090a0', backgroundDirection: value })).toBe(NO_DIRECTION)
    }
  })

  it.each([['Down'], [' left'], ['diagonal'], ['']])('the direction %j is none of the four', (value) => {
    expect(refused(running(), { backgroundDirection: value })).toBe(NO_DIRECTION)
  })

  it.each([['#12345'], ['12355b'], ['#gggggg'], ['auto'], ['red'], ['']])('the colour %j is no colour', (value) => {
    expect(refused(drawing(), { backgroundFrom: value, backgroundTo: '#405060' })).toBe(NO_COLOUR)
  })

  it('the sentences read the ready colours and the four directions from their lists', () => {
    expect(canvasGradientSays.noColour).toBe(NO_COLOUR)
    expect(canvasGradientSays.noDirection).toBe(NO_DIRECTION)
    for (const ready of BACKGROUNDS) expect(NO_COLOUR).toContain(`"${ready.id}"`)
  })

  it('one colour alone is refused wherever it is sent, also on a canvas that shows a gradient', () => {
    for (const doc of [drawing(), running()]) {
      expect(refused(doc, { backgroundFrom: '#405060' })).toBe(TOGETHER)
      expect(refused(doc, { backgroundTo: '#405060' })).toBe(TOGETHER)
      expect(refused(doc, { backgroundTo: '#405060', backgroundDirection: 'up' })).toBe(TOGETHER)
    }
    expect(canvasGradientSays.together).toBe(TOGETHER)
  })

  it('a direction alone is refused by the same sentence where the canvas shows no gradient', () => {
    expect(refused(drawing(), { backgroundDirection: 'left' })).toBe(TOGETHER)
    const stale = { ...drawing(), settings: { ...running().settings, background: '#345678' } }
    expect(refused(stale, { backgroundDirection: 'left' })).toBe(TOGETHER)
  })

  it('a canvas colour beside a colour or a direction of the gradient is refused: the app writes the middle', () => {
    expect(refused(drawing(), { background: '#405060', backgroundFrom: '#405060', backgroundTo: '#8090a0' })).toBe(BESIDE_BACKGROUND)
    expect(refused(running(), { background: 'paper', backgroundDirection: 'up' })).toBe(BESIDE_BACKGROUND)
    expect(canvasGradientSays.besideBackground).toBe(BESIDE_BACKGROUND)
  })

  it('null at the start or at the direction is refused, and so is either of them beside the null that takes off', () => {
    expect(refused(running(), { backgroundFrom: null })).toBe(noNull('backgroundFrom'))
    expect(refused(running(), { backgroundDirection: null, backgroundTo: null })).toBe(noNull('backgroundDirection'))
    expect(refused(running(), { backgroundTo: null, backgroundFrom: '#405060' })).toBe(OFF_ALONE)
    expect(refused(running(), { backgroundTo: null, backgroundDirection: 'up' })).toBe(OFF_ALONE)
    expect(canvasGradientSays.offAlone).toBe(OFF_ALONE)
  })

  it('a refusal changes nothing of the batch: what an operation before it wrote is not kept', () => {
    const doc = drawing()
    const before = JSON.stringify(doc)
    expect(() => applyOps(doc, [{ op: 'setSettings', showGrid: !doc.settings.showGrid }, { op: 'setSettings', backgroundFrom: '#405060' }])).toThrow(TOGETHER)
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('setSettings and a gradient of the canvas under a look of the drawing', () => {
  const BRACKET = ' (an operation before this one: setSettings "palette": "none", in the same batch or an earlier one).'
  const BOTH = { backgroundFrom: '#405060', backgroundTo: '#8090a0' }
  const under = (look: (typeof LOOKS)[number]): ArchDocument => applyOps(drawing(), [{ op: 'setSettings', palette: look }]).doc

  it.each(LOOKS)('under %s every word of the gradient waits, by the sentence of the command and the way of an agent', (look) => {
    const doc = under(look)
    expect(doc.settings.background).toBe(lookGround(look))
    const waits = `The look ${look === 'dark' ? 'Dark' : 'Neon'} colours the canvas: choose As drawn first${BRACKET}`
    for (const op of [{ backgroundFrom: '#405060' }, { backgroundTo: '#405060' }, { backgroundDirection: 'up' }, BOTH, { backgroundTo: null }, { ...BOTH, palette: 'none' }]) expect(refused(doc, op)).toBe(waits)
    expect(canvasGradientSays.waits(look)).toBe(waits)
  })

  it.each(LOOKS)('under %s a canvas colour of the agent first, then the two colours: laid; As drawn after it: the gradient stands', (look) => {
    const laid = applyOps(under(look), [{ op: 'setSettings', background: '#6a4c93' }, { op: 'setSettings', ...BOTH }]).doc
    expect(canvasRun(laid.settings)).toBeDefined()
    const asDrawn = applyOps(laid, [{ op: 'setSettings', palette: 'none' }]).doc
    expect(canvasRun(asDrawn.settings)).toEqual(canvasRun(laid.settings))
  })

  it.each(LOOKS)('under %s behind an operation of palette none in the same batch: laid', (look) => {
    const laid = applyOps(under(look), [{ op: 'setSettings', palette: 'none' }, { op: 'setSettings', ...BOTH }]).doc
    expect(laid.settings).toEqual(withCanvasRun(applyOps(under(look), [{ op: 'setSettings', palette: 'none' }]).doc.settings, { from: BOTH.backgroundFrom, to: BOTH.backgroundTo, direction: FILL_DIRECTION_USUAL }))
    expect(canvasRun(laid.settings)).toBeDefined()
  })

  it.each(LOOKS)('the two colours and the look %s in one operation: the words stay, the canvas is one colour, As drawn gives the gradient back', (look) => {
    const doc = drawing()
    const turned = applyOps(doc, [{ op: 'setSettings', ...BOTH, backgroundDirection: 'right', palette: look }])
    const { settings } = turned.doc
    expect([settings.backgroundFrom, settings.backgroundTo, settings.backgroundDirection]).toEqual([BOTH.backgroundFrom, BOTH.backgroundTo, 'right'])
    expect(settings.background).toBe(lookGround(look))
    expect(canvasRun(settings)).toBeUndefined()

    const answer = turned.results[0].say ?? ''
    const sentence = `The look ${look === 'dark' ? 'Dark' : 'Neon'} colours the canvas: choose As drawn first.`
    expect(answer.split(sentence)).toHaveLength(2)
    expect(answer).not.toContain('A gradient was laid')
    expect(answer.indexOf(sentence)).toBeGreaterThan(0)

    const back = applyOps(turned.doc, [{ op: 'setSettings', palette: 'none' }]).doc.settings
    expect(canvasRun(back)).toEqual(canvasRun(withCanvasRun(doc.settings, { from: BOTH.backgroundFrom, to: BOTH.backgroundTo, direction: 'right' })))
    expect(back.background).toBe(withCanvasRun(doc.settings, { from: BOTH.backgroundFrom, to: BOTH.backgroundTo }).background)
  })
})

describe('setSettings and a gradient of the canvas beside the look As drawn in one operation', () => {
  it.each(LOOKS)('a canvas colour of the agent under %s, then the two colours with palette none: the gradient stands and the answer names its middle', (look) => {
    const own = applyOps(drawing(), [{ op: 'setSettings', palette: look }, { op: 'setSettings', background: '#6a4c93' }]).doc
    const turned = applyOps(own, [{ op: 'setSettings', backgroundFrom: '#405060', backgroundTo: '#8090a0', palette: 'none' }])
    expect(canvasRun(turned.doc.settings)).toBeDefined()
    expect(turned.results[0].say).toContain(canvasGradientSays.laid(turned.doc.settings.background))
  })
})

describe('setSettings where no word of the gradient is named answers as it did', () => {
  it.each<[fields: object, say: string | undefined]>([
    [{ background: 'paper', layerSpacing: 320 }, undefined],
    [{ showGrid: true, sim: {} }, undefined],
    [{ palette: 'dark' }, 'The drawing is in the dark look: the canvas turned.'],
    [{ gridColor: '#e9eef5' }, 'The grid colour #e9eef5 is kept, but it is too close to the canvas colour to show, so the usual grid is drawn.'],
    [{ bundles: true }, 'Bundling is on. Nothing else changed in the file. Nothing to bundle: only curved connectors are bundled, and none here is curved.'],
    [{ backgroundPicture: null }, 'The canvas had no picture: nothing changed.'],
    [{ gridStyle: 'dots', labelMode: 'flat', background: 'graphite', palette: 'dark' }, 'The drawing is in the dark look already: nothing turned.'],
  ])('%j', (fields, say) => {
    const applied = applyOps(drawing(), [{ op: 'setSettings', ...fields }])
    expect(applied.results[0].say).toBe(say)
    expect(applied.warnings).toEqual([])
    for (const word of RUN_WORDS) expect(applied.doc.settings).not.toHaveProperty(word)
  })
})
