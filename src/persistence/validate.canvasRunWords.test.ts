import { describe, expect, it } from 'vitest'
import { keptOf, withKept } from '../look/kept'
import { applyLook } from '../look/palette'
import type { LookAsked } from '../look/palette'
import { DRAWING_LOOKS } from '../model/choices'
import { CANVAS_RUN_WORDS, canvasRun, FILL_DIRECTIONS, withCanvasRun, withoutCanvasRun } from '../model/fillRun'
import type { ArchDocument, DocSettings } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten, problems } from './testing/documents'
import type { Raw } from './testing/documents'

/** The three words of a canvas that runs in a file: `backgroundFrom`, `backgroundTo` and `backgroundDirection` on the settings. */

/** Two unlike ends and the colour at their middle. */
const EMBER = '#603010'
const STRAW = '#e0d090'
const CLAY = '#a08050'
const RUN = { background: CLAY, backgroundFrom: EMBER, backgroundTo: STRAW }

const WORDS = Object.values(CANVAS_RUN_WORDS)
const PICTURES = { p1: { name: 'linen.png', type: 'image/png', bytes: 12, hash: 'd5'.repeat(32) } }
const LINE_BREAK = String.fromCharCode(10)

/** A sound drawing as a file holds it. */
function sound(more: Raw = {}): Raw {
  return JSON.parse(serializeDocument(parseDocument(handwritten(more)).doc)) as Raw
}

/** That drawing with these words on its settings. */
function saying(words: Raw, more: Raw = {}): Raw {
  const file = sound(more)
  Object.assign(file.settings as Raw, words)
  return file
}

/** What a reading keeps of the three words on the settings, with the background. */
function kept(file: unknown): Raw {
  const settings = parseDocument(file).doc.settings as unknown as Raw
  return Object.fromEntries(['background', ...WORDS].filter((word) => word in settings).map((word) => [word, settings[word]]))
}

const said = (file: unknown): string[] => parseDocument(file).warnings
const runOf = (file: unknown) => canvasRun(parseDocument(file).doc.settings)
const saved = (file: unknown): string => serializeDocument(parseDocument(file).doc)

describe('a file keeps the three words of a canvas that runs', () => {
  const all = (): Raw => saying({ ...RUN, backgroundDirection: 'left', backgroundPicture: 'p1', backgroundPictureTile: 60 }, { files: PICTURES })

  it('gives them back byte for byte, last in the settings after the words of a picture and by name', () => {
    const text = saved(all())
    expect(saved(text)).toBe(text)
    const settings = (JSON.parse(text) as Raw).settings as Raw
    expect(Object.keys(settings).slice(-5)).toEqual(['backgroundPicture', 'backgroundPictureTile', 'backgroundDirection', 'backgroundFrom', 'backgroundTo'])
    expect(settings).toMatchObject({ ...RUN, backgroundDirection: 'left' })
  })

  it('knows them: a reading repairs nothing and notes none as kept without being known', () => {
    const read = expectSound(all())
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.kept).toEqual([])
  })

  it('writes none of them where none is set', () => {
    expect(Object.keys(sound().settings as Raw).filter((key) => key.startsWith('background'))).toEqual(['background'])
  })

  it('reads them where the text of the file spells their names by code points', () => {
    const spelled = WORDS.reduce((text, word) => text.replace(`"${word}"`, `"${String.fromCharCode(92)}u0062${word.slice(1)}"`), saved(all()))
    expect(spelled).not.toContain('"backgroundFrom"')
    expect(said(spelled)).toEqual([])
    expect(kept(spelled)).toEqual({ ...RUN, backgroundDirection: 'left' })
  })

  it('reads the usual direction where it is written and writes it back as no word', () => {
    const file = saying({ ...RUN, backgroundDirection: 'down' })
    expect(said(file)).toEqual([])
    expect(kept(file)).toEqual(RUN)
    expect(runOf(file)?.direction).toBe('down')
    expect(saved(file)).not.toContain('backgroundDirection')
  })

  it.each(['spiral', 'inward2', 'Down'])('keeps the direction %s of a newer build through a save, runs downward, and hands the word to nobody', (word) => {
    const file = saying({ ...RUN, backgroundDirection: word })
    expect(said(file)).toEqual([])
    expect(kept(saved(saved(file)))).toEqual({ ...RUN, backgroundDirection: word })
    const run = runOf(file)
    expect(run).toEqual(runOf(saying(RUN)))
    expect(FILL_DIRECTIONS).toContain(run?.direction)
    expect(JSON.stringify(run)).not.toContain(word)
  })

  it('keeps two ends whose middle is not the background, says nothing, and draws no run', () => {
    const file = saying({ ...RUN, background: '#ff8800' })
    expect(said(file)).toEqual([])
    expect(kept(saved(file))).toEqual({ ...RUN, background: '#ff8800' })
    expect(runOf(file)).toBeUndefined()
  })

  it('gives back the text of before where a run is laid on the canvas and taken off again', () => {
    const before = parseDocument(saying({ background: '#ABC' })).doc
    const laid = { ...before, settings: withCanvasRun(before.settings, { from: before.settings.background, to: STRAW, direction: 'up' }) }
    expect(serializeDocument(laid)).toContain('"backgroundDirection": "up"')
    expect(serializeDocument({ ...laid, settings: withoutCanvasRun(laid.settings) })).toBe(serializeDocument(before))
  })
})

describe('words of a canvas that runs which a file may not keep are left out and said', () => {
  const alone = (word: string, beside: string): string => `Settings: "${word}" is kept only beside ${beside}; ignored.`
  const fromAlone = alone('backgroundFrom', '"backgroundTo"')
  const toAlone = alone('backgroundTo', '"backgroundFrom"')
  const directionAlone = alone('backgroundDirection', '"backgroundFrom" and "backgroundTo"')
  const noColour = (word: string, written: string): string => `Settings: "${word}" was ${written}, not a colour like "#3d6dff"; ignored.`
  const noDirection = (written: string): string => `Settings: "backgroundDirection" was ${written}, not a direction of a fill like "right", "up" or "left"; ignored.`
  const LONG = 'a'.repeat(201)

  it.each([
    ['the first colour alone', { backgroundFrom: EMBER }, [fromAlone]],
    ['the second colour alone', { backgroundTo: STRAW }, [toAlone]],
    ['a direction with no colours', { backgroundDirection: 'left' }, [directionAlone]],
    ['the usual direction with no colours', { backgroundDirection: 'down' }, [directionAlone]],
    ['one colour and a direction', { backgroundTo: STRAW, backgroundDirection: 'up' }, [toAlone, directionAlone]],
    ['a number', { backgroundFrom: EMBER, backgroundTo: 7 }, [noColour('backgroundTo', '7'), fromAlone]],
    ['a list', { backgroundFrom: [EMBER], backgroundTo: STRAW }, [noColour('backgroundFrom', 'a list'), toAlone]],
    ['an object', { backgroundFrom: EMBER, backgroundTo: { color: STRAW } }, [noColour('backgroundTo', 'an object'), fromAlone]],
    ['true', { backgroundFrom: true, backgroundTo: STRAW }, [noColour('backgroundFrom', 'true'), toAlone]],
    ['the name of a stock colour', { backgroundFrom: EMBER, backgroundTo: 'gold' }, [noColour('backgroundTo', '"gold"'), fromAlone]],
    ['a text that is no colour', { backgroundFrom: '#60301', backgroundTo: STRAW }, [noColour('backgroundFrom', '"#60301"'), toAlone]],
    ['a name that every object has', { backgroundFrom: EMBER, backgroundTo: '__proto__' }, [noColour('backgroundTo', '"__proto__"'), fromAlone]],
    ['201 letters', { backgroundFrom: EMBER, backgroundTo: LONG }, [noColour('backgroundTo', `"${'a'.repeat(40)}…"`), fromAlone]],
    ['two colours that are none', { backgroundFrom: 3, backgroundTo: 4, backgroundDirection: 'left' }, [noColour('backgroundFrom', '3'), noColour('backgroundTo', '4'), directionAlone]],
  ])('%s: the background stands alone', (_what, words, sentences) => {
    const file = saying({ background: CLAY, ...words })
    expect(said(file)).toEqual(sentences)
    expect(kept(file)).toEqual({ background: CLAY })
    expect(kept(saved(file))).toEqual({ background: CLAY })
  })

  it('reads an end that is written as empty as an end that is not there', () => {
    const file = saying({ ...RUN, backgroundTo: null })
    expect(said(file)).toEqual([fromAlone])
    expect(kept(file)).toEqual({ background: CLAY })
  })

  it('takes a line break behind a colour off and says so, as it does for any colour', () => {
    const file = saying({ ...RUN, backgroundTo: STRAW + LINE_BREAK })
    expect(said(file)).toEqual(['Settings: "backgroundTo" had spaces around it, which were removed.'])
    expect(kept(file)).toEqual(RUN)
  })

  it('takes 500 spaces on each side of both colours off and says so once for each', () => {
    const wide = (colour: string): string => `${' '.repeat(500)}${colour}${' '.repeat(500)}`
    const file = saying({ ...RUN, backgroundFrom: wide(EMBER), backgroundTo: wide(STRAW) })
    expect(said(file)).toEqual(WORDS.slice(0, 2).map((word) => `Settings: "${word}" had spaces around it, which were removed.`))
    expect(kept(file)).toEqual(RUN)
  })

  it.each([
    ['a number', 7, '7'],
    ['true', true, 'true'],
    ['a list', ['left'], 'a list'],
    ['a word with a space', 'to the right', '"to the right"'],
    ['a word of 41 letters', 'r'.repeat(41), `"${'r'.repeat(40)}…"`],
    ['a name with marks that no plain word has', '__proto__', '"__proto__"'],
    ['a name that every object has', 'constructor', '"constructor"'],
    ['another name that every object has', 'hasOwnProperty', '"hasOwnProperty"'],
    ['a third name that every object has', 'toString', '"toString"'],
    ['a word with a line break behind it', `left${LINE_BREAK}`, '"left "'],
  ])('a direction that is no short plain word (%s) is left out and said: the two colours stay and run downward', (_what, word, written) => {
    const file = saying({ ...RUN, backgroundDirection: word })
    expect(said(file)).toEqual([noDirection(written)])
    expect(kept(file)).toEqual(RUN)
    expect(runOf(file)?.direction).toBe('down')
  })

  it('reads no word from settings that are a list', () => {
    const file = { ...sound(), settings: [RUN] }
    expect(said(file)).toEqual(['Diagram: "settings" was a list, not an object; used the defaults.'])
    expect(WORDS.filter((word) => word in parseDocument(file).doc.settings)).toEqual([])
    expect(runOf(file)).toBeUndefined()
  })
})

describe('the independent check of a document holds the rule of the three words of the canvas', () => {
  it.each([
    ['one colour alone', { backgroundTo: undefined }, 'two colours of a canvas that runs'],
    ['a colour that is none', { backgroundFrom: 'teal' }, 'two colours of a canvas that runs'],
    ['the usual direction as a word', { backgroundDirection: 'down' }, 'direction of a canvas that runs'],
    ['a direction that is no plain word', { backgroundDirection: 'to the right' }, 'direction of a canvas that runs'],
    ['a direction that is a name every object has', { backgroundDirection: 'constructor' }, 'direction of a canvas that runs'],
  ])('it names %s', (_what, words, problem) => {
    const { doc } = expectSound(saying({ ...RUN, backgroundDirection: 'left' }))
    const settings = { ...doc.settings, ...words } as DocSettings
    for (const word of WORDS) if (settings[word] === undefined) delete settings[word]
    expect(problems({ ...doc, settings }).filter((one) => one.includes('canvas that runs'))).toEqual([expect.stringContaining(problem)])
  })
})

describe('a canvas that runs and the looks', () => {
  /** The drawing turned to a look, or back to as drawn, as everything that turns it lays it. */
  function turned(doc: ArchDocument, look: LookAsked): ArchDocument {
    const turn = applyLook(doc, look, keptOf(doc.settings))
    return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
  }

  const keys = (settings: DocSettings): string[] => Object.keys(settings).sort()

  it.each(DRAWING_LOOKS)('draws no run under the look %s, which lays its ground, and draws it again as drawn: the words stay and no key comes but the two of a look', (look) => {
    const drawn = parseDocument(saying({ ...RUN, backgroundDirection: 'right' })).doc
    const run = canvasRun(drawn.settings)
    expect(run?.stops.map((stop) => stop.color)).toEqual([EMBER, STRAW])
    const under = turned(drawn, look)
    expect(under.settings.background).not.toBe(CLAY)
    expect(under.settings).toMatchObject({ backgroundFrom: EMBER, backgroundTo: STRAW, backgroundDirection: 'right', palette: look, paletteOver: CLAY })
    expect(keys(under.settings)).toEqual([...keys(drawn.settings), 'palette', 'paletteOver'].sort())
    expect(canvasRun(under.settings)).toBeUndefined()
    const back = turned(under, 'none')
    expect(canvasRun(back.settings)).toEqual(run)
    expect(serializeDocument(back)).toBe(serializeDocument(drawn))
  })

  it.each(DRAWING_LOOKS)('goes on drawing under the look %s where the middle of the run is the ground of that look itself', (look) => {
    const ground = turned(parseDocument(sound()).doc, look).settings.background
    const channel = (at: number): number => Number.parseInt(ground.slice(at, at + 2), 16)
    const step = (at: number): number => Math.min(16, channel(at), 255 - channel(at))
    const end = (sign: 1 | -1): string => `#${[1, 3, 5].map((at) => (channel(at) + sign * step(at)).toString(16).padStart(2, '0')).join('')}`
    const drawn = parseDocument(saying({ background: ground, backgroundFrom: end(-1), backgroundTo: end(1) })).doc
    const run = canvasRun(drawn.settings)
    expect(run?.stops.map((stop) => stop.color)).toEqual([end(-1), end(1)])
    expect(end(-1)).not.toBe(end(1))
    expect(canvasRun(turned(drawn, look).settings)).toEqual(run)
  })

  it.each(DRAWING_LOOKS)('takes the three words off under the look %s and leaves the background and what the look kept as they are', (look) => {
    const under = turned(parseDocument(saying({ ...RUN, backgroundDirection: 'right' })).doc, look).settings
    const bare = withoutCanvasRun(under)
    expect(WORDS.filter((word) => word in bare)).toEqual([])
    expect(bare).toEqual({ ...under, backgroundFrom: undefined, backgroundTo: undefined, backgroundDirection: undefined })
    expect(bare).toMatchObject({ background: under.background, palette: look, paletteOver: CLAY })
  })
})
