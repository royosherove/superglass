import { describe, expect, it } from 'vitest'
import { DEFAULT_NODE_STYLE } from './defaults'
import { FILL_RUN_WORDS, shapeFillRun, withFillChosen, withFillRun } from './fillRun'
import type { Color, NodeStyle, ShapeKind } from './types'

/** A fill of a harbour at dawn: the two ends of its run, a colour chosen on purpose, and a fill that no run of these ends has as its middle. */
const MIST: Color = '#d0e4f2'
const QUAY: Color = '#204a6e'
const BUOY: Color = '#e4572e'
const RUST: Color = '#7a3b1d'

const plain = (more: Partial<NodeStyle> = {}): NodeStyle => ({ ...DEFAULT_NODE_STYLE, fill: RUST, ...more })
const running = (more: Partial<NodeStyle> = {}): NodeStyle => ({ ...withFillRun(plain(), { from: MIST, to: QUAY, direction: 'left' }), ...more })
const shape = (style: NodeStyle, kind: ShapeKind = 'box') => ({ kind, style })
const RUN_WORDS = Object.values(FILL_RUN_WORDS)
const wordsOf = (style: NodeStyle) => RUN_WORDS.filter((word) => word in style)
const noValue = (style: NodeStyle) => Object.entries(style).filter(([, value]) => value === undefined).map(([word]) => word)

describe('a colour chosen on purpose for a fill', () => {
  it('is one colour on a shape that runs: that fill, the three words gone with no key left, and it says that words went off', () => {
    const worn = running()
    expect(shapeFillRun(shape(worn))).toBeDefined()
    const { style, runTakenOff } = withFillChosen(shape(worn), { fill: BUOY })
    expect(style).toEqual(plain({ fill: BUOY }))
    expect([wordsOf(style), noValue(style), runTakenOff]).toEqual([[], [], true])
    expect(Object.keys(style)).toEqual(Object.keys(plain()))
    // The style that was handed in is not written in.
    expect(wordsOf(worn)).toEqual(RUN_WORDS)
  })

  it('is one colour too where the fill chosen is the very middle that the run shows', () => {
    const worn = running()
    const { style, runTakenOff } = withFillChosen(shape(worn), { fill: worn.fill.toUpperCase() })
    expect([style.fill, wordsOf(style), runTakenOff]).toEqual([worn.fill.toUpperCase(), [], true])
  })

  it.each<[string, Partial<NodeStyle>]>([
    ['a text colour', { textColor: BUOY }],
    ['a mark colour', { markColor: BUOY }],
    ['a size of the name and bold', { fontSize: 19, bold: true }],
  ])('leaves the three words to the byte under a patch that says no fill: %s', (_said, patch) => {
    const worn = running()
    const { style, runTakenOff } = withFillChosen(shape(worn), patch)
    expect(JSON.stringify(style)).toBe(JSON.stringify({ ...worn, ...patch }))
    expect([shapeFillRun(shape(style)) !== undefined, runTakenOff]).toEqual([true, false])
  })

  it.each<[string, Color]>([
    ['as it is written', RUST],
    ['in capitals', RUST.toUpperCase()],
  ])('hands the same style back for the very fill that stands on a shape whose words are not drawn: %s', (_said, fill) => {
    const stale = running({ fill: RUST })
    expect(shapeFillRun(shape(stale))).toBeUndefined()
    const chosen = withFillChosen(shape(stale), { fill })
    expect(wordsOf(chosen.style)).toEqual(RUN_WORDS)
    expect(chosen.runTakenOff).toBe(false)
    if (fill === RUST) expect(chosen.style).toBe(stale)
  })

  it('takes words that are not drawn off for another fill: on a box whose fill is no longer the middle and on a can', () => {
    const stale = running({ fill: RUST })
    const can = running()
    expect(shapeFillRun(shape(can, 'cylinder'))).toBeUndefined()
    for (const [worn, kind] of [[stale, 'box'], [can, 'cylinder']] as const) {
      const { style, runTakenOff } = withFillChosen(shape(worn, kind), { fill: BUOY })
      expect([style.fill, wordsOf(style), noValue(style), runTakenOff]).toEqual([BUOY, [], [], true])
    }
  })

  it('lays the patch as it is on a shape that bears no word, and hands the same style back where the patch says what stands', () => {
    const worn = plain()
    expect(withFillChosen(shape(worn), { fill: BUOY, markColor: MIST })).toEqual({ style: { ...worn, fill: BUOY, markColor: MIST }, runTakenOff: false })
    expect(withFillChosen(shape(worn), { fill: RUST }).style).toBe(worn)
    // A word given back as nothing is laid as the patch says it: it is no word of a run.
    expect('markColor' in withFillChosen(shape(worn), { fill: BUOY, markColor: undefined }).style).toBe(true)
  })
})
