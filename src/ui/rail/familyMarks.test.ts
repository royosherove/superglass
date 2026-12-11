import { describe, expect, it } from 'vitest'
import { luminance } from '../../model/colors'
import { CONCEPTS, DEFAULT_NODE_STYLE, KINDS } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { factoryFamilies } from './families'
import { familyMark, markInk, placeMark } from './familyMarks'
import type { FamilyMark, PlacedMark } from './familyMarks'
import { barPacks } from './packGroups'
import { ICON_BOX, shapeGlyph } from './shapeGlyphs'

/** The corners of a closed outline written as "M x y L x y … Z". */
function outline(d: string): Array<[number, number]> {
  const numbers = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  const points: Array<[number, number]> = []
  for (let i = 0; i + 1 < numbers.length; i += 2) points.push([numbers[i], numbers[i + 1]])
  return points
}

function inside(polygon: Array<[number, number]>, x: number, y: number): boolean {
  let within = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within
  }
  return within
}

/**
 * Five points of a mark as it is placed: half-way up at both sides, its top, and both corners of its foot. The
 * padlock is narrower at the top than its reach says; a point this far out is still the test.
 */
function reachOf(mark: FamilyMark, placed: PlacedMark): Array<[number, number]> {
  const { across, up, down } = mark.reach
  return [
    [-across, -up * 0.5],
    [across, -up * 0.5],
    [0, -up],
    [-across, down],
    [across, down],
  ].map(([x, y]) => [placed.x + x * placed.scale, placed.y + y * placed.scale])
}

const fillOf = (id: string) => {
  const concept = CONCEPTS.find((c) => c.id === id)
  if (!concept) throw new Error(`no concept ${id}`)
  return { ...DEFAULT_NODE_STYLE, ...KINDS[concept.kind].style, ...concept.style }.fill
}

const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].toSorted((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

describe("a family's own mark", () => {
  const families = factoryFamilies()
  const marked = families.filter((family) => familyMark(family.group) !== null)

  it('is there for the two families of the AI factory, which no theme has drawn yet, and for no other', () => {
    expect(marked.map((family) => family.group)).toEqual(['Workflows', 'Access and safety'])
    expect(familyMark('Workflows')).not.toBe(familyMark('Access and safety'))
    expect(familyMark('Flow')).toBeNull()
    // Not a property of every object.
    expect(familyMark('toString')).toBeNull()
    expect(familyMark('constructor')).toBeNull()
  })

  it('goes on every shape a concept of its family is drawn as', () => {
    for (const family of marked) {
      for (const concept of family.concepts) {
        expect(placeMark(family.group, concept.kind, fillOf(concept.id)), `${family.group}: ${concept.id}`).not.toBeNull()
      }
    }
  })

  it('stays inside the body of the shape it is on, for every concept of its family', () => {
    for (const family of marked) {
      const mark = familyMark(family.group)
      if (!mark) throw new Error('unreachable')
      for (const concept of family.concepts) {
        const placed = placeMark(family.group, concept.kind, fillOf(concept.id))
        const body = shapeGlyph(concept.kind).find((part) => part.role === 'body')
        if (!placed || !body) throw new Error(`${concept.id} has no body or no place`)
        const polygon = outline(body.d)
        for (const at of reachOf(mark, placed)) {
          expect(inside(polygon, at[0], at[1]), `${concept.id} (${concept.kind}) at ${at.map((n) => n.toFixed(1))}`).toBe(true)
        }
      }
    }
  })

  it('never leaves the picture, on any kind that can carry one', () => {
    const half = ICON_BOX / 2
    for (const kind of Object.keys(KINDS) as ShapeKind[]) {
      for (const family of marked) {
        const mark = familyMark(family.group)
        const placed = placeMark(family.group, kind, '#888888')
        if (!mark || !placed) continue
        expect(Math.abs(placed.x) + mark.reach.across * placed.scale, `${kind} across`).toBeLessThanOrEqual(half)
        expect(placed.y - mark.reach.up * placed.scale, `${kind} up`).toBeGreaterThanOrEqual(-half)
        expect(placed.y + mark.reach.down * placed.scale, `${kind} down`).toBeLessThanOrEqual(half)
      }
    }
  })

  it('has no place on a shape without a body to carry it', () => {
    for (const kind of ['actor', 'text'] as ShapeKind[]) {
      expect(placeMark('Workflows', kind, '#ffffff'), kind).toBeNull()
    }
    expect(placeMark('Agents', 'roundedBox', '#ffffff')).toBeNull()
  })

  it('is drawn in an ink that stands out from the colour of every concept of its family', () => {
    for (const family of marked) {
      for (const concept of family.concepts) {
        const fill = fillOf(concept.id)
        const ink = markInk(concept.kind, fill)
        // A zone is see-through: its mark is its outline's colour, on whatever the rail is.
        if (concept.kind === 'zone') expect(ink, concept.id).toBe(fill)
        else expect(contrast(ink, fill), `${concept.id}: ${ink} on ${fill}`).toBeGreaterThanOrEqual(3)
      }
    }
    expect(markInk('box', '#101010')).toBe('#ffffff')
    expect(luminance(markInk('box', '#ffffff'))).toBeLessThan(0.1)
  })
})

describe('the mark of the pack "C4 model"', () => {
  const C4 = 'C4 model'
  const pack = barPacks().find((one) => one.group === C4)!
  const mark = familyMark(C4)!

  it('is found by the name of the pack, which is no category: by pack the bar has three marks, each its own', () => {
    expect(factoryFamilies().map((family) => family.group)).not.toContain(C4)
    expect(barPacks().filter((one) => familyMark(one.group) !== null).map((one) => one.group)).toEqual(['Workflows', 'Access and safety', C4])
    expect(new Set([mark, familyMark('Workflows'), familyMark('Access and safety')]).size).toBe(3)
  })

  it('goes on each of the ten shapes of the pack, on the shoulders of its person too, inside the body it sits on', () => {
    expect(pack.concepts).toHaveLength(10)
    expect(placeMark(C4, 'person', fillOf('c4-person'))).not.toBeNull()
    for (const concept of pack.concepts) {
      const placed = placeMark(C4, concept.kind, fillOf(concept.id))
      if (!placed) throw new Error(`${concept.id} (${concept.kind}) has no place`)
      const under = shapeGlyph(concept.kind).find((part) => part.role === 'body' && inside(outline(part.d), placed.x, placed.y))
      if (!under) throw new Error(`${concept.id} (${concept.kind}) has no body under its mark`)
      for (const at of reachOf(mark, placed)) {
        expect(inside(outline(under.d), at[0], at[1]), `${concept.id} (${concept.kind}) at ${at.map((n) => n.toFixed(1))}`).toBe(true)
      }
    }
  })

  it('never leaves the picture, and its ink stands out from the colour of each of them', () => {
    const half = ICON_BOX / 2
    for (const concept of pack.concepts) {
      const fill = fillOf(concept.id)
      const placed = placeMark(C4, concept.kind, fill)
      if (!placed) throw new Error(`${concept.id} (${concept.kind}) has no place`)
      for (const [x, y] of reachOf(mark, placed)) {
        expect(Math.max(Math.abs(x), Math.abs(y)), `${concept.id} (${concept.kind})`).toBeLessThanOrEqual(half)
      }
      if (concept.kind === 'zone') expect(placed.ink, concept.id).toBe(fill)
      else expect(contrast(placed.ink, fill), `${concept.id}: ${placed.ink} on ${fill}`).toBeGreaterThanOrEqual(3)
    }
  })
})
