import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { svgWorkOfBatch } from '../art/readSvg'
import { SIGN_GLYPHS } from '../art/signGlyphs'
import { createDocument, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { frontPicture } from '../solid/front'
import { PARTS_LIMITS } from '../solid/parts'
import type { ShapePart } from '../solid/parts'
import { solidOf } from '../solid/solid'
import { applyOps } from './ops'
import { sentParts } from './sentParts'
import { svgParts as svgPartsOf } from './svgPart'

/** A picture sent in the place of a part stands up as outlines: its colours, its holes, its size and its place, and what is said of it. */

const svg = (inside: string, says = 'viewBox="0 0 100 80"'): string => `<svg xmlns="http://www.w3.org/2000/svg" ${says}>${inside}</svg>`
const figure = (...parts: object[]) => ({ superglass: 'shape/1', parts })
const logo = (inside: string, more: object = {}) => figure({ is: 'svg', svg: svg(inside), ...more })

const PLATE = '<rect width="100" height="80" fill="#e2572b"/>'
const DISC = '<circle cx="50" cy="40" r="20" fill="#2b57e2"/>'

type Op = Parameters<typeof applyOps>[1][number]
const add = (parts: object, more: object = {}): Op => ({ op: 'addShape', label: 'Corner bakery', parts, ...more }) as unknown as Op

/** The shape that one operation made, its result and what the answer warns of. */
function made(parts: object, more: object = {}) {
  const { doc, results, warnings } = applyOps(createDocument('Bakery'), [add(parts, more)])
  const node = Object.values(doc.nodes)[0]
  return { doc, node, outlines: (node.parts?.parts ?? []) as Array<Extract<ShapePart, { is: 'outline' }>>, say: results[0].say, warnings }
}
const refusal = (parts: object, more: object = {}): string => {
  try {
    made(parts, more)
    return ''
  } catch (error) {
    return (error as Error).message
  }
}

/** How many pixels of the front picture are nearest to each colour. */
function seen(node: NodeItem, ...colours: string[]): number[] {
  const built = node.parts && solidOf(node.parts)
  if (!built?.ok) throw new Error('no solid')
  const { data } = frontPicture(built.solid, '#ffffff')
  const rgb = colours.map((colour) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)))
  const counts = colours.map(() => 0)
  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3] < 255) continue
    const far = rgb.map((c) => Math.hypot(c[0] - data[at], c[1] - data[at + 1], c[2] - data[at + 2]))
    counts[far.indexOf(Math.min(...far))] += 1
  }
  return counts
}
const boxOf = (node: NodeItem) => {
  const built = node.parts && solidOf(node.parts)
  if (!built?.ok) throw new Error('no solid')
  const { width, height, depth } = built.solid
  return [width, height, depth].map((n) => Math.round(n * 10) / 10)
}

/** A row of small squares, each a region of its own. */
const squares = (count: number): string => `<path fill="#336699" d="${Array.from({ length: count }, (_, i) => `M${(i % 40) * 2} ${Math.floor(i / 40) * 2}h1v1h-1z`).join('')}"/>`

describe('a picture sent as a part', () => {
  it('becomes outlines in its colours, and nothing of its text is in the drawing', () => {
    const { doc, outlines, say, warnings } = made(logo(PLATE + DISC))
    expect(outlines.map(({ is, colour }) => [is, colour])).toEqual([['outline', '#e2572b'], ['outline', '#2b57e2']])
    expect(say).toMatch(/^"Corner bakery": 2 parts out of an SVG in 2 colours, [\d,]+ triangles, 120 wide, 96 tall and 12 deep\. To see it standing: screenshot_diagram in "3d"\.$/)
    expect(warnings).toEqual([])
    const saved = serializeDocument(doc)
    expect(saved).not.toContain('<svg')
    expect(saved).not.toContain('"svg"')
    expect(serializeDocument(parseDocument(saved).doc)).toBe(saved)
  })

  it('shows both colours in the flat view, where one lies over the other', () => {
    const { node } = made(logo(PLATE + DISC))
    const [plate, disc] = seen(node, '#e2572b', '#2b57e2')
    // The disc is 20 of 100 wide in a picture of 256 pixels.
    expect(disc / (Math.PI * (0.2 * 256) ** 2)).toBeGreaterThan(0.95)
    expect(plate).toBeGreaterThan(disc)
  })

  it('shares no face between two colours, in front or behind', () => {
    const faces = made(logo(`${PLATE}${DISC}<circle cx="50" cy="40" r="9" fill="#ffffff"/>`)).outlines.map(({ at, height }) => [at[2], at[2] + height])
    expect(new Set(faces.map(([back]) => back)).size).toBe(3)
    expect(new Set(faces.map(([, front]) => front.toFixed(3))).size).toBe(3)
    // Each begins inside the one it lies on.
    expect(faces[1][0]).toBeLessThan(faces[0][1])
  })

  it('gives shapes side by side one height, whatever their colours', () => {
    const { outlines } = made(logo('<rect width="40" height="80" fill="#e2572b"/><rect x="60" width="40" height="80" fill="#2b57e2"/>'))
    expect(outlines[0].at).toEqual(outlines[1].at)
  })

  it.each([
    ['by the direction of its rings', '<path d="M0 0H80V80H0ZM20 20V60H60V20Z" fill="#336699"/>'],
    ['by the even-odd rule', '<path fill-rule="evenodd" d="M0 0H80V80H0ZM20 20H60V60H20Z" fill="#336699"/>'],
  ])('keeps a hole that is cut %s', (_how, inside) => {
    const { data, width, height } = frontOf(made(logo(inside)).node)
    expect(data[(Math.round(height / 2) * width + Math.round(width / 2)) * 4 + 3]).toBe(0)
  })

  /** How much of its box the front of a standing picture fills: the triangles that lie in the front plane. */
  const full = (inside: string): number => {
    const { node, warnings } = made(logo(inside))
    expect(warnings).toEqual([])
    const built = node.parts && solidOf(node.parts)
    if (!built?.ok) throw new Error('no solid')
    const { positions, width, height, depth } = built.solid
    let area = 0
    for (let at = 0; at < positions.length; at += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions.slice(at, at + 9)
      if ([az, bz, cz].every((z) => Math.abs(z - depth / 2) < 1e-3)) area += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2
    }
    return area / (width * height)
  }

  it.each([
    ['a door on the bottom edge of a house', 'evenodd', 'M0 0H80V60H0ZM30 60V20H50V60Z', 1 - (20 * 40) / (80 * 60)],
    ['a door on the bottom edge, cut by its direction', 'nonzero', 'M0 0H80V60H0ZM30 60H50V20H30Z', 1 - (20 * 40) / (80 * 60)],
    ['a window in the corner', 'evenodd', 'M0 0H80V60H0ZM0 0H20V20H0Z', 1 - (20 * 20) / (80 * 60)],
    ['a hole that reaches out of its shape', 'evenodd', 'M0 0H60V60H0ZM40 20H80V40H40Z', (60 * 60 - 20 * 20 + 20 * 20) / (80 * 60)],
    ['a bow whose halves run against each other', 'nonzero', 'M0 0L80 60V0L0 60Z', 0.5],
    ['two of one colour that lie over one another', 'nonzero', 'M0 0H50V60H0ZM30 0H80V60H30Z', 1],
  ])('cuts %s as it is painted', (_what, rule, d, share) => {
    expect(full(`<path fill="#336699" fill-rule="${rule}" d="${d}"/>`)).toBeCloseTo(share, 3)
  })

  it('paints a star that is drawn in one line full in the middle, and open there by the even-odd rule', () => {
    const star = (rule: string): number => {
      const { data, width, height } = frontOf(made(logo(`<path fill="#336699" fill-rule="${rule}" d="M50 5L71 70L16 30H84L29 70z"/>`)).node)
      return data[(Math.round(height * 0.55) * width + Math.round(width / 2)) * 4 + 3]
    }
    expect([star('nonzero'), star('evenodd')]).toEqual([255, 0])
  })

  it('paints a ring in a ring that runs the same way full, as SVG does', () => {
    const { data, width, height } = frontOf(made(logo('<path d="M0 0H80V80H0ZM20 20H60V60H20Z" fill="#336699"/>')).node)
    expect(data[(Math.round(height / 2) * width + Math.round(width / 2)) * 4 + 3]).toBe(255)
  })

  it('keeps both of two rings of one path that reach out of each other', () => {
    expect(boxOf(made(logo('<path d="M0 0H50V50H0ZM30 30H80V80H30Z" fill="#336699"/>')).node).slice(0, 2)).toEqual([240, 240])
  })

  it('reads groups, turns and copies as a browser does', () => {
    const { outlines } = made(logo('<defs><rect id="a" width="20" height="40"/></defs><g fill="#e2572b" transform="translate(10 10)"><use href="#a"/><use href="#a" x="40" fill="#2b57e2"/></g>'))
    expect(outlines.map(({ colour }) => colour)).toEqual(['#e2572b', '#2b57e2'])
  })
})

const frontOf = (node: NodeItem) => {
  const built = node.parts && solidOf(node.parts)
  if (!built?.ok) throw new Error('no solid')
  return frontPicture(built.solid, '#ffffff')
}

describe('the lines of a picture', () => {
  const RING = '<circle cx="50" cy="40" r="20" fill="none" stroke="#2b57e2" stroke-width="6"/>'
  const paint = (node: NodeItem, x: number, y: number): number => {
    const { data, width, height } = frontOf(node)
    return data[(Math.round(y * height) * width + Math.round(x * width)) * 4 + 3]
  }

  it('stand as bands as wide as they are drawn, in their colour and with what they shut in open', () => {
    const { node, outlines, warnings } = made(logo(RING, { size: [46, 46, 5] }))
    expect(warnings).toEqual([])
    expect(outlines.map(({ colour }) => colour)).toEqual(['#2b57e2'])
    // 20 to the middle of the line and half of its width beyond.
    expect(boxOf(node)).toEqual([46, 46, 5])
    expect([paint(node, 0.5, 0.5), paint(node, 0.5, 0.06), paint(node, 0.5, 0.2)]).toEqual([0, 255, 0])
  })

  it('stand out over the fill that they run round', () => {
    const { node, outlines } = made(logo('<rect x="10" y="10" width="80" height="60" fill="#e2572b" stroke="#2b57e2" stroke-width="8"/>'))
    expect(outlines.map(({ colour }) => colour)).toEqual(['#e2572b', '#2b57e2'])
    expect(outlines[1].at[2] + outlines[1].height).toBeGreaterThan(outlines[0].at[2] + outlines[0].height)
    // Half of the line lies on the fill: 80 by 60 without it, 88 by 68 with it, 72 by 52 left to see.
    const [fill, stroke] = seen(node, '#e2572b', '#2b57e2')
    expect(stroke / fill).toBeCloseTo((88 * 68 - 72 * 52) / (72 * 52), 1)
  })

  it.each(Object.entries(SIGN_GLYPHS))('that are all there is of the icon "%s" stand, each of them', (_name, glyph) => {
    const lines = glyph.map(([tag, says]) => `<${tag} ${Object.entries(says).map(([key, value]) => `${key}="${value}"`).join(' ')}/>`).join('')
    const { outlines, warnings, node } = made(figure({ is: 'svg', svg: svg(`<g fill="none" stroke="#336699" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${lines}</g>`, 'viewBox="0 0 24 24"') }))
    expect(warnings).toEqual([])
    expect(outlines.length).toBeGreaterThanOrEqual(glyph.length)
    expect(boxOf(node)[2]).toBeCloseTo(Math.max(...boxOf(node)) / 10, 0)
  })

  it('stand whole where they are drawn in dashes, and the answer says so', () => {
    const { node, warnings } = made(logo('<path d="M10 40H90" stroke="#336699" stroke-width="6" style="stroke-dasharray: 4 4"/>'))
    expect(warnings).toEqual(['ops[0] (addShape): part 1: A dashed line was drawn as one whole line.'])
    expect(paint(node, 0.55, 0.5)).toBe(255)
    expect(made(logo('<path d="M10 40H90" stroke="#336699" stroke-width="6" style="stroke-dasharray: none"/>')).warnings).toEqual([])
  })

  it('are left out, and said, where the fills stand and a figure has no room for both', () => {
    const { outlines, warnings } = made(logo(squares(150).replace('/>', ' stroke="#000000" stroke-width="0.2"/>')))
    expect(outlines).toHaveLength(150)
    expect(warnings[0]).toContain('part 1: 1 stroke was left out: a figure has no room for so many lines')
  })
})

describe('where a picture stands', () => {
  const MARK = '<path d="M40 30H70V60H40Z" fill="#336699"/>'
  const POST = { is: 'box', at: [0, 100, 0], size: [2, 200, 2] }

  it('is 240 on its longer side and a tenth of that thick, upright on its base', () => {
    const { outlines, node } = made(logo(MARK))
    expect(boxOf(node)).toEqual([240, 240, 24])
    expect(outlines[0]).toMatchObject({ at: [0, 120, -12], turn: [90, 0, 0], height: 24 })
  })

  it('is fitted into the width and the height of "size" and never stretched, as thick as it says', () => {
    expect(boxOf(made(logo(PLATE, { size: [50, 100, 6] })).node)).toEqual([50, 40, 6])
  })

  it('has its middle at "at", wherever its frame draws it', () => {
    // Beside a post from 0 to 200 the middle can be read: 30 wide about 100 reaches from -1 to 115.
    const { node } = made(figure(POST, { is: 'svg', svg: svg(MARK), size: [30, 30, 4], at: [100, 185, 0] }))
    expect(boxOf(node)).toEqual([116, 200, 4])
  })

  it.each([
    ['lies on its back', [-90, 0, 0], [100, 10, 80]],
    ['faces the side', [0, 90, 0], [10, 80, 100]],
    ['stands on its side', [0, 0, 90], [80, 100, 10]],
    ['faces the side and leans', [0, 90, 90], [10, 100, 80]],
  ])('turned about its middle %s', (_how, turn, box) => {
    const { node, outlines } = made(logo(PLATE, { size: [100, 80, 10], turn }))
    expect(boxOf(node)).toEqual(box)
    // With no place asked for it stands on the base: a post beside it, as tall as it, makes it no taller.
    expect(boxOf(made(figure({ is: 'svg', svg: svg(PLATE), size: [100, 80, 10], turn }, { is: 'box', at: [0, box[1] / 2, 0], size: [1, box[1], 1] })).node)[1]).toBe(box[1])
    expect(outlines).toHaveLength(1)
  })

  it('turns as a box of its size turns, by any three angles', () => {
    const turn = [25, -40, 70]
    const at = [10, 200, -30]
    const both = made(figure({ is: 'svg', svg: svg(PLATE), size: [100, 80, 10], at, turn }, { is: 'box', at, size: [100, 80, 10], turn })).node
    const alone = made(figure({ is: 'box', at, size: [100, 80, 10], turn })).node
    boxOf(both).forEach((side, axis) => expect(side).toBeCloseTo(boxOf(alone)[axis], 0))
  })

  it('takes one colour for all of it, and keeps the steps between its own', () => {
    const { outlines, say } = made(logo(PLATE + DISC, { colour: '#C0392B' }))
    expect(outlines.map(({ colour }) => colour)).toEqual(['#c0392b', '#c0392b'])
    expect(outlines[0].at).not.toEqual(outlines[1].at)
    expect(say).toContain('2 parts out of an SVG in 1 colour,')
  })

  it('stands beside other parts, and the answer says how many came out of it', () => {
    expect(made(figure({ is: 'svg', svg: svg(PLATE + DISC), at: [0, 60, 0] }, { is: 'box', at: [0, 5, 0], size: [100, 10, 60] })).say).toContain('3 parts, 2 of them out of an SVG in 2 colours,')
  })
})

describe('a picture that a shape has already', () => {
  const lying = { op: 'addShape', id: 'sign', label: 'Sign', artSvg: svg(PLATE + DISC) } as unknown as Op
  const change = (parts: object) => ({ op: 'updateShape', shape: 'sign', parts }) as unknown as Op

  it('stands up where the part sends none', () => {
    const { doc } = applyOps(createDocument('Bakery'), [lying, change(figure({ is: 'svg' }))])
    expect(doc.nodes.sign.parts?.parts.map((part) => part.colour)).toEqual(['#e2572b', '#2b57e2'])
    expect(doc.nodes.sign).not.toHaveProperty('artSvg')
  })

  it('stands as wide as it lay, where nobody gives a size', () => {
    const wide = { op: 'addShape', id: 'sign', artSvg: svg(PLATE), size: { width: 200, depth: 160 } } as unknown as Op
    const size = (more: object) => applyOps(createDocument('Bakery'), [wide, { op: 'updateShape', shape: 'sign', parts: figure({ is: 'svg' }), ...more } as unknown as Op]).doc.nodes.sign.size
    expect(size({})).toMatchObject({ width: 200, height: 160 })
    expect(size({ size: { width: 100, height: 100 } })).toMatchObject({ width: 100, height: 80 })
  })

  it('is asked for where there is none', () => {
    expect(refusal(figure({ is: 'svg' }))).toContain('part 1: "svg" is the text of an SVG, at most 300,000 characters.')
  })
})

describe('what is said of a picture that stands', () => {
  it('says each thing that does not stand as it is painted', () => {
    const { warnings } = made(
      logo(
        '<defs><linearGradient id="g"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient></defs>' +
          `${PLATE}<rect width="30" height="30" fill="url(#g)"/><circle cx="60" cy="40" r="9" fill="#ffffff" opacity="0.5"/><path d="M0 70H90" stroke="#000000" stroke-width="3"/>`,
      ),
    )
    expect(warnings).toEqual([
      'ops[0] (addShape): part 1: a gradient stands in its middle colour.',
    ])
  })

  it('keeps what a shape and a line of it say of how solid they are', () => {
    const { node, warnings } = made(logo(`${PLATE}<circle cx="60" cy="40" r="9" fill="#ffffff" opacity="0.5"/><path d="M0 70H90" stroke="#000000" stroke-width="3" opacity="0.25"/><rect width="9" height="9" fill="#ff0000" opacity="0"/>`))
    expect(warnings).toEqual([])
    expect(node.partsLook).toEqual([{ part: 2, opacity: 0.5 }, { part: 3, opacity: 0.25 }])
    expect(node.parts?.parts).toHaveLength(3)
  })

  it('is seen through as a whole where its part says so, on top of what each shape says', () => {
    const { node } = made(logo(`${PLATE}<circle cx="60" cy="40" r="9" fill="#ffffff" opacity="0.5"/>`, { opacity: 0.5 }))
    expect(node.partsLook).toEqual([{ part: 1, opacity: 0.5 }, { part: 2, opacity: 0.25 }])
  })

  it('has rounded edges where its part says so, on every outline', () => {
    const { node, warnings } = made(logo(`${PLATE}<circle cx="60" cy="40" r="9" fill="#ffffff"/>`, { bevel: 2 }))
    expect([node.partsLook, warnings]).toEqual([[{ part: 1, bevel: 2 }, { part: 2, bevel: 2 }], []])
  })

  it('rounds no further than half of what a colour stands out, and says so', () => {
    const { node, warnings } = made(logo(`${PLATE}<circle cx="60" cy="40" r="9" fill="#ffffff"/>`, { size: [100, 100, 10], bevel: 5 }))
    expect(node.partsLook).toEqual([{ part: 1, bevel: 4.5 }, { part: 2, bevel: 4.5 }])
    expect(warnings).toEqual(['ops[0] (addShape): part 1: its edges are rounded by 4.5, half of what stands out of one colour, and no more.'])
  })

  it('says it of an outline that crosses itself thousands of times', () => {
    const tangle = `<path fill="#336699" d="M${Array.from({ length: 400 }, (_, i) => `${(i * 37) % 97} ${(i * 53) % 79}`).join('L')}Z"/>`
    expect(made(logo(PLATE + tangle)).warnings).toEqual(['ops[0] (addShape): part 1: 1 outline crosses itself, so a part of it may be missing or filled. Unite the shape in a drawing tool.'])
  })

  it.each([
    ['on its back', [-90, 0, 0], true],
    ['to the side', [0, 90, 0], true],
    ['a little', [0, 30, 0], false],
    ['on its side', [0, 0, 90], false],
  ])('says that the flat view shows it edge on where it is turned %s: %j, %s', (_how, turn, said) => {
    expect(made(logo(PLATE, { turn })).warnings.some((line) => line.includes('part 1: turned so, it is seen edge on in the flat view'))).toBe(said)
  })

  it('draws the curves of an icon for the size at which it stands', () => {
    const disc = (r: number): string => `<path d="M${r} 0C${r * 1.5523} 0 ${r * 2} ${r * 0.4477} ${r * 2} ${r}S${r * 1.5523} ${r * 2} ${r} ${r * 2}S0 ${r * 1.5523} 0 ${r}S${r * 0.4477} 0 ${r} 0Z" fill="#336699"/>`
    const [icon, large] = [made(figure({ is: 'svg', svg: svg(disc(12), 'viewBox="0 0 24 24"') })), made(figure({ is: 'svg', svg: svg(disc(120), 'viewBox="0 0 240 240"') }))]
    expect(icon.say).toBe(large.say)
  })

  it('says what the reader of SVG left out, with the number of the part', () => {
    const { warnings } = made(figure({ is: 'box', at: [0, 5, 0], size: [9, 9, 9] }, { is: 'svg', svg: svg(`<g fill="#e2572b"><rect width="50" height="40"/></g><image href="a.png" width="9" height="9"/>`) }))
    expect(warnings).toEqual(['ops[0] (addShape): part 2: Photos and other embedded images were left out.'])
  })

  it('lays words as outlines of their letters', () => {
    const { outlines, warnings } = made(logo(`${PLATE}<text x="10" y="50" font-size="30" fill="#ffffff">Oven</text>`))
    expect(outlines.length).toBe(5)
    expect(warnings[0]).toContain("part 1: 1 <text> element was laid as 1 path of the outlines of 4 letters in the app's monospace font")
  })
})

describe('a picture that cannot stand', () => {
  /** A ring of many teeth, each too large to be left out. */
  const teeth = (count: number): string =>
    `<path fill="#336699" d="M${Array.from({ length: count }, (_, i) => {
      const [a, r] = [(i / count) * Math.PI * 2, i % 2 ? 38 : 20]
      return `${(50 + Math.cos(a) * r).toFixed(2)} ${(40 + Math.sin(a) * r).toFixed(2)}`
    }).join('L')}Z"/>`

  it.each([
    ['has nothing in it', logo(''), 'part 1: this SVG cannot be used as artwork: There is nothing to draw in the artwork.'],
    ['is no SVG', figure({ is: 'svg', svg: 'loaf.svg' }), 'part 1: this SVG cannot be used as artwork: There is no <svg> element.'],
    ['holds a filled line and no more', logo('<path d="M0 0H90" fill="#000000"/>'), 'part 1: nothing in this SVG can stand in 3D: it needs a filled shape or a line with a width, and a photo inside an SVG does not count.'],
    ['is one line that crosses itself thousands of times', logo(`<path fill="none" stroke="#336699" stroke-width="0.3" d="M${Array.from({ length: 400 }, (_, i) => `${(i * 37) % 97} ${(i * 53) % 79}`).join('L')}"/>`), 'part 1: 1 stroke was left out: a figure has no room for so many lines, or for one that crosses itself so often. To keep a stroke, turn it into an outline in a drawing tool.'],
    ['makes more outlines than a figure has parts', logo(squares(412)), 'part 1: this SVG makes 412 outlines, and a figure has at most 200 parts. Simplify it, or send it as "artSvg" in place of "parts": it then lies flat.'],
    ['has an outline that no simplifying makes short', logo(teeth(1200)), 'characters of path when simplified, and an outline has at most 4,000. Simplify it, or send it as "artSvg"'],
    ['says a key that an svg has not', logo(PLATE, { height: 20 }), 'part 1: "height" is not part of an svg. An svg has "is", "svg", "at", "size", "turn", "colour", "opacity" and "bevel".'],
    ['has a size of two numbers', logo(PLATE, { size: [40, 40] }), "part 1: an svg's size is [width, height, how thick]."],
    ['is too thin for its steps', logo(PLATE, { size: [40, 40, 0.5] }), 'part 1: a size is at least 1.'],
    ['stands too far away', logo(PLATE, { at: [9000, 0, 0] }), 'part 1: every number is within 2,000 either way.'],
    ['is rounded past half of how thick it is', logo(PLATE, { size: [90, 90, 10], bevel: 6 }), 'part 1: "bevel" is a number above 0 and at most half of how thick the SVG stands: here 5.'],
    ['is rounded by nothing', logo(PLATE, { bevel: 0 }), 'part 1: "bevel" is a number above 0, as 2.'],
    ['has a colour by its name', logo(PLATE, { colour: 'red' }), 'part 1: "colour" is "#rrggbb"'],
  ])('is refused where it %s', (_what, parts, sentence) => {
    expect(refusal(parts)).toContain(sentence)
  })

  it('is refused with the parts beside it where all of them are too many', () => {
    const row = { is: 'svg', svg: svg(squares(150)) }
    expect(refusal(figure(row, row))).toContain('There are 300 parts; at most 200 are taken.')
  })

  it('leaves the drawing as it was where one picture of a batch is refused', () => {
    expect(() => applyOps(createDocument('Bakery'), [add(logo(PLATE)), add(logo(''))])).toThrow('ops[1]')
  })

  it.each(['logo', 'picture', 'image'])('answers "is": "%s" with the way to send one', (is) => {
    expect(refusal(figure({ is, svg: svg(PLATE) }))).toContain(
      `part 1: "is" must be one of "box", "cylinder", "cone", "sphere", "rod", "outline" and "svg", not "${is}". For a logo or any SVG: { "is": "svg", "svg": "<svg …>" }.`,
    )
  })
})

describe('the example of the page', () => {
  it('stands in the colours and with the answer that the page says', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8')
    const from = page.indexOf('### A logo as a part')
    const example = /```json\n([\s\S]*?)\n```/.exec(page.slice(from))?.[1] ?? ''
    const { results, warnings } = applyOps(createDocument('Bakery'), [JSON.parse(example) as Op])
    expect(page.slice(from)).toContain('`' + (results[0].say ?? '').split(', ')[0])
    expect(warnings).toEqual([])
  })
})

describe('where no operation is judged', () => {
  it('refuses the picture in a dropped file of parts, as it always did', () => {
    const judged = sentParts(JSON.stringify(logo(PLATE)))
    expect(judged.ok ? '' : judged.refusal).toContain('part 1: "is" must be one of "box", "cylinder", "cone", "sphere", "rod" and "outline", not "svg".')
  })

  it('opens a drawing that holds one as a shape without parts', () => {
    const doc = createDocument('Bakery')
    const layerId = doc.layers[0].id
    doc.nodes.a = { ...createNode({ layerId, kind: 'art' }), id: 'a', parts: logo(PLATE) as never }
    expect(parseDocument(serializeDocument(doc)).doc.nodes.a.parts).toBeUndefined()
  })
})

describe('what many or heavy pictures may take', () => {
  it('stops a batch that has drawn all it may', () => {
    const work = svgWorkOfBatch()
    work.left = 1
    // The door is handed the budget of its batch: with none left the next picture is refused.
    const judged = sentParts(logo(PLATE), {}, undefined, svgPartsOf(work))
    expect(judged.ok ? '' : judged.refusal).toContain('part 1: this batch reads more SVG than one batch may. Send the rest in another.')
  })

  it('counts the parts and the pictures of a batch together, and a copy of such a shape not at all', () => {
    // Copies of copies: a short text that draws all that one picture may.
    const copies = Array.from({ length: 30 }, (_, i) => `<g id="a${i + 1}"><use href="#a${i}"/><use href="#a${i}" x="1"/></g>`).join('')
    const full = `<g id="a0"><rect width="9" height="9"/></g>${copies}<use href="#a30" fill="#e2572b"/>`
    const ops = [
      add(logo(full), { id: 'a' }),
      { op: 'addShape', label: 'Sign', artSvg: svg(full) },
      ...Array.from({ length: 20 }, () => ({ op: 'copyShapes', shapes: ['a'] })),
    ] as Op[]
    const { doc } = applyOps(createDocument('Bakery'), ops)
    expect(Object.values(doc.nodes).filter((node) => node.parts)).toHaveLength(21)
    expect(() => applyOps(createDocument('Bakery'), [...ops, add(logo(PLATE))])).toThrow('ops[22] (addShape): "parts" cannot be used: part 1: this batch reads more SVG than one batch may. Send the rest in another.')
  })

  /** A plate with a grid of holes: each is joined to the ring and every corner is held against the others. */
  const grille = (holes: number, k = 0) =>
    figure({ is: 'outline', at: [0, 0, k], height: 4, path: `M0 0h99v99H0Z${Array.from({ length: holes }, (_, i) => `M${1 + (i % 22) * 4} ${1 + Math.floor(i / 22) * 4}h1v1z`).join('')}` })
  const drawnBy = (parts: object): number => {
    const work = svgWorkOfBatch()
    const before = work.left
    expect(sentParts(parts, {}, undefined, svgPartsOf(work)).ok).toBe(true)
    return before - work.left
  }

  it('counts the outlines, the boxes and the rods of a figure on the same budget, and refuses the one that would pass it by name', () => {
    const ops = Array.from({ length: 60 }, (_, k) => add(grille(300, k)))
    expect(() => applyOps(createDocument('Bakery'), ops)).toThrow(
      /^ops\[\d+\] \(addShape\): "parts" cannot be used: the figures and pictures of this batch take more work than one batch may\. Send this shape and those after it in another batch, or give its outlines fewer points and holes\.$/,
    )
    const work = svgWorkOfBatch()
    work.left = 400
    // A picture that is read within the steps, and a figure whose build is not.
    const judged = sentParts(figure({ is: 'sphere', at: [0, 9, 0], size: [9] }), {}, undefined, svgPartsOf(work))
    expect(judged.ok ? '' : judged.refusal).toContain('the figures and pictures of this batch take more work')
  })

  it('draws the same for a figure that is built and for one that is remembered', () => {
    expect(drawnBy(grille(120))).toBe(drawnBy(grille(120)))
    expect(drawnBy(grille(200))).toBeGreaterThan(2 * drawnBy(grille(100)))
  })

  it('leaves room for some thousand small figures in one batch', () => {
    const baker = Array.from({ length: 6 }, (_, i) => ({ is: 'box', at: [i * 9, 5, 0], size: [8, 10, 8] }))
    expect(svgWorkOfBatch().left / drawnBy(figure(...baker))).toBeGreaterThan(5000)
  })

  it('draws on the budget by the lines and the points it holds against each other', () => {
    const left = (inside: string): number => {
      const work = svgWorkOfBatch()
      const before = work.left
      sentParts(logo(inside), {}, undefined, svgPartsOf(work))
      return before - work.left
    }
    // Both are refused for their many outlines, once they are held against each other.
    expect(left(squares(800))).toBeGreaterThan(2.5 * left(squares(400)))
  })

  it('counts the outlines that lie in one another where they reach out of all the others', () => {
    /** Wedges that begin near the middle and reach out of the others, and as many loops that run the other way there. */
    const wedges = (count: number): string => {
      const at = (turn: number, far: number): string => `${Math.round(500 + far * Math.cos(turn))} ${Math.round(500 + far * Math.sin(turn))}`
      const out = Array.from({ length: count }, (_, k) => (2 * Math.PI * k) / count).map((turn) => `M${at(turn + Math.PI, 9)}L${at(turn - 1.2, 480)} ${at(turn + 1.2, 480)}Z`)
      return `<path fill="#e2572b" d="${out.join('')}${Array.from({ length: count }, (_, m) => `M 500 ${500 + (m % 5)}c0 900 900 0 0 0z`).join('')}"/>`
    }
    const spent = (count: number): number => {
      const work = svgWorkOfBatch()
      const before = work.left
      sentParts(figure({ is: 'svg', svg: svg(wedges(count), 'viewBox="0 0 999 999"') }), {}, undefined, svgPartsOf(work))
      return before - work.left
    }
    // Twice as many ask more than four times as much: each is held against all, and then sorted with those in it.
    expect(spent(80)).toBeGreaterThan(4.3 * spent(40))
  })

  it('refuses a figure of which nothing is left, and changes no shape beside it', () => {
    const twice = figure({ is: 'outline', at: [0, 0, 0], height: 10, path: 'M0 0h90v90h-90zM0 0h90v90h-90z' })
    expect(() => applyOps(createDocument('Bakery'), [add(twice), add(logo(PLATE))])).toThrow('ops[0] (addShape): "parts" cannot be used: nothing of these parts can be seen: their outlines take each other away.')
  })

  it('writes a figure within the bounds of the form, however many points a curve is drawn with', () => {
    const wave = `<path fill="#336699" d="M0 40${Array.from({ length: 300 }, (_, i) => `Q${(i + 0.5) / 3} ${i % 2 ? 39.9 : 40.1} ${(i + 1) / 3} 40`).join('')}V80H0Z"/>`
    const { outlines } = made(logo(wave))
    expect(outlines[0].path.length).toBeLessThanOrEqual(PARTS_LIMITS.pathChars)
  })
})
