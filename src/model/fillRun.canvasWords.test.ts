import { describe, expect, it } from 'vitest'
import { middleOf, stillTheMiddle } from '../art/run'
import { DEFAULT_NODE_STYLE, DEFAULT_SETTINGS } from './defaults'
import { CANVAS_RUN_WORDS, canvasRun, FILL_DIRECTIONS, FILL_DIRECTION_USUAL, readShapeFillRunWords, shapeFillRun, withCanvasRun, withFillRun, withoutCanvasRun, withoutFillRun } from './fillRun'
import type { FillDirection, RunInSeat } from './fillRun'
import type { Color, DocSettings, NodeStyle } from './types'

/** Two unlike ends and the colour at their middle. */
const PLUM: Color = '#402060'
const PEACH: Color = '#e0a060'
const ROSE: Color = '#906060'

const style = (more: Partial<NodeStyle> = {}): NodeStyle => ({ ...DEFAULT_NODE_STYLE, fill: ROSE, ...more })
const running = (more: Partial<NodeStyle> = {}): NodeStyle => style({ fillFrom: PLUM, fillTo: PEACH, ...more })
const box = (worn: NodeStyle) => ({ kind: 'box', style: worn }) as const

/** A style built in memory whose two ends are colours and whose fill is whatever a hand left there. */
function filledWith(fill: unknown): NodeStyle {
  const worn = running({ fillDirection: 'left' }) as unknown as Record<string, unknown>
  if (fill === undefined) delete worn.fill
  else worn.fill = fill
  return worn as unknown as NodeStyle
}

const NO_COLOUR_TEXTS: Array<[string, unknown]> = [
  ['missing', undefined],
  ['a number', 7],
  ['null', null],
  ['a list', [ROSE]],
  ['an object', { color: ROSE }],
  ['an empty text', ''],
]

describe('the run of a style built in memory whose fill is no colour', () => {
  it.each(NO_COLOUR_TEXTS)('is nothing where the fill is %s, and asking throws nothing', (_what, fill) => {
    expect(shapeFillRun(box(filledWith(fill)))).toBeUndefined()
  })

  it.each(NO_COLOUR_TEXTS)('is taken off where the fill is %s: the three words go, the fill stays as it is', (_what, fill) => {
    const worn = filledWith(fill)
    const { fillFrom: _from, fillTo: _to, fillDirection: _direction, ...rest } = worn
    expect(withoutFillRun(box(worn))).toEqual(rest)
  })
})

describe('the direction that the writer of a run lays', () => {
  const said = (direction: unknown) => ({ from: PLUM, to: PEACH, direction: direction as FillDirection })

  it.each([7, true, null, '', 'constructor', 'toString', 'hasOwnProperty', '__proto__', 'r'.repeat(41), 'Right'])('is one of the four alone: handed %j, the writer answers the very style it was handed', (word) => {
    const plain = style()
    const worn = running({ fill: '#123456', fillDirection: 'up' })
    expect(withFillRun(plain, said(word))).toBe(plain)
    expect(withFillRun(worn, said(word))).toBe(worn)
  })

  it.each(FILL_DIRECTIONS)('is %s as its word, and the usual one as no word', (direction) => {
    const word = direction === FILL_DIRECTION_USUAL ? {} : { fillDirection: direction }
    expect(withFillRun(style({ fill: '#123456' }), said(direction))).toEqual({ ...style(), fillFrom: PLUM, fillTo: PEACH, ...word })
    expect(withFillRun(running({ fillDirection: 'up' }), said(direction))).toEqual({ ...running(), ...word })
  })

  it.each(['left', 'spiral'])('stays the word %s that stands where none is handed', (standing) => {
    const laid = withFillRun(running({ fill: '#123456', fillDirection: standing }), { from: PEACH, to: PLUM })
    expect(laid).toEqual({ ...style(), fillFrom: PEACH, fillTo: PLUM, fillDirection: standing })
  })
})

/** Two unlike ends of a canvas and the colour at their middle. */
const EMBER: Color = '#603010'
const STRAW: Color = '#e0d090'
const CLAY: Color = '#a08050'

const settings = (more: Partial<DocSettings> = {}): DocSettings => ({ ...DEFAULT_SETTINGS, background: CLAY, ...more })
const canvas = (more: Partial<DocSettings> = {}): DocSettings => settings({ backgroundFrom: EMBER, backgroundTo: STRAW, ...more })

/** Settings built in memory that hold whatever a hand left there. */
const odd = (more: Record<string, unknown>): DocSettings => ({ ...canvas(), ...more }) as unknown as DocSettings

/** The run that the canvas of these settings draws; a row that needs one fails where there is none. */
function drawn(said: DocSettings): RunInSeat {
  const run = canvasRun(said)
  if (run === undefined) throw new Error('the canvas draws no run')
  return run
}

describe('the names of a canvas that runs', () => {
  it('are three words of the settings', () => {
    expect(CANVAS_RUN_WORDS).toEqual({ from: 'backgroundFrom', to: 'backgroundTo', direction: 'backgroundDirection' })
  })
})

describe('the run that a canvas draws', () => {
  it('is its two colours as six lower-case digits, running downward where no word says a direction', () => {
    expect(canvasRun(canvas({ backgroundFrom: EMBER.toUpperCase() }))).toEqual({
      direction: 'down',
      x1: 0.5,
      y1: 0,
      x2: 0.5,
      y2: 1,
      stops: [
        { offset: 0, color: EMBER },
        { offset: 1, color: STRAW },
      ],
    })
  })

  it.each(FILL_DIRECTIONS)('running %s is the run that a box of the same colours draws', (direction) => {
    const usual = direction === FILL_DIRECTION_USUAL
    const ofBox = shapeFillRun(box(style({ fill: CLAY, fillFrom: EMBER, fillTo: STRAW, ...(usual ? {} : { fillDirection: direction }) })))
    expect(ofBox?.direction).toBe(direction)
    expect(canvasRun(canvas(usual ? {} : { backgroundDirection: direction }))).toEqual(ofBox)
  })

  it.each([
    ['the first end is missing', { backgroundFrom: undefined }],
    ['the second end is missing', { backgroundTo: undefined }],
    ['an end is the name of a stock colour', { backgroundTo: 'gold' }],
    ['an end is a text that is no colour', { backgroundFrom: '#60301' }],
    ['an end is a number', { backgroundFrom: 7 }],
    ['an end is a list', { backgroundTo: [STRAW] }],
    ['the background is another colour', { background: '#ff8800' }],
    ['the background is missing', { background: undefined }],
    ['the background is a number', { background: 7 }],
    ['the background is null', { background: null }],
    ['the background is a list', { background: [CLAY] }],
    ['the background is an object', { background: { color: CLAY } }],
    ['the background is an empty text', { background: '' }],
  ])('is nothing where %s, and asking throws nothing', (_what, more) => {
    expect(canvasRun(odd(more))).toBeUndefined()
  })

  it('stands while the background is the middle however it is written: in capitals, in three digits', () => {
    expect(canvasRun(canvas({ background: CLAY.toUpperCase() }))).toEqual(canvasRun(canvas()))
    expect(drawn(settings({ background: '#111', backgroundFrom: '#000', backgroundTo: '#222' })).stops.map((stop) => stop.color)).toEqual(['#000000', '#222222'])
  })

  it('is answered for a canvas that wears a picture too', () => {
    expect(canvasRun(canvas({ backgroundPicture: 'p1', backgroundPictureTile: 80 }))).toEqual(canvasRun(canvas()))
  })

  it.each(['spiral', 'constructor', 'toString', 'hasOwnProperty', '__proto__', 'Down', ' right', 7])('runs downward for the direction %j, and the word stands nowhere in the answer', (word) => {
    const run = canvasRun(odd({ backgroundDirection: word }))
    expect(run).toEqual(canvasRun(canvas()))
    expect(JSON.stringify(run)).not.toContain(String(word))
  })
})

describe('the writer of a canvas that runs', () => {
  it.each([
    [EMBER, STRAW],
    ['#ABC', '#123'],
    [EMBER.toUpperCase(), '#fed'],
    [STRAW, STRAW],
  ])('lays both ends as they are written and their middle as the background (%s into %s)', (from, to) => {
    const before = settings({ background: '#ff8800', gridColor: '#445566' })
    const laid = withCanvasRun(before, { from, to })
    expect(laid).toEqual({ ...before, background: laid.background, backgroundFrom: from, backgroundTo: to })
    const run = drawn(laid)
    expect(stillTheMiddle(laid.background, { kind: 'linear', ...run })).toBe(true)
    expect(laid.background).toBe(middleOf({ kind: 'linear', ...run }))
    expect(laid.background).toBe(withFillRun(style(), { from, to }).fill)
  })

  it('takes the spaces round an end off, as a file is read', () => {
    const laid = withCanvasRun(settings(), { from: ` ${EMBER}  `, to: `${STRAW}${String.fromCharCode(10)}` })
    expect(laid).toEqual(canvas())
  })

  it.each(['gold', '#60301', '', 7, null, [EMBER], { color: EMBER }, '__proto__', 'e'.repeat(1_000_000)])('answers the very settings it was handed where an end is no colour (%j)', (end) => {
    const before = canvas({ backgroundDirection: 'up' })
    expect(withCanvasRun(before, { from: end as Color, to: STRAW })).toBe(before)
    expect(withCanvasRun(before, { from: EMBER, to: end as Color })).toBe(before)
  })

  it.each([7, true, null, '', 'constructor', 'toString', 'hasOwnProperty', '__proto__', 'r'.repeat(41), 'Right'])('answers the very settings it was handed for the direction %j', (word) => {
    const before = canvas({ background: '#123456', backgroundDirection: 'up' })
    expect(withCanvasRun(before, { from: PLUM, to: PEACH, direction: word as FillDirection })).toBe(before)
  })

  it.each(FILL_DIRECTIONS)('lays the direction %s as its word, and the usual one as no word', (direction) => {
    const word = direction === FILL_DIRECTION_USUAL ? {} : { backgroundDirection: direction }
    expect(withCanvasRun(settings({ background: '#123456' }), { from: EMBER, to: STRAW, direction })).toEqual({ ...canvas(), ...word })
    expect(withCanvasRun(canvas({ backgroundDirection: 'up' }), { from: EMBER, to: STRAW, direction })).toEqual({ ...canvas(), ...word })
  })

  it.each(['left', 'spiral'])('keeps the word %s that stands where no direction is handed', (standing) => {
    expect(withCanvasRun(canvas({ background: '#123456', backgroundDirection: standing }), { from: STRAW, to: EMBER })).toEqual(canvas({ backgroundFrom: STRAW, backgroundTo: EMBER, backgroundDirection: standing }))
  })
})

describe('the remover of a canvas that runs', () => {
  it.each(['#ff8800', '#ABC', EMBER.toUpperCase()])('gives back the settings as they were before the writer, byte for byte, the background %s as it was written', (background) => {
    const before = settings({ background })
    const after = withoutCanvasRun(withCanvasRun(before, { from: background, to: STRAW, direction: 'left' }))
    expect(JSON.stringify(after)).toBe(JSON.stringify(before))
  })

  it('leaves the background that is shown where the canvas draws no run', () => {
    expect(withoutCanvasRun(canvas({ background: '#ff8800', backgroundDirection: 'up' }))).toEqual(settings({ background: '#ff8800' }))
  })

  it.each(NO_COLOUR_TEXTS)('takes the three words off settings whose background is %s and leaves it as it is', (_what, background) => {
    const said = odd({ background })
    const { backgroundFrom: _from, backgroundTo: _to, ...rest } = said
    expect(withoutCanvasRun(said)).toEqual(rest)
  })

  it('takes off a word that stands alone', () => {
    expect(withoutCanvasRun(settings({ backgroundDirection: 'up' }))).toEqual(settings())
    expect(withoutCanvasRun(settings({ backgroundTo: STRAW }))).toEqual(settings())
  })

  it('answers the same settings where no word stands', () => {
    const plain = settings()
    expect(withoutCanvasRun(plain)).toBe(plain)
  })
})

describe('the three words of a style that came from outside', () => {
  const ENDS = { fillFrom: PLUM, fillTo: PEACH }

  it.each(['right', 'up', 'left'])('are both ends and the direction %s', (direction) => {
    expect(readShapeFillRunWords({ ...ENDS, fillDirection: direction })).toEqual({ ...ENDS, fillDirection: direction })
  })

  it.each([undefined, 'down', 'spiral', 'Right', ' right', 'constructor', 'toString', 'hasOwnProperty', '__proto__', 7, null, ['left'], { way: 'left' }])('are both ends and no direction for the direction %j', (direction) => {
    expect(readShapeFillRunWords({ ...ENDS, fillDirection: direction })).toEqual(ENDS)
  })

  it('are read with the spaces round an end taken off, in capitals and in three digits as they are written', () => {
    expect(readShapeFillRunWords({ fillFrom: `  #ABC${String.fromCharCode(10)}`, fillTo: ' #E0A060 ' })).toEqual({ fillFrom: '#ABC', fillTo: '#E0A060' })
  })

  it('are read whatever the fill is: whether it still is the middle is not asked', () => {
    expect(readShapeFillRunWords({ ...ENDS, fill: 7 } as Record<string, unknown>)).toEqual(ENDS)
  })

  it.each([
    ['the first end alone', { fillFrom: PLUM }],
    ['the second end alone', { fillTo: PEACH }],
    ['a direction with no ends', { fillDirection: 'left' }],
    ['one end and a direction', { fillTo: PEACH, fillDirection: 'up' }],
    ['an end that is the name of a stock colour', { fillFrom: 'plum', fillTo: PEACH }],
    ['an end that is a text that is no colour', { fillFrom: PLUM, fillTo: '#e0a06' }],
    ['an end that is a number', { fillFrom: 7, fillTo: PEACH }],
    ['an end that is null', { fillFrom: PLUM, fillTo: null }],
    ['an end that is a list', { fillFrom: [PLUM], fillTo: PEACH }],
    ['an end that is an object', { fillFrom: PLUM, fillTo: { color: PEACH } }],
    ['an end that is a name every object has', { fillFrom: 'constructor', fillTo: '__proto__' }],
    ['an end of 1,000,000 letters', { fillFrom: PLUM, fillTo: 'e'.repeat(1_000_000) }],
    ['nothing', {}],
  ])('are none of the three for %s, and reading throws nothing', (_what, said) => {
    expect(readShapeFillRunWords(said)).toEqual({})
  })
})
