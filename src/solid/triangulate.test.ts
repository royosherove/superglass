import { describe, expect, it } from 'vitest'
import { buildSolid } from './build'
import { readParts } from './parts'
import { measured } from './testing/measured'

const HEIGHT = 10

/** What an outline measures once it stands: its upper face, and its volume by its height. They are one number where the face is the outline. */
function stands(path: string, bevel?: number) {
  const read = readParts({ superglass: 'shape/1', parts: [{ is: 'outline', at: [0, 0, 0], path, height: HEIGHT, ...(bevel && { bevel }) }] })
  if (!read.ok) throw new Error(read.problems.join(' '))
  const built = buildSolid(read.parts)
  if (!built.ok) throw new Error(built.problem)
  const { faces, volume } = measured(built.solid)
  return { face: Math.round(faces * 100) / 100, volume: Math.round((volume / HEIGHT) * 100) / 100, thinned: built.solid.thinned }
}

const PLATE = 'M0 0H100V100H0Z'
/** A hole that stands on its corner about a point. */
const lozenge = (x: number, y: number, reach: number): string => `M${x} ${y - reach}L${x + reach} ${y} ${x} ${y + reach} ${x - reach} ${y}Z`

describe('the face of an outline', () => {
  it.each([
    ['holes that touch one another at their corners, in a row', `${PLATE}${[20, 40, 60, 80].map((x) => lozenge(x, 50, 10)).join('')}`, 10_000 - 4 * 200],
    ['holes that touch one another all round', `${PLATE}${[30, 50, 70].flatMap((x) => [30, 50, 70].map((y) => lozenge(x, y, 10))).join('')}`, 10_000 - 9 * 200],
    ['square holes that meet at a corner, as on a chess board', `${PLATE}M20 20H40V40H20ZM40 40H60V60H40ZM60 20H80V40H60ZM20 60H40V80H20ZM60 60H80V80H60Z`, 10_000 - 5 * 400],
    ['a corner of a hole on the line between two others', `${PLATE}M50 10H60V20H50ZM50 40H60V50H50ZM50 70H60V80H50ZM10 40H20V50H10Z`, 10_000 - 4 * 100],
  ])('is the plate without its holes: %s', (_, path, area) => {
    expect(stands(path)).toEqual({ face: area, volume: area, thinned: undefined })
  })

  it('stands with a hole of no size among the others', () => {
    expect(stands(`${PLATE}M50 10H60V20H50ZM50 40H60V50H50ZM50 70H60V80H50ZM10 40H20V50H10ZM30 30L30 30 30 30Z`)).toMatchObject({ face: 9600, volume: 9600 })
  })

  it('is what an outline paints that crosses itself: two sails of a bow tie, side by side', () => {
    expect(stands('M0 0L40 40V0L0 40Z')).toMatchObject({ face: 800, volume: 800 })
  })

  it('stays as it is drawn where the outline crosses itself everywhere, so that a figure of many of them stands', () => {
    const scribble = (seed: number): string => `M${Array.from({ length: 80 }, (_, i) => `${(i * (seed + 37) * 7919) % 101} ${(i * i * (seed + 11) * 104_729) % 103}`).join(' ')}Z`
    const read = readParts({ superglass: 'shape/1', parts: Array.from({ length: 40 }, (_, i) => ({ is: 'outline', at: [0, i * 20, 0], path: scribble(i), height: HEIGHT })) })
    const built = read.ok ? buildSolid(read.parts) : null
    expect(built?.ok && built.solid.triangles).toBeLessThan(20_000)
  })

  it('counts nothing towards the bound of a figure that taking outlines apart added', () => {
    const bows = Array.from({ length: 50 }, (_, i) => `M${i * 5} 0l4 4v-4l-4 4z`).join('')
    const balls = (count: number) => Array.from({ length: count }, (_, i) => ({ is: 'sphere', at: [i * 10, 50, 0], size: [9] }))
    const built = (...parts: object[]) => {
      const read = readParts({ superglass: 'shape/1', parts })
      return read.ok ? buildSolid(read.parts) : null
    }
    // 720 triangles a ball; a bow is 12 as it is drawn and 16 as its two sails.
    const sails = Array.from({ length: 10 }, (_, i) => ({ is: 'outline', at: [0, i * 20, 0], path: bows, height: HEIGHT }))
    const full = built(...balls(130), ...sails)
    expect(full?.ok && full.solid.triangles).toBe(130 * 720 + 500 * 16)
    expect(built(...balls(139))?.ok).toBe(false)
  })

  it('may have a rounded edge where the outline crosses itself', () => {
    const { face, volume, thinned } = stands('M0 0L40 40V0L0 40Z', 1)
    expect(face).toBeGreaterThan(550)
    expect(face).toBeLessThan(volume)
    expect(volume).toBeLessThan(800)
    expect(thinned).toBeUndefined()
  })
})
