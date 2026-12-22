import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { drawMark, holdsPointer, markAt, POINTER_MARK, RING_MS } from './pointerMark'
import type { MarkPen } from './pointerMark'
import type { At, PointerPlace, Take } from './take'
import { stillTake } from './takeWrittenTestkit'

const at = (ms: number, x: number, down = false): At<PointerPlace | null> => ({ ms, is: { x, y: 0.5, down } })
/** A hand comes onto the canvas, moves, presses and lets go at once, drags later, and leaves. */
const take: Take = {
  ...stillTake(),
  length: 3000,
  pointer: [at(100, 0.1), at(200, 0.2), at(500, 0.2, true), at(540, 0.2), at(1000, 0.3, true), at(1100, 0.4, true), at(1500, 0.5, true), at(1600, 0.5), { ms: 2000, is: null }, at(2500, 0.9)],
}

/** A pen that writes down what it is asked. */
function pen(): { pen: MarkPen; asked: string[] } {
  const asked: string[] = []
  const say = (word: string) => (...numbers: number[]) => void asked.push(`${word} ${numbers.map((number) => Math.round(number * 100) / 100).join(' ')}`.trim())
  const lines = { beginPath: say('begin'), moveTo: say('move'), lineTo: say('line'), closePath: say('close'), arc: say('arc'), fill: () => void asked.push(`fill ${String(lines.fillStyle)}`), stroke: () => void asked.push(`stroke ${String(lines.strokeStyle)} ${lines.lineWidth}`), fillStyle: '', strokeStyle: '', lineWidth: 0, lineJoin: 'miter' }
  return { pen: lines as unknown as MarkPen, asked }
}

describe('where the mark of the pointer stands', () => {
  it('is nowhere before the pointer first moved over the canvas, from where it left the canvas, and in a take with no track', () => {
    expect([markAt(take, 0), markAt(take, 99), markAt(take, 2000), markAt(take, 2499), markAt(stillTake(), 500)]).toEqual([null, null, null, null, null])
    expect([holdsPointer(take), holdsPointer(stillTake()), holdsPointer({ ...stillTake(), pointer: [] })]).toEqual([true, false, false])
  })

  it('is where the pointer was last noted, between two entries the earlier one, after the last entry the last', () => {
    expect([markAt(take, 100), markAt(take, 199), markAt(take, 200), markAt(take, 2999)]).toEqual([
      { x: 0.1, y: 0.5, ring: null },
      { x: 0.1, y: 0.5, ring: null },
      { x: 0.2, y: 0.5, ring: null },
      { x: 0.9, y: 0.5, ring: null },
    ])
  })

  it('shows a ring for three tenths of a second from a press, growing, however soon the button was let go', () => {
    expect(RING_MS).toBe(300)
    expect([499, 500, 650, 799, 800].map((ms) => markAt(take, ms)?.ring)).toEqual([null, 0, 0.5, 299 / 300, null])
  })

  it('shows one ring for a drag, at its press, and none while the button stays down or when it is let go', () => {
    expect([1000, 1150, 1299, 1300, 1500, 1600, 1700].map((ms) => markAt(take, ms)?.ring)).toEqual([0, 0.5, 299 / 300, null, null, null, null])
    // The ring follows the arrow: it stands where the pointer is now.
    expect(markAt(take, 1150)).toEqual({ x: 0.4, y: 0.5, ring: 0.5 })
  })

  it('shows a ring where the pointer came onto the canvas with a button down', () => {
    expect(markAt({ ...take, pointer: [{ ms: 2000, is: null }, at(2100, 0.6, true)] }, 2130)).toEqual({ x: 0.6, y: 0.5, ring: 0.1 })
  })

  it('reads a number of entries that grows with the logarithm of the track, and no more than a ring is long behind the moment', () => {
    const long: Take = { ...stillTake(), length: 600_000, pointer: Array.from({ length: 18_000 }, (_, step) => at(step * 33, (step % 100) / 100, true)) }
    let read = 0
    const counted: Take = { ...long, pointer: new Proxy(long.pointer as Array<At<PointerPlace | null>>, { get: (track, key, self) => (typeof key === 'string' && /^\d+$/.test(key) && (read += 1), Reflect.get(track, key, self) as unknown) }) }
    expect(markAt(counted, 300_000)?.ring).toBeNull()
    expect(read).toBeLessThan(60)
  })
})

describe('the drawing of the mark', () => {
  it('is an arrow of the app’s own, 24 pixels of the screen high from its tip, white with a dark edge', () => {
    const { pen: lines, asked } = pen()
    drawMark(lines, null, 100, 50, 1)
    expect(POINTER_MARK.arrow).toBe(24)
    expect(asked).toEqual(['begin', 'move 100 50', 'line 100 70.64', 'line 104.8 66.32', 'line 108.16 74', 'line 111.28 72.68', 'line 107.92 65.24', 'line 114.4 65.24', 'close', 'fill #ffffff', 'stroke #111827 1.5'])
  })

  it('draws the ring first, around the tip: a dark line under a white one, from 6 pixels of radius at the press to 20', () => {
    const rings = [0, 0.5, 1].map((ring) => {
      const { pen: lines, asked } = pen()
      drawMark(lines, ring, 100, 50, 1)
      return asked.slice(0, 6)
    })
    expect(rings[0]).toEqual(['begin', 'arc 100 50 6 0 6.28', 'stroke #111827 5.5', 'begin', 'arc 100 50 6 0 6.28', 'stroke #ffffff 2.5'])
    expect([rings[1][1], rings[2][1]]).toEqual(['arc 100 50 13 0 6.28', 'arc 100 50 20 0 6.28'])
  })

  it('scales every length with the picture: half as large again in a film that is half as large again', () => {
    const { pen: lines, asked } = pen()
    drawMark(lines, 1, 300, 150, 1.5)
    expect([asked[1], asked[2], asked[8], asked[16]]).toEqual(['arc 300 150 30 0 6.28', 'stroke #111827 8.25', 'line 300 180.96', 'stroke #111827 2.25'])
  })

  it('brings in no store, no stage, no page and no picture file', () => {
    const source = readFileSync(new URL('./pointerMark.ts', import.meta.url), 'utf8')
    expect(source.match(/^import .*$/gm)).toEqual(["import { countAt } from './take'", "import type { Take } from './take'"])
    expect(source).not.toMatch(/\b(document|window|Image|url\()/)
  })
})
