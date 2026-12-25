import { describe, expect, it } from 'vitest'
import type { Phase } from '../model/types'
import type { At, Take, TakeLook } from '../record/take'
import type { LookRest } from '../record/takeLooking'
import { REST, stillTake, yard } from '../record/takeWrittenTestkit'
import { PANEL, PANEL_EDGE, PANEL_INK, PANEL_MUTED } from '../scene/factory/platePaint'
import { plateFont } from '../scene/factory/plate'
import { CAPTION_SIDES, captionMetrics } from '../scene/factory/stageText'
import { drawLabel, holdsLabel, labelAt, someLabel } from './filmLabel'
import type { FilmLabel, LabelPen } from './filmLabel'

const PHASES: Phase[] = [
  { id: 'winter', name: 'Winter' },
  { id: 'spring', name: 'Spring thaw' },
  { id: 'summer', name: 'Summer' },
]
const RENAMED: Phase[] = PHASES.map((phase) => (phase.id === 'spring' ? { ...phase, name: 'Thaw' } : phase))
const drawing = { ...yard(), phases: PHASES }
const look = (rest?: LookRest): TakeLook => ({ flat: true, projection: 'perspective', ...(rest ? { rest } : {}) })
const held = (phase: string): LookRest => ({ ...REST.phase, phaseAt: phase, phaseHolds: { phase, shapes: ['crane'], gone: [] } })
const holds = (phase: string): TakeLook => look(held(phase))
const looks: Array<At<TakeLook>> = [
  { ms: 500, is: holds('spring') },
  { ms: 1500, is: holds('summer') },
  { ms: 2500, is: look(REST.press) },
]
/**
 * Every phase is shown at the press; the second phase holds the stage from 500 and is renamed at 1000; the third
 * holds from 1500 and is taken out of the drawing at 2000; every phase is shown again from 2500.
 */
const take: Take = {
  ...stillTake(drawing),
  length: 3000,
  look: look(REST.press),
  looks,
  states: [
    { ms: 1000, is: { ...drawing, phases: RENAMED } },
    { ms: 2000, is: { ...drawing, phases: RENAMED.slice(0, 2) } },
  ],
}
/** The same hand in a take that was made before the rest of looking was noted. */
const before: Take = { ...take, look: look(), looks: looks.map((entry) => ({ ms: entry.ms, is: look() })) }

const sizeOf = (font: string): number => Number(/([\d.]+)px/.exec(font)?.[1])
const round = (number: number): number => Math.round(number * 100) / 100

/** A pen that writes down what it is asked; a letter is half as wide as its font is high. */
function pen(): { pen: LabelPen; asked: string[] } {
  const asked: string[] = []
  const lines = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    textAlign: 'start',
    textBaseline: 'top',
    beginPath: () => void asked.push('begin'),
    roundRect: (...numbers: number[]) => void asked.push(`box ${numbers.map(round).join(' ')}`),
    fill: () => void asked.push(`fill ${lines.fillStyle}`),
    stroke: () => void asked.push(`stroke ${lines.strokeStyle} ${lines.lineWidth}`),
    fillText: (text: string, x: number, y: number) => void asked.push(`text ${text} | ${round(x)} ${round(y)} | ${lines.fillStyle} | ${lines.font} | ${lines.textAlign} ${lines.textBaseline}`),
    measureText: (text: string) => ({ width: text.length * sizeOf(lines.font) * 0.5 }),
  }
  return { pen: lines as unknown as LabelPen, asked }
}

const drawn = (label: FilmLabel | null, width: number, height: number): string[] => {
  const { pen: stub, asked } = pen()
  drawLabel(stub, label, { width, height })
  return asked
}
const texts = (asked: readonly string[]): string[] => asked.filter((line) => line.startsWith('text ')).map((line) => line.slice(5).split(' | ')[0])

describe('the words that stand at a millisecond of a take', () => {
  it('are none before a phase holds the stage, its place and its name while it holds, and none where every phase is shown', () => {
    expect([0, 499, 500, 999, 1500, 1999, 2500, 2999].map((ms) => labelAt(take, ms))).toEqual([
      null,
      null,
      { over: 'Phase 2 of 3', words: 'Spring thaw' },
      { over: 'Phase 2 of 3', words: 'Spring thaw' },
      { over: 'Phase 3 of 3', words: 'Summer' },
      { over: 'Phase 3 of 3', words: 'Summer' },
      null,
      null,
    ])
  })

  it('say the name of a renamed phase as the state that stands has it', () => {
    expect([labelAt(take, 999)?.words, labelAt(take, 1000)?.words, labelAt(take, 1499)?.words]).toEqual(['Spring thaw', 'Thaw', 'Thaw'])
  })

  it('are none for a phase that the state does not hold, and the place counts the phases of the state that stands', () => {
    expect([labelAt(take, 1999), labelAt(take, 2000), labelAt(take, 2499)]).toEqual([{ over: 'Phase 3 of 3', words: 'Summer' }, null, null])
    const fewer: Take = { ...take, looks: [{ ms: 2100, is: holds('spring') }] }
    expect(labelAt(fewer, 2100)).toEqual({ over: 'Phase 2 of 2', words: 'Thaw' })
  })

  it('are of the phase that holds the stage, never of the phase in hand', () => {
    const inHand = (phaseAt: string, rest: LookRest): Take => ({ ...stillTake(drawing), look: look({ ...rest, phaseAt }) })
    expect(labelAt(inHand('winter', held('spring')), 0)).toEqual({ over: 'Phase 2 of 3', words: 'Spring thaw' })
    const notHeld = inHand('spring', REST.press)
    expect([labelAt(notHeld, 0), holdsLabel(notHeld)]).toEqual([null, false])
  })

  it('are none in a take that was made before the rest of looking was noted, which holds no label', () => {
    expect([500, 1000, 1500].map((ms) => labelAt(before, ms))).toEqual([null, null, null])
    expect([holdsLabel(before), holdsLabel(stillTake(drawing)), holdsLabel(take)]).toEqual([false, false, true])
  })

  it('are held by a take only where some moment of it says them', () => {
    const gone: Take = { ...take, drawing: yard(), states: [] }
    const late: Take = { ...gone, states: [{ ms: 1200, is: drawing }] }
    const atThePress: Take = { ...stillTake(drawing), look: holds('winter') }
    expect([holdsLabel(gone), holdsLabel(late), holdsLabel(atThePress), holdsLabel({ ...take, looks: [] })]).toEqual([false, true, true, false])
    expect(labelAt(late, 1200)).toEqual({ over: 'Phase 2 of 3', words: 'Spring thaw' })
  })

  it('are given once for a take: a label that some moment of it says, and none for a take that holds none', () => {
    const late: Take = { ...take, drawing: yard(), states: [{ ms: 1200, is: drawing }] }
    expect([someLabel(take), someLabel(late)]).toEqual([
      { over: 'Phase 2 of 3', words: 'Spring thaw' },
      { over: 'Phase 3 of 3', words: 'Summer' },
    ])
    expect([someLabel(before), someLabel(stillTake(drawing))]).toEqual([null, null])
  })

  it('are held by no take in which no phase ever held the stage, and that is said without a look at its states', () => {
    let read = 0
    const counted = (ms: number): At<typeof drawing> => ({
      get ms() {
        read += 1
        return ms
      },
      is: drawing,
    })
    const states = Array.from({ length: 1000 }, (_, at) => counted(at))
    const never: Take = { ...stillTake(drawing), look: look(REST.press), looks: [{ ms: 400, is: look(REST.focus) }], states }
    expect([holdsLabel(never), read]).toEqual([false, 0])
    expect([holdsLabel({ ...never, looks: [{ ms: 400, is: holds('winter') }] }), read > 0]).toEqual([true, true])
  })

  it('are the same words when the same take is asked twice, and the take is as it was', () => {
    const was = JSON.stringify(take)
    expect(labelAt(take, 700)).toEqual({ over: 'Phase 2 of 3', words: 'Spring thaw' })
    expect(labelAt(take, 700)).toEqual(labelAt(take, 700))
    expect(JSON.stringify(take)).toBe(was)
  })
})

describe('the label drawn into the frame of a film', () => {
  const label: FilmLabel = { over: 'Phase 2 of 3', words: 'Spring thaw' }
  /** How high the panel is in a film this high, and the sizes of the small line and of the words in it. */
  const high = (height: number): number => drawn(label, 1920, height)[1].slice(4).split(' ').map(Number)[3]
  const fonts = (height: number): number[] => drawn(label, 1920, height).filter((line) => line.startsWith('text ')).map((line) => round(sizeOf(line.split(' | ')[3])))

  it('draws nothing where nothing stands, and a panel with two lines where a label does', () => {
    expect(drawn(null, 1280, 720)).toEqual([])
    expect(texts(drawn(label, 1280, 720))).toEqual(['Phase 2 of 3', 'Spring thaw'])
  })

  it.each([
    [1280, 720],
    [1920, 1080],
  ])('stands at the bottom centre of a film of %i by %i with its lower edge 6 hundredths of the height above the bottom, by the numbers of a caption for an audience', (width, height) => {
    const metrics = captionMetrics(height, true)
    // By the stub pen the words are the wider line: eleven letters, each half as wide as the font is high.
    const wide = Math.ceil(11 * metrics.font * 0.5 + metrics.padX * 2)
    const high = metrics.line + metrics.titleLine + metrics.padY * 2
    const left = (width - wide) / 2
    const top = height * 0.94 - high
    const middle = round(width / 2)
    expect(drawn(label, width, height)).toEqual([
      'begin',
      `box ${[left, top, wide, high, metrics.corner].map(round).join(' ')}`,
      `fill ${PANEL}`,
      'begin',
      `box ${[left + 0.5, top + 0.5, wide - 1, high - 1, metrics.corner - 0.5].map(round).join(' ')}`,
      `stroke ${PANEL_EDGE} 1`,
      `text Phase 2 of 3 | ${middle} ${round(top + metrics.padY + metrics.titleLine - metrics.titleFont * 0.42)} | ${PANEL_MUTED} | ${plateFont(700, metrics.titleFont)} | center alphabetic`,
      `text Spring thaw | ${middle} ${round(top + metrics.padY + metrics.titleLine + metrics.line - metrics.font * 0.4)} | ${PANEL_INK} | ${plateFont(500, metrics.font)} | center alphabetic`,
    ])
  })

  it('writes letters of 2.8 hundredths of the height, the size of a caption for an audience: 20.16 pixels in a film 720 high and 30.24 in one 1080 high, the small line eight tenths of that', () => {
    expect([fonts(720), fonts(1080)]).toEqual([
      [16.13, 20.16],
      [24.19, 30.24],
    ])
  })

  it('cuts a name of 40 letters in a narrow film to one line that ends in three dots and fits the room of a caption', () => {
    const name = 'Harbour works along the far western quay'
    expect(name).toHaveLength(40)
    const asked = drawn({ over: 'Phase 12 of 12', words: name }, 320, 720)
    const [over, words] = texts(asked)
    expect(texts(asked)).toHaveLength(2)
    expect(over).toBe('Phase 12 of 12')
    expect(words.endsWith('…')).toBe(true)
    expect(name.startsWith(words.slice(0, -1).trimEnd())).toBe(true)
    const metrics = captionMetrics(720, true)
    const room = 320 - CAPTION_SIDES - metrics.padX * 2
    expect(words.length * metrics.font * 0.5).toBeLessThanOrEqual(room)
    // The panel is no wider than the room of a caption in that film.
    const [, , wide] = asked[1].slice(4).split(' ').map(Number)
    expect(wide).toBeLessThanOrEqual(320 - CAPTION_SIDES)
  })

  it('is a panel 78.14 pixels high in a film 720 high and 117.21 in one 1080 high, and never higher than 11 hundredths of a film from 720 high', () => {
    expect([720, 1080].map(high)).toEqual([78.14, 117.21])
    const shares = Array.from({ length: 37 }, (_, at) => high(720 + at * 40) / (720 + at * 40))
    expect(Math.max(...shares)).toBeLessThanOrEqual(0.11)
  })

  it.each([360, 240, 120, 16])('makes the letters smaller in a film %i high: the panel is a fifth of the height, its lower edge 6 hundredths of it above the bottom, and the words stand a line under the small line', (height) => {
    const asked = drawn(label, 1920, height)
    const [, top, , tall] = asked[1].slice(4).split(' ').map(Number)
    const [over, words] = asked.filter((line) => line.startsWith('text ')).map((line) => ({ size: sizeOf(line.split(' | ')[3]), base: Number(line.split(' | ')[1].split(' ')[1]) }))
    expect([tall, round(top + tall)]).toEqual([round(height * 0.2), round(height * 0.94)])
    expect(over.size).toBeGreaterThan(0)
    expect(words.size).toBeCloseTo(over.size / 0.8, 5)
    expect(words.base - over.base).toBeGreaterThan(words.size)
    expect(words.base).toBeLessThan(top + tall)
  })

  it('writes letters of 18.58 pixels in a film 360 high, 12.38 in one 240 high and 0.83 in one 16 high, the small line eight tenths of that', () => {
    expect([360, 240, 16].map(fonts)).toEqual([
      [14.86, 18.58],
      [9.91, 12.38],
      [0.66, 0.83],
    ])
  })

  it('holds a line to the 64 letters of a caption however wide the film is', () => {
    const [over] = texts(drawn({ over: 'a'.repeat(70), words: 'Thaw' }, 3840, 2160))
    expect([over.length, over.endsWith('…')]).toEqual([64, true])
  })
})
