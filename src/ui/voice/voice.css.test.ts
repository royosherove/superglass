import { describe, expect, it } from 'vitest'
import { blocks, declarations, sheet } from '../../styles/testing/sheet'

/**
 * What the stylesheet says of the size of the sign's place at a desk (VoiceOnStage.tsx, `AtADesk`). What a
 * window paints is measured in the app (e2e/voice-hear.spec.ts and the microphone rows of the table of tries).
 */

const css = sheet('ui/voice/voice.css')

describe('the place of the sign of what the app hears, at a desk', () => {
  it('is, whole, as large as the largest sign that listens: 460 px wide, or the stage, and as tall as the head, three lines of the large letters and the foot’s one row', () => {
    const place = declarations(css, '.app__overlay .voice-place')
    expect(place.get('width')).toBe('min(460px, calc(100% - var(--sp-5)))')
    expect(place.get('--voice-whole')).toBe('calc(2 * var(--sp-3) + 2 * var(--sp-2) + 4 * var(--voice-line) * var(--text-xl) + var(--control-h))')
    expect(place.get('min-height')).toBe('var(--voice-whole)')
  })

  it('is nothing a pointer meets: a press on what the sign does not fill is the drawing’s', () => {
    expect(declarations(css, '.app__overlay .voice-place').get('pointer-events')).toBe('none')
    expect(declarations(css, '.app__overlay .voice-sign').get('pointer-events')).toBe('auto')
  })

  it.each(['.app__overlay .voice-place[data-voice-short]', ".app__overlay .voice-place[data-room-gave='hide']"])('is, short, as large as the short sign (%s)', (short) => {
    const place = declarations(css, short)
    expect([place.get('width'), place.get('min-height')]).toEqual(['max-content', '0'])
  })

  it.each(["[data-voice-sign='opening']", "[data-voice-sign='on']"])('holds a sign that listens whole: the sign (%s) never outgrows it, its head and foot stay whole and what stands between them is cut', (listens) => {
    expect(declarations(css, `.voice-place .voice-sign${listens}`).get('max-height')).toBe('var(--voice-whole)')
    expect(declarations(css, '.voice-place .voice-sign[data-voice-sign] > .voice-sign__head').get('flex')).toBe('none')
    expect(declarations(css, '.voice-place .voice-sign[data-voice-sign] > .voice-sign__foot').get('flex')).toBe('none')
    expect(Object.fromEntries(declarations(css, ".voice-place .voice-sign[data-voice-sign] > [role='status']"))).toMatchObject({ 'min-height': '0', overflow: 'hidden' })
  })

  it.each(['.voice-sign__words', '.voice-sign__agent'])('cuts %s with an ellipsis after two lines, and after one beside the other', (part) => {
    expect(declarations(css, `.voice-place .voice-sign[data-voice-sign] ${part}`).get('-webkit-line-clamp')).toBe('2')
    expect(declarations(css, ".voice-place .voice-sign[data-voice-sign] [role='status']:has(> .voice-sign__agent) > .voice-sign__words").get('-webkit-line-clamp')).toBe('1')
    expect(declarations(css, ".voice-place .voice-sign[data-voice-sign] [role='status']:has(> .voice-sign__says) > .voice-sign__agent").get('-webkit-line-clamp')).toBe('1')
  })
})

describe('the steps of “How the app hears”', () => {
  it('stand under one another, each under a hairline, with no box round it', () => {
    const step = declarations(css, '.hearing__step')
    expect(['border', 'border-radius'].filter((property) => step.has(property))).toEqual([])
    expect(step.get('border-top')).toBe('1px solid var(--line)')
  })
})

/** The sign in its short form, as the room shows it and as the sheet stands it where the room found no place. */
const SHORT = ['.voice-place[data-voice-short] .voice-sign[data-voice-sign]', ".voice-place[data-room-gave='hide'] .voice-sign[data-voice-sign]"]

describe.each(SHORT)('the short sign (%s)', (short) => {
  it('is as wide as the two words it carries, whatever it has to say: its head takes no width of its own', () => {
    expect(declarations(css, short).get('grid-template-columns')).toBe('minmax(0, 1fr) auto')
    expect(declarations(css, `${short}::before`).get('content')).toBe('attr(data-voice-short-size)')
    const head = declarations(css, `${short} .voice-sign__head`)
    expect([head.get('width'), head.get('min-width')]).toEqual(['0', '100%'])
    expect(declarations(css, `${short} .voice-sign__stop::after`).get('content')).toBe('attr(data-voice-short-size)')
  })

  it('carries one line under its head, always there and as wide as the sign whatever it says; the whole sign does not draw it', () => {
    expect(declarations(css, '.voice-sign__line').get('display')).toBe('none')
    expect(Object.fromEntries(declarations(css, `${short} .voice-sign__line`))).toMatchObject({ display: 'flex', 'grid-area': '2 / 1 / 3 / 3', width: '0', 'min-width': '100%', height: 'calc(var(--voice-line) * var(--text-lg))', overflow: 'hidden' })
    expect(Object.fromEntries(declarations(css, '.voice-sign__line-words'))).toMatchObject({ 'min-width': '0', overflow: 'hidden', 'text-overflow': 'ellipsis' })
    expect(Object.fromEntries(declarations(css, '.voice-sign__line-then'))).toMatchObject({ flex: 'none', 'max-width': '100%', overflow: 'hidden', 'text-overflow': 'ellipsis' })
  })

  it('gives no room to the seconds or to a button other than the one that stops', () => {
    expect(declarations(css, `${short} .voice-sign__seconds`).get('display')).toBe('none')
    expect(declarations(css, `${short} .voice-sign__foot > :not([data-voice-stop]):not(.voice-sign__hint)`).get('display')).toBe('none')
  })

  it.each(['.voice-sign__state', '.voice-sign__hint', "[role='status']", "[role='status'] > *"])('keeps %s in the page for a screen reader as a point at its corner, with no edge that could show', (part) => {
    const kept = declarations(css, `${short} ${part}`)
    expect(Object.fromEntries(kept)).toMatchObject({ position: 'absolute', top: '0', left: '0', width: '1px', height: '1px', padding: '0', border: '0', overflow: 'hidden' })
  })
})

describe('the folded sign, which the room gives where the short sign has no place either', () => {
  const folded = '.voice-place[data-folded] .voice-sign[data-voice-sign]'
  const changed = ['', ' .voice-sign__foot', ' .voice-sign__line']

  it('stands its head over the button that stops it, in one column, and draws no line under them', () => {
    expect(declarations(css, folded).get('grid-template-columns')).toBe('minmax(0, 1fr)')
    expect(declarations(css, `${folded} .voice-sign__foot`).get('grid-area')).toBe('2 / 1')
    expect(declarations(css, `${folded} .voice-sign__line`).get('display')).toBe('none')
  })

  it.each(changed)('is the short sign in everything else: its rule (%s) stands after the short sign’s, which is as specific', (part) => {
    const heads = blocks(css).map((block) => block.head.split(',').map((one) => one.trim()))
    const last = (selector: string): number => heads.findLastIndex((head) => head.includes(selector))
    expect(last(`${SHORT[0]}${part}`)).toBeGreaterThanOrEqual(0)
    expect(last(`${folded}${part}`)).toBeGreaterThan(last(`${SHORT[0]}${part}`))
  })
})
