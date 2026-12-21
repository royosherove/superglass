import { describe, expect, it } from 'vitest'
import { keptOf, withKept } from '../look/kept'
import { applyLook } from '../look/palette'
import type { LookAsked } from '../look/palette'
import { DRAWING_LOOKS } from '../model/choices'
import { FILL_DIRECTIONS, FILL_RUN_WORDS, shapeFillRun, withFillRun } from '../model/fillRun'
import type { ArchDocument, NodeStyle } from '../model/types'
import { knownNodeStyle, LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { expectSound, handwritten, problems } from './testing/documents'
import type { Raw } from './testing/documents'

/** The three words of a fill that runs in a file: `fillFrom`, `fillTo` and `fillDirection` on the style of a shape. */

/** Two unlike ends and the colour at their middle. */
const DUSK = '#1c2e40'
const SLATE = '#3c4e60'
const BETWEEN = '#2c3e50'
const RUN = { fill: BETWEEN, fillFrom: DUSK, fillTo: SLATE }

const WORDS = Object.values(FILL_RUN_WORDS)
const PICTURES = { p1: { name: 'weave.png', type: 'image/png', bytes: 12, hash: 'c4'.repeat(32) } }

/** A sound drawing of a rounded box `a` and a can `b`, as a file holds it. */
function sound(more: Raw = {}): Raw {
  return JSON.parse(serializeDocument(parseDocument(handwritten(more)).doc)) as Raw
}

const shapeOf = (file: Raw, id: string): Raw => (file.nodes as Record<string, Raw>)[id]

/** That drawing with these words on the style of one of its shapes. */
function wearing(style: Raw, id = 'a', more: Raw = {}): Raw {
  const file = sound(more)
  Object.assign(shapeOf(file, id).style as Raw, style)
  return file
}

/** What a reading keeps of the three words on a shape, with its fill. */
function kept(file: unknown, id = 'a'): Raw {
  const style = parseDocument(file).doc.nodes[id].style as unknown as Raw
  return Object.fromEntries(['fill', ...WORDS].filter((word) => word in style).map((word) => [word, style[word]]))
}

const said = (file: unknown): string[] => parseDocument(file).warnings
const runOf = (file: unknown, id = 'a') => shapeFillRun(parseDocument(file).doc.nodes[id])
const saved = (file: unknown): string => serializeDocument(parseDocument(file).doc)

describe('a file keeps the three words of a fill that runs', () => {
  const all = (): Raw => wearing({ ...RUN, fillDirection: 'left', picture: 'p1', pictureTile: 60 }, 'a', { files: PICTURES })

  it('gives them back byte for byte, last in the style after the words of a picture and by name', () => {
    const text = saved(all())
    expect(saved(text)).toBe(text)
    const style = shapeOf(JSON.parse(text) as Raw, 'a').style as Raw
    expect(Object.keys(style).slice(-5)).toEqual(['picture', 'pictureTile', 'fillDirection', 'fillFrom', 'fillTo'])
    expect(style).toMatchObject({ ...RUN, fillDirection: 'left' })
  })

  it('knows them: a reading repairs nothing and notes none as kept without being known', () => {
    const read = expectSound(all())
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.kept).toEqual([])
  })

  it('writes none of them where none is set', () => {
    for (const id of ['a', 'b']) expect(Object.keys(shapeOf(sound(), id).style as Raw).filter((key) => key.startsWith('fill'))).toEqual(['fill'])
  })

  it('reads the usual direction where it is written and writes it back as no word', () => {
    const file = wearing({ ...RUN, fillDirection: 'down' })
    expect(said(file)).toEqual([])
    expect(kept(file)).toEqual(RUN)
    expect(runOf(file)?.direction).toBe('down')
    expect(saved(file)).not.toContain('fillDirection')
  })

  it.each(['spiral', 'inward2', 'Down'])('keeps the direction %s of a newer build through a save, runs downward, and hands the word to nobody', (word) => {
    const file = wearing({ ...RUN, fillDirection: word })
    expect(said(file)).toEqual([])
    expect(kept(saved(saved(file)))).toEqual({ ...RUN, fillDirection: word })
    const run = runOf(file)
    expect(run).toEqual(runOf(wearing(RUN)))
    expect(FILL_DIRECTIONS).toContain(run?.direction)
    expect(JSON.stringify(run)).not.toContain(word)
  })

  it('keeps two ends whose middle is not the fill, says nothing, and draws no run', () => {
    const file = wearing({ ...RUN, fill: '#ff8800' })
    expect(said(file)).toEqual([])
    expect(kept(saved(file))).toEqual({ ...RUN, fill: '#ff8800' })
    expect(runOf(file)).toBeUndefined()
  })

  it('keeps them on a can, which draws no run: nothing is said and nothing runs', () => {
    const file = wearing(RUN, 'b')
    expect(said(file)).toEqual([])
    expect(kept(saved(file), 'b')).toEqual(RUN)
    expect(runOf(file, 'b')).toBeUndefined()
  })

  it('keeps them on a zone with nothing said, and the zone runs as a box that says the same', () => {
    const zone = { nodes: { ...(handwritten().nodes as Raw), z: { layerId: 'l_1', kind: 'zone', label: 'Z', position: { x: 0, z: 400 } } } }
    const file = wearing(RUN, 'z', zone)
    expect(said(file)).toEqual([])
    expect(kept(saved(file), 'z')).toEqual(RUN)
    expect(runOf(file, 'z')).toEqual(runOf(wearing(RUN)))
    expect(runOf(file, 'z')).toBeDefined()
  })
})

describe('words of a fill that runs which a file may not keep are left out and said', () => {
  const alone = (word: string, beside: string): string => `Shape "a": "style.${word}" is kept only beside ${beside}; ignored.`
  const fromAlone = alone('fillFrom', '"style.fillTo"')
  const toAlone = alone('fillTo', '"style.fillFrom"')
  const directionAlone = alone('fillDirection', '"style.fillFrom" and "style.fillTo"')
  const noColour = (word: string, written: string): string => `Shape "a": "style.${word}" was ${written}, not a colour like "#3d6dff"; ignored.`
  const noDirection = (written: string): string => `Shape "a": "style.fillDirection" was ${written}, not a direction of a fill like "right", "up" or "left"; ignored.`
  const LINE_BREAK = String.fromCharCode(10)
  const LONG = 'a'.repeat(201)

  it.each([
    ['the first colour alone', { fillFrom: DUSK }, [fromAlone]],
    ['the second colour alone', { fillTo: SLATE }, [toAlone]],
    ['a direction with no colours', { fillDirection: 'left' }, [directionAlone]],
    ['the usual direction with no colours', { fillDirection: 'down' }, [directionAlone]],
    ['one colour and a direction', { fillTo: SLATE, fillDirection: 'up' }, [toAlone, directionAlone]],
    ['a number', { fillFrom: DUSK, fillTo: 7 }, [noColour('fillTo', '7'), fromAlone]],
    ['a list', { fillFrom: [DUSK], fillTo: SLATE }, [noColour('fillFrom', 'a list'), toAlone]],
    ['an object', { fillFrom: DUSK, fillTo: { color: SLATE } }, [noColour('fillTo', 'an object'), fromAlone]],
    ['true', { fillFrom: true, fillTo: SLATE }, [noColour('fillFrom', 'true'), toAlone]],
    ['the name of a stock colour', { fillFrom: DUSK, fillTo: 'blue' }, [noColour('fillTo', '"blue"'), fromAlone]],
    ['a text that is no colour', { fillFrom: '#1c2e4', fillTo: SLATE }, [noColour('fillFrom', '"#1c2e4"'), toAlone]],
    ['a name that every object has', { fillFrom: DUSK, fillTo: '__proto__' }, [noColour('fillTo', '"__proto__"'), fromAlone]],
    ['201 letters', { fillFrom: DUSK, fillTo: LONG }, [noColour('fillTo', `"${'a'.repeat(40)}…"`), fromAlone]],
    ['two colours that are none', { fillFrom: 3, fillTo: 4, fillDirection: 'left' }, [noColour('fillFrom', '3'), noColour('fillTo', '4'), directionAlone]],
  ])('%s: the fill stands alone', (_what, words, sentences) => {
    const file = wearing({ fill: BETWEEN, ...words })
    expect(said(file)).toEqual(sentences)
    expect(kept(file)).toEqual({ fill: BETWEEN })
    expect(kept(saved(file))).toEqual({ fill: BETWEEN })
  })

  it('reads an end that is written as empty as an end that is not there', () => {
    const file = wearing({ ...RUN, fillTo: null })
    expect(said(file)).toEqual([fromAlone])
    expect(kept(file)).toEqual({ fill: BETWEEN })
  })

  it('takes a line break behind a colour off and says so, as it does for any colour', () => {
    const file = wearing({ ...RUN, fillTo: SLATE + LINE_BREAK })
    expect(said(file)).toEqual(['Shape "a": "style.fillTo" had spaces around it, which were removed.'])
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
    const file = wearing({ ...RUN, fillDirection: word })
    expect(said(file)).toEqual([noDirection(written)])
    expect(kept(file)).toEqual(RUN)
    expect(runOf(file)?.direction).toBe('down')
  })

  /** A sound drawing of as many shapes as a file holds, each the first shape of the small drawing with words of its own on its style. */
  function crowd(words: (i: number) => Raw): Raw {
    const file = sound()
    const one = shapeOf(file, 'a')
    const nodes = Array.from({ length: LIMITS.nodes }, (_, i) => [`n${i}`, { ...one, id: `n${i}`, style: { ...(one.style as Raw), ...words(i) } }])
    return { ...file, nodes: Object.fromEntries(nodes) }
  }

  it('says of 20,000 shapes with one colour alone no more sentences than a report holds, and keeps the word on none', () => {
    const read = parseDocument(crowd(() => ({ fillFrom: DUSK })))
    expect(read.warnings).toHaveLength(LIMITS.warnings)
    expect(read.warnings.filter((warning) => /^Shape "n\d+": "style\.fillFrom" is kept only beside "style\.fillTo"; ignored\.$/.test(warning))).toHaveLength(LIMITS.warnings)
    expect(read.repairs).toBe(LIMITS.nodes)
    expect(Object.values(read.doc.nodes).filter((node) => node.style.fillFrom !== undefined)).toEqual([])
  })

  it('keeps on 20,000 shapes a pair of their own each, and each draws its own', () => {
    const six = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
    const pair = (i: number) => ({ from: six(i * 811), to: six(0xffffff - i * 419) })
    const style = (i: number): Raw => {
      const { fill, fillFrom, fillTo } = withFillRun({ fill: BETWEEN } as NodeStyle, pair(i))
      return { fill, fillFrom, fillTo }
    }
    const read = parseDocument(crowd(style))
    expect(read.warnings).toEqual([])
    const drawn = Object.keys(read.doc.nodes).filter((id, i) => {
      const run = shapeFillRun(read.doc.nodes[id])
      return run?.stops[0].color === pair(i).from && run.stops[1].color === pair(i).to
    })
    expect(drawn).toHaveLength(LIMITS.nodes)
  })
})

describe('the independent check of a document holds the rule of the three words', () => {
  it.each([
    ['one colour alone', { fillTo: undefined }, 'two colours of a fill that runs'],
    ['a colour that is none', { fillFrom: 'teal' }, 'two colours of a fill that runs'],
    ['the usual direction as a word', { fillDirection: 'down' }, 'direction of a fill that runs'],
    ['a direction that is no plain word', { fillDirection: 'to the right' }, 'direction of a fill that runs'],
  ])('it names %s', (_what, words, problem) => {
    const { doc } = expectSound(wearing({ ...RUN, fillDirection: 'left' }))
    const style = { ...doc.nodes.a.style, ...words } as NodeStyle
    for (const word of WORDS) if (style[word] === undefined) delete style[word]
    const broken = { ...doc, nodes: { ...doc.nodes, a: { ...doc.nodes.a, style } } }
    expect(problems(broken).filter((one) => one.includes('fill that runs'))).toEqual([expect.stringContaining(problem)])
  })
})

describe('a fill that runs and the looks', () => {
  it('travels with a copied look: the three words with the fill', () => {
    const from = parseDocument(wearing({ ...RUN, fillDirection: 'up' })).doc.nodes.a.style
    expect(knownNodeStyle(from)).toMatchObject({ ...RUN, fillDirection: 'up' })
  })

  it('goes from a shape that takes the look of a shape of one colour: no word stays under a fill that is not its middle', () => {
    const { nodes } = parseDocument(wearing({ ...RUN, fillDirection: 'up' })).doc
    const taken = knownNodeStyle(nodes.b.style, nodes.a.style) as unknown as Raw
    expect(WORDS.filter((word) => word in taken)).toEqual([])
    expect(taken.fill).toBe(nodes.b.style.fill)
  })

  /** The drawing turned to a look, or back to as drawn, as everything that turns it lays it. */
  function turned(doc: ArchDocument, look: LookAsked): ArchDocument {
    const turn = applyLook(doc, look, keptOf(doc.settings))
    return { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) }
  }

  /** Two unlike ends whose middle is a stock fill that both looks turn. */
  const STOCK = { fill: '#dfe5ee', fillFrom: '#cfd5de', fillTo: '#eff5fe' }

  it.each(DRAWING_LOOKS)('draws no run under the look %s, which turns the fill, and draws it again as drawn: the words stay through both', (look) => {
    const drawn = parseDocument(wearing(STOCK)).doc
    const run = shapeFillRun(drawn.nodes.a)
    expect(run?.stops.map((stop) => stop.color)).toEqual([STOCK.fillFrom, STOCK.fillTo])
    const under = turned(drawn, look)
    expect(under.nodes.a.style.fill).not.toBe(STOCK.fill)
    expect(under.nodes.a.style).toMatchObject({ fillFrom: STOCK.fillFrom, fillTo: STOCK.fillTo })
    expect(shapeFillRun(under.nodes.a)).toBeUndefined()
    const back = turned(under, 'none')
    expect(back.nodes.a.style).toMatchObject(STOCK)
    expect(shapeFillRun(back.nodes.a)).toEqual(run)
  })
})
