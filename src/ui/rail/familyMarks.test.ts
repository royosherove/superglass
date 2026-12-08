import { describe, expect, it } from 'vitest'
import { luminance } from '../../model/colors'
import { CONCEPTS, DEFAULT_NODE_STYLE, KINDS } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { factoryFamilies } from './families'
import { familyMark, markInk, placeMark } from './familyMarks'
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
        const { across, up, down } = mark.reach
        // The padlock is narrower at the top than its reach says; a point this far out is still the test.
        for (const [x, y] of [
          [-across, -up * 0.5],
          [across, -up * 0.5],
          [0, -up],
          [-across, down],
          [across, down],
        ]) {
          const at: [number, number] = [placed.x + x * placed.scale, placed.y + y * placed.scale]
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
    for (const kind of ['person', 'actor', 'text'] as ShapeKind[]) {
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
