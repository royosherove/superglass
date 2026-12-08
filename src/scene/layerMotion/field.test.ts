import { describe, expect, it } from 'vitest'
import { FIELD, fieldAt, inPlace, standAbout } from './field'

/** The shares of the course a film of sixty frames a second would draw, and the ends. */
const shares = Array.from({ length: 101 }, (_, i) => i / 100)

describe('the look of a field as a function of the share of its course', () => {
  it('begins as a small rectangle at full rim of which nothing shows yet', () => {
    expect(fieldAt(0)).toEqual({ reach: FIELD.from, strength: 0, rim: 1, beat: 0, echo: 1 })
  })

  it('is the sheet at rest when the course is run', () => {
    expect(fieldAt(1)).toEqual({ reach: 1, strength: 1, rim: 0, beat: 0, echo: 1 })
  })

  it('runs outward and never back, and stands on the sheet\'s edge from the share `open` on', () => {
    for (let i = 1; i < shares.length; i++) expect(fieldAt(shares[i]).reach).toBeGreaterThanOrEqual(fieldAt(shares[i - 1]).reach)
    expect(fieldAt(FIELD.open - 0.01).reach).toBeLessThan(1)
    for (const t of shares.filter((share) => share >= FIELD.open)) expect(fieldAt(t).reach).toBe(1)
  })

  it('gathers over the place it opens from before it sweeps: a quarter of the way through it is still under a quarter of the size', () => {
    expect(fieldAt(0.25).reach).toBeLessThan(0.25)
    expect(fieldAt(0.5).reach).toBeGreaterThan(0.75)
  })

  it('comes up at once and shows whole from the share `whole` on', () => {
    expect(fieldAt(0.05).strength).toBeGreaterThan(0.3)
    for (let i = 1; i < shares.length; i++) expect(fieldAt(shares[i]).strength).toBeGreaterThanOrEqual(fieldAt(shares[i - 1]).strength)
    for (const t of shares.filter((share) => share >= FIELD.whole)) expect(fieldAt(t).strength).toBe(1)
  })

  it('keeps its rim wide until half way and narrows it to the border of rest without a step at the end', () => {
    for (const t of shares.filter((share) => share <= FIELD.rimHolds)) expect(fieldAt(t).rim).toBe(1)
    for (let i = 1; i < shares.length; i++) expect(fieldAt(shares[i]).rim).toBeLessThanOrEqual(fieldAt(shares[i - 1]).rim)
    // The last frame of a film of sixty a second, 16 ms before the end of 420: next to nothing of the swell is left.
    expect(fieldAt(1 - 16 / 420).rim).toBeLessThan(0.01)
  })

  it('beats twice, the second beat a third of the first, and is still at both ends and between the beats', () => {
    expect(fieldAt(0.25).beat).toBeCloseTo(1, 9)
    expect(fieldAt(0.75).beat).toBeCloseTo(FIELD.secondBeat, 9)
    for (const t of [0, 0.5, 1]) expect(fieldAt(t).beat).toBe(0)
    for (const t of shares) expect(fieldAt(t).beat).toBeGreaterThanOrEqual(0)
  })

  it('sends a second rim after the first: one with it as the field gathers, behind it while it sweeps, and one with it again before the end', () => {
    for (const t of shares) expect(fieldAt(t).echo).toBeLessThanOrEqual(1)
    expect(fieldAt(0.45).echo).toBeLessThan(0.6)
    for (const t of shares.filter((share) => share >= FIELD.open + FIELD.echoLag)) expect(fieldAt(t).echo).toBe(1)
    // It follows: where it stands, the first rim stood a moment before.
    expect(fieldAt(0.5).echo * fieldAt(0.5).reach).toBeCloseTo(fieldAt(0.5 - FIELD.echoLag).reach, 9)
  })

  it('is one course: beyond its ends it is its ends, so that a film read backwards is the same film', () => {
    expect(fieldAt(-0.2)).toEqual(fieldAt(0))
    expect(fieldAt(1.2)).toEqual(fieldAt(1))
  })

  it('has the sheet\'s size and shows whole all the way where it forms in place, with no second rim; its rim and its beat are the course\'s', () => {
    for (const t of [0, 0.1, 0.4, 0.75, 1]) expect(inPlace(fieldAt(t))).toEqual({ ...fieldAt(t), reach: 1, strength: 1, echo: 1 })
    expect(inPlace(fieldAt(1))).toEqual(fieldAt(1))
  })

  it('has the numbers the strips were tuned to', () => {
    expect(FIELD).toEqual({ from: 0.06, open: 0.7, whole: 0.35, rimHolds: 0.5, rim: 1.5, secondBeat: 1 / 3, tabFrom: 0.7, echoLag: 0.16, echoStrength: 0.55 })
  })
})

describe('a group that stands about the place its field opens from', () => {
  /** A group of the scene, as far as a field places it. */
  const group = () => {
    const placed = { scale: [1, 1, 1], position: [0, 0, 0] }
    const set = (into: number[]) => ({ set: (x: number, y: number, z: number) => void into.splice(0, 3, x, y, z) })
    return { placed, scale: set(placed.scale), position: set(placed.position) }
  }

  it('is whole and at its height where no field shows', () => {
    const g = group()
    standAbout(g, null, 240)
    expect(g.placed).toEqual({ scale: [1, 1, 1], position: [0, 240, 0] })
  })

  it('is scaled in plan alone, and the place the field opens from stays where it is', () => {
    const g = group()
    const origin = { x: 300, z: -120 }
    standAbout(g, { origin, reach: 0.25 }, 240)
    expect(g.placed.scale).toEqual([0.25, 1, 0.25])
    // A point of the group at the origin is drawn at the origin.
    expect(origin.x * g.placed.scale[0] + g.placed.position[0]).toBeCloseTo(origin.x, 9)
    expect(origin.z * g.placed.scale[2] + g.placed.position[2]).toBeCloseTo(origin.z, 9)
    expect(g.placed.position[1]).toBe(240)
  })
})
