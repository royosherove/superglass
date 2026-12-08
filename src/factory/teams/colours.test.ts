import { describe, expect, it } from 'vitest'
import { selectionColor } from '../../model/colors'
import { BACKGROUNDS } from '../../model/defaults'
import { BETWEEN_COLOUR, MORE_TEAMS_COLOUR, NO_TEAM_COLOUR, TEAM_COLOURS, teamColour } from './colours'

/** A colour in CIE L*a*b* (D65): equal steps in it are about equal steps to the eye. */
function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map(f)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

/** How far two colours are apart (CIE76): about 2 is just seen side by side; 25 and more is another colour at a glance. */
function apart(a: string, b: string): number {
  const [p, q] = [lab(a), lab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

const least = (pairs: Array<[string, string]>): number => Math.floor(Math.min(...pairs.map(([a, b]) => apart(a, b))))

const ALL = [...TEAM_COLOURS, MORE_TEAMS_COLOUR, BETWEEN_COLOUR, NO_TEAM_COLOUR]
const paper = (id: string): string => BACKGROUNDS.find((one) => one.id === id)?.color ?? ''

describe('the colours of the lens Teams', () => {
  it('are ten for the teams, and one for every team after the tenth', () => {
    expect(TEAM_COLOURS).toHaveLength(10)
    expect(new Set(ALL).size).toBe(13)
    expect(teamColour(0)).toBe(TEAM_COLOURS[0])
    expect(teamColour(9)).toBe(TEAM_COLOURS[9])
    expect(teamColour(10)).toBe(MORE_TEAMS_COLOUR)
  })

  it('are told apart: the least difference between any two of the thirteen', () => {
    const pairs = ALL.flatMap((a, i) => ALL.slice(i + 1).map((b): [string, string] => [a, b]))
    expect(least(pairs)).toBe(29)
  })

  it('stand out on the dark stage and on the light one, the least of them by this much', () => {
    expect(least(ALL.map((colour): [string, string] => [colour, paper('blueprint')]))).toBe(48)
    expect(least(ALL.map((colour): [string, string] => [colour, paper('paper')]))).toBe(36)
  })

  it('are none of them the colour of a selected shape, on either stage', () => {
    expect(least(ALL.map((colour): [string, string] => [colour, selectionColor(paper('blueprint'))]))).toBe(42)
    expect(least(ALL.map((colour): [string, string] => [colour, selectionColor(paper('paper'))]))).toBe(25)
  })
})
