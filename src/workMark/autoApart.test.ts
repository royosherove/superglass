import { describe, expect, it } from 'vitest'
import { contrast, INK_LIGHT, isDark, selectionColor } from '../model/colors'
import { BACKGROUNDS } from '../model/defaults'
import type { Swatch } from '../model/defaults'
import { AUTO_ON_DARK, AUTO_ON_LIGHT } from './auto'
import { MARK_COLOURS } from './colours'

/**
 * The measure that holds the colours of Auto: how well each stands out from its canvas, and how far any two
 * stand apart, also for a person who does not tell red from green. It runs here and nowhere in the app: the
 * lists are typed (auto.ts) and these rows hold them to it.
 */

type Triple = [number, number, number]

/** The linear values of an sRGB colour written as #rrggbb. */
const linear = (hex: string): Triple =>
  [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  }) as Triple

const times = (table: readonly Triple[], [r, g, b]: Triple): Triple => table.map(([x, y, z]) => x * r + y * g + z * b) as Triple

/** OKLab from the linear values (Björn Ottosson, "A perceptual color space for image processing", 2020). */
function oklab(rgb: Triple): Triple {
  const cones = times(
    [
      [0.4122214708, 0.5363325363, 0.0514459929],
      [0.2119034982, 0.6806995451, 0.1073969566],
      [0.0883024619, 0.2817188376, 0.6299787005],
    ],
    rgb,
  ).map(Math.cbrt) as Triple
  return times(
    [
      [0.2104542553, 0.793617785, -0.0040720468],
      [1.9779984951, -2.428592205, 0.4505937099],
      [0.0259040371, 0.7827717662, -0.808675766],
    ],
    cones,
  )
}

/**
 * What protan sight and deutan sight make of a colour, laid on the linear values: the tables for the full
 * condition (severity 1.0) of Machado, Oliveira and Fernandes, "A Physiologically-based Model for Simulation
 * of Color Vision Deficiency", IEEE Transactions on Visualization and Computer Graphics 15(6), 2009.
 */
const PROTAN: readonly Triple[] = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
]
const DEUTAN: readonly Triple[] = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
]
const seenBy = (table: readonly Triple[], rgb: Triple): Triple => times(table, rgb).map((part) => Math.min(1, Math.max(0, part))) as Triple

/** How far two colours stand apart, as the straight distance in OKLab: with full sight, with protan and with deutan sight. */
function apart(a: string, b: string): { full: number; protan: number; deutan: number } {
  const [one, other] = [linear(a), linear(b)]
  const between = (see: (rgb: Triple) => Triple): number => Math.hypot(...oklab(see(one)).map((part, at) => part - oklab(see(other))[at]))
  return { full: between((rgb) => rgb), protan: between((rgb) => seenBy(PROTAN, rgb)), deutan: between((rgb) => seenBy(DEUTAN, rgb)) }
}

/** The distance of a pair: the least of its three, so that it holds for each of the three sights. */
const distance = (a: string, b: string): number => Math.min(...Object.values(apart(a, b)))

const pairs = <T>(list: readonly T[]): Array<[T, T]> => list.flatMap((one, at) => list.slice(at + 1).map((other): [T, T] => [one, other]))

const DARK_CANVASES = BACKGROUNDS.filter(({ color }) => isDark(color)).map(({ color }) => color)
const LIGHT_CANVASES = BACKGROUNDS.filter(({ color }) => !isDark(color)).map(({ color }) => color)

/** A colour nearer than this to the colour of the selection, with full sight, could be taken for it. */
const NEAR_THE_SELECTION = 0.15
/** A colour reads well on a canvas from this contrast on: what WCAG asks of a drawn sign against its ground. */
const READS_WELL = 3

/**
 * The order in which a list is handed out, reckoned: a colour that could be taken for the selection comes last, and
 * a colour that is pale on one of its canvases after those that read well there. Among those that read well the
 * first two are the pair that stands furthest apart, the one that stands out more from its canvases first; each
 * next colour is the one whose least distance to those before it is the greatest.
 */
function reckonedOrder(list: readonly Swatch[], canvases: readonly string[]): string[] {
  const standsOut = ({ color }: Swatch): number => Math.min(...canvases.map((canvas) => contrast(color, canvas)))
  const last = list.filter(({ color }) => apart(color, selectionColor(canvases[0])).full < NEAR_THE_SELECTION)
  const well = list.filter((swatch) => !last.includes(swatch) && standsOut(swatch) >= READS_WELL)
  const pale = list.filter((swatch) => !last.includes(swatch) && !well.includes(swatch))
  const [first, second] = pairs(well)
    .reduce((best, pair) => (distance(pair[0].color, pair[1].color) > distance(best[0].color, best[1].color) ? pair : best))
    .sort((a, b) => standsOut(b) - standsOut(a))
  const order = [first, second]
  for (const group of [well, pale, last]) {
    const left = group.filter((swatch) => !order.includes(swatch))
    while (left.length > 0) {
      const leastTo = ({ color }: Swatch): number => Math.min(...order.map((before) => distance(color, before.color)))
      const next = left.reduce((best, swatch) => (leastTo(swatch) > leastTo(best) ? swatch : best))
      order.push(...left.splice(left.indexOf(next), 1))
    }
  }
  return order.map(({ id }) => id)
}

describe('the measure itself', () => {
  it('finds no distance between a colour and itself, and the same distance both ways', () => {
    expect(distance('#56b4e9', '#56b4e9')).toBe(0)
    expect(apart('#000000', '#ffffff').full).toBeCloseTo(1, 3)
    expect(distance('#d55e00', '#009e73')).toBe(distance('#009e73', '#d55e00'))
  })

  it('finds red and green nearer to each other for a person who does not tell them apart than with full sight', () => {
    const { full, protan, deutan } = apart('#ff0000', '#00a000')
    expect(protan).toBeLessThan(full / 2)
    expect(deutan).toBeLessThan(full / 2)
  })
})

describe('the colours of Auto on a dark canvas', () => {
  const colours = AUTO_ON_DARK.map(({ color }) => color)

  it('are six colours that differ, each with a name and an id of its own; the one that is a mark colour is read from that list', () => {
    expect(AUTO_ON_DARK).toHaveLength(6)
    for (const key of ['id', 'name', 'color'] as const) expect(new Set(AUTO_ON_DARK.map((swatch) => swatch[key])).size, key).toBe(6)
    for (const { name, color } of AUTO_ON_DARK) expect(/^#[0-9a-f]{6}$/.test(color), name).toBe(true)
    for (const swatch of AUTO_ON_DARK) {
      const mark = MARK_COLOURS.find(({ color }) => color === swatch.color)
      if (mark) expect(swatch, swatch.name).toBe(mark)
    }
  })

  it('stand out from every dark canvas the app offers: a contrast of 4.5 to 1 at the least', () => {
    expect(DARK_CANVASES.length).toBeGreaterThanOrEqual(3)
    for (const canvas of DARK_CANVASES) for (const { name, color } of AUTO_ON_DARK) expect(contrast(color, canvas), `${name} on ${canvas}`).toBeGreaterThanOrEqual(4.5)
  })

  it('are told apart, every two of them: 0.15 with full sight and 0.10 with protan and with deutan sight at the least', () => {
    for (const [a, b] of pairs(AUTO_ON_DARK)) {
      const { full, protan, deutan } = apart(a.color, b.color)
      expect(full, `${a.name} and ${b.name}`).toBeGreaterThanOrEqual(0.15)
      expect(Math.min(protan, deutan), `${a.name} and ${b.name}, red and green not told apart`).toBeGreaterThanOrEqual(0.1)
    }
  })

  it('are told from the light ink of a dark canvas, the colour of a connector and of a dot that nobody coloured: 0.10 at the least in each sight', () => {
    for (const { name, color } of AUTO_ON_DARK) expect(distance(color, INK_LIGHT), name).toBeGreaterThanOrEqual(0.1)
  })

  it('are handed out in the reckoned order: the two that stand furthest apart first, a neighbour of the selection’s amber last', () => {
    expect(AUTO_ON_DARK.map(({ id }) => id)).toEqual(reckonedOrder(AUTO_ON_DARK, DARK_CANVASES))
    expect(distance(colours[0], colours[1])).toBe(Math.max(...pairs(colours.slice(0, 5)).map(([a, b]) => distance(a, b))))
    expect(apart(colours[5], selectionColor(DARK_CANVASES[0])).full).toBeLessThan(NEAR_THE_SELECTION)
  })
})

describe('the colours of Auto on a light canvas', () => {
  it('are the six mark colours and no other', () => {
    expect(AUTO_ON_LIGHT).toHaveLength(MARK_COLOURS.length)
    expect(new Set(AUTO_ON_LIGHT)).toEqual(new Set(MARK_COLOURS))
  })

  it('are handed out in the reckoned order: the two that read well and stand furthest apart first, the pale ones after them, the neighbour of the selection’s blue last', () => {
    expect(AUTO_ON_LIGHT.map(({ id }) => id)).toEqual(reckonedOrder(AUTO_ON_LIGHT, LIGHT_CANVASES))
    const [first, second] = AUTO_ON_LIGHT
    for (const canvas of LIGHT_CANVASES) for (const { name, color } of [first, second]) expect(contrast(color, canvas), `${name} on ${canvas}`).toBeGreaterThanOrEqual(READS_WELL)
    expect(distance(first.color, second.color)).toBeGreaterThanOrEqual(0.1)
    expect(AUTO_ON_LIGHT.at(-1)?.id).toBe('blue')
  })
})
