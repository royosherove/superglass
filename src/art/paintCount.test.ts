import { afterEach, describe, expect, it, vi } from 'vitest'
import { PAINT_BOUNDS, PAINT_WEIGHTS, paintOf } from './paintCount'
import type { InnerPicture, PaintWork } from './paintCount'
import { EVERYDAY_PICTURES, HONEST_PICTURES } from './testing/honestPictures'
import { BACKGROUND_BY_A_VARIABLE, BACKGROUND_LAYERS, FAR_CORNERS, farCornersOf, wide, DASH_BY_AN_ANIMATION, DASHED_COPIES, DASHES_IN_PIXELS, DASH_IN_PERCENT, PERCENT_OF_A_HUGE_BOX, ROUND_BY_A_SHEET, SIZED_BY_A_FONT, SIZED_BY_A_SHEET, LETTERS_BY_A_NAME, LETTERS_ON_A_PATH, rowsOf, BLEND_BY_STYLE, BLUR_BY_STYLE, BLURS_BY_A_FUNCTION, BLURS_BY_A_PROPERTY, BLURS_BY_AN_ATTRIBUTE, BLURS_IN_ONE_VALUE, BLURS_ON_NESTED_GROUPS, BLURS_ON_ONE_SHAPE, copiesOfCopies, layersOf, MARKER_COMES_DOWN, MASK_BY_STYLE, MASK_OF_NO_SHAPE, PNG_ADDRESS, SHADOWS_BY_STYLE, COPIES_OF_CORNERS, stairsOf, FORTY_COLOURS, multiplied, READERS_OF_A_VARIABLE, RING_OF_VARIABLES } from './testing/madePictures'

const svg = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">${inside}</svg>`
const many = (count: number, one: (at: number) => string): string => Array.from({ length: count }, (_, at) => one(at)).join('')
/** What the picture paints where no picture inside it paints anything. */
const paints = (inside: string) => paintOf(svg(inside), () => 0)
/**
 * What a piece of an outline weighs for what it sweeps where the walk does not read how far the piece is
 * stretched: it counts as sweeping the picture, a straight piece once for its fill and a curved one once more for
 * its bow, and each once under a stroke.
 */
const ACROSS = { line: PAINT_WEIGHTS.swept * 2, curve: PAINT_WEIGHTS.swept * 3 }
/** A picture whose own box wears a style. */
const rooted = (style: string, inside = ''): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" style="${style}">${inside}</svg>`
const INNER = 'data:image/svg+xml;base64,AAAA'
const steps = PAINT_BOUNDS.steps

afterEach(() => {
  PAINT_BOUNDS.steps = steps
})

/** How often a piece of work asks whether a text holds another: a walk asks so of each unit that may be a mark. */
function marksAsked(work: () => void): number {
  const real = String.prototype.includes
  let asked = 0
  String.prototype.includes = function (this: string, ...sought: Parameters<typeof real>): boolean {
    asked += 1
    return real.apply(this, sought)
  }
  try {
    work()
  } finally {
    String.prototype.includes = real
  }
  return asked
}

describe('what a picture paints', () => {
  it('is one for every element', () => {
    expect(paints('<rect/>')).toBe(2)
    // The words of the text are 22 units: two whole tenths.
    expect(paints('<g><rect/><g><circle/><path/></g></g><!-- <rect/> --><text>a &lt;rect/&gt; in words</text>')).toBe(7 + 2)
  })

  it.each([
    ['a group', '<g id="a"><rect/><rect/></g><use href="#a"/>', 8],
    ['a group, by a prefixed address', '<g id="a"><rect/><rect/></g><use xlink:href="#a"/>', 8],
    ['a group, twice', '<g id="a"><rect/></g><use href="#a"/><use href="#a"/>', 9],
    ['a part that stands later in the text', '<use href="#a"/><g id="a"><rect/><rect/></g>', 8],
    ['a part of the same text behind another address', '<g id="a"><rect/><rect/></g><use href="about:blank#a"/>', 8],
  ])('adds to a use what it copies: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['a clip path', '<clipPath id="c"><rect/><rect/></clipPath><rect clip-path="url(#c)"/>', 8],
    ['a mask, its address in quotes and spaces', '<mask id="m"><rect/><rect/></mask><rect mask="url( \'#m\' )"/>', 12],
    // What follows a bracket in a value is not looked into: the second mask counts as one that goes down, (1 + 6) × (1 + 6).
    ['two masks in one value', '<mask id="m"><rect/></mask><mask id="n"><rect/></mask><rect mask="url(#m) url(#n)"/>', 54],
    ['a clip path in a style', '<clipPath id="c"><rect/><rect/></clipPath><rect style="opacity:1;clip-path:url(#c)"/>', 8],
  ])('adds to a shape what it wears: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['a pattern as a fill', '<pattern id="p"><rect/></pattern><g fill="url(#p)"><rect/><rect/></g>', 12],
    ['a marker', '<marker id="k"><rect/></marker><g marker-end="url(#k)"><path/><path/></g>', 12],
    ['a fill in a style', '<pattern id="p"><rect/></pattern><g style="fill:url(#p)"><rect/><rect/></g>', 12],
    ['a property that the walk does not know', '<pattern id="p"><rect/></pattern><g cursor="url(#p)"><rect/><rect/></g>', 12],
    ['a clip path after a comment in its style', '<clipPath id="c"><rect/></clipPath><g style="fill:red;/*;clip-path:*/fill:url(#c)"><rect/><rect/></g>', 12],
  ])('adds what goes down to all that stands in a part, once for each: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['at every corner where it is named for the middle', 'marker-mid="url(#k)"', 1 + 2 + 1 + 8 * 2],
    ['at every corner where it is named for all three', 'marker="url(#k)"', 1 + 2 + 1 + 8 * 2],
    ['at every corner where a style names it for the middle', 'style="stroke:red;marker-mid:url(#k)"', 1 + 2 + 1 + 8 * 2],
    ['once where it is named for an end', 'marker-end="url(#k)"', 1 + 2 + 1 + 2],
    ['once where a style names it for an end', 'style="stroke:red;marker-start: url(#k)"', 1 + 2 + 1 + 2],
  ])('adds a marker %s: no shape has more corners than its outline has numbers', (_, named, painted) => {
    // Digits begin seven times in the outline, and it closes once.
    expect(paints(`<marker id="k"><rect/></marker><path d="M0 0L1.5 1 2 2z" ${named}/>`)).toBe(painted)
  })

  it('adds a marker at every corner that an animation or a style may give the shape', () => {
    const marker = '<marker id="k"><rect/></marker>'
    // The path and its animation are 2; the animation's outline has 8 numbers; the marker is 2.
    expect(paints(`${marker}<path d="M0 0" marker-mid="url(#k)"><animate attributeName="d" to="M0 0 1 1 2 2 3 3"/></path>`)).toBe(1 + 2 + 2 * (1 + 8 * 2))
    expect(paints(`${marker}<style>path{d:path("M0 0 1 1 2 2 3 3")}</style><path d="M0 0" marker-mid="url(#k)"/>`)).toBe(1 + 2 + 1 + 1 + 8 * 2)
    // The numbers of a style that gives no outline are no corners: the line has none of its own, so the marker is drawn once.
    expect(paints(`${marker}<style>line{stroke-width:2;stroke-dasharray:1 2 3 4 5 6}</style><line marker-mid="url(#k)"/>`)).toBe(1 + 2 + 1 + 1 + 2)
    expect(paints(`${marker}<polyline points="${'1,1 '.repeat(30_000)}" marker-mid="url(#k)"/>`)).toBe('paints-too-much')
  })

  it('adds a clip path once for the group that wears it, whatever stands in the group', () => {
    expect(paints('<clipPath id="c"><rect/></clipPath><g clip-path="url(#c)"><rect/><rect/></g>')).toBe(8)
  })

  it.each([
    ['an attribute', '<rect clip-path="inherit"/><rect clip-path="Inherit"/>'],
    ['a style, behind an escape', '<rect style="clip-path:inher\\69 t"/><rect/>'],
    ['an animation', '<rect><set attributeName="clip-path" to="inherit"/></rect>'],
    ['a style sheet', '<style>rect{clip-path:INHERIT}</style><rect/>'],
  ])('adds a clip path for all that stands in the group where the picture says "inherit": %s', (_, kids) => {
    const group = (inside: string): string => `<clipPath id="c"><rect/><rect/></clipPath><g clip-path="url(#c)">${inside}</g>`
    // The group paints 3 with its two kids, and all of that once more for each of the clip path's 3.
    expect(paints(group('<rect/><rect/>'))).toBe(1 + 3 + 3 + 3)
    expect(paints(group(kids))).toBe(1 + 3 + 3 * (1 + 3))
  })

  it('adds to a named gradient its stops and the steps to the gradients it inherits from', () => {
    const chain = (length: number): string => `<linearGradient id="g0"><stop/><stop/></linearGradient>${many(length, (at) => `<linearGradient id="g${at + 1}" href="#g${at}"/>`)}`
    // Each of the thousand shapes weighs itself and a twentieth for each of the two stops.
    expect(paints(`${chain(0)}${many(1000, () => '<rect fill="url(#g0)"/>')}`)).toBeCloseTo(1004 + 1000 * 0.1)
    // The second gradient carries the two stops of the first, and the shape carries them with the step between the two.
    expect(paints(`${chain(1)}<rect fill="url(#g1)"/>`)).toBeCloseTo(1 + 3 + 1.1 + 1.11)
    expect(paints(`${chain(3000)}${many(3000, () => '<rect fill="url(#g3000)"/>')}`)).toBe('paints-too-much')
  })

  it('takes the larger of two parts with one id', () => {
    expect(paints('<g id="a"><rect/></g><g id="a"><rect/><rect/><rect/></g><use href="#a"/>')).toBe(12)
  })

  it.each([
    ['two parts that copy each other', '<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>'],
    ['a copy of what stands around it', '<g id="a"><use href="#a"/></g>'],
    ['a shape in the clip path that it wears', '<clipPath id="c"><rect clip-path="url(#c)"/></clipPath>'],
    ['a fill that goes down to its own pattern', '<g fill="url(#p)"><pattern id="p"><g fill="url(#p)"/></pattern></g>'],
  ])('refuses a part that copies itself: %s', (_, inside) => {
    expect(paints(inside)).toBe('copies-itself')
  })
})

describe('a marker for the middle that comes down to a shape', () => {
  const MARKER = '<marker id="k"><rect/></marker>'
  // Digits begin eight times in the line's points, which lie so close that the line sweeps next to nothing.
  const LINE = '<polyline points="0,0 .1,.1 .2,.2 .3,.3"/>'

  it.each([
    ['a group names it', `<g marker-mid="url(#k)">${LINE}</g>`],
    ['a group that says an outline of its own names it', `<g points="0" marker-mid="url(#k)">${LINE}</g>`],
  ])('is counted at every corner of the shape where %s', (_, inside) => {
    // The marker is 2; the group is itself and the line, twice eight times over.
    expect(paints(`${MARKER}${inside}`)).toBe(1 + 2 + 2 * (1 + 8 * 2))
  })

  it('is counted at every corner of the shape where a style sheet names it for the group', () => {
    expect(paints(`${MARKER}<style>g{marker-mid:url(#k)}</style><g>${LINE}</g>`)).toBe(1 + 2 + 1 + 2 * (1 + 8 * 2))
  })

  it('is counted at every corner of the shape that a use copies, whatever outline the use says', () => {
    expect(paints(`${MARKER}<defs><polyline id="big" points="0,0 .1,.1 .2,.2 .3,.3"/></defs><use points="0" href="#big" marker-mid="url(#k)"/>`)).toBe(1 + 2 + 2 + 2 * (1 + 8 * 2))
  })

  it('refuses a marker of ten shapes that a group hands to a line of 6,000 corners', () => {
    expect(paintOf(MARKER_COMES_DOWN, () => 0)).toBe('paints-too-much')
  })
})

describe('the weight of what is named', () => {
  it('is the table that a real page was measured for', () => {
    expect(PAINT_WEIGHTS).toEqual({ symbol: 2, svg: 2, marker: 1, pattern: 1, mask: 1, maskWorn: 4, clipPath: 1, clipPathOfClipPaths: 14, filter: 20, feImage: 10, gradientStep: 0.01, stop: 0.05, styleFilter: 27, blend: 4, shadow: 2, styleMask: 15, placedLetter: 1, listedLetter: 2, letter: 0.1, dash: 0.05, letterReach: 40, corner: 0.01, swept: 4, read: 0.002 })
  })

  it.each([
    ['a group that a use copies', '<g id="p"><rect/><rect/></g><use href="#p"/>', 1],
    ['a symbol that a use copies', '<symbol id="p"><rect/><rect/></symbol><use href="#p"/>', 2],
    ['an inner svg that a use copies', '<svg id="p"><rect/><rect/></svg><use href="#p"/>', 2],
    ['a marker', '<marker id="p"><rect/><rect/></marker><path marker-end="url(#p)"/>', 1],
    ['a pattern', '<pattern id="p"><rect/><rect/></pattern><rect fill="url(#p)"/>', 1],
    ['a clip path of plain shapes', '<clipPath id="p"><rect/><rect/></clipPath><rect clip-path="url(#p)"/>', 1],
    ['a clip path whose shape is a use of a plain shape', '<clipPath id="p"><use href="#none"/><rect/></clipPath><rect clip-path="url(#p)"/>', 1],
    ['a filter of two steps', '<filter id="p"><feFlood/><feBlend/></filter><rect filter="url(#p)"/>', 20],
  ])('counts %s by its weight', (_, inside, weight) => {
    // The picture, the part of three elements, and the shape that names it: itself and the three by the weight.
    expect(paints(inside)).toBe(1 + 3 + 1 + 3 * weight)
  })

  it('counts a mask by its weight, and four more for each wearing, whatever the mask holds', () => {
    expect(paints('<mask id="p"><rect/><rect/></mask><rect mask="url(#p)"/>')).toBe(1 + 3 + 1 + 3 + 4)
    expect(paints('<mask id="p"/><rect mask="url(#p)"/><rect mask="url(#p)"/>')).toBe(1 + 1 + 2 * (1 + 1 + 4))
  })

  it('counts a clip path whose shapes wear clip paths by 14, wherever in it the clip path is worn', () => {
    const plain = '<clipPath id="c0"><rect/></clipPath>'
    // The inner clip path is 2; the outer one 1 and its shape 1 + 2; the shape that wears the outer one 1 + 14 × 4.
    expect(paints(`${plain}<clipPath id="c1"><rect clip-path="url(#c0)"/></clipPath><rect clip-path="url(#c1)"/>`)).toBe(1 + 2 + 4 + 57)
    expect(paints(`${plain}<rect id="r" clip-path="url(#c0)"/><clipPath id="c1"><use href="#r"/></clipPath><rect clip-path="url(#c1)"/>`)).toBe(1 + 2 + 3 + 5 + 1 + 14 * 5)
  })

  it('counts what an feImage draws by 10, within the filter that it is a step of', () => {
    // The group is 3, the feImage 1 + 10 × 3, the filter 32, the shape 1 + 20 × 32.
    expect(paints('<g id="a"><rect/><rect/></g><filter id="f"><feImage href="#a"/></filter><rect filter="url(#f)"/>')).toBe(1 + 3 + 32 + 641)
  })
})

describe('the corners of an outline', () => {
  const outline = stairsOf(30_000)
  /** What the outline weighs on the part that says it: one for every 100 of its 30,002 numbers. */
  const corners = 300

  it.each([
    ['a path of 30,002 numbers: 300', `<path d="${outline}"/>`, 1 + 1 + corners],
    ['a line through 500 points: ten', `<polyline points="${'1,1 '.repeat(500)}"/>`, 1 + 1 + 10],
    ['a path of 98 numbers: none', `<path d="${stairsOf(96)}"/>`, 1 + 1],
  ])('weigh one for every 100 numbers on the part that says them, a part counting the whole ones: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['a copy by use', `<defs><path id="p" d="${outline}"/></defs>${many(81, () => '<use href="#p"/>')}`, 1 + 1 + (1 + corners) + 81 * (1 + 1 + corners)],
    ['a shape that wears it as a clip path', `<clipPath id="c"><path d="${outline}"/></clipPath>${many(81, () => '<rect clip-path="url(#c)"/>')}`, 1 + (2 + corners) + 81 * (1 + 2 + corners)],
    ['a shape that wears it as a mask', `<mask id="m"><path d="${outline}"/></mask>${many(81, () => '<rect mask="url(#m)"/>')}`, 1 + (2 + corners) + 81 * (1 + 2 + corners + 4)],
    ['a line that ends with it as a marker', `<marker id="k"><path d="${outline}"/></marker>${many(81, () => '<path d="M0 0h1" marker-end="url(#k)"/>')}`, 1 + (2 + corners) + 81 * (1 + 2 + corners)],
    ['a shape that it fills as a pattern', `<pattern id="t"><path d="${outline}"/></pattern>${many(81, () => '<rect fill="url(#t)"/>')}`, 1 + (2 + corners) + 81 * (1 + 2 + corners)],
  ])('are weighed again for everything that names the part: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['a style attribute', `<defs><path id="p" style="d:path('${outline}')"/></defs>`, 1 + 1 + (1 + corners) + 81 * (1 + 1 + corners)],
    ['a style sheet', `<style>#p{d:path("${outline}")}</style><defs><path id="p"/></defs>`, 1 + 1 + 1 + (1 + corners) + 81 * (1 + 1 + corners)],
    ['an animation', `<defs><path id="p"><animate attributeName="d" to="${outline}"/></path></defs>`, 1 + 1 + (2 + corners) + 81 * (1 + 2 + corners)],
    ['a set', `<defs><path id="p"><set attributeName="d" to="${outline}"/></path></defs>`, 1 + 1 + (2 + corners) + 81 * (1 + 2 + corners)],
  ])('are the most of the picture for a path whose outline %s may write', (_, defs, painted) => {
    expect(paints(`${defs}${many(81, () => '<use href="#p"/>')}`)).toBe(painted)
  })

  it('weigh the most of the picture on a polygon and a line through points too, and on no other shape, where an outline may be written from elsewhere', () => {
    const moved = `<path style="d:path('${outline}')"/>`
    expect(paints(`${moved}<polygon/><polyline/>`)).toBe(1 + 3 * (1 + corners))
    expect(paints(`${moved}<rect/><circle/><g/>`)).toBe(1 + (1 + corners) + 3)
  })

  const copies = many(2_187, () => '<use href="#p"/>')
  const clipped = many(2_187, () => '<rect clip-path="url(#c)"/>')
  it.each([
    ['2,187 copies by use of an outline of 30,000 corners', COPIES_OF_CORNERS.slice(COPIES_OF_CORNERS.indexOf('>') + 1, COPIES_OF_CORNERS.lastIndexOf('<'))],
    ['the same copies where a style attribute writes the outline', `<defs><path id="p" style="d:path('${outline}')"/></defs>${copies}`],
    ['the same copies where a style sheet writes the outline', `<style>#p{d:path("${outline}")}</style><defs><path id="p"/></defs>${copies}`],
    ['the same copies where an animation writes the outline', `<defs><path id="p"><animate attributeName="d" to="${outline}"/></path></defs>${copies}`],
    ['the same copies where a set writes the outline', `<defs><path id="p"><set attributeName="d" to="${outline}"/></path></defs>${copies}`],
    ['2,187 shapes that each wear such an outline as a clip path', `<clipPath id="c"><path d="${outline}"/></clipPath>${clipped}`],
    ['the same shapes where a style writes the outline of the clip path', `<clipPath id="c"><path style="d:path('${outline}')"/></clipPath>${clipped}`],
    ['2,187 shapes that each wear such an outline as a mask', `<mask id="m"><path d="${outline}"/></mask>${many(2_187, () => '<rect mask="url(#m)"/>')}`],
    ['2,187 lines that each end with such an outline as a marker', `<marker id="k"><path d="${outline}"/></marker>${many(2_187, () => '<path d="M0 0h1" marker-end="url(#k)"/>')}`],
  ])('refuses %s', (_, inside) => {
    expect(paints(inside)).toBe('paints-too-much')
  })

  it.each([
    ['a rule of a style sheet writes as a path', (shapes: number) => `<style>.c{clip-path:path("${outline}")}</style>${many(shapes, () => '<rect class="c"/>')}`],
    ['a rule writes as a polygon', (shapes: number) => `<style>.c{clip-path:polygon(${'1px 1px,'.repeat(15_000)}0 0)}</style>${many(shapes, () => '<rect class="c"/>')}`],
    ['a rule writes under the older name of the property', (shapes: number) => `<style>.c{-webkit-clip-path:path("${outline}")}</style>${many(shapes, () => '<rect class="c"/>')}`],
  ])('are weighed on every shape that wears a clip which %s, as a clip path of one shape that is named', (_, picture) => {
    // The picture, the style element, and each shape: itself, the clip and its one outline, and what the outline's corners weigh.
    expect(paints(picture(81))).toBe(1 + 1 + 81 * (1 + 2 + corners))
    expect(paints(picture(2_187))).toBe('paints-too-much')
  })

  it.each([
    ['moves along a path that it writes', (shapes: number) => `<style>.c{offset-path:path("${outline}");offset-distance:50%}</style>${many(shapes, () => '<rect class="c"/>')}`],
    ['moves along a polygon that it writes', (shapes: number) => `<style>.c{offset-path:polygon(${'1px 1px,'.repeat(15_000)}0 0)}</style>${many(shapes, () => '<rect class="c"/>')}`],
    ['moves along a path that it writes among the other things of the way', (shapes: number) => `<style>.c{offset:path("${outline}") 50%}</style>${many(shapes, () => '<rect class="c"/>')}`],
  ])('are weighed on every shape that a rule of a style sheet %s, as under a clip which a rule writes: a browser reads the outline for each shape, whatever it draws of it', (_, picture) => {
    expect(paints(picture(81))).toBe(1 + 1 + 81 * (1 + 2 + corners))
    expect(paints(picture(2_187))).toBe('paints-too-much')
  })

  const points = `${'1px 1px,'.repeat(15_000)}0 0`
  it.each([
    ['a comment that holds a ";" inside its brackets', `clip-path:polygon(/*;*/${points})`],
    ['a comment that holds a "!" inside its brackets', `clip-path:polygon(/*!*/${points})`],
    ['a comment that holds a "}" inside its brackets', `clip-path:polygon(/*}*/${points})`],
    ['a comment between two of its points', `clip-path:polygon(1px 1px,/*;*/${points})`],
    ['a comment before the word of its outline, beside one inside other brackets', `fill:rgb(0,0,0/**/);clip-path:/*;*/polygon(${points})`],
    ['such a comment under the older name of the property', `-webkit-clip-path:polygon(/*;*/${points})`],
    ['such a comment where the style moves a shape along the outline', `offset-path:polygon(/*;*/${points})`],
  ])('refuses as hidden a picture whose style clips by an outline with %s: the walk reads a value to its first ";", and a browser reads on past a comment', (_, declaration) => {
    expect(paints(`<style>.c{${declaration}}</style>${many(81, () => '<rect class="c"/>')}`)).toBe('hidden')
    expect(paints(`<rect style="${declaration}"/>`)).toBe('hidden')
  })

  it('weighs such a clip as before where a comment stands outside its brackets in a style of plain declarations: a browser reads a blank there, and so does the walk', () => {
    expect(paints(`<rect style="clip-path:/* the coast */ path('${stairsOf(498)}') /* ; */;fill:red"/>`)).toBe(1 + 1 + 2 + 5)
  })

  it('weigh on the one shape whose own style writes such a clip, and nothing where a style clips by a shape of sizes or by a clip path of the picture', () => {
    expect(paints(`<rect style="clip-path:path('${stairsOf(498)}')"/>`)).toBe(1 + 1 + 2 + 5)
    expect(paints('<clipPath id="c"><rect/></clipPath><rect style="clip-path:circle(50%)"/><rect style="clip-path:inset(10px)"/><rect style="clip-path:url(#c)"/>')).toBe(1 + 2 + 1 + 1 + (1 + 2))
  })

  it('weighs a clip path once for one group that wears it: a map of 1,000 dots under a coast of 30,000 corners', () => {
    // The picture; the clip path with its coast; the group with its dots, and the clip path once.
    expect(paints(`<clipPath id="c"><path d="${outline}"/></clipPath><g clip-path="url(#c)">${many(1_000, () => '<circle r="1"/>')}</g>`)).toBe(1 + (2 + corners) + (1 + 1_000 + 2 + corners))
  })

  it('takes a sheet of 300 icons by use, and a page of 4,000 letters that are outlines named by use, as it took them without the weight', () => {
    // A sheet and a page are far wider than an icon or a letter: 2,000 units a side.
    const sheet = (inside: string) => paintOf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 2000">${inside}</svg>`, () => 0)
    const icon = (at: number): string => `<symbol id="i${at}"><path d="M2 2h20v20h-20zM6 12l4 4 8-8"/></symbol>`
    expect(sheet(`${many(300, icon)}${many(300, (at) => `<use href="#i${at}"/>`)}`)).toBe(1 + 300 * 2 + 300 * (1 + 2 * 2))
    const glyph = (at: number): string => `<path id="g${at}" d="M1 0${'q1 2 3 4t5 6'.repeat(10)}z"/>`
    expect(sheet(`<defs>${many(60, glyph)}</defs>${many(4_000, (at) => `<use href="#g${at % 60}" x="${at}"/>`)}`)).toBe(1 + 1 + 60 + 4_000 * 2)
  })
})

describe('what an outline sweeps', () => {
  const drawn = (inside: string) => paintOf(wide(inside), () => 0)
  /** A triangle over half of a picture of 1,000 units: its three sides are joined into two triangles, each within the box of the whole picture: a square together, four. */
  const TRIANGLE = 'M0 0L1000 0L0 1000Z'
  const triangle = 4
  /** The same triangle a hundredth as large. */
  const SMALL = 'M0 0L10 0L0 10Z'

  it.each([
    ['a triangle over half of the picture: four', `<path d="${TRIANGLE}"/>`, 1 + 1 + triangle],
    ['the same triangle as a list of points', '<polygon points="0,0 1000,0 0,1000"/>', 1 + 1 + triangle],
    ['a triangle over an eighth of the picture: one', '<path d="M0 0L500 0L0 500Z"/>', 1 + 1 + 1],
    ['one straight line, which encloses nothing: none', '<path d="M0 0L1000 1000"/>', 1 + 1],
    ['a curve across the picture, by the ellipse that holds its bow: four', '<path d="M0 0Q500 500 1000 0"/>', 1 + 1 + 4],
    ['the same curve without a bow, its leading corner on its chord: none', '<path d="M0 0Q500 0 1000 0"/>', 1 + 1],
    ['an icon of a fiftieth of the picture: none', '<path d="M10 10h20v20h-20z"/>', 1 + 1],
    ['two triangles of a tenth of the picture in one outline, far apart, each by its own extent: none', '<path d="M0 0L100 0L0 100ZM900 900L1000 900L900 1000Z"/>', 1 + 1],
  ])('weighs four for every square of the picture that an outline may sweep, a part counting the whole ones: %s', (_, inside, painted) => {
    expect(drawn(inside)).toBe(painted)
  })

  it.each([
    ['a copy by use', `<defs><path id="p" d="${TRIANGLE}"/></defs>${many(9, () => '<use href="#p"/>')}`, 1 + 1 + (1 + triangle) + 9 * (1 + 1 + triangle)],
    ['a shape that wears it as a clip path', `<clipPath id="c"><path d="${TRIANGLE}"/></clipPath>${many(9, () => '<rect clip-path="url(#c)"/>')}`, 1 + (2 + triangle) + 9 * (1 + 2 + triangle)],
    ['a shape that wears it as a mask', `<mask id="m"><path d="${TRIANGLE}"/></mask>${many(9, () => '<rect mask="url(#m)"/>')}`, 1 + (2 + triangle) + 9 * (1 + 2 + triangle + 4)],
    ['a line that ends with it as a marker', `<marker id="k"><path d="${TRIANGLE}"/></marker>${many(9, () => '<path d="M0 0h1" marker-end="url(#k)"/>')}`, 1 + (2 + triangle) + 9 * (1 + 2 + triangle)],
    ['a shape that it fills as a pattern', `<pattern id="t"><path d="${TRIANGLE}"/></pattern>${many(9, () => '<rect fill="url(#t)"/>')}`, 1 + (2 + triangle) + 9 * (1 + 2 + triangle)],
  ])('weighs it again for everything that names the part: %s', (_, inside, painted) => {
    expect(drawn(inside)).toBe(painted)
  })

  it.each([
    ['a style attribute', `<path style="d:path('${TRIANGLE}')"/>`, 1 + 1 + triangle],
    ['a style sheet', `<style>path{d:path("${TRIANGLE}")}</style><path/>`, 1 + 1 + 1 + triangle],
    ['an animation', `<path><animate attributeName="d" to="${TRIANGLE}"/></path>`, 1 + 1 + 1 + triangle],
    ['the second value of the list of an animation', `<path><animate attributeName="d" values="M0 0;${TRIANGLE}"/></path>`, 1 + 1 + 1 + triangle],
    ['a set of points', '<polygon><set attributeName="points" to="0,0 1000,0 0,1000"/></polygon>', 1 + 1 + 1 + triangle],
  ])('weighs the outline that %s writes on every shape that is drawn by an outline', (_, inside, painted) => {
    expect(drawn(inside)).toBe(painted)
    expect(drawn(`${inside}<polyline/><rect/>`)).toBe((painted as number) + 1 + triangle + 1)
  })

  it.each([
    ['an attribute', '<path d="M0 500H1000" stroke-width="500"/>', 1 + 1 + 4],
    ['a style', '<path d="M0 500H1000" style="stroke-width:500px"/>', 1 + 1 + 4],
    ['a rule of a style sheet', '<style>path{stroke-width:500}</style><path d="M0 500H1000"/>', 1 + 1 + 1 + 4],
    ['a part around it', '<g stroke-width="500"><path d="M0 500H1000"/></g>', 1 + 1 + 1 + 4],
    ['another part, since the walk does not follow which outline wears a width', '<rect stroke-width="500"/><path d="M0 500H1000"/>', 1 + 1 + 1 + 4],
    ['a stroke that keeps its width, which is as wide as in a drawing of 1,024 pixels a side', '<path d="M0 500H1000" stroke-width="512" vector-effect="non-scaling-stroke"/>', 1 + 1 + 4],
  ])('weighs a line of one side by the widest stroke that the picture says, in %s: half a square, and as much again for its two ends: four', (_, inside, painted) => {
    expect(drawn(inside)).toBe(painted)
  })

  it.each([
    ['is a percent', '<path d="M0 500H1000" stroke-width="5%"/>', 1 + 1 + 8],
    ['is in font sizes', '<path d="M0 500H1000" stroke-width="1em"/>', 1 + 1 + 8],
    ['is a reckoning', '<path d="M0 500H1000" style="stroke-width:calc(1px + 1px)"/>', 1 + 1 + 8],
    ['an animation writes', '<path d="M0 500H1000"><set attributeName="stroke-width" to="1"/></path>', 1 + 1 + 1 + 8],
  ])('takes a stroke whose width %s for as wide as the picture: a line of one side sweeps a square, and its two ends another: eight', (_, inside, painted) => {
    expect(drawn(inside)).toBe(painted)
  })

  it('takes a word that keeps a width, or sets it back, for no width of its own', () => {
    expect(drawn('<path d="M0 500H1000" stroke-width="inherit"/><path d="M0 500H1000" style="stroke-width:unset"/>')).toBe(1 + 1 + 1)
  })

  it.each([
    ['a shrink on the outline itself, as it says it', '<path transform="scale(0.01)" d="M0 0L100000 0L0 100000Z"/>', 1 + 1 + triangle],
    ['a scale on a group around it, by which its stroke grows too', `<g transform="scale(100)"><path d="${SMALL}"/></g>`, 1 + 1 + 1 + triangle + 1],
    ['a scale on the copy that names it', `<defs><path id="p" d="${SMALL}"/></defs><use href="#p" transform="scale(100)"/>`, 1 + 1 + (1 + triangle + 1) + (1 + 1 + triangle + 1)],
    ['the viewBox of a symbol, fitted into a copy of 1,000 units', `<symbol id="s" viewBox="0 0 10 10"><path d="${SMALL}"/></symbol><use href="#s" width="1000" height="1000"/>`, 1 + (1 + 1 + triangle + 1) + (1 + 2 * (1 + 1 + triangle + 1))],
    ['the viewBox of an inner svg, fitted into its own sides', `<svg viewBox="0 0 10 10" width="1000" height="1000"><path d="${SMALL}"/></svg>`, 1 + 1 + 1 + triangle + 1],
  ])('weighs an outline as large as the picture draws it: under %s', (_, inside, painted) => {
    expect(drawn(inside)).toBe(painted)
  })

  it('weighs nothing for a small outline in a symbol whose copy is as small, and does not take a shrink of a group for the shrink of a part that has a name of its own', () => {
    expect(drawn(`<symbol id="s" viewBox="0 0 10 10"><path d="${SMALL}"/></symbol><use href="#s" width="10" height="10"/>`)).toBe(1 + 2 + (1 + 2 * 2))
    // A copy draws the named path without the group around it, a hundred times as large as the group draws it: each side counts as crossing the picture, two triangles of half the farthest box, nine.
    expect(drawn('<g transform="scale(0.01)"><path id="p" d="M0 0L100000 0L0 100000Z"/></g>')).toBe(1 + 1 + 1 + 9)
  })

  it.each([
    ['a skew', `<g transform="skewX(45)"><path d="${SMALL}"/></g>`, 1 + 1 + 1],
    ['a transform that a style writes', `<g style="transform:scale(100)"><path d="${SMALL}"/></g>`, 1 + 1 + 1],
    ['a transform that an animation writes', `<g><animateTransform attributeName="transform" type="scale" to="100"/><path d="${SMALL}"/></g>`, 1 + 1 + 1 + 1],
    ['a clip path in the measure of what wears it', '<clipPath id="c" clipPathUnits="objectBoundingBox"><path d="M0 0L1 0L0 1Z"/></clipPath>', 1 + 1 + 1],
    ['a pattern that says a viewBox', `<pattern id="t" viewBox="0 0 10 10"><path d="${SMALL}"/></pattern>`, 1 + 1 + 1],
  ])('weighs each piece of an outline as if it crossed the picture where the walk does not read how far it is stretched: %s', (_, inside, painted) => {
    expect(drawn(inside)).toBe(painted + 3 * ACROSS.line)
  })

  it('weighs each piece so too in a picture that says no box of its own', () => {
    expect(paintOf(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${SMALL}"/></svg>`, () => 0)).toBe(1 + 1 + 3 * ACROSS.line)
  })

  const bows = (count: number): string => `M0 500${many(count, (at) => `Q${((at * 7) % 1000) + 400} 500 ${(at * 7) % 1000} ${at % 2 ? 900 : 100}`)}`
  const strokes = (count: number): string => many(count, (at) => `M${(at * 7) % 1000} 100L${((at + 1) * 7) % 1000} 900`)

  it.each([
    ['three copies of 15,000 straight lines between three far corners of the picture', FAR_CORNERS],
    ['3,000 such lines that twelve copies name', wide(`<defs><path id="p" d="${farCornersOf(3_000)}"/></defs>${many(12, () => '<use href="#p"/>')}`)],
    ['3,000 such lines that an animation writes on a path which twelve copies name', wide(`<defs><path id="p"><animate attributeName="d" to="${farCornersOf(3_000)}"/></path></defs>${many(12, () => '<use href="#p"/>')}`)],
    ['15,000 curves that each cross the picture with a bow, and two copies of them', wide(`<defs><path id="p" d="${bows(15_000)}"/></defs>${many(2, () => '<use href="#p"/>')}`)],
    ['15,000 lines under a stroke of three tenths of the picture, and nine copies of them', wide(`<defs><path id="p" stroke-width="300" d="${strokes(15_000)}"/></defs>${many(9, () => '<use href="#p"/>')}`)],
  ])('refuses %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('paints-too-much')
  })

  it.each([
    ['30,000 straight lines between three far corners of the picture', wide(`<path d="${farCornersOf(30_000)}"/>`), 49_537],
    ['16,000 curves that each cross the picture with a bow', wide(`<path d="${bows(16_000)}"/>`), 48_915],
    ['27,000 lines under a stroke of three tenths of the picture', wide(`<path stroke-width="300" d="${strokes(27_000)}"/>`), 49_250],
    ['300 lines between far corners that a hundred copies name', wide(`<defs><path id="p" d="${farCornersOf(300)}"/></defs>${many(100, () => '<use href="#p"/>')}`), 49_996],
  ])('takes the largest of its kind: %s', (_, picture, painted) => {
    expect(paintOf(picture, () => 0)).toBe(painted)
  })
})

describe('the stops of a gradient', () => {
  const ramp = (stops: number, id = 'g'): string => `<linearGradient id="${id}">${'<stop/>'.repeat(stops)}</linearGradient>`

  it.each([
    ['fills', '<rect fill="url(#g)"/>'],
    ['draws the outline of', '<rect stroke="url(#g)"/>'],
    ['fills by a style', '<rect style="fill:url(#g)"/>'],
  ])('weigh a twentieth each on every shape that the gradient %s', (_, shape) => {
    // The picture, the gradient with its twelve stops, and ten shapes: each itself and 0.6.
    expect(paints(`${ramp(12)}${shape.repeat(10)}`)).toBeCloseTo(1 + 13 + 10 * 1.6)
  })

  it('weigh on every shape under a group, and under a rule of a style sheet, that names the gradient for them', () => {
    // The group weighs itself and its ten shapes, and all of that 0.6 times more.
    expect(paints(`${ramp(12)}<g fill="url(#g)">${'<rect/>'.repeat(10)}</g>`)).toBeCloseTo(1 + 13 + 11 * 1.6)
    expect(paints(`<style>rect{fill:url(#g)}</style>${ramp(12)}${'<rect/>'.repeat(10)}`)).toBeCloseTo(1 + 1 + 13 + 10 * 1.6)
  })

  it('weigh on what names a gradient that takes them from another by its href, with the step between the two', () => {
    // The gradient that names the other carries its hundred stops, 5; the shape carries them and a hundredth for the step.
    expect(paints(`${ramp(100, 'g0')}<radialGradient id="g" href="#g0"/><rect fill="url(#g)"/>`)).toBeCloseTo(1 + 101 + 6 + 6.01)
  })

  it.each([
    ['fills', `${ramp(9_000)}${'<rect fill="url(#g)"/>'.repeat(810)}`],
    ['draws the outlines of', `${ramp(9_000)}${'<rect stroke="url(#g)"/>'.repeat(810)}`],
    ['fills by its href to another gradient that holds the stops', `${ramp(9_000, 'g0')}<linearGradient id="g" href="#g0"/>${'<rect fill="url(#g)"/>'.repeat(810)}`],
    ['fills by the group around them', `${ramp(9_000)}<g fill="url(#g)">${'<rect/>'.repeat(810)}</g>`],
    ['fills by a rule of a style sheet', `<style>rect{fill:url(#g)}</style>${ramp(9_000)}${'<rect/>'.repeat(810)}`],
  ])('refuses a gradient of 9,000 stops that %s 810 shapes', (_, inside) => {
    expect(paints(inside)).toBe('paints-too-much')
  })

  it('takes a slide of a thousand shapes that one gradient of twelve stops fills, and 90 shapes on a gradient of 9,000 stops', () => {
    expect(paints(`${ramp(12)}${'<rect fill="url(#g)"/>'.repeat(1_000)}`)).toBeCloseTo(1 + 13 + 1_000 * 1.6)
    expect(paints(`${ramp(9_000)}${'<rect fill="url(#g)"/>'.repeat(90)}`)).toBeCloseTo(1 + 9_001 + 90 * 451)
  })
})

describe('an effect that a style writes by itself', () => {
  it.each([
    ['a blur in a style', '<rect style="filter:blur(1px)"/>', 27],
    ['a blur in an attribute', '<rect filter="blur(1px)"/>', 27],
    ['a shadow by a filter', '<rect style="fill:red;FILTER:Drop-Shadow(1px 1px 1px #000)"/>', 27],
    ['two functions of one filter', '<rect style="filter:blur(1px) brightness(0.9)"/>', 54],
    ['a function behind an escape', '<rect style="filter:bl\\75r(1px)"/>', 27],
    ['a blend', '<rect style="mix-blend-mode:multiply"/>', 4],
    ['a shadow of a box', '<div style="box-shadow:1px 1px 2px #000"/>', 2],
    ['three shadows of a box', '<div style="box-shadow:1px 1px #000,2px 2px #000,3px 3px #000"/>', 6],
    ['a mask of a gradient', '<rect style="mask-image:linear-gradient(black,transparent)"/>', 15],
    ['a mask of a gradient by its older name', '<rect style="-webkit-mask:radial-gradient(black,transparent)"/>', 15],
    ['a mask of a picture that is no part of the text', '<rect style="mask-image:url(data:image/png;base64,AAAA)"/>', 15],
  ])('weighs on the shape that wears it: %s', (_, inside, weight) => {
    expect(paints(inside)).toBe(1 + 1 + weight)
  })

  it('takes a drawing of 300 shapes with a shadow, 500 layers that blend and 500 labels with a shadow', () => {
    const drawing = `${'<rect style="filter:drop-shadow(0 1px 2px #0003)"/>'.repeat(300)}${'<g style="mix-blend-mode:multiply"/>'.repeat(500)}${'<text style="text-shadow:0 1px 1px #fff"/>'.repeat(500)}`
    expect(paints(drawing)).toBe(1 + 300 * (1 + 27) + 500 * (1 + 4) + 500 * (1 + 2))
  })

  it('weighs nothing for a clip path that is a shape, an opacity and an isolation', () => {
    expect(paints('<g style="clip-path:circle(40%);opacity:0.5;isolation:isolate"><rect/></g>')).toBe(3)
  })

  it.each([
    ['the shadow of a text, which every text in a group takes from it', '<g style="text-shadow:1px 1px #000"><text/><text/></g>', 1 + 3 * (1 + 2)],
    ['a blur that the shapes of a group take from it by "inherit"', '<g style="filter:blur(1px)"><rect style="filter:inherit"/><rect style="filter:inherit"/></g>', 1 + 3 * (1 + 27)],
    ['a blur that an animation writes into the shape around it', '<rect><set attributeName="filter" to="blur(1px)"/></rect>', 1 + 2 * (1 + 27)],
    ['a mask of a gradient that an animation writes into the shape around it', '<rect><set attributeName="mask" to="linear-gradient(black,transparent)"/></rect>', 1 + 2 * (1 + 15)],
  ])('weighs on all that stands in a part: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it('weighs on the elements that a rule of a style sheet names, and on every element where the walk cannot tell', () => {
    expect(paints('<style>.a{filter:blur(1px)}</style><rect class="a"/><rect/>')).toBe(1 + 1 + (1 + 27) + 1)
    expect(paints('<style>@media all{.a{mix-blend-mode:multiply}}</style><rect/>')).toBe(3 * (1 + 4))
    expect(paints('<style>.a{mix-blend-mode:m\\75ltiply}</style><rect/>')).toBe(3 * (1 + 2 * 4))
  })

  it.each([
    ['the shadows of a text', '<text style="text-shadow:var(--shadows)"/>'],
    ['a mask', '<rect style="mask-image:var(--mask)"/>'],
    ['the shadows of a text in a style sheet', '<style>text{text-shadow:1px 1px #000,var(--more)}</style>'],
    ['a function of a filter, which it is given', '<g style="--f:blur(1px)"><rect style="filter:var(--f)"/></g>'],
  ])('refuses a picture where a variable may write %s', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  const blurs = (count: number): string => `filter:${'blur(1px) '.repeat(count)}`
  const nested = (count: number, open: string): string => `${open.repeat(count)}<rect/>${'</g>'.repeat(count)}`

  it.each([
    ['in one value', (count: number) => `<rect style="${blurs(count)}"/>`, 1 + 1 + 16 * 27],
    ['on groups that stand one in the other', (count: number) => nested(count, '<g style="filter:blur(1px)">'), 1 + 16 * (1 + 27) + 1],
    ['on groups that a rule of a style sheet names, one in the other', (count: number) => `<style>g{filter:blur(1px)}</style>${nested(count, '<g>')}`, 1 + 1 + 16 * (1 + 27) + 1],
    ['on a part and on the group that copies it', (count: number) => `<g id="a" style="${blurs(8)}"><rect/></g><g style="${blurs(count - 8)}"><use href="#a"/></g>`, 1 + (2 + 8 * 27) + (2 + (2 + 8 * 27) + 8 * 27)],
  ])('takes sixteen functions of a filter that are chained on one shape %s, and refuses seventeen', (_, chained, painted) => {
    expect(paints(chained(16))).toBe(painted)
    expect(paints(chained(17))).toBe('paints-too-much')
  })

  it('takes the longest list of functions for every part where a picture says "inherit": a part may take the filter of the part around it', () => {
    expect(paints(`<g style="filter:blur(1px)">${nested(13, '<g>')}</g><text font-family="inherit"/>`)).toBeTypeOf('number')
    expect(paints(`<g style="filter:blur(1px)">${nested(14, '<g>')}</g><text font-family="inherit"/>`)).toBe('paints-too-much')
  })

  it.each([
    ['2,000 shapes that each wear a blur', BLUR_BY_STYLE],
    ['100 shapes that each wear a hundred blurs in one value', BLURS_IN_ONE_VALUE],
    ['one shape that wears a thousand blurs in one value', BLURS_ON_ONE_SHAPE],
    ['300 groups, one in the other, that each wear a blur', BLURS_ON_NESTED_GROUPS],
    ['12,500 shapes that each blend with what lies under them', BLEND_BY_STYLE],
    ['one text with 25,000 shadows', SHADOWS_BY_STYLE],
    ['4,000 shapes that each wear a mask of a gradient', MASK_BY_STYLE],
    ['9,000 shapes that each wear one mask of no shape', MASK_OF_NO_SHAPE],
  ])('refuses %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('paints-too-much')
  })
})

describe('an effect whose value comes from elsewhere', () => {
  const seventeen = (one: string): string => `${one} `.repeat(17)
  /** A rule that registers a property whose first value is one blur. */
  const REGISTERED = '@property --f{syntax:"*";inherits:false;initial-value:blur(1px)}'

  it('refuses seventeen blurs that one shape writes out: each picture below hands it as many, or more', () => {
    expect(paints(`<rect style="filter:${seventeen('blur(1px)')}"/>`)).toBe('paints-too-much')
  })

  it.each([
    ['a property that a style sheet registers with a first value', BLURS_BY_A_PROPERTY],
    ['another attribute of the shape', BLURS_BY_AN_ATTRIBUTE],
    ['a function that a style sheet defines', BLURS_BY_A_FUNCTION],
  ])('refuses a picture whose filter reads %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('hidden')
  })

  it.each([
    ['a registered property, in the style of the shape', `<style>${REGISTERED}</style><rect style="filter:${seventeen('var(--f)')}"/>`],
    ['999 blurs through three variables that each read the next three times', `<style>${REGISTERED}rect{--b:var(--f) var(--f) var(--f);--a:var(--b) var(--b) var(--b);filter:${'var(--a) '.repeat(111)}}</style><rect/>`],
    ['a variable that the group around it sets to another variable', `<style>${REGISTERED}</style><g style="--b:var(--f)"><rect style="filter:${seventeen('var(--b)')}"/></g>`],
    ['a variable with a fallback that writes the functions out', `<rect style="filter:${'var(--f, blur(1px)) '.repeat(16)}"/>`],
    ['a variable in a rule inside @media', `<style>${REGISTERED}@media all{rect{filter:${seventeen('var(--f)')}}}</style><rect/>`],
    ['a variable in a rule inside @keyframes', `<style>${REGISTERED}@keyframes k{to{filter:${seventeen('var(--f)')}}}rect{animation:k 1s}</style><rect/>`],
    ['a variable in the values of an animation', `<style>${REGISTERED}</style><rect><animate attributeName="filter" values="none;${seventeen('var(--f)')}"/></rect>`],
    ['a variable that an animation sets', `<rect style="filter:${seventeen('var(--f)')}"><set attributeName="--f" to="blur(1px)"/></rect>`],
    ['a variable in the attribute of the shape', `<style>${REGISTERED}</style><rect filter="${seventeen('var(--f)')}"/>`],
    ['a variable behind an escape', `<style>${REGISTERED}</style><rect style="filter:${seventeen('v\\61r(--f)')}"/>`],
    ['another attribute, with a fallback', `<rect a="${seventeen('blur(1px)')}" style="filter:attr(a type(*), none)"/>`],
    ['another attribute, in the values of an animation', `<rect a="${seventeen('blur(1px)')}"><animate attributeName="filter" values="none;attr(a type(*))"/></rect>`],
    ['a function of a style sheet, behind an escape', `<style>@function --b(){result:blur(1px)}rect{filter:${seventeen('-\\2d b()')}}</style><rect/>`],
    ['the filter of the group around it, by "inherit", where that one reads a variable', `<style>${REGISTERED}</style><g style="filter:${seventeen('var(--f)')}"><rect style="filter:inherit"/></g>`],
    ['a filter by its address, which a variable holds for forty wearings', `<filter id="b"><feGaussianBlur stdDeviation="1"/></filter><g style="--f:url(#b)"><rect style="filter:${'var(--f) '.repeat(40)}"/></g>`],
  ])('refuses a picture whose filter reads %s', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it('refuses forty wearings of one filter by its address where the shape writes them out', () => {
    expect(paints(`<filter id="b"><feGaussianBlur stdDeviation="1"/></filter><rect style="filter:${'url(#b) '.repeat(40)}"/>`)).toBe('paints-too-much')
  })

  it.each([
    ['30,000 shadows of a text that stand in another attribute', `<text s="${'1px 1px #000,'.repeat(29_999)}1px 1px #000" style="text-shadow:attr(s type(*))">a</text>`],
    ['the shadows of a box that a function of a style sheet makes', '<div style="box-shadow:--shadows()"/>'],
    ['a mask that stands in another attribute', '<rect m="linear-gradient(black,transparent)" style="mask:attr(m type(*))"/>'],
    ['a mask that a variable holds', '<rect style="mask-image:var(--m)"/>'],
    ['a blend that a variable names', '<rect style="mix-blend-mode:var(--blend)"/>'],
    ['a backdrop filter that a variable holds', '<div style="backdrop-filter:var(--glass)"/>'],
    ['a filter that takes, seventeen times, a variable of the group around it', `<g style="--f:blur(1px)"><rect style="filter:${seventeen('inherit(--f)')}"/></g>`],
    ['a filter that takes a value which the surroundings of the page name', '<rect style="filter:env(--f)"/>'],
  ])('refuses a picture that reads from elsewhere %s', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it.each([
    ['registers a property', '@property --size{syntax:"<length>";inherits:false;initial-value:0px}'],
    ['registers a property in capitals', '@PROPERTY --size{syntax:"<length>";inherits:false;initial-value:0px}'],
    ['registers a property with an escape in the name of the rule', '@\\70roperty --size{syntax:"<length>";inherits:false;initial-value:0px}'],
    ['defines a function', '@function --half(--x){result:calc(var(--x) / 2)}'],
    ['defines a function in capitals, with an escape in the name of the rule', '@FUNC\\74ion --half(--x){result:calc(var(--x) / 2)}'],
    ['imports a data: address that says no type', '@import "data:;base64,AAAA";'],
    ["imports a data: address that says a picture's type", '@import url(data:image/png;base64,AAAA);'],
    ['imports a data: address in capitals and behind an escape', '@IMPORT "d\\61ta:,x";'],
  ])('refuses a picture whose style sheet %s', (_, sheet) => {
    expect(paints(`<style>${sheet.replaceAll('<', '&lt;')}</style><rect/>`)).toBe('hidden')
  })

  it('refuses a picture where an animation writes a variable', () => {
    expect(paints('<rect><set attributeName="--f" to="blur(1px)"/></rect>')).toBe('hidden')
  })

  it.each([
    ['a colour from a variable', '<rect style="fill:var(--accent, #1c7ed6);stroke:var(--line)"/>', 2],
    ['a label that a style sheet reads from an attribute', '<style>text::after{content:attr(data-unit)}</style><text data-unit="ms">12</text>', 3],
    ['a variable in one rule and an effect in another', '<style>.a{fill:var(--c)}.b{filter:blur(1px)}</style><rect class="a"/><rect class="b"/>', 1 + 1 + 1 + (1 + 27)],
    ['a style sheet that imports a font from the web', '<style>@import url("https://fonts.example.com/css?family=Inter");</style><text>a</text>', 3],
    ['a rule of a style sheet that is named like a rule which registers', '<style>@media (min-width:1px){.property{fill:red}}</style><rect class="property"/>', 3],
  ])('takes %s: no effect is named with it', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })
})

describe('an element inside a style element', () => {
  it.each([
    ['two children that say the two ends of a comment around a rule', '<style><g>/*</g>svg{--f:invert(1)}.r{filter:var(--f)}<g>*/</g></style><rect class="r"/>'],
    ['two children that each say a quotation mark', '<style>svg{--f:<g>"</g>invert(1)<g>"</g>}.r{--x:<g>"</g>;filter:var(--f);--y:<g>"</g>}</style><rect class="r"/>'],
    ['a child whose text splits the name of a filter function', '<style>.r{filter:inv<g>zz</g>ert(1)}</style><rect class="r"/>'],
    ['a child whose text splits the word "filter" before a variable', '<style>.r{fil<g>zz</g>ter:var(--f)}</style><rect class="r"/>'],
    ['a child whose text splits the word "mask"', '<style>.r{ma<g>z</g>sk-image:linear-gradient(transparent,transparent)}</style><rect class="r"/>'],
    ['a style element as the child', '<style>.r{filter:inv<style>zz</style>ert(1)}</style><rect class="r"/>'],
    ['a title as the child', '<style>.r{filter:inv<title>zz</title>ert(1)}</style><rect class="r"/>'],
    ['a thousand blurs on one shape, the name of each split by a child', `<style>.r{filter:${'bl<g>z</g>ur(9px) '.repeat(1_000)}}</style><rect class="r"/>`],
  ])('hides the picture, since a browser reads the text of the style element alone: %s', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it.each([
    ['in a CDATA section', '<style><![CDATA[.a{fill:red}.b{filter:blur(1px)}]]></style><rect class="b"/>'],
    ['with a comment of XML inside the style element', '<style><!-- the colours -->.a{fill:red}.b{filter:blur(1px)}</style><rect class="b"/>'],
  ])('takes a style sheet %s as it takes the same written plainly: neither is an element', (_, inside) => {
    expect(paints(inside)).toBe(paints('<style>.a{fill:red}.b{filter:blur(1px)}</style><rect class="b"/>'))
    expect(paints(inside)).toBeTypeOf('number')
  })

  it.each([
    ['where the attribute says the word "inherit"', ' data-k="inherit"'],
    ['whatever the attribute says', ''],
  ])('hides 486 groups under one blur that each take every property from an attribute read as any value, %s', (_, label) => {
    const groups = 486
    expect(paints(`<g style="filter:blur(1px)">${`<g style="all:attr(data-k type(*))"${label}>`.repeat(groups)}<rect/>${'</g>'.repeat(groups + 1)}`)).toBe('hidden')
  })
})

describe('a style that is read by its declarations', () => {
  const seventeen = (one: string): string => `${one} `.repeat(17)
  const SHADOW = '<filter id="shadow"><feDropShadow dx="0" dy="1" stdDeviation="1"/></filter>'
  /** A shape with a style, written between apostrophes so that the style may hold a quotation mark. */
  const styled = (style: string): string => `<rect style='${style}'/>`

  it.each([
    ['a tooltip whose fill reads a variable and whose filter writes a shadow out', styled('fill:var(--background, #fff);filter:drop-shadow(0 4px 6px rgb(0 0 0 / 0.1))'), styled('fill:#fff;filter:drop-shadow(0 4px 6px rgb(0 0 0 / 0.1))')],
    ['an icon that sets variables beside a shadow, as an extension for dark pages copies it', styled('filter: drop-shadow(rgba(0, 0, 0, 0.3) 0px 1px 1px); --icon-fill: #e8e6e3;'), styled('filter: drop-shadow(rgba(0, 0, 0, 0.3) 0px 1px 1px);')],
    ['an icon of a sheet that sets its colour beside a shadow', styled('--icon-primary:#fff;filter:drop-shadow(0 1px 1px rgba(0,0,0,.5))'), styled('filter:drop-shadow(0 1px 1px rgba(0,0,0,.5))')],
    ['a chart whose rule reads two colours of a theme beside a shadow', '<style>.plot{fill:var(--bg);stroke:var(--grid);filter:drop-shadow(0 2px 4px rgba(0,0,0,.2))}</style><rect class="plot"/>', '<style>.plot{fill:#fff;stroke:#ddd;filter:drop-shadow(0 2px 4px rgba(0,0,0,.2))}</style><rect class="plot"/>'],
    ['a diagram with a dark theme whose rule names a filter by its address', `${SHADOW}<style>.node{fill:var(--node);stroke:var(--line);filter:url(#shadow)}</style><rect class="node"/>`, `${SHADOW}<style>.node{fill:#222;stroke:#999;filter:url(#shadow)}</style><rect class="node"/>`],
    ['a style as a browser computes it, with an address in quotation marks and a variable that is set', styled('fill: rgb(255, 255, 255); filter: drop-shadow(rgba(0, 0, 0, 0.3) 0px 1px 2px) url("#none"); --card: #fff;'), styled('fill: rgb(255, 255, 255); filter: drop-shadow(rgba(0, 0, 0, 0.3) 0px 1px 2px) url("#none");')],
    ['a card that names a filter by its address', `${SHADOW}${styled('fill:var(--card);filter:url(#shadow)')}`, `${SHADOW}${styled('fill:#fff;filter:url(#shadow)')}`],
    ['a layer that blends, with a stroke from a variable', '<g style="mix-blend-mode:multiply;stroke:var(--line)"><path d="M0 0h9"/></g>', '<g style="mix-blend-mode:multiply;stroke:#000"><path d="M0 0h9"/></g>'],
    ['a text whose colour reads a variable beside its shadow', '<text style="fill:var(--ink);text-shadow:0 1px 0 #fff">a</text>', '<text style="fill:#000;text-shadow:0 1px 0 #fff">a</text>'],
    ['a label that a rule reads from an attribute beside a shadow', '<style>text::after{content:attr(data-unit);text-shadow:0 1px #fff}</style><text data-unit="ms">12</text>', '<style>text::after{content:none;text-shadow:0 1px #fff}</style><text data-unit="ms">12</text>'],
    ['a mask by its address beside a variable', `<mask id="m"><rect fill="#fff"/></mask>${styled('mask:url(#m);fill:var(--c)')}`, `<mask id="m"><rect fill="#fff"/></mask>${styled('mask:url(#m);fill:red')}`],
    ['a variable that is named for a shadow and reads another variable', styled('--card-shadow:0 1px var(--blur) #0003'), styled('--card-shadow:0 1px 2px #0003')],
    ['a transition of the filter beside a variable', styled('transition:filter .2s;fill:var(--c)'), styled('transition:filter .2s;fill:red')],
    ['a label on a white background whose colour reads a variable', '<div style="background-color:#fff;color:var(--ink)"/>', '<div style="background-color:#fff;color:#000"/>'],
    ['a label with a gradient behind it whose colour reads a variable', '<div style="color:var(--ink);background:linear-gradient(#fff,#eee)"/>', '<div style="color:#000;background:linear-gradient(#fff,#eee)"/>'],
    ['two declarations that a line break parts and no semicolon: a browser reads one there, of the first property', styled('fill:red&#10;filter:var(--f)'), styled('fill:red')],
  ])('takes %s, as it takes the same without the variable', (_, withVariable, without) => {
    expect(paints(withVariable)).toBeTypeOf('number')
    expect(paints(withVariable)).toBe(paints(without))
  })

  it.each([
    ['a shadow whose colour is a variable', styled('fill:red;filter:drop-shadow(0 1px 2px var(--shade))')],
    ['a filter that reads a variable, with capitals and blanks around its name', styled(`fill:red; FILTER : ${seventeen('VAR(--f)')}`)],
    ['a filter that reads a variable, after a declaration that names no property', styled(`fill;filter:${seventeen('var(--f)')}`)],
    ['a filter that reads a variable, after a declaration that says "!important"', styled(`fill:red !important;filter:${seventeen('var(--f)')}`)],
    ['a filter that reads a variable, after a return', styled(`fill:red;&#13;filter:${seventeen('var(--f)')}`)],
    ['a filter that reads a variable, in a rule inside a rule', `<style>.r{fill:red;&amp;{filter:${seventeen('var(--f)')}}}</style><rect class="r"/>`],
    ['a filter that reads a variable, in a rule of a layer', `<style>@layer base{.r{filter:${seventeen('var(--f)')}}}</style><rect class="r"/>`],
  ])('refuses %s: the declaration of the effect reads it', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it.each([
    ['a quoted text that a line break ends', '--x:"a&#10;', ''],
    ['a quoted text that holds the other quotation mark', '--x:"&apos;"', ''],
    ['a quoted text that holds the marks of a comment', '--x:"/*"', ';--y:"*/"'],
    ['a comment that holds a quotation mark', '--x:1/*"*/', ''],
    ['a comment that holds a semicolon', '--x:1/*;*/', ''],
    ['brackets that close nothing', '--x:)]}', ''],
    ['brackets of the three kinds that each hold a semicolon', '--x:(;)[;]{;}', ''],
    ['an address without quotation marks that holds a bracket', '--x:url(a(b)', ''],
    ['an address in capitals without quotation marks that holds a quotation mark', '--x:URL(a"b)', ';--y:"'],
    ['an address without quotation marks that holds the marks of a comment', '--x:url(/*)', ';--y:*/'],
    ['an address in quotation marks that holds a bracket and a semicolon', '--x:url("a);b")', ''],
    ['an escape in the name of an address and before a brace', '--x:u\\72l(a(b)\\{', ''],
    ['a semicolon behind an escape', '--x:1\\;', ''],
  ])('reads the filter that follows %s, where a browser reads it: it reads a variable', (_, before, after) => {
    expect(paints(styled(`${before};filter:${seventeen('var(--f)')}${after}`))).toBe('hidden')
  })

  it.each([
    ['in a quoted text', '--x:";filter:var(--f)"'],
    ['in a comment', 'fill:red/*;filter:var(--f)*/'],
  ])('reads no filter after a semicolon that stands %s: a browser reads none', (_, style) => {
    expect(paints(styled(style))).toBe(2)
  })

  it.each([
    ['in a quoted text that never closes', '--x:";filter:var(--f)'],
    ['in brackets', '--x:(;filter:var(--f))'],
    ['in an address without quotation marks', '--x:url(;filter:var(--f))'],
  ])('hides a style whose semicolon stands %s, though a browser reads no filter after it: such a style is judged whole', (_, style) => {
    expect(paints(styled(style))).toBe('hidden')
  })

  it('weighs the pictures of a box where the declaration of the box writes them: an address in another declaration is none of them', () => {
    expect(paints('<div style="fill:url(#a);background-color:#fff"/>')).toBe(2)
    expect(paints('<div style="fill:url(#a);background:url(#b)"/>')).toBe(1 + 1 + 15)
  })
})

describe('a style that holds more than plain declarations', () => {
  /** A picture whose first element sets a variable to one function of a filter, as a theme does: the function is written out and counted. */
  const themed = (inside: string, theme = '--f:invert(1)') => paintOf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" style="${theme}">${inside}</svg>`, () => 0)
  const styled = (style: string): string => `<rect style='${style}'/>`
  const ruled = (sheet: string): string => `<style>${sheet}</style><rect class="r"/>`
  /** A colour from a variable beside a blur that is written out: taken by its declarations, hidden where it is judged whole. */
  const CARD = 'fill:var(--c);filter:blur(1px)'

  it.each([
    ['after a function whose name ends in "url" and holds a quoted bracket', styled('--x:aurl(a")");filter:var(--f);--y:"z"')],
    ['after such a function whose name begins with a digit', styled('--x:1url(a")");filter:var(--f);--y:"z"')],
    ['after such a function behind a hash', styled('--x:#url(a")");filter:var(--f);--y:"z"')],
    ['after a rule that a style opens with "@" and a block', styled('@x{a:b} filter:var(--f)')],
    ['after a rule for a kind of screen, in a style', styled('--x:1;@media (min-width:1px){} filter:var(--f)')],
    ['after a function that holds addresses in quotation marks and a semicolon', styled('filter:blur(env(safe-area-inset-top,(url("a") url("b") url("c");))) var(--f)')],
    ['after a function that holds brackets in functions named like an address, and a semicolon', styled('filter:blur(env(safe-area-inset-top,(aurl(()) aurl(()) aurl(());))) var(--f)')],
    ['after a function that holds addresses, a semicolon and a colon', styled('filter:blur(env(safe-area-inset-top,(url("a") url("b") url("c");x:y))) var(--f)')],
    ['in the last part of a function that chooses', styled('filter:if(style(--on:1):url("#a");else:var(--f))')],
    ['in a rule, after a function whose name ends in "url"', ruled('.r{--x:aurl(a")");filter:var(--f);--y:"z"}')],
    ['in a rule, after a function that holds addresses and a semicolon', ruled('.r{filter:blur(env(safe-area-inset-top,(url("a") url("b") url("c");))) var(--f)}')],
    ['in a rule, in the last part of a function that chooses', ruled('.r{filter:if(style(--on:1):url("#a");else:var(--f))}')],
  ])('hides a picture whose filter reads a variable %s', (_, inside) => {
    expect(themed(inside)).toBe('hidden')
  })

  it('counts a filter function that is written out in a function that chooses, where nothing is read from elsewhere', () => {
    expect(themed(styled('filter:if(style(--on:1):url("#a");else:invert(1))'))).toBe(1 + 1 + 27 + 27)
  })

  it.each([
    ['after a function whose name ends in "url"', styled('--x:aurl(a")");filter:var(--c);--y:"z"')],
    ['after a rule that a style opens with "@" and a block', styled('@x{a:b} filter:var(--c)')],
    ['after a function that holds addresses and a semicolon', styled('filter:blur(env(safe-area-inset-top,(url("a") url("b") url("c");))) var(--c)')],
    ['in the last part of a function that chooses', styled('filter:if(style(--on:1):url("#a");else:var(--c))')],
    ['in a rule, after a function that holds addresses and a brace', ruled('.r{filter:blur(env(safe-area-inset-top,(url("a") url("b") url("c")}))) var(--c)}')],
    ['in a rule, after a function whose name ends in "url"', ruled('.r{--x:aurl(a")");filter:var(--c);--y:"z"}')],
    ['after a declaration that holds a block', styled('x:{a:b} filter:var(--c)')],
    ['after a rule with a block, in a style', styled('a{b:c} filter:var(--c)')],
  ])('refuses 486 blurs that three variables multiply, where a filter reads the last of them %s', (_, inside) => {
    const nine = (name: string): string => `var(--${name}) `.repeat(9)
    expect(themed(inside, `--a:${'blur(1px) '.repeat(6)};--b:${nine('a')};--c:${nine('b')}`)).toBe('hidden')
  })

  it('takes a colour from a variable beside a blur that is written out, in a style of plain declarations', () => {
    expect(paints(styled(CARD))).toBe(paints(styled('fill:red;filter:blur(1px)')))
  })

  it.each([
    ['a quoted text with a semicolon, a colon, an "@" and braces in it', 'font-family:";:@{}"'],
    ['a comment with a semicolon, a colon, an "@", a brace and a quotation mark in it', '/*;:@{"*/'],
    ['an address in quotation marks', 'stroke:url("#g")'],
    ['an address without quotation marks that names a part', 'stroke:url(#g)'],
    ['a function inside a function, and square brackets', 'stroke:rgb(calc(1 + 2) 0 0);grid-area:[a]'],
  ])('parts a style that holds %s: the colour from a variable hides nothing', (_, more) => {
    expect(paints(styled(`${CARD};${more}`))).toBe(paints(styled(CARD)))
  })

  it.each([
    ['the "@" of a rule', '@x'],
    ['an opening brace', '--x:{'],
    ['a closing brace', '--x:}'],
    ['a bracket that does not close', '--x:('],
    ['a closer that closes no bracket', '--x:)'],
    ['a closer of another kind than its bracket', '--x:(])'],
    ['a quoted text that its line ends', '--x:"a&#10;'],
    ['a quoted text that the end of the style ends', '--x:"a'],
    ['the stroke of an escape', '--x:\\61'],
    ['a comment that does not close', '--x:1/*'],
    ['a semicolon inside brackets', '--x:(;)'],
    ['a colon inside brackets', '--x:(a:b)'],
    ['a comment inside brackets', '--x:(/**/)'],
    ['a quoted text inside brackets that holds a closing bracket', '--x:(")")'],
    ['an address without quotation marks that holds a colon', 'stroke:url(https://example.com/a.svg#g)'],
    ['an address without quotation marks that holds a semicolon', 'stroke:url(data:image/png;base64,AAAA)'],
    ['a rule inside the rule, whose selector holds a colon in brackets', '&amp;:not(:hover)'],
    ['a background by an address without quotation marks that holds a colon', 'background:url(data:image/png;base64,AAAA)'],
  ])('judges whole a style that holds %s: the colour from a variable beside the blur hides the picture', (_, more) => {
    expect(paints(styled(`${CARD};${more}`))).toBe('hidden')
  })

  it.each([
    ['two addresses in quotation marks', '(url("a") url("b") {})'],
    ['a function whose name ends in "url"', 'aurl((a)) {}'],
    ['a bracket behind a hash and the letters "url"', '#url(() ) {}'],
  ])('hides a picture whose rule reads a variable into a filter after %s and a block, inside a function that chooses', (_, unchosen) => {
    expect(themed(ruled(`.r{filter:if(style(--f):blur(0px);else:${unchosen}) var(--f)}`))).toBe('hidden')
  })

  it.each([
    ['a custom property whose value is a block, before the filter', styled('--x:{a:b};filter:var(--f)')],
    ['a semicolon in what a variable falls back to, before the filter', styled('fill:var(--a, ;);filter:var(--f)')],
    ['a return in a quoted text, before the filter', styled('--x:"a&#13;;filter:var(--f)')],
    ['a statement that names layers, before the rule of the filter', ruled('@layer a, b;.r{filter:var(--f)}')],
  ])('hides a picture whose filter reads a variable, with %s', (_, inside) => {
    expect(themed(inside)).toBe('hidden')
  })
})

describe('the word "inherit" where a browser reads a word of a style', () => {
  const nested = (count: number): string => `${'<g>'.repeat(count)}<rect/>${'</g>'.repeat(count)}`
  /** A blur on fifteen groups, one in the other: within the chain alone, and beyond it where every part may take the filter of the part around it. */
  const chain = `<g style="filter:blur(1px)">${nested(14)}</g>`

  it.each([
    ['a layer that is named "Inheritance"', '<g inkscape:label="Inheritance"/>'],
    ['an id that holds the letters', '<g id="inheritance"/>'],
    ['an id that is the word', '<g id="inherit"/>'],
    ['a class that is the word', '<g class="inherit"/>'],
    ['a label for a reader of the screen that says the word', '<text aria-label="Classes that inherit from Shape"/>'],
    ['an attribute that an author names "data-"', '<g data-note="inherit"/>'],
    ['a font whose name holds the letters', '<text font-family="Inheritance Sans"/>'],
    ['a class of a style sheet whose name holds the letters', '<style>.inheritance{fill:red}</style>'],
    ['a variable whose name holds the letters', '<g style="--inherited:1"/>'],
    ['a word that an escape lengthens', '<g style="font-family:inherit\\65 d"/>'],
  ])('is not read out of %s', (_, beside) => {
    expect(paints(`${chain}${beside}`)).toBeTypeOf('number')
  })

  it.each([
    ['an attribute that is a property', '<rect clip-path="inherit"/>'],
    ['the value of an animation', '<rect><set attributeName="clip-path" to="inherit"/></rect>'],
    ['a style, in capitals after a line break, with "!important"', '<rect style="filter:&#10;INHERIT !important"/>'],
    ['a style, with an escape inside the word', '<rect style="filter:inher\\69t"/>'],
    ['a style, at its end with a semicolon', '<rect style="filter:inherit;"/>'],
    ['a rule of a style sheet', '<style>g{all:inherit}</style>'],
  ])('is read in %s', (_, beside) => {
    expect(paints(`${chain}${beside}`)).toBe('paints-too-much')
  })

  it('weighs a layer that blends over 300 blurred shapes as under any other name where the layer is named "Inheritance"', () => {
    const layer = (name: string): string => `<filter id="b"><feGaussianBlur stdDeviation="2"/></filter><g inkscape:label="${name}" style="mix-blend-mode:multiply">${'<rect filter="url(#b)"/>'.repeat(300)}</g>`
    expect(paints(layer('Inheritance'))).toBeTypeOf('number')
    expect(paints(layer('Inheritance'))).toBe(paints(layer('Layer 1')))
  })
})

describe('a picture that a style lays on a box', () => {
  const GRADIENT = 'linear-gradient(#1c7ed603,#ff000003)'
  const SMALL = 'url(data:image/png;base64,AAAA)'
  /** A picture whose own box wears a style. */
  const rooted = (style: string, inside = ''): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" style="${style}">${inside}</svg>`
  /** A box of HTML inside the picture. */
  const box = (attributes: string): string => `<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml" ${attributes}/></foreignObject>`

  it.each([
    ['one gradient as a background', 'background:linear-gradient(#fff,#eee)', 15],
    ['one gradient as a background image', 'background-image:radial-gradient(#fff,#eee)', 15],
    ['three layers of a background', `background:${layersOf(3, GRADIENT)}`, 45],
    ['a picture of another type as a background', `background:${SMALL} no-repeat`, 15],
    ['a background that names a part of the text by its address', 'background:url(#a)', 15],
    ['the picture of a border', 'border-image:linear-gradient(#fff,#eee) 1', 15],
    ['the picture of a border by its older name', `-webkit-border-image:${SMALL} 1`, 15],
    ['the bullet of a list', `list-style-image:${SMALL}`, 15],
    ['the bullet of a list in its short form', `list-style:${SMALL} inside`, 15],
    ['a picture in place of what a box holds', `content:${SMALL}`, 15],
    ['a background in capitals, with a blank and a comment before its colon', 'BACKGROUND /* one layer */ :Linear-Gradient(#fff,#eee)', 15],
    ['a background behind an escape', 'b\\61 ckground:linear-gradient(#fff,#eee)', 15],
  ])('weighs as a picture of a mask does, on the box that wears it: %s', (_, style, weight) => {
    expect(paints(`<div style="${style}"/>`)).toBe(1 + 1 + weight)
  })

  it.each([
    ['a group that says "enable-background", as a drawing tool writes it on every group', '<g style="enable-background:new;fill:url(#a)"/>'],
    ['a label that centres what it holds', '<div style="display:flex;justify-content:center;background-color:#fff"/>'],
    ['a box that is sized by what it holds', '<div style="box-sizing:content-box;width:fit-content;fill:url(#a)"/>'],
    ['a cursor: a browser draws none in an image', `<rect style="cursor:${SMALL},auto"/>`],
  ])('weighs nothing for %s', (_, inside) => {
    expect(paints(inside)).toBe(2)
  })

  it.each([
    ['5,000 gradients on the picture itself', BACKGROUND_LAYERS],
    ['5,000 gradients in a rule of a style sheet', svg(`<style>svg{background:${layersOf(5_000, GRADIENT)}}</style>`)],
    ['5,000 gradients on a box of HTML inside the picture', svg(box(`style="background:${layersOf(5_000, GRADIENT)}"`))],
    ['5,000 times the address of a part of the text', rooted(`background:${layersOf(5_000, 'url(#a)')}`)],
    ['5,000 small pictures of another type', rooted(`background:${layersOf(5_000, `url(${PNG_ADDRESS})`)}`)],
    ['5,000 gradients as a background image beside a background', rooted(`background:#fff;background-image:${layersOf(5_000, GRADIENT)}`)],
    ['5,000 gradients in capitals, a comment after each', rooted(`BACKGROUND:${layersOf(5_000, 'LINEAR-GRADIENT(#1C7ED603,#FF000003)/* a layer */')}`)],
    ['5,000 pictures in place of what a box holds', svg(`<style>div::before{content:${'url(data:image/png;base64,AAAA) '.repeat(5_000)}}</style>${box('')}`)],
    ['65,610 gradients on the picture itself', rooted(`background:${layersOf(65_610, GRADIENT)}`, '<rect width="10" height="10" fill="#1c7ed6"/>')],
    ['65,610 gradients on a box of HTML inside the picture', svg(box(`style="width:1024px;height:1024px;background:${layersOf(65_610, GRADIENT)}"`))],
    ['50,000 gradients on a box of HTML inside the picture', svg(box(`style="width:1024px;height:1024px;background:${layersOf(50_000, GRADIENT)}"`))],
  ])('refuses a list of pictures that no element stands for: %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('paints-too-much')
  })

  it('takes 3,333 layers of a background, and passes over the small pictures of a list without walking one: a step for every four units of the style, one for every eight more, and of the head of each address', () => {
    expect(paintOf(rooted(`background:${layersOf(3_333, GRADIENT)}`), () => 0)).toBe(1 + 3_333 * 15)
    const work = { steps: 0 }
    const style = `background:${layersOf(3_333, `url(${PNG_ADDRESS})`)}`
    expect(paintOf(rooted(style), () => 0, work)).toBe(1 + 3_333 * 15)
    expect(work.steps).toBe(Math.ceil(style.length / 4) + Math.ceil(style.length / 8) + 2 + 3_333 * Math.ceil((1 + PNG_ADDRESS.indexOf(',')) / 4))
  })

  it.each([
    ['a variable', 'background:var(--layers)'],
    ['a variable, where the same style writes 5,000 layers into it', `--layers:${layersOf(5_000, GRADIENT)};background:var(--layers)`],
    ['a function of a style sheet', 'background:--layers()'],
    ['a function of a style sheet that is named like a label', 'content:--attr(pictures)'],
    ['a variable of the element around it', 'background:inherit(--layers)'],
    ['what the surroundings of the page name', 'border-image:env(--layers) 1'],
    ['another attribute, read as any value', 'background-image:attr(layers type(*))'],
    ['another attribute, read as any value, for what a box holds', 'content:attr(pictures type(*))'],
    ['another attribute, read as an address', 'background-image:attr(layer url)'],
    ['another attribute, or a second value after a comma', `content:attr(pictures, ${SMALL})`],
    ['another attribute, with a bracket after its name', 'content:attr(pictures (*))'],
    ['an attribute that is named by no name', 'content:attr()'],
  ])('refuses a picture whose box takes its pictures from %s', (_, style) => {
    expect(paints(`<div style="${style}"/>`)).toBe('hidden')
  })

  it('refuses the made picture whose background reads a variable', () => {
    expect(paintOf(BACKGROUND_BY_A_VARIABLE, () => 0)).toBe('hidden')
  })

  it('takes a label that a box reads from an attribute by one name: a browser reads a text there, and the pictures beside it are weighed', () => {
    expect(paints('<div data-unit="ms" style="content:attr(data-unit)"/>')).toBe(2)
    // The style is the longest attribute of the box, and a label that it reads may be any attribute: one more.
    expect(paints(`<div data-unit="ms" style="content:attr( data-unit ) ${SMALL} ${SMALL}"/>`)).toBe(1 + 1 + 2 * 15 + 1)
    expect(paints(`<div data-unit="ms" style="content:attr(data-unit) ${`${SMALL} `.repeat(5_000)}"/>`)).toBe('paints-too-much')
  })

  it.each([
    ['a slide with one gradient as its background', rooted('background:linear-gradient(180deg,#1c7ed6,#0b3d91)', '<text x="1" y="5">Title</text>'), 1 + 15 + 1],
    ['a card with three layered gradients', svg(box('style="border-radius:8px;background:radial-gradient(circle at 0 0,#fff8,#fff0),radial-gradient(circle at 100% 100%,#0002,#0000),linear-gradient(#f8f9fa,#e9ecef)"')), 1 + 1 + (1 + 45)],
    ["a web page's sheet of 200 icons, a background picture a rule", svg(`<style>${many(200, (at) => `.icon-${at}{background:url(${PNG_ADDRESS}) no-repeat}`)}</style>${many(200, (at) => `<g class="icon-${at}"/>`)}`), 1 + 1 + 200 * (1 + 15)],
  ])('takes %s', (_, picture, painted) => {
    expect(paintOf(picture, () => 0)).toBe(painted)
  })
})

describe('the letters that a style writes', () => {
  const HTML = 'xmlns="http://www.w3.org/1999/xhtml"'
  /** `count` empty boxes of HTML inside the picture, each written as `one`. */
  const boxes = (count: number, one = `<p ${HTML}/>`): string => `<foreignObject width="10" height="10">${one.repeat(count)}</foreignObject>`
  const written = (letters: number): string => `content:"${'a'.repeat(letters)}"`

  it.each([
    ['before it', `p::before{${written(100)}}`, 3 + 10 * (1 + 10)],
    ['after it', `p::after{${written(100)}}`, 3 + 10 * (1 + 10)],
    ['before it and after it, by one rule of two selectors', `p::before,p::after{${written(100)}}`, 3 + 10 * (1 + 20)],
    ['as its bullet', `p::marker{${written(100)}}`, 3 + 10 * (1 + 10)],
    ['in two quoted texts of one value', `p::before{content:"${'a'.repeat(60)}" '${'b'.repeat(40)}'}`, 3 + 10 * (1 + 10)],
    ['by a rule that names no element, which each of the thirteen parts may wear', `::before{${written(100)}}`, 13 * (1 + 10)],
  ])('weigh a tenth each on every box that wears the rule which writes them %s', (_, rule, painted) => {
    // The picture, the style element and the box of HTML around ten boxes, three; and each of the ten with what is written on it.
    expect(paints(`<style>${rule}</style>${boxes(10)}`)).toBeCloseTo(painted)
  })

  it('weigh on the boxes of the class that a rule names, and on no other', () => {
    expect(paints(`<style>.note::after{${written(100)}}</style>${boxes(5, `<p ${HTML} class="note"/><p ${HTML}/>`)}`)).toBeCloseTo(1 + 1 + 1 + 5 * (1 + 10) + 5)
  })

  it('refuses 8,100 boxes on which one rule writes 3,000 letters each', () => {
    expect(paints(`<style>p::before{${written(3_000)}}</style>${boxes(8_100)}`)).toBe('paints-too-much')
  })

  it('takes the sign of an icon font on a few boxes, and 160 boxes on which one rule writes 3,000 letters each', () => {
    // A sheet with an escape is not followed rule by rule: each of the six parts weighs the sign as it is written, five units, and as a browser reads it, one.
    expect(paints(`<style>.fa-play:before{content:"\\f04b"}</style>${boxes(3, `<i ${HTML} class="fa-play"/>`)}`)).toBeCloseTo(6 * (1 + 0.6))
    expect(paints(`<style>p::before{${written(3_000)}}</style>${boxes(160)}`)).toBeCloseTo(1 + 1 + 1 + 160 * 301)
  })

  it.each([
    ['an attribute', 'content:attr(data-unit)'],
    ['a counter', 'content:counter(step)'],
    ['the counters around it, with a text between them', 'content:counters(step, ".")'],
    ['the quotation mark of a language', 'content:open-quote'],
  ])('refuses a picture that holds a box of HTML and a rule which writes the text of %s: it is not in the rule', (_, declaration) => {
    expect(paints(`<style>p::before{${declaration}}</style>${boxes(1)}`)).toBe('hidden')
    expect(paints(`${boxes(1, `<p ${HTML} style="${declaration}"/>`)}`)).toBe('hidden')
  })

  it.each([
    ['the quotation marks of a language', `<style>div{quotes:"${'a'.repeat(3_000)}" "b"}</style>`, `<div ${HTML}>${`<q ${HTML}/>`.repeat(100)}</div>`],
    ['the quotation marks of a language, in a style of the box', '', `<div ${HTML} style="quotes:'aaa' 'b'"><q ${HTML}/></div>`],
    ['what stands where a word is broken at the end of a line', `<style>p{hyphens:auto;hyphenate-character:"${'a'.repeat(3_000)}"}</style>`, `<p ${HTML}>extraordinarily</p>`],
    ['the bullet of a list as a quoted text', `<style>ul{list-style-type:"${'a'.repeat(3_000)}"}</style>`, `<ul ${HTML}>${`<li ${HTML}/>`.repeat(100)}</ul>`],
    ['such a bullet among the other words of a list', `<style>ul{list-style:inside "${'a'.repeat(3_000)}"}</style>`, `<ul ${HTML}>${`<li ${HTML}/>`.repeat(100)}</ul>`],
    ['bullets that a rule of the sheet makes of texts', `<style>@counter-style long{system:cyclic;symbols:"${'a'.repeat(3_000)}"}ul{list-style:long}</style>`, `<ul ${HTML}>${`<li ${HTML}/>`.repeat(100)}</ul>`],
  ])('refuses a picture that holds a box of HTML and a style which writes %s: the walk weighs no such text', (_, sheet, inside) => {
    expect(paints(`${sheet}${boxes(1, inside)}`)).toBe('hidden')
  })

  it.each([
    ['takes the quotation marks away, as a sheet that resets a page does', '<style>blockquote,q{quotes:none}</style>', `<q ${HTML}>a</q>`],
    ['leaves the quotation marks to the language, as a style that a browser reckoned says', '', `<q ${HTML} style="quotes:auto">a</q>`],
    ['leaves what stands where a word is broken to the language', '', `<q ${HTML} style="hyphens:auto;hyphenate-character:auto">a</q>`],
    ['says so under the older name of that property', '', `<q ${HTML} style="-webkit-hyphenate-character:auto">a</q>`],
  ])('takes a picture that holds a box of HTML and a style which %s: it names such a text and writes none', (_, sheet, inside) => {
    // The picture, the box of HTML and the box inside it, whose one letter weighs no whole one; and the style element where one stands.
    expect(paints(`${sheet}${boxes(1, inside)}`)).toBe(1 + 1 + 1 + (sheet ? 1 : 0))
  })

  it.each([
    ['quotation marks that a variable holds', `<div ${HTML} style="--q:'aaa' 'b'"><q ${HTML} style="quotes:var(--q)"/></div>`],
    ['what stands where a word is broken, under the older name of the property', `<p ${HTML} style="-webkit-hyphenate-character:'aaa'">extraordinarily</p>`],
    ['no quotation marks behind a comment, where the walk does not look', `<q ${HTML} style="quotes:/**/none"/>`],
    ['no quotation marks after a colon that stands behind a comment', `<q ${HTML} style="quotes/**/:none"/>`],
  ])('refuses a picture that holds a box of HTML and a style which says %s', (_, inside) => {
    expect(paints(boxes(1, inside))).toBe('hidden')
  })

  it('takes a list with a plain bullet, one with a picture for its bullet, a text that may be broken inside its words, and such texts where no box of HTML stands', () => {
    const list = `<ul ${HTML}><li ${HTML}>a</li><li ${HTML}>b</li></ul>`
    expect(paints(`<style>ul{list-style-type:disc}</style>${boxes(1, list)}`)).toBe(1 + 1 + 1 + 3)
    expect(paints(`<style>ul{list-style:url("data:image/png;base64,AAAA")}</style>${boxes(1, list)}`)).toBe(1 + 1 + 1 + (1 + 15) + 2)
    expect(paints(`<style>p{hyphens:auto}</style>${boxes(1, `<p ${HTML}>extraordinarily</p>`)}`)).toBe(1 + 1 + 1 + 1 + 1)
    expect(paints('<style>text{quotes:"a" "b"}</style><text>12</text>')).toBe(3)
  })

  it('takes such a rule where the picture holds no box of HTML', () => {
    expect(paints('<style>text::after{content:attr(data-unit)}</style><text data-unit="ms">12</text>')).toBe(3)
  })

  it.each([
    ['letters after a comment that holds a ";"', `p::before{content:/*;*/"${'a'.repeat(600)}";top:calc(0px/**/)}`],
    ['letters after a comment that holds a "}"', `p::before{content:/*}*/"${'a'.repeat(600)}";top:calc(0px/**/)}`],
    ['a bullet after a comment that holds a ";"', `p{display:list-item;list-style-type:/*;*/"${'a'.repeat(600)}";top:calc(0px/**/)}`],
  ])('refuses as hidden a picture that holds a box of HTML and a rule, no plain list of declarations, which writes %s: the walk reads a value to its first ";", and a browser reads on past a comment', (_, rule) => {
    expect(paints(`<style>${rule}</style>${boxes(10)}`)).toBe('hidden')
  })

  it('weighs the letters that a rule writes as before where the letters of a comment stand inside its quoted text', () => {
    // A sheet with an escape is not followed rule by rule: each of the thirteen parts weighs the hundred letters as they are written and as a browser reads them.
    expect(paints(`<style>p::before{content:"/* ${'a'.repeat(94)} */";colo\\72:red}</style>${boxes(10)}`)).toBeCloseTo(13 * (1 + 2 * 10))
  })

  it('reads a comment before the colon as a browser does where the style is plain declarations, and refuses the picture where it is not', () => {
    expect(paints(`<style>p::before{content/**/:"a"}</style>${boxes(1)}`)).toBeCloseTo(1 + 1 + 1 + 1.1)
    expect(paints(boxes(1, `<p ${HTML} style="content/**/:'a';colo\\72:red"/>`))).toBe('hidden')
  })
})

describe('the colour behind a box', () => {
  const labelled = (style: string): string => `<div style="${style}"/>`
  /** The colours of a diagram that is exported for light and for dark pages: the page chooses each. */
  const PAPER = 'light-dark(#ffffff, var(--ge-dark-color, #121212))'
  const SHAPE = `<rect width="8" height="4" style="fill: ${PAPER}; stroke: light-dark(rgb(0, 0, 0), rgb(255, 255, 255));"/>`
  /** Six blurs that three variables multiply to 486, as a theme sets them. */
  const nine = (name: string): string => `var(--${name}) `.repeat(9)
  const BLURS = `--a:${'blur(1px) '.repeat(6)};--b:${nine('a')};--c:${nine('b')}`

  it.each([
    ['a diagram for light and dark pages whose own box says its colour by a function and a variable', rooted(`background: transparent; background-color: ${PAPER}; color-scheme: light dark;`, SHAPE), rooted('background: transparent; background-color: #ffffff; color-scheme: light dark;', SHAPE), 1 + 1],
    ['a colour that reads a variable which the same style sets', rooted('--paper:#fffdf5;background-color:var(--paper)'), rooted('--paper:#fffdf5;background-color:#fffdf5'), 1],
    ['a colour that a function chooses from two that are written out', rooted('background-color: light-dark(#fff, #121212)'), rooted('background-color:#fff'), 1],
    ['a colour in capitals, with blanks around its name', svg(labelled(' Background-Color : var(--paper) ')), svg(labelled('background-color:#fff')), 1 + 1],
    ['a colour with a comment before its name and before its colon', svg(labelled('/* paper */background-color/* of the page */:var(--paper)')), svg(labelled('background-color:#fff')), 1 + 1],
    ['a colour by a function of a style sheet', svg(labelled('background-color:--paper()')), svg(labelled('background-color:#fff')), 1 + 1],
    ['a colour that a rule of a style sheet reads from a variable', svg('<style>svg{background-color:var(--paper)}</style>'), svg('<style>svg{background-color:#fff}</style>'), 1 + 1],
    ['a colour that a rule for a kind of screen reads from a variable', svg('<style>@media screen{svg{background-color:var(--paper)}}</style>'), svg('<style>@media screen{svg{background-color:#fff}}</style>'), 1 + 1],
    ['a colour that a rule reads from a variable before a rule inside it', svg('<style>svg{background-color:var(--paper);&amp;:hover{fill:red}}</style>'), svg('<style>svg{background-color:#fff;&amp;:hover{fill:red}}</style>'), 1 + 1],
  ])('takes %s, as it takes the same with a colour that is written out', (_, picture, written, painted) => {
    expect(paintOf(picture, () => 0)).toBe(painted)
    expect(paintOf(written, () => 0)).toBe(painted)
  })

  it('hides a colour that reads another attribute as any value', () => {
    expect(paintOf(svg(labelled('background-color:attr(data-paper type(*))')), () => 0)).toBe('hidden')
  })

  it.each([
    ['a gradient and an address that are written where a colour belongs', 'background-color:linear-gradient(#fff,#eee), url(#a)'],
    ['a name that a line break parts: a browser reads no declaration there', 'background&#10;-color:var(--paper)'],
    ['a background after a line break and no semicolon: a browser reads one declaration there, of the colour', 'background-color:var(--paper)&#10;background:var(--layers)'],
    ['the name of the colour with no colon after it: a browser reads no declaration there', 'background-color'],
  ])('asks the colour for no pictures, as a browser paints one colour there or nothing: %s', (_, style) => {
    expect(paints(labelled(style))).toBe(2)
  })

  it.each([
    ['the short form of a background', labelled('background:var(--paper)')],
    ['the picture of a background', labelled('background-image:var(--paper)')],
    ['a background after the colour', labelled('background-color:var(--paper);background:var(--layers)')],
    ['the colour by an older name', labelled('-webkit-background-color:var(--paper)')],
    ['a longer name that begins as the colour does', labelled('background-color-x:var(--paper)')],
    ['a variable that is named like the colour and is read by a background', labelled('--background-color:var(--paper);background:var(--background-color)')],
    ['a colour whose name holds an escape', labelled('background-\\63olor:var(--paper)')],
    ['a colour beside an escape', labelled('background-color:var(--paper);fill:\\72 ed')],
    ['a colour after a rule that a style opens with "@" and a block', labelled('@x{a:b} background-color:var(--paper)')],
    ['a colour after a rule with a block, in a style', labelled('a{b:c} background-color:var(--paper)')],
    ['a colour in a style sheet that holds an escape', '<style>svg{background-color:var(--paper)}.\\31 a{fill:red}</style>'],
  ])('refuses as before a picture that reads a variable in %s', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it('weighs what a variable writes out where the colour reads it, as where a fill reads it: six blurs of the 486, and the 11,969 units that the three places which read them write out', () => {
    expect(paints(labelled(`${BLURS};background-color:var(--c)`))).toBe(1 + 1 + 6 * 27 + 23)
    expect(paints(labelled(`${BLURS};fill:var(--c)`))).toBe(1 + 1 + 6 * 27 + 23)
  })

  it.each([
    ['a comment', 'background-/* */color:var(--paper)'],
    ['a blank', 'background -color:var(--paper)'],
  ])('weighs nothing as before where %s parts the name of the colour: a browser reads no declaration there', (_, style) => {
    expect(paints(labelled(style))).toBe(2)
  })

  it.each([
    ['in a shape of the picture', rooted(`${BLURS};--paper:#fff;background-color:var(--paper)`, "<rect style='filter:var(--c)'/>")],
    ['in the style that says the colour', rooted(`${BLURS};--paper:#fff;background-color:var(--paper);filter:var(--c)`, '<rect/>')],
  ])('refuses 486 blurs that three variables multiply beside a colour that reads a variable, where a filter reads the last of them %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('hidden')
  })
})

describe('a variable that a style reads', () => {
  /** A style that gives the variable `--long` a value of `units` letters. */
  const long = (units: number): string => `--long:${'a'.repeat(units)}`
  const shapes = (count: number, attributes: string): string => `<rect ${attributes}/>`.repeat(count)
  const READS = '<rect style="fill:var(--long)"/>'
  /** The forty colours that seven variables multiply by three: what `--v7` stands for. */
  const MULTIPLIED = multiplied(FORTY_COLOURS, 3, 7)
  /** The most units that a variable, or a declaration that reads one, may stand for. */
  const MOST = 2_097_152
  /** The same style with an escaped mark in every name of its multiplied variables: `--v\!7` is the name `--v!7` to a browser. */
  const marked = (style: string): string => style.replaceAll('--v', '--v\\!')
  /** A megabyte of what the parting takes out of a declaration. */
  const TAKEN_OUT = 1_048_576

  it.each([
    ['once in a style', rooted(long(5_000), READS), 1 + 1 + 10],
    ['in the style that gives it', svg(`<rect style="${long(5_000)};fill:var(--long)"/>`), 1 + 1 + 10],
    ['twice in one declaration', rooted(long(5_000), '<rect style="fill:var(--long) var(--long)"/>'), 1 + 1 + 20],
    ['in two declarations', rooted(long(5_000), '<rect style="fill:var(--long);stroke:var(--long)"/>'), 1 + 1 + 20],
    ['in the second place of another reading', rooted(long(5_000), '<rect style="fill:var(--none, var(--long))"/>'), 1 + 1 + 10],
    ['in capitals, after blanks', rooted(long(5_000), '<rect style="fill:VAR(  --long  )"/>'), 1 + 1 + 10],
    ['in an attribute that is no style', rooted(long(5_000), '<rect fill="var(--long)"/>'), 1 + 1 + 10],
    ['in a rule of a style sheet that asks for a name', rooted(long(5_000), '<style>rect{fill:var(--long)}</style><rect/><rect/><circle/>'), 1 + 1 + 2 * (1 + 10) + 1],
    ['in a rule that asks for a class', rooted(long(5_000), '<style>.a{fill:var(--long)}</style><rect class="a"/><rect/>'), 1 + 1 + (1 + 10) + 1],
    ['in a rule that asks for an id', rooted(long(5_000), '<style>#a{fill:var(--long)}</style><rect id="a"/><rect/>'), 1 + 1 + (1 + 10) + 1],
    ['in a rule for every element', rooted(long(5_000), '<style>*{fill:var(--long)}</style><rect/><rect/>'), 4 * (1 + 10)],
    ['in a rule inside a rule for a kind of screen, which may style any element', rooted(long(5_000), '<style>@media screen{rect{fill:var(--long)}}</style><rect/><circle/>'), 4 * (1 + 10)],
    ['where two styles give the name: the longer value', svg(`<g style="${long(500)}"/><g style="${long(5_000)}">${READS}</g>`), 1 + 1 + 1 + 1 + 10],
    ['through a variable that says it twice: the element that wears that variable pays for it too', rooted(`${long(5_000)};--twice:var(--long) var(--long)`, '<rect style="fill:var(--twice)"/>'), 1 + 20 + 1 + 20],
    ['of no units, beside 5,000 units that the declaration writes itself', svg(`<rect style="fill:var(--none) ${'a'.repeat(5_000)}"/>`), 1 + 1 + 10],
    ['whose units are one comment', rooted(`--long:/*${'c'.repeat(4_996)}*/`, READS), 1 + 1 + 10],
    ['whose units are tabs that are written by their number', rooted(`--long:${'&#9;'.repeat(5_000)}`, READS), 1 + 1 + 10],
    ['whose units are line breaks, in a style sheet', svg(`<style>svg{--long:${'\n'.repeat(5_000)}}</style>${READS}`), 1 + 1 + 1 + 10],
    ['of no units, beside a comment of 5,000 units in the declaration that reads it', svg(`<rect style="fill:var(--none)/*${'c'.repeat(4_996)}*/"/>`), 1 + 1 + 10],
    ['of no units, beside 5,000 line breaks in a style that is not parted', svg(`<rect style="fill:var(--none)${'&#10;'.repeat(5_000)};}"/>`), 1 + 1 + 10],
    ['in a label that an author names', rooted(long(5_000), '<rect data-fill="var(--long)"/>'), 1 + 1 + 10],
    ['in a label for a reader of the screen, a class and an id', rooted(long(5_000), '<rect aria-label="var(--long)" class="var(--long)" id="var(--long)"/>'), 1 + 1 + 30],
    ['in an attribute with a prefix', rooted(long(5_000), '<rect xmlns:xlink="http://www.w3.org/1999/xlink" xlink:title="var(--long)"/>'), 1 + 1 + 10],
    ['in the address of a link', rooted(long(5_000), '<a href="var(--long)"><rect/></a>'), 1 + 1 + 10 + 1],
  ])('weighs a place that reads a variable of 5,000 units by one for every 500, %s', (_, picture, painted) => {
    expect(paintOf(picture, () => 0)).toBe(painted)
  })

  it.each([
    ['a variable that no style gives', svg('<rect style="fill:var(--none)"/>')],
    ['a place that writes out 499 units: a variable of 491 and the 8 that may stand around it', rooted(long(491), READS)],
    ['a comment of a megabyte in a variable that no place reads', rooted(`--other:x/*${'c'.repeat(TAKEN_OUT)}*/y`, '<rect style="fill:var(--none)"/>')],
    ['a comment of 5,000 units in the declaration before the one that reads, each ";" of the comment and of a quoted text before it parting nothing', svg(`<rect style="--a:';';--b:1/*${';'.repeat(5_000)}*/;fill:var(--none)"/>`)],
  ])('weighs nothing for %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe(1 + 1)
  })

  it.each([
    ['a theme whose variables are made of variables, two and three in one value', rooted('--ink:#1c7ed6;--paper:#ffffff;--unit:4px;--pad:2px;--line:color-mix(in srgb, var(--ink) 40%, var(--paper));--gap:calc(var(--unit) * 2 + var(--pad) + var(--unit))', shapes(30, 'style="fill:var(--paper);stroke:var(--line);stroke-width:var(--gap)"')), 1 + 30],
    ['a theme of a style sheet, for a light and a dark page', svg(`<style>:root{--ink:#1c7ed6;--paper:#fff;--line:color-mix(in srgb, var(--ink) 40%, var(--paper))}@media (prefers-color-scheme: dark){:root{--ink:#74c0fc;--paper:#121212}}.card{fill:var(--paper);stroke:var(--line)}text{fill:var(--ink, #000)}</style>${shapes(30, 'class="card"')}<text>Orders</text>`), 1 + 1 + 30 + 1],
  ])('takes %s, and counts its elements alone', (_, picture, painted) => {
    expect(paintOf(picture, () => 0)).toBe(painted)
  })

  it.each([
    ['810 shapes whose fill reads a variable that seven variables multiply by three', READERS_OF_A_VARIABLE],
    ['810 shapes whose fill reads a variable of 960,000 units that is written out', rooted(`--long:${'#ffff00 '.repeat(120_000)}`, shapes(810, 'style="fill:var(--long)"'))],
    ['one shape with 270 variables that each read one of 960,000 units', rooted(`--long:${'#ffff00 '.repeat(120_000)}`, `<rect style="${many(270, (at) => `--r${at}:var(--long);`)}"/>`)],
    ['one shape with 196,830 variables that each read the multiplied one', rooted(MULTIPLIED, `<rect style="${many(196_830, (at) => `--r${at}:var(--v7);`)}"/>`)],
    ['90 shapes that read 16 commas which fifteen variables double', rooted(multiplied(',,,,,,,,,,,,,,,,', 2, 15), shapes(90, 'style="fill:var(--v15)"'))],
    ['400 shapes whose fill is an attribute that reads the multiplied variable', rooted(MULTIPLIED, shapes(400, 'fill="var(--v7)"'))],
    ['400 shapes that one rule of a style sheet styles, which reads the multiplied variable', rooted(MULTIPLIED, `<style>rect{fill:var(--v7)}</style>${shapes(400, '')}`)],
    ['100 shapes that 2,000 rules of a style sheet each give a variable which reads one of 400 units: the units are added before they are weighed', rooted(long(400), `<style>${many(2_000, (at) => `rect{--r${at}:var(--long)}`)}</style>${shapes(100, '')}`)],
    ['1,000 shapes that one rule of a style sheet styles, whose fill reads a variable that no style gives beside 100,000 units of its own', svg(`<style>rect{fill:var(--none) ${'a'.repeat(100_000)}}</style>${shapes(1_000, '')}`)],
    ['1,000 shapes that one rule styles, whose fill reads such a variable with 100,000 units in its second place', svg(`<style>rect{fill:var(--none, ${'a'.repeat(100_000)})}</style>${shapes(1_000, '')}`)],
    ['1,000 copies of one shape whose fill reads such a variable beside 100,000 units of its own', svg(`<rect id="one" style="fill:var(--none) ${'a'.repeat(100_000)}"/>${'<use href="#one"/>'.repeat(1_000)}`)],
    ['810 shapes whose fill reads the multiplied variable after a comment in the brackets', rooted(MULTIPLIED, shapes(810, 'style="fill:var(/**/--v7)"'))],
    ['810 shapes whose fill reads it in a style that holds a brace', rooted(MULTIPLIED, shapes(810, 'style="fill:var(--v7);}"'))],
    ['810 shapes whose fill reads a variable that is one comment of a megabyte between two letters', rooted(`--long:x/*${'c'.repeat(TAKEN_OUT)}*/y`, shapes(810, 'style="fill:var(--long)"'))],
    ['810 shapes whose fill reads a variable of a style sheet that is a megabyte of line breaks between two letters', svg(`<style>svg{--long:x${'\n'.repeat(TAKEN_OUT)}y}</style>${shapes(810, 'style="fill:var(--long)"')}`)],
  ])('refuses %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('paints-too-much')
  })

  it.each([
    ['a variable that eight variables multiply past the most', rooted(multiplied(FORTY_COLOURS, 3, 8), '<rect/>')],
    ['a variable of one unit more than the most, written out', rooted(long(MOST + 1), '<rect/>')],
    ['a variable that reads one and writes beside it what makes one unit more than the most', rooted(`${long(MOST - 10)};--more:var(--long),,,`, '<rect/>')],
    ['a fill that reads a variable and writes beside it what makes one unit more than the most', rooted(long(MOST - 10), '<rect style="fill:var(--long),,,"/>')],
    ['an attribute that reads a variable and writes beside it what makes one unit more than the most', rooted(long(MOST - 20), '<rect fill="var(--long),,"/>')],
    ['two variables on elements inside each other, each made of the other', RING_OF_VARIABLES],
    ['two variables of one style, each made of the other', svg('<rect style="--a:var(--b);--b:var(--a)"/>')],
    ['a variable that reads itself', svg('<rect style="--a:var(--a) 1"/>')],
    ['a variable whose value is the text of another attribute', rooted('--label:attr(data-label type(*))', '<rect style="fill:var(--label)"/>')],
    ['a variable whose value is the variable of the element around it, twice', svg('<g style="--a:1"><g style="--a:inherit(--a) inherit(--a)"><rect/></g></g>')],
    ['variables that a style sheet with an escape gives and reads', svg(`<style>svg{${MULTIPLIED}}.\\31 a{fill:red}rect{fill:var(--v7)}</style><rect/>`)],
    ['a variable that eight variables multiply past the most, by names with an escaped mark', rooted(marked(multiplied(FORTY_COLOURS, 3, 8)), '<rect/>')],
    ['the same in a style sheet', svg(`<style>svg{${marked(multiplied(FORTY_COLOURS, 3, 8))}}</style><rect/>`)],
    ['135 shapes whose fill reads the multiplied variable by such names', rooted(marked(MULTIPLIED), shapes(135, 'style="fill:var(--v\\!7)"'))],
    ['two variables with an escaped mark in their names, on elements inside each other, each made of the other', RING_OF_VARIABLES.replaceAll(/--([ab])/g, '--$1\\!')],
    ['a fill that reads a variable by a function whose name holds an escape', rooted(MULTIPLIED, '<rect style="fill:v\\61r(--v7)"/>')],
    ['a fill that reads it by a name that holds an escape', rooted(MULTIPLIED, '<rect style="fill:var(--\\76 7)"/>')],
    ['a fill that reads it by a name whose hyphens are escapes', rooted(MULTIPLIED, '<rect style="fill:var(\\2d\\2d v7)"/>')],
    ['a fill that reads a variable beside an escape', rooted(long(5_000), '<rect style="fill:var(--long)\\2c"/>')],
    ['a variable whose value holds an escape', rooted('--long:\\!,', READS)],
    ['an attribute that is no style and reads a variable by a name with an escaped mark', rooted(long(5_000), '<rect fill="var(--long\\!)"/>')],
    ['a label that reads a variable by such a name', rooted(long(5_000), '<rect data-fill="var(--long\\!)"/>')],
    ['a variable that reads one beside a comment which makes two units more than the most', rooted(`${long(MOST - 10)};--more:var(--long)/**/`, '<rect/>')],
    ['a variable that reads one beside line breaks which make one unit more than the most', rooted(`${long(MOST - 10)};--more:var(--long)&#10;&#10;&#10;`, '<rect/>')],
    ['the same in a style sheet', svg(`<style>svg{${long(MOST - 10)};--more:var(--long)\n\n\n}</style><rect/>`)],
    ['a variable that reads one beside tabs which make one unit more than the most', rooted(`${long(MOST - 10)};--more:var(--long)&#9;&#9;&#9;`, '<rect/>')],
    ['a variable that reads one of a megabyte beside a comment of a megabyte', rooted(`${long(TAKEN_OUT)};--more:var(--long)/*${'c'.repeat(TAKEN_OUT)}*/`, '<rect/>')],
  ])('hides a picture in which a variable, or a place that reads one, may stand for more than a browser keeps: %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('hidden')
  })

  it('takes a variable of the most units, and one that reads a variable and stands for the most with what is written beside it', () => {
    expect(paintOf(rooted(long(MOST), '<rect/>'), () => 0)).toBe(1 + 1)
    // The picture's own box pays for the 2,097,142 units that its second variable reads.
    expect(paintOf(rooted(`${long(MOST - 10)};--more:var(--long),,`, '<rect/>'), () => 0)).toBe(1 + 4_194 + 1)
    // Two line breaks are two units, as the two commas are.
    expect(paintOf(rooted(`${long(MOST - 10)};--more:var(--long)&#10;&#10;`, '<rect/>'), () => 0)).toBe(1 + 4_194 + 1)
  })

  it('takes a style with the stroke of an escape that names no variable, and labels of two hyphens beside a label with a stroke, and counts the elements alone', () => {
    expect(paintOf(svg(`<style>.md\\:fill-current{stroke-width:2}</style><rect class="md:fill-current" style="font-family:'It\\'s';stroke-width:2"/>`), () => 0)).toBe(1 + 1 + 1)
    // The class and the id read a name that nothing gives, in ten units: nothing.
    expect(paints('<rect id="icon--close" class="icon icon--small" data-saved="C:\\icons\\close.svg"/><use href="#icon--close"/>')).toBe(1 + 1 + 1 + 1)
  })

  it('takes 22 shapes that each read a variable of 1,048,576 units of the dearest mark that it weighs, and refuses 23', () => {
    const readers = (count: number): string => rooted(`--v0:${'@a'.repeat(262_144)}`, `<g style="--v1:var(--v0)var(--v0)">${shapes(count, 'style="fill:var(--v1)"')}</g>`)
    expect(paintOf(readers(22), () => 0)).toBe(48_255)
    expect(paintOf(readers(23), () => 0)).toBe('paints-too-much')
  })
})

describe('a label that a style reads by `attr(`', () => {
  /** A shape with a label of `units` letters, and what else it wears. */
  const labelled = (units: number, more: string): string => `<rect data-b="${'a'.repeat(units)}" ${more}/>`
  /** A style that reads the label in so many different properties. */
  const PROPERTIES = ['fill', 'stroke', 'color', 'stop-color', 'flood-color', 'lighting-color', 'outline-color', 'caret-color', 'accent-color', 'column-rule-color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'text-decoration-color', 'text-emphasis-color', 'letter-spacing', 'word-spacing', 'stroke-width', 'stroke-dashoffset', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'line-height', 'text-indent']
  const readIn = (properties: number): string => `style="${PROPERTIES.slice(0, properties).map((name) => `${name}:attr(data-b)`).join(';')}"`

  it.each([
    ['in a fill', svg(labelled(5_000, 'style="fill:attr(data-b)"')), 1 + 1 + 25],
    ['in capitals', svg(labelled(5_000, 'style="fill:ATTR(data-b)"')), 1 + 1 + 25],
    ['twice in one declaration', svg(labelled(5_000, 'style="fill:attr(data-b) attr(data-b)"')), 1 + 1 + 50],
    ['in two declarations', svg(labelled(5_000, readIn(2))), 1 + 1 + 50],
    ['in a style that is not parted', svg(labelled(5_000, 'style="fill:attr(data-b);}"')), 1 + 1 + 25],
    ['in an attribute that is no style', svg(labelled(5_000, 'fill="attr(data-b)"')), 1 + 1 + 25],
    ['in a rule of a style sheet, for each shape that it may style by the shape\'s own longest attribute', svg(`<style>rect{fill:attr(data-b)}</style>${labelled(5_000, '')}${labelled(1_000, '')}<circle data-b="${'a'.repeat(5_000)}"/>`), 1 + 1 + (1 + 25) + (1 + 5) + 1],
    ['where the label reads a variable of 5,000 units: the label\'s own read, and the style\'s', rooted(`--long:${'a'.repeat(5_000)}`, '<rect data-b="var(--long)" style="fill:attr(data-b)"/>'), 1 + 1 + 10 + 25],
  ])('weighs a place that reads a label of 5,000 units by one for every 200, %s', (_, picture, painted) => {
    expect(paintOf(picture, () => 0)).toBe(painted)
  })

  it.each([
    ['a fill that reads a label as any value', svg(labelled(5_000, 'style="fill:attr(data-b type(*))"'))],
    ['a fill that reads a label by a name that an escape writes', svg(labelled(5_000, 'style="fill:\\61ttr(data-b)"'))],
    ['45 shapes whose fill reads as any value a label that reads a multiplied variable', rooted(multiplied(FORTY_COLOURS, 3, 7), '<rect data-fill="var(--v7)" style="fill:attr(data-fill type(*))"/>'.repeat(45))],
    ['45 links whose fill reads as any value their address, which reads a multiplied variable', rooted(multiplied(FORTY_COLOURS, 3, 7), many(45, () => '<a href="var(--v7)" style="fill:attr(href type(*))"><rect/></a>'))],
  ])('hides %s: a browser reads the attribute again, as a value, for each property that names it', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('hidden')
  })

  it('weighs nothing for a short label that a style sheet writes behind a text', () => {
    expect(paints('<style>text::after{content:attr(data-unit)}</style><text data-unit="ms">12</text>')).toBe(1 + 1 + 1)
  })

  it.each([
    ['one shape whose style reads one label of 524,288 units in 27 properties', svg(labelled(524_288, readIn(27)))],
    ['ten shapes that each read in ten properties a label which reads a variable of 524,288 units', rooted(`--long:${'a'.repeat(524_288)}`, `<rect data-b="var(--long)" ${readIn(10)}/>`.repeat(10))],
    ['1,000 shapes that one rule of a style sheet styles, which reads their label of 5,000 units in two properties', svg(`<style>rect{fill:attr(data-b);stroke:attr(data-b)}</style>${labelled(5_000, '').repeat(1_000)}`)],
  ])('refuses %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('paints-too-much')
  })

  it('takes one shape whose style reads a label of 524,288 units in 19 properties, the most that the weight lets pass', () => {
    expect(paintOf(svg(labelled(524_288, readIn(19))), () => 0)).toBe(1 + 1 + 49_844)
    expect(paintOf(svg(labelled(524_288, readIn(20))), () => 0)).toBe('paints-too-much')
  })
})

describe('the letters of a text', () => {
  const letters = (count: number): string => 'a'.repeat(count)
  /** What a picture paints whose DOCTYPE gives the name "a" to a plain text. */
  const named = (stands: string, inside: string) => paintOf(`<!DOCTYPE svg [<!ENTITY a "${stands}">]>${svg(inside)}`, () => 0)

  it.each([
    ['nine letters: none', `<text>${letters(9)}</text>`, 1 + 1],
    ['ten letters: one', `<text>${letters(10)}</text>`, 1 + 1 + 1],
    ['a label of 25 letters: two', `<text x="1" y="2">${letters(25)}</text>`, 1 + 1 + 2],
    ['each part of a text by the letters between its own tags', `<text>${letters(9)}<tspan>${letters(19)}</tspan>${letters(9)}</text>`, 1 + (1 + 1) + (1 + 1)],
    ['the letters of a section that is read as it is written', `<text><![CDATA[${letters(30)}]]></text>`, 1 + 1 + 3],
    ['a reference by the units that write it', '<text>&amp;&#38;</text>', 1 + 1 + 1],
    ['no letter outside a text', `<desc>${letters(500)}</desc><rect x="1 2"/>`, 1 + 1 + 1],
  ])('weighs a tenth for a letter that runs, a part counting the whole ones: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['on a path', `<text><textPath>${letters(30)}</textPath></text>`, 1 + 1 + (1 + 30)],
    ['in a part of a text on a path', `<text><textPath><tspan>${letters(30)}</tspan></textPath></text>`, 1 + 1 + 1 + (1 + 30)],
    ['in a text that turns its letters', `<text rotate="1">${letters(30)}</text>`, 1 + (1 + 30)],
    ['in a part that turns its letters', `<text>${letters(30)}<tspan rotate="45 90">${letters(30)}</tspan></text>`, 1 + (1 + 3) + (1 + 30)],
    ['in a text that spreads its letters over a length', `<text textLength="100">${letters(30)}</text>`, 1 + (1 + 30)],
  ])('weighs one for a letter that is placed by itself: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['in a text', `<text x="1 2 3">${letters(30)}</text>`, 1 + (1 + 60)],
    ['with commas, in a part of a text', `<text><tspan dy="1,2">${letters(30)}</tspan></text>`, 1 + 1 + (1 + 60)],
    ['in a text that turns its letters too', `<text rotate="1" y="1 2">${letters(30)}</text>`, 1 + (1 + 60)],
    ['around a part of a text on a path', `<text dx="1 2"><textPath>${letters(30)}</textPath></text>`, 1 + 1 + (1 + 60)],
    ['where an animation in the text writes a turn', `<text>${letters(30)}<set attributeName="rotate" to="1"/></text>`, 1 + (1 + 60) + 1],
    ['where an animation elsewhere writes places into a part that it names', `<text id="t">${letters(30)}</text><set href="#t" attributeName="x" to="1 2 3"/>`, 1 + (1 + 60) + (1 + (1 + 60))],
    ['where an animation in a text on a path writes a length', `<text><textPath>${letters(30)}<animate attributeName="textLength" values="1;9"/></textPath></text>`, 1 + 1 + (1 + 60) + 1],
  ])('weighs two for a letter at a place of a list, and for every letter that an animation may place: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it('weighs the letters of a box of HTML as those of a text: a label, a table of a hundred cells, and half a million letters', () => {
    const box = (html: string): string => `<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">${html}</div></foreignObject>`
    expect(paints(box(letters(30)))).toBe(1 + 1 + (1 + 3))
    const table = `<table>${many(20, () => `<tr>${many(5, () => `<td>${letters(12)}</td>`)}</tr>`)}</table>`
    expect(paints(box(table))).toBe(1 + 1 + 1 + 1 + 20 * (1 + 5 * (1 + 1)))
    expect(paints(box(letters(500_000)))).toBe('paints-too-much')
  })

  it('weighs a letter as one that runs where an animation moves a shape, and names no part', () => {
    expect(paints(`<rect><animate attributeName="x" values="0;5"/></rect><text>${letters(30)}</text>`)).toBe(1 + 2 + (1 + 3))
  })

  it.each([
    ['50,000 letters on a path', `<text><textPath>${letters(50_000)}</textPath></text>`],
    ['243,000 letters on a path', `<path id="p" d="M0 5h10"/><text><textPath href="#p">${letters(243_000)}</textPath></text>`],
    ['nine texts of 27,000 letters on one path', `<path id="p" d="M0 5h10"/>${many(9, () => `<text><textPath href="#p">${letters(27_000)}</textPath></text>`)}`],
    ['243,000 letters that are each turned', `<text rotate="1">${letters(243_000)}</text>`],
    ['25,000 letters at the places of a list', `<text dx="1 1">${letters(25_000)}</text>`],
    ['495,000 letters that 495 texts spread over a length', many(495, () => `<text textLength="1020">${letters(1_000)}</text>`)],
    ['27,000 letters on a path that a use copies twice', `<defs><text id="t"><textPath>${letters(27_000)}</textPath></text></defs><use href="#t"/><use href="#t"/>`],
    ['500,000 letters that run in one text', `<text>${letters(500_000)}</text>`],
    ['600,000 letters that run in 600 rows', many(600, () => `<text>${letters(1_000)}</text>`)],
  ])('refuses %s', (_, inside) => {
    expect(paints(inside)).toBe('paints-too-much')
  })

  it('takes the most letters that a bound leaves: 49,990 on a path, 24,990 at the places of a list, 499,000 that run', () => {
    expect(paints(`<text><textPath>${letters(49_990)}</textPath></text>`)).toBe(1 + 1 + 1 + 49_990)
    expect(paints(`<text x="1 2">${letters(24_990)}</text>`)).toBe(1 + 1 + 2 * 24_990)
    expect(paints(`<text>${letters(499_000)}</text>`)).toBe(1 + 1 + 49_900)
  })

  it('counts a name of the DOCTYPE between the tags of a text as the letters that it stands for, each time it is named', () => {
    expect(named(letters(1_000), '<text>&a;&a;&a;</text>')).toBe(1 + 1 + 300)
    expect(named(letters(1_000), `<text><textPath>${'&a;'.repeat(49)}</textPath></text>`)).toBe(1 + 1 + 1 + 49 * 1_003)
    expect(named(letters(1_000), `<text><textPath>${'&a;'.repeat(243)}</textPath></text>`)).toBe('paints-too-much')
    expect(paintOf(LETTERS_BY_A_NAME, () => 0)).toBe('paints-too-much')
    expect(paintOf(LETTERS_ON_A_PATH, () => 0)).toBe('paints-too-much')
  })

  it('refuses a name whose text names another, and counts a name that the DOCTYPE does not give by the units that write it: a browser draws no letter for it', () => {
    const declared = (inside: string) => paintOf(`<!DOCTYPE svg [<!ENTITY a "aaa"><!ENTITY c "&a;&a;">]>${svg(inside)}`, () => 0)
    expect(declared('<text>&c;</text>')).toBe('hidden')
    expect(declared('<text>&b;&nbsp;&b;</text>')).toBe(1 + 1 + 1)
    expect(declared('<text>the&nbsp;work &a</text>')).toBe(1 + 1 + 1)
    expect(paintOf(`<!DOCTYPE svg [<!ENTITY ${letters(65)} "aaa">]>${svg('<text>a</text>')}`, () => 0)).toBe('hidden')
  })

  it('takes a picture that names its namespaces in the DOCTYPE, as a drawing tool writes it, and reads no name outside a text', () => {
    const tool = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [<!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/"><!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">]>'
    expect(paintOf(`${tool}<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="&ns_extend;" xmlns:i="&ns_ai;" viewBox="0 0 10 10"><switch><foreignObject requiredExtensions="&ns_ai;" width="1" height="1"/><g i:extraneous="self"><text>Label</text></g></switch></svg>`, () => 0)).toBe(5)
    expect(named(letters(1_000), '<g>&a;&b;</g>')).toBe(2)
  })
})

describe('the letters of a text under a dash', () => {
  /** A picture that says a dash of 4 and a gap of 6 on an outline too short to hold one, and `inside`. */
  const dashed = (inside: string, dash = '4 6'): string => `<path d="M0 0h1" stroke-dasharray="${dash}"/>${inside}`

  it.each([
    ['an attribute says', '<text font-size="20">abcde</text>', 20],
    ['a style says', '<text style="font-size:20px">abcde</text>', 20],
    ['a style says among other things, beside the weight of the letters and the height of a line', '<text style="font: italic 700 20px/900px serif">abcde</text>', 20],
    ['a rule of a style sheet says', '<style>text{font-size:20px}</style><text>abcde</text>', 1 + 20],
    ['a part around the text says', '<g font-size="20"><text>abcde</text></g>', 1 + 20],
    ['is said in a unit of a fixed measure', '<text font-size="10mm">abcde</text>', 37],
    ['no part says: sixteen', '<text>abcde</text>', 16],
    ['a word says to be the one where nothing says one, under a smaller one', '<g font-size="2"><text font-size="medium">abcde</text></g>', 1 + 16],
    ['is the largest of the picture, for the letters of every text', '<text font-size="20">abcde</text><text font-size="5">fghij</text>', 20 + 1 + 20],
    ['is twice the size of the part around, which says its own', '<g font-size="20"><text font-size="2em">abcde</text></g>', 1 + 40],
    ['is three times the size where nothing says one: half as much again, and twice that', '<g font-size="150%"><text font-size="2em">abcde</text></g>', 1 + 48],
    ['is half of the size around: no larger for it', '<text font-size="50%">abcde</text>', 16],
    ['is said under a prefix alone, which is nothing to a browser: sixteen', '<text xmlns:x="urn:x" x:font-size="0.1">abcde</text>', 16],
    ['is said by a style under a prefix alone: sixteen', '<text xmlns:x="urn:x" x:style="font-size:0.1px">abcde</text>', 16],
    ['a style says among other things, before a name in quotation marks that holds a bracket', `<text style="font:20px 'Noto Sans (Display)'">abcde</text>`, 20],
    ['a style says among other things, after a tab that a number names: it parts two words there', '<text style="font:bold&#9;20px serif">abcde</text>', 20],
    ['a style says among other things, after a line break that a number names', '<text style="font:bold&#10;20px serif">abcde</text>', 20],
    ['a style says among other things, after a return that a number names', '<text style="font:bold&#13;20px serif">abcde</text>', 20],
    ['a rule of a style sheet says among other things, after a line break', '<style>text{font:bold\n20px serif}</style><text>abcde</text>', 1 + 20],
  ])('weigh a twentieth of forty font sizes over a dash and its gap each, a part counting the whole ones, where the font size %s', (_, inside, weighed) => {
    // The picture, the outline that says the dash, the text, and what its five letters weigh under the dash.
    expect(paints(dashed(inside))).toBe(1 + 1 + 1 + weighed)
  })

  it('weigh by the least dash and gap that the picture says: letters of two-fifths of a unit under a dash and a gap of a fiftieth each', () => {
    // The picture; the outline of one unit, which holds one twentieth of its 25 dashes; the text and twenty for each of its five letters; the outline that says the dash.
    expect(paints(dashed('<text font-size="0.4">abcde</text><path stroke-dasharray="0.02 0.02"/>'))).toBe(1 + (1 + 1) + (1 + 100) + 1)
  })

  it.each([
    ['a text that says no dash', '<text font-size="900" stroke="#000">abcde</text>', 1 + 1],
    ['a box of HTML beside a dash: a browser dashes no letter of it', dashed('<foreignObject><p xmlns="http://www.w3.org/1999/xhtml" style="font-size:900px">abcde</p></foreignObject>'), 1 + 1 + 2],
    ['a text under a transform, which stretches the dash as it stretches the letters', dashed('<text font-size="20" transform="scale(100)">abcde</text>'), 1 + 1 + 1 + 20],
    ['a text whose letters a length stretches, which stretches the dash too', dashed('<text font-size="20" textLength="9000" lengthAdjust="spacingAndGlyphs">abcde</text>'), 1 + 1 + 1 + 5 + 20],
  ])('weigh as before in %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['81 letters of size 900 under a dash and a gap of a fiftieth', `<text font-size="900">${'R'.repeat(81)}</text>`, '0.02 0.02'],
    ['nine letters of size 900 under a dash and a gap of 0.00222', `<text font-size="900">${'R'.repeat(9)}</text>`, '0.00222 0.00222'],
    ['one letter of size 300 under a dash and a gap of a thousandth', '<text style="font-size:300px">@</text>', '0.001'],
    ['the same letter where a rule of a style sheet says its size', '<style>text{font:300px serif}</style><text>@</text>', '0.001'],
    ['the same letter where the parts around it make its size, each twice the one around it', `${'<g font-size="2em">'.repeat(5)}<text>@</text>${'</g>'.repeat(5)}`, '0.001'],
  ])('refuses %s', (_, inside, dash) => {
    expect(paints(dashed(inside, dash))).toBe('paints-too-much')
  })

  it.each([
    ['is reckoned', '<text style="font-size:calc(1px * 900)">a</text>'],
    ['is said in a unit of the page', '<text font-size="50vw">a</text>'],
    ['is said in a unit that a font measures by its own numbers', '<text font-size="900ex">a</text>'],
    ['is said by a word that grows', '<text font-size="xxx-large">a</text>'],
    ['is said by such a word among other things', '<text style="font:larger serif">a</text>'],
    ['grows in a rule of a style sheet, which any part inside any other may wear', '<style>tspan{font-size:2em}</style><text>a</text>'],
    ['stands behind a comment', '<text style="font-size/**/:900px">a</text>'],
    ['is reckoned among the other things that a style says of a font', '<text style="font:calc(900px) serif">a</text>'],
    ['is reckoned so of a product whose first number is small', '<text style="font:calc( 1px * 900 ) serif">a</text>'],
    ['is the larger of two there', '<text style="font:max(900px,1px) serif">a</text>'],
    ['is held between two others there', '<text style="font:clamp(1px, 900px, 900px) serif">a</text>'],
    ['is reckoned there by a rule of a style sheet, in capitals', '<style>text{font:CALC(900px) serif}</style><text>a</text>'],
    ['is read there from a variable', '<g style="--s:900px"><text style="font:var(--s) serif">a</text></g>'],
    ['is all that a variable holds there', '<g style="--f:900px serif"><text style="font:var(--f)">a</text></g>'],
    ['stands there behind a comment that holds a ";"', '<text style="font:/*;*/900px serif">a</text>'],
    ['stands there behind an empty comment', '<text style="font:/**/900px serif">a</text>'],
    ['stands there before a comment', '<text style="font:900px/**/serif">a</text>'],
    ['is said there by the older word for the largest', '<text style="font:-webkit-xxx-large serif">a</text>'],
    ['is written by an animation', '<text>a<set attributeName="font-size" to="900"/></text>'],
    ['is not what the letters are drawn at: an attribute adjusts it', '<text font-size-adjust="9">a</text>'],
    ['is not what the letters are drawn at: a style adjusts it', '<g style="font-size-adjust:9"><text>a</text></g>'],
    ['comes from a box of HTML around the picture of the text', '<foreignObject><svg><text>a</text></svg></foreignObject>'],
  ])('refuses a picture that says a dash and holds a letter of a text whose font size %s', (_, inside) => {
    expect(paints(dashed(inside))).toBe('hidden')
  })

  it('takes such a font size where the picture says no dash, and where it holds no letter of a text', () => {
    expect(paints('<text style="font-size:calc(1px * 900)" font-size-adjust="9">a</text>')).toBe(2)
    expect(paints(dashed('<g style="font-size:calc(1px * 900)"><rect/></g>'))).toBe(1 + 1 + 2)
  })

  it.each([
    ['a chart with a dashed grid and ten labels on its axis', `<g stroke-dasharray="2 2">${many(10, (at) => `<line x1="0" y1="${at * 20}" x2="300" y2="${at * 20}"/>`)}</g>${many(10, (at) => `<text x="-5" y="${at * 20}" font-size="10">${at}00</text>`)}`, 1 + 1 + 10 * (1 + 3) + 10 * (1 + 15)],
    ['a graph with a dashed cluster and its name', '<polygon points="8,-8 8,-100 150,-100 150,-8" stroke-dasharray="5,2"/><text x="79" y="-84" font-size="14.00">cluster_0</text>', 1 + (1 + 3 + 16) + (1 + 36)],
    // The four walls are joined in three triangles of half the room each, 0.36 squares, under a stroke of a tenth along two sides, with its two ends: 0.6, two.
    ['a floor plan in metres with a dash of two centimetres and the names of its rooms', '<path d="M0 0h6v4h-6z" stroke-dasharray="0.02 0.02"/><text x="1" y="2" font-size="0.4">Kitchen</text>', 1 + (1 + 25 + 2) + (1 + 140)],
    ['a sequence with a dashed lifeline and a name that says its length', '<line style="stroke-dasharray:5.0,5.0;" x1="29" x2="29" y1="36" y2="436"/><text font-size="14" lengthAdjust="spacing" textLength="39" x="12" y="25">Alice</text>', 1 + (1 + 2) + (1 + 5 + 14)],
    ['a drawing in millimetres with dashes and sizes in its styles', '<path style="stroke-dasharray:0.5, 0.5" d="M0 0h50"/><text style="font-size:4px;line-height:1.25;font-family:sans-serif">Label</text>', 1 + (1 + 2) + (1 + 40)],
  ])('takes %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })
})

describe('the dashes of a dashed outline', () => {
  // Beside its dashes an outline whose pieces are far longer than the picture of ten units weighs what such pieces sweep: two straight pieces a triangle of 1.125 squares, a curve a bow as large, each piece 0.15 under the stroke of a tenth, and the two ends of the stretch 0.045.
  it.each([
    ['a line of 100 dashes: five', '<line x1="0" y1="0" x2="400" y2="0" stroke-dasharray="2 2"/>', 1 + 1 + 5],
    ['a line of 19 dashes: none', '<line x2="38" stroke-dasharray="1 1"/>', 1 + 1],
    ['a path by the distances between its corners, one length being a dash and a gap alike', '<path d="M0 0H1000V1000H0Z" stroke-dasharray="5"/>', 1 + 1 + 20 + 16],
    ['a path in steps from where it stands, with numbers that run into each other', '<path d="m0 0h500l.5-500 499.5.0v500z" stroke-dasharray="5,5"/>', 1 + 1 + 14 + 21],
    ['a curve by the corners that lead it', '<path d="M0 0C0 100 100 100 100 0" stroke-dasharray="1 1"/>', 1 + 1 + 7 + 5],
    ['a smooth curve by the mirrored corner', '<path d="M0 0C0 100 100 100 100 0S200 -100 200 0" stroke-dasharray="1 1"/>', 1 + 1 + 15 + 10],
    ['a curve of one leading corner, and a smooth one after it', '<path d="M0 0Q50 100 100 0T200 0" stroke-dasharray="1 1"/>', 1 + 1 + 11 + 10],
    ['an arc by half of its ellipse, grown to reach its ends', '<path d="M0 0A50 50 0 0 1 100 0" stroke-dasharray="1 1"/>', 1 + 1 + 5 + 5],
    ['an arc that says the large one by its whole ellipse, its flags written without a blank', '<path d="M0 0a50 50 0 1150 50" stroke-dasharray="1 1"/>', 1 + 1 + 7 + 5],
    ['a line through points, back to its first', '<polyline points="0,0 1000,0 1000,1000" style="stroke-dasharray:10"/>', 1 + 1 + 8 + 10],
    ['a rect by its sides', '<rect width="200" height="300" stroke-dasharray="4 6"/>', 1 + 1 + 5],
    ['a circle by its round', '<circle r="100" style="STROKE-DASHARRAY : 4px 6px !important"/>', 1 + 1 + 3],
    ['an ellipse by its wider round', '<ellipse rx="100" ry="10" stroke-dasharray="4 6"/>', 1 + 1 + 3],
    ['the length that a path says for itself, where it says more', '<path d="M0 0h10" pathLength="100000" stroke-dasharray="10 10"/>', 1 + 1 + 250],
    ['a pattern in a unit of a fixed measure', '<path d="M0 0h756" stroke-dasharray="1mm"/>', 1 + 1 + 5],
    ['a size in percent, of the widest box that a picture is drawn into', '<rect width="100%" height="100%" stroke-dasharray="8 8"/>', 1 + 1 + 51],
    ['a pattern behind an escape', '<path d="M0 0h1000" style="stroke-d\\61sharray:5 5"/>', 1 + 1 + 5],
  ])('weighs a twentieth for each dash that an outline has at the most, a part counting the whole ones: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['from the group around them', '<g stroke-dasharray="4 6"><path d="M0 0h1000"/><rect width="200" height="300"/></g>', 1 + 1 + (1 + 5) + (1 + 5)],
    ['from a rule of a style sheet', '<style>.d{stroke-dasharray:4 6}</style><circle class="d" r="100"/><path d="M0 0h1000"/>', 1 + 1 + (1 + 3) + (1 + 5)],
    ['from what copies them', '<defs><path id="p" d="M0 0h1000"/></defs><use href="#p" stroke-dasharray="4 6"/>', 1 + 1 + (1 + 5) + (1 + 6)],
    ['by the shortest pattern that the picture says', '<path d="M0 0h1000" stroke-dasharray="50"/><line x2="10" stroke-dasharray="1 1"/>', 1 + (1 + 25) + 1],
  ])('reckons every outline of a picture that says a dash, whichever shape takes it: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['says none', '<path d="M0 0h100000" stroke-dasharray="none"/>'],
    ['is nothing but zeros', '<path d="M0 0h100000" stroke-dasharray="0 0"/>'],
    ['holds a length below nothing, which a browser does not take', '<path d="M0 0h100000" stroke-dasharray="-1 2"/>'],
    ['is named by a transition, and not said', '<path d="M0 0h100000" style="transition:stroke-dasharray 1s"/>'],
    ['is a start among the dashes, and no pattern', '<path d="M0 0h100000" stroke-dashoffset="0.001"/>'],
  ])('weighs nothing where the pattern %s', (_, inside) => {
    expect(paints(inside)).toBe(2)
  })

  it.each([
    ['a pattern in percent', DASH_IN_PERCENT.slice(DASH_IN_PERCENT.indexOf('>') + 1, DASH_IN_PERCENT.lastIndexOf('<'))],
    ['a pattern in a unit of a font', '<path d="M0 0h10" style="stroke-dasharray:0.1em"/>'],
    ['a pattern that is reckoned', '<path d="M0 0h10" style="stroke-dasharray:calc(1px / 1000)"/>'],
    ['a pattern from a variable', '<path d="M0 0h10" style="stroke-dasharray:var(--dash)"/>'],
    ['a pattern behind a comment', '<path d="M0 0h10" style="stroke-dasharray/* */:0.001"/>'],
    ['a dash, and an animation that writes the length of a path', '<path d="M0 0h10" stroke-dasharray="1"><set attributeName="pathLength" to="1e9"/></path>'],
    ['a dash, and an animation that writes a size', '<circle r="1" stroke-dasharray="1"><animate attributeName="r" values="1;1e9"/></circle>'],
    ['a dash, and an animation that writes an outline', '<path d="M0 0h10" stroke-dasharray="1"><animate attributeName="d" values="M0 0h10;M0 0h1e9"/></path>'],
    ['a dash, and a size that a style reckons', '<style>rect{width:calc(1px * 1000000)}</style><rect height="1" stroke-dasharray="1"/>'],
    ['a dash, and a size that a style reads from a variable', '<rect height="1" style="width:var(--wide)" stroke-dasharray="1"/>'],
    ['a dash, and a size that a style reads from an attribute', '<rect height="1" wide="1000000" style="width:attr(wide px)" stroke-dasharray="1"/>'],
    ['a dash, and a size that a style takes from any other function', '<style>rect{width:max(1px, 1000000px)}</style><rect height="1" stroke-dasharray="1"/>'],
    ['a dash, and a size that a style says in a word', '<style>rect{width:auto}</style><rect height="1" stroke-dasharray="1"/>'],
    ['a dash, and a size behind a comment', '<style>rect{width/* */:1000000px}</style><rect height="1" stroke-dasharray="1"/>'],
    ['a dash, and a size in a unit that a font measures by its own numbers', '<rect width="10ch" height="1" stroke-dasharray="1"/>'],
    ['a dash, and a size in the height of a line', '<style>rect{width:10lh}</style><rect height="1" stroke-dasharray="1"/>'],
    ['a dash, and a size in a unit of the page', '<rect width="10vw" height="1" stroke-dasharray="1"/>'],
    ['a dash, and a size in font sizes beside a font size that a style sheet says in percent of the size around', '<style>g{font-size:1000000%}</style><g><rect width="1em" height="1" stroke-dasharray="1"/></g>'],
    ['a dash, and a size in font sizes beside a font size that a style sheet says in font sizes', '<style>g{font-size:1000em}</style><g><rect width="1em" height="1" stroke-dasharray="1"/></g>'],
    ['a dash, and a size in font sizes beside the property that says a font size among other things, in a word that grows', '<style>g{font:larger serif}</style><g><rect width="1em" height="1" stroke-dasharray="1"/></g>'],
    ['a dash, and a size in font sizes beside an animation that writes a font size', '<g><set attributeName="font-size" to="1000000"/><rect width="1em" height="1" stroke-dasharray="1"/></g>'],
    ['a dash, and a size in font sizes in an svg that stands in a box of HTML, where a heading has a font size of its own', '<foreignObject width="10" height="10"><h1 xmlns="http://www.w3.org/1999/xhtml"><svg xmlns="http://www.w3.org/2000/svg" width="10em" height="1"><rect width="100%" height="1" stroke-dasharray="1"/></svg></h1></foreignObject>'],
    ['a dash, and an inner svg of more than a hundred percent of the box around it', '<svg width="1000%" height="100%"><rect width="100%" height="1" stroke-dasharray="1"/></svg>'],
    ['a dash, and a width of more than a hundred percent that a style may give an inner svg', '<style>svg svg{width:1000%}</style><svg><rect width="100%" height="1" stroke-dasharray="1"/></svg>'],
    ['a dash, and a set that writes the box in which a percent is measured', '<set attributeName="viewBox" to="0 0 450000 450000"/><rect width="100%" height="100%" stroke-dasharray="1"/>'],
    ['a dash, and an animation that writes that box', '<animate attributeName="viewBox" values="0 0 10 10;0 0 450000 450000"/><rect width="100%" height="100%" stroke-dasharray="1"/>'],
    ['a dash pattern whose lengths add up past the largest number', '<path d="M0 0h10" stroke-dasharray="1 1e308in"/>'],
  ])('refuses a picture that says %s: the reach of its dashes is not in its text', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it.each([
    ['a rect by the width that a style sheet gives it, where that is the larger', '<style>rect{width:500px}</style><rect width="10" height="100" stroke-dasharray="4 6"/>', 1 + 1 + 1 + 6],
    ['a rect by its own width, where that is the larger', '<style>rect{width:5px}</style><rect width="200" height="300" stroke-dasharray="4 6"/>', 1 + 1 + 1 + 5],
    ['a rect by the sizes that its own style gives it', '<rect width="1" height="1" style="width:500px;height:500px" stroke-dasharray="4 6"/>', 1 + 1 + 10],
    ['a circle by the round that a style sheet gives it', '<style>circle{r:5000px}</style><circle r="1" stroke-dasharray="1"/>', 1 + 1 + 1 + 787],
    ['an ellipse by the wider round that a style sheet gives it', '<style>ellipse{rx:100px;ry:10px}</style><ellipse rx="1" ry="1" stroke-dasharray="4 6"/>', 1 + 1 + 1 + 3],
    ['a circle by its own round where a style says the round of an ellipse: a browser gives a circle none', '<style>.wide{rx:5000px}</style><circle r="100" stroke-dasharray="4 6"/>', 1 + 1 + 1 + 3],
    ['a line by its own ends whatever a style says of them: a browser gives a line none', '<style>line{x2:9000px}</style><line x2="38" stroke-dasharray="1 1"/>', 1 + 1 + 1],
    ['a size in percent that a style gives, of the widest box that a picture is drawn into', '<style>rect{width:100%;height:100%}</style><rect stroke-dasharray="8 8"/>', 1 + 1 + 1 + 51],
    ['a percent of the box that a style may give an inner svg', '<style>.wide{width:8192px}</style><circle r="100%" stroke-dasharray="100"/>', 1 + 1 + 1 + 12],
    ['a size in font sizes, each of 16 where the picture says no font size', '<rect width="10em" height="1" stroke-dasharray="1"/>', 1 + 1 + 8],
    ['a size in font sizes that a style gives, by the largest font size that the picture says anywhere', '<style>rect{width:10em}text{font-size:50px}</style><g font-size="40"><rect height="100" stroke-dasharray="4 6"/></g>', 1 + 1 + 1 + 1 + 6],
    ['a size in the font size of the outermost part', '<circle r="2rem" stroke-dasharray="1"/>', 1 + 1 + 5],
    ['a size in font sizes beside a font size that says none of its own', '<g font-size="inherit" style="font-size:unset"><rect width="10em" height="1" stroke-dasharray="1"/></g>', 1 + 1 + 1 + 8],
    ['a rect of one font size by the percent of the size around it that the group around it says for its font', '<g style="font-size:1000000%"><rect width="1em" height="1" stroke-dasharray="1"/></g>', 1 + 1 + 1 + 8_000],
    ['a rect of one font size by the font sizes of the size around it that the group around it says for its font', '<g font-size="1000em"><rect width="1em" height="1" stroke-dasharray="1"/></g>', 1 + 1 + 1 + 800],
    ['a rect by the size along the line of writing that a style sheet gives it, as a width and as a height', '<style>rect{inline-size:500px}</style><rect width="10" height="100" stroke-dasharray="4 6"/>', 1 + 1 + 1 + 10],
    ['a rect by the size across the line of writing that its own style gives it, as a width and as a height', '<rect width="10" height="100" style="block-size:500px" stroke-dasharray="4 6"/>', 1 + 1 + 10],
    ['a rect by the older name of the size along the line of writing that a style sheet gives it, as a width and as a height', '<style>rect{-webkit-logical-width:500px}</style><rect width="10" height="100" stroke-dasharray="4 6"/>', 1 + 1 + 1 + 10],
    ['a rect by the older name of the size across the line of writing that its own style gives it, in capitals, as a width and as a height', '<rect width="10" height="100" style="-WEBKIT-LOGICAL-HEIGHT:500px" stroke-dasharray="4 6"/>', 1 + 1 + 10],
    ['a rect by its own sizes where a style says the least or the most size along the line of writing, which sizes no shape', '<rect width="10" height="100" style="min-inline-size:500px;max-inline-size:900px" stroke-dasharray="4 6"/>', 1 + 1 + 1],
  ])('weighs a shape by the largest that it or a style says for its size: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['its sides scale the whole picture where it says a viewBox, whatever a font size is', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em" style="font-size:120%"><path d="M0 0h10" stroke-dasharray="1 1"/></svg>', 1 + 1],
    ['its sides are the box of a percent where it says none', '<svg xmlns="http://www.w3.org/2000/svg" width="1000em" height="1000em"><rect width="100%" height="100%" stroke-dasharray="8 8"/></svg>', 1 + 1 + 200],
    ['by the font size that it says for itself in percent of the size around it', '<svg xmlns="http://www.w3.org/2000/svg" width="1000em" height="1000em" style="font-size:120%"><rect width="100%" height="100%" stroke-dasharray="8 8"/></svg>', 1 + 1 + 240],
    ['and that box is not in its text where a font size is not read', '<svg xmlns="http://www.w3.org/2000/svg" width="1000em" height="1000em" style="font-size:calc(1px * 1000)"><rect width="100%" height="100%" stroke-dasharray="8 8"/></svg>', 'hidden'],
  ])('reads the sides of the outermost svg in font sizes: %s', (_, picture, painted) => {
    expect(paintOf(picture, () => 0)).toBe(painted)
  })

  it.each([
    ['in an attribute', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 1 + 1 + 102],
    ['in a style', '<g style="vector-effect:non-scaling-stroke"><path d="M0 0h10" stroke-dasharray="1"/></g>', 1 + 1 + 1 + 102],
    ['that an animation writes', '<path d="M0 0h10" stroke-dasharray="1"><set attributeName="vector-effect" to="non-scaling-stroke"/></path>', 1 + 1 + 1 + 102],
    ['under a move and a turn, which stretch nothing', '<g transform="translate(5,5) rotate(45)"><path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/></g>', 1 + 1 + 1 + 102],
    ['under a scale, by its larger number', '<g transform="scale(10 -2)"><path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/></g>', 1 + 1 + 1 + 1_024],
    ['under a matrix, by the longest that it makes of a length of one', '<g transform="matrix(3 0 0 2 5 5)"><path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/></g>', 1 + 1 + 1 + 307],
    ['by every transform once, whichever part says it: a copy may stand under both', '<g transform="scale(2)"/><g transform="SCALE(3)"><path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/></g>', 1 + 1 + 1 + 1 + 614],
  ])('weighs the dashes of a stroke that keeps its width by the pixels that the widest drawing has for the shorter side of the picture, %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['never fewer than its own units, in a box that is wider than any drawing', 'viewBox="0 0 8192 8192"', '<path d="M0 0h8000" stroke-dasharray="100" vector-effect="non-scaling-stroke"/>', 1 + 1 + 2],
    ['by its width and its height where it says no viewBox', 'width="100" height="50"', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 1 + 1 + 20],
    ['by its viewBox where it says both', 'width="1" height="1" viewBox="0,0,10 , 10"', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 1 + 1 + 102],
    ['by its viewBox, whatever a viewBox under a prefix says after it: that one is nothing to a browser', 'xmlns:x="urn:x" viewBox="0 0 10 10" x:viewBox="0 0 8192 8192"', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 1 + 1 + 102],
    ['by its width and its height, whatever sides under a prefix say after them', 'xmlns:x="urn:x" width="100" height="50" x:width="8192" x:height="8192"', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 1 + 1 + 20],
    ['not where it says no box', '', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 'hidden'],
    ['not where it says one side alone', 'width="100"', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 'hidden'],
    ['not where a number of its viewBox ends in a point, which a browser does not take', 'viewBox="0 0 10. 10."', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 'hidden'],
    ['not where its viewBox has a side of nothing', 'viewBox="0 0 0 10"', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 'hidden'],
    ['not where its viewBox says a fifth thing', 'viewBox="0 0 10 10 10"', '<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 'hidden'],
    ['not by its width and height where a style may give it others', 'width="100" height="50"', '<style>svg{width:1px}</style><path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>', 'hidden'],
  ])('reads the own box of a picture whose stroke keeps its width beside a dash: %s', (_, box, inside, painted) => {
    expect(paintOf(`<svg xmlns="http://www.w3.org/2000/svg" ${box}>${inside}</svg>`, () => 0)).toBe(painted)
  })

  it.each([
    ['a skew', '<g transform="skewX(89)"><path d="M0 0h10"/></g>'],
    ['a transform that names none', '<g transform="scale(1000"><path d="M0 0h10"/></g>'],
    ['a scale past the last number', '<g transform="scale(1e999)"><path d="M0 0h10"/></g>'],
    ['a transform in a style', '<g style="transform:scale(1000)"><path d="M0 0h10"/></g>'],
    ['a scale in a style sheet', '<style>g{scale:1000}</style><g><path d="M0 0h10"/></g>'],
    ['a zoom in a style sheet', '<style>g{zoom:1000}</style><g><path d="M0 0h10"/></g>'],
    ['an animation of a transform', '<g><animateTransform attributeName="transform" type="scale" to="1000"/><path d="M0 0h10"/></g>'],
    ['an animation that writes a transform into a style', '<g><set attributeName="scale" to="1000"/><path d="M0 0h10"/></g>'],
    ['an animation of the viewBox', '<animate attributeName="viewBox" to="0 0 0.01 0.01"/><path d="M0 0h10"/>'],
    ['an inner svg, which scales by a box of its own', '<svg viewBox="0 0 0.01 0.01"><path d="M0 0h10"/></svg>'],
    ['a symbol', '<symbol id="s" viewBox="0 0 0.01 0.01"><path d="M0 0h10"/></symbol><use href="#s"/>'],
    ['a marker, which scales by the width of a stroke', '<marker id="m"><path d="M0 0h10"/></marker><path d="M0 0h10" marker-end="url(#m)"/>'],
    ['a pattern', '<pattern id="p" width="1" height="1" patternContentUnits="objectBoundingBox"><path d="M0 0h10"/></pattern><rect width="10" height="10" fill="url(#p)"/>'],
    ['a mask, which scales by the box of what wears it', '<mask id="k" maskContentUnits="objectBoundingBox"><path d="M0 0h10"/></mask><rect width="10" height="10" mask="url(#k)"/>'],
    ['a view, which gives the picture another box where an address names it', '<view id="v" viewBox="0 0 0.01 0.01"/><path d="M0 0h10"/>'],
  ])('refuses a picture whose stroke keeps its width beside a dash and %s: how far its outlines are stretched is not in its text', (_, inside) => {
    expect(paints(`<g stroke-dasharray="1" vector-effect="non-scaling-stroke">${inside}</g>`)).toBe('hidden')
  })

  it('takes a view where no stroke keeps its width', () => {
    expect(paints('<view id="v" viewBox="0 0 0.01 0.01"/><path d="M0 0h100" stroke-dasharray="1"/>')).toBe(1 + 1 + 1 + 2)
  })

  it.each([
    ['a pattern of nothing', '@keyframes k{from{stroke-dasharray:0 0}to{stroke-dasharray:100 100}}'],
    ['one length of nothing', '@keyframes k{from{stroke-dasharray:0}to{stroke-dasharray:100 100}}'],
    ['the word for no dash', '@keyframes k{from{stroke-dasharray:none}to{stroke-dasharray:100 100}}'],
    ['a word that takes the pattern from elsewhere', '@keyframes k{from{stroke-dasharray:inherit}to{stroke-dasharray:100 100}}'],
    ['a pattern of nothing, under the older name of keyframes in capitals', '@-WEBKIT-KEYFRAMES k{from{stroke-dasharray:0 0}to{stroke-dasharray:100 100}}'],
    ['a pattern of nothing, in keyframes that stand inside another rule', '@media screen{@keyframes k{from{stroke-dasharray:0 0}to{stroke-dasharray:100 100}}}'],
    ['a pattern of nothing after a comment that holds a brace: the walk does not tell where such keyframes end', '@keyframes k{/* } */from{stroke-dasharray:0 0}to{stroke-dasharray:100 100}}'],
    ['a pattern of nothing in a rule after keyframes in which a quoted text stands, for the same reason', '@keyframes k{from{content:"}"}}.solid{stroke-dasharray:0}.dotted{stroke-dasharray:100 100}'],
    ['a pattern of nothing after a closing brace inside round brackets, which ends no keyframes for a browser', '@keyframes k{from{a:(}});stroke-dasharray:0 0}to{stroke-dasharray:100 100}}'],
    ['a pattern of nothing after a closing brace inside square brackets', '@keyframes k{from{a:[}}];stroke-dasharray:0 0}to{stroke-dasharray:100 100}}'],
    ['a pattern of nothing after a closing brace inside round brackets that a square bracket inside them does not close', '@keyframes k{from{a:([)]}});stroke-dasharray:0 0}to{stroke-dasharray:100 100}}'],
    ['a pattern of nothing after a closing brace inside round brackets that braces inside them do not close', '@keyframes k{from{a:({)}}});stroke-dasharray:0 0}to{stroke-dasharray:100 100}}'],
    ['a pattern of nothing after a closing brace inside round brackets that follow a bracket which closes nothing', '@keyframes k{from{a:)(}});stroke-dasharray:0 0}to{stroke-dasharray:100 100}}'],
  ])('refuses a picture whose keyframes write %s for a dash pattern: on the way to a pattern of dashes a browser draws dashes as short as it likes', (_, sheet) => {
    expect(paints(`<style>line{animation:k 10000000s linear -1s}${sheet}</style><line x2="400"/>`)).toBe('hidden')
  })

  it.each([
    ['before its keyframes', '.solid{stroke-dasharray:0}@keyframes dash{to{stroke-dashoffset:0}}.dotted{stroke-dasharray:2}'],
    ['after its keyframes', '@keyframes frame{from{stroke-dashoffset:0}}@keyframes dash{to{stroke-dashoffset:0}}.solid{stroke-dasharray:0}.dotted{stroke-dasharray:2}'],
  ])('takes a style sheet that says a pattern of nothing in a class %s, as a flowchart tool writes it', (_, sheet) => {
    expect(paints(`<style>${sheet}</style><path class="dotted" d="M0 0h100"/>`)).toBe(1 + 1 + 1 + 1)
  })

  it.each([
    ['a rule', '<style>line{stroke-dasharray:0;animation:k 10000000s linear -1s}@keyframes k{to{stroke-dasharray:100 100}}</style><line x2="400"/>'],
    ['a rule after the keyframes, which say the pattern in their middle alone', '<style>@keyframes k{50%{stroke-dasharray:100 100}}line{stroke-dasharray:0,0;animation:k 10000000s linear -1s}</style><line x2="400"/>'],
    ['the own style of a shape', '<style>line{animation:k 10000000s linear -1s}@keyframes k{to{stroke-dasharray:100 100}}</style><line x2="400" style="stroke-dasharray:0 0"/>'],
    ['an attribute of a shape', '<style>line{animation:k 10000000s linear -1s}@keyframes k{to{stroke-dasharray:100 100}}</style><line x2="400" stroke-dasharray="0"/>'],
    ['a class after keyframes that say both their ends: the walk does not read which ends keyframes say', '<style>@keyframes dash{from{stroke-dasharray:1,150}to{stroke-dasharray:90,150}}.solid{stroke-dasharray:0}.dotted{stroke-dasharray:2}</style><path class="dotted" d="M0 0h100"/>'],
    ['a rule beside keyframes whose one end stands after a closing brace inside brackets', '<style>line{stroke-dasharray:0 0;animation:k 10000000s linear -1s}@keyframes k{to{a:[}}];stroke-dasharray:100 100}}</style><line x2="400"/>'],
  ])('refuses a picture that says a pattern of nothing in %s beside keyframes that write a dash pattern: where they say one end alone a browser draws the way from the shape\'s own pattern', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it('takes the word for no dash beside keyframes that write a dash pattern at one end: a browser draws no way from it', () => {
    expect(paints('<style>line{stroke-dasharray:none;animation:k 10s linear -1s}@keyframes k{to{stroke-dasharray:100 100}}</style><line x2="400"/>')).toBe(1 + 1 + 1)
  })

  it.each([
    ['round brackets inside round ones', '@keyframes turn{from{transform:rotate(0deg)}to{transform:translate(calc(1px + 2px), 0) rotate(360deg)}}', 8],
    ['square brackets inside round ones', '@keyframes grow{to{grid-template-columns:repeat(2, [edge] 1fr)}}', 0],
    ['a bracket that closes nothing', '@keyframes fade{to{opacity:1)}}', 0],
  ])('takes a style sheet that says a pattern of nothing in a class after keyframes that hold %s and close them: a browser ends the keyframes where the walk does', (_, keyframes, swept) => {
    // The first's keyframes write a transform: its one piece then weighs as if it swept the picture.
    expect(paints(`<style>${keyframes}.solid{stroke-dasharray:0}.dotted{stroke-dasharray:2}</style><path class="dotted" d="M0 0h100"/>`)).toBe(1 + 1 + 1 + 1 + swept)
  })

  /** A transition of the dash pattern that is a hundredth of its way at the first moment, and a `set` that writes a pattern of dashes at that moment. */
  const MOVES = 'transition:stroke-dasharray 1000s linear -10s'
  const WRITES = '<set attributeName="stroke-dasharray" to="4000 4000"/>'

  it.each([
    ['a `set` writes a pattern over it', `<line x2="400" stroke-dasharray="0 0" style="${MOVES}">${WRITES}</line>`],
    ['an `animate` writes a pattern over it', `<line x2="400" stroke-dasharray="0 0" style="${MOVES}"><animate attributeName="stroke-dasharray" values="4000 4000;4000 4000" dur="1s"/></line>`],
    ['a class says the pattern and a rule of a style sheet the transition', `<style>line{${MOVES}}.none{stroke-dasharray:0 0}</style><line class="none" x2="400">${WRITES}</line>`],
    ['a group says both', `<g stroke-dasharray="0 0" style="${MOVES}">${WRITES}<line x2="400"/></g>`],
  ])('refuses a picture that says a pattern of nothing beside a transition, where %s: on the way from it to a pattern of dashes a browser draws dashes as short as the delay says', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it.each([
    ['a pattern of dashes: a browser draws a pattern between the two', 'stroke-dasharray="20 20"'],
    ['no pattern at all: a browser draws no way from there', ''],
    ['the word for no dash', 'stroke-dasharray="none"'],
  ])('takes a transition of the dash pattern from %s', (_, pattern) => {
    expect(paints(`<line x2="400" ${pattern} style="${MOVES}">${WRITES}</line>`)).toBe(1 + 1 + 1)
  })

  it.each([
    ['its own style gives a shape', '<rect width="4" height="38" style="all:inherit"/>'],
    ['a rule of a style sheet gives a shape', '<style>rect{all:inherit}</style><rect width="4" height="38"/>'],
    ['its own style gives a shape, in capitals and before a mark of weight,', '<rect width="4" height="38" style="ALL : INHERIT !important"/>'],
    ['its own style may give a shape, by a value that the walk does not read,', '<rect width="4" height="38" style="all:var(--none, inherit)"/>'],
    ['its own style may give a shape, behind a comment,', '<rect width="4" height="38" style="all/**/:inherit"/>'],
  ])('refuses a dashed picture in which %s every property of the part around it: the own style of a group may say a size there, which the walk does not follow', (_, shape) => {
    expect(paints(`<g stroke-dasharray="1 1" style="width:380px;height:38px">${shape}</g>`)).toBe('hidden')
  })

  it.each(['unset', 'initial', 'revert', 'revert-layer'])('takes a dashed shape whose own style says `all:%s`: the word takes every size from the shape and gives it none', (word) => {
    expect(paints(`<rect width="4" height="38" style="all:${word}" stroke-dasharray="1 1"/>`)).toBe(1 + 1 + 2)
  })

  it.each([
    ['a symbol wider', '<symbol id="wide"><line x2="100%" stroke-dasharray="100 100"/></symbol>', 'width="1000%"'],
    ['an svg wider', '<svg id="wide"><line x2="100%" stroke-dasharray="100 100"/></svg>', 'width="1000%"'],
    ['a symbol taller', '<symbol id="wide"><line y2="100%" stroke-dasharray="100 100"/></symbol>', 'height="100.5%"'],
  ])('refuses a dashed picture in which a `use` draws %s than a hundred percent of the box around it: a percent inside is then of a box wider than any that the picture names', (_, drawn, side) => {
    expect(paints(`<defs>${drawn}</defs><use href="#wide" ${side}/>`)).toBe('hidden')
  })

  it('weighs what a `use` of a hundred percent draws as it weighs what a `use` that says no side draws', () => {
    const drawn = '<defs><symbol id="wide"><line x2="100%" stroke-dasharray="100 100"/></symbol></defs>'
    expect(paints(`${drawn}<use href="#wide" width="100%" height="100%"/>`)).toBe(paints(`${drawn}<use href="#wide"/>`))
    expect(paints(`${drawn}<use href="#wide"/>`)).toBeTypeOf('number')
  })

  it('takes the everyday flowchart, whose style sheet says a pattern of nothing in a class after its keyframes', () => {
    const flowchart = EVERYDAY_PICTURES['a Mermaid flowchart with dotted edges']
    expect(flowchart.indexOf('stroke-dasharray:0;')).toBeGreaterThan(flowchart.indexOf('@keyframes'))
    expect(paintOf(flowchart, () => 0)).toBeTypeOf('number')
  })

  it.each([
    ['says no box of its own', '', 'hidden'],
    ['says one side alone', 'width="100"', 'hidden'],
    ['says both sides in percent', 'width="100%" height="100%"', 'hidden'],
    ['says both sides in a length where a style may give it others', 'width="100" height="100" style="width:100%"', 'hidden'],
    ['says a viewBox that a browser does not take', 'viewBox="0 0 0 100"', 'hidden'],
    ['says a viewBox: a percent in it is of that box', 'viewBox="0 0 100 100"', 1 + 1 + 40],
    ['says both sides in a length: a percent in it is of that box', 'width="100" height="100"', 1 + 1 + 40],
    ['says sides with a point and no digit after it, which a browser does not take', 'width="100." height="100."', 'hidden'],
    ['says sides below nothing, which a browser does not take', 'width="-100" height="-100"', 'hidden'],
    ['says one side that a browser takes and one that it does not', 'width="100" height="100.px"', 'hidden'],
    ['says both sides in a length beside a style that takes every property away: a browser keeps the sides that the attributes say', 'width="100" height="100" style="all:unset"', 1 + 1 + 40],
    ['says both sides as a browser takes them, with a sign, a point and a power of ten', 'width="+100.0" height="1e2"', 1 + 1 + 40],
  ])('weighs a dashed line of a hundred percent in a picture that stands inside another only where the picture has a box of its own: it %s', (_, box, painted) => {
    const inside = `<svg xmlns="http://www.w3.org/2000/svg" ${box}><line x2="100%" stroke-dasharray="2.5 2.5"/></svg>`
    const work: PaintWork = { steps: 0 }
    expect(paintOf(svg(`<image width="100000" height="100000" href="${INNER}"/>`), () => paintOf(inside, () => 0, work), work)).toBe(painted === 'hidden' ? 'hidden' : 1 + 1 + (painted as number))
  })

  it('takes a picture that says no box of its own where it is the outermost, and inside another where it says no dash', () => {
    const work: PaintWork = { steps: 0 }
    expect(paintOf('<svg xmlns="http://www.w3.org/2000/svg"><line x2="100%" stroke-dasharray="2.5 2.5"/></svg>', () => 0)).toBe(1 + 1 + 40)
    expect(paintOf(svg(`<image href="${INNER}"/>`), () => paintOf('<svg xmlns="http://www.w3.org/2000/svg"><line x2="100%"/></svg>', () => 0, work), work)).toBe(1 + 1 + 1 + 1)
  })

  it('refuses a picture inside a picture whose stroke keeps its width beside a dash: it is drawn into whatever box the other gives it', () => {
    const kept = svg('<path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>')
    const work: PaintWork = { steps: 0 }
    expect(paintOf(kept, () => 0)).toBe(1 + 1 + 102)
    expect(paintOf(svg(`<image href="${INNER}"/>`), () => paintOf(kept, () => 0, work), work)).toBe('hidden')
    // Once the picture inside has answered, the one around it is the outermost again.
    expect(paintOf(svg(`<image href="${INNER}"/><path d="M0 0h10" stroke-dasharray="1" vector-effect="non-scaling-stroke"/>`), () => 2, { steps: 0 })).toBe(1 + 1 + 2 + 1 + 102)
  })

  it.each([
    ['the patterns of its values', '<path d="M0 0h10"><animate attributeName="stroke-dasharray" values="1,200;89,200"/></path>', 1 + 1 + 1],
    ['the shortest of them, a blank and a last semicolon being nothing', '<path d="M0 0h1000"><animate attributeName="stroke-dasharray" values="50;5 5; 20 20 ;"/></path>', 1 + 1 + 1 + 5],
    ['the shortest of them and of the pattern that the outline says itself', '<path d="M0 0h1000" stroke-dasharray="2 2"><animate attributeName="stroke-dasharray" values="50;5 5"/></path>', 1 + 1 + 1 + 12],
    ['the pattern that a set writes at once', '<path d="M0 0h1000"><set attributeName="stroke-dasharray" to="5 5"/></path>', 1 + 1 + 1 + 5],
    ['its values where it says that it adds nothing', '<path d="M0 0h1000"><animate attributeName="stroke-dasharray" values="50;5 5" additive="replace" accumulate="none"/></path>', 1 + 1 + 1 + 5],
    ['and nothing of an animation that writes where the dashes start', '<path d="M0 0h1000" stroke-dasharray="5 5"><animate attributeName="stroke-dashoffset" values="0.001;0"/></path>', 1 + 1 + 1 + 5],
  ])('weighs the dashes that an animation of the pattern writes: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['goes from one pattern to another: it begins from what stands', 'from="5" to="50"'],
    ['goes to a pattern from what stands', 'to="50"'],
    ['goes on by a pattern', 'values="5;50" by="-4.999"'],
    ['adds what it writes to what stands', 'values="5;50" additive="sum"'],
    ['adds what it writes at every round', 'values="5;50" accumulate="sum"'],
    ['says a value of zeros: on the way to it a browser draws dashes as short as it likes', 'values="0 0;50"'],
    ['says a value that is none', 'values="none;50"'],
    ['says a value below nothing', 'values="-1 2;50"'],
    ['says a value in percent', 'values="1%;50"'],
    ['says a value that is reckoned', 'values="calc(1px / 1000);50"'],
  ])('refuses a picture whose animation of the dash pattern %s', (_, written) => {
    expect(paints(`<path d="M0 0h10"><animate attributeName="stroke-dasharray" ${written}/></path>`)).toBe('hidden')
  })

  it.each([
    ['keyframes of a width under a line through stops of which one is above one', '<style>rect{animation:k 1000s linear(1000000,1)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['keyframes of a font size under such a line, and a size in font sizes', '<style>g{font-size:1px;animation:k 1000s linear(1000000,1)}@keyframes k{from{font-size:0px}to{font-size:1px}}</style><g><rect width="1em" height="1em" stroke-dasharray="1 1"/></g>'],
    ['keyframes of a dash pattern under a line through stops of which one is below nothing', '<style>line{animation:k 1000s linear(-0.99999,1)}@keyframes k{from{stroke-dasharray:100 100}to{stroke-dasharray:200 200}}</style><line x2="400"/>'],
    ['a transition from a starting style under such a line', '<style>rect{width:4px;transition:width 1000s linear(1000000,1)}@starting-style{rect{width:0px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['a transition from a starting style, whatever its easing', '<style>rect{width:4px;transition:width 1000s}@starting-style{rect{width:0px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['a transition that the shape says for itself, from a starting style', '<style>@starting-style{rect{width:0px}}</style><rect style="width:4px;transition-duration:1000s" width="4" height="38" stroke-dasharray="1 1"/>'],
    ['500 animations that add what they write to one another', `<style>rect{width:4px;animation:${new Array(500).fill('k 1000s').join(',')};animation-composition:add}@keyframes k{from,to{width:2000px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>`],
    ['a curve whose second number is above one', '<style>rect{animation:k 1000s cubic-bezier(0.3, 1000000, 0.7, 1)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['a curve whose fourth number is below nothing', '<style>rect{animation:k 1000s cubic-bezier(0.3, 0, 0.7, -1000000)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['a curve whose numbers are reckoned', '<style>rect{animation:k 1000s cubic-bezier(0.3, calc(1000000), 0.7, 1)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['a curve of three numbers', '<style>rect{animation:k 1000s cubic-bezier(0.3, 0.5, 0.7)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['a line through stops that stand at places of their own, which a browser draws on past its last stop', '<style>rect{animation:k 1000s linear(0 50%, 1 50.0001%)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['a line through stops whose name is in capitals', '<style>rect{animation:k 1000s LINEAR(1000000,1)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['a line through stops that a variable holds', '<style>rect{--goes:linear(1000000,1);animation:k 1000s var(--goes)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38" stroke-dasharray="1 1"/>'],
    ['720 rects whose width keyframes write under such a line', `<style>rect{animation:k 1000s linear(1000,1)}@keyframes k{from{width:0px}to{width:4px}}</style>${many(720, () => '<rect width="4" height="38" stroke-dasharray="1 1"/>')}`],
    ['720 lines whose dash pattern keyframes write under such a line', `<style>line{animation:k 1000s linear(-0.99999,1)}@keyframes k{from{stroke-dasharray:100 100}to{stroke-dasharray:200 200}}</style>${many(720, () => '<line x2="400"/>')}`],
    ['a line through stops in the own style of a shape', '<style>@keyframes k{from{width:0px}to{width:4px}}</style><rect style="animation:k 1000s linear(1000000,1)" width="4" height="38" stroke-dasharray="1 1"/>'],
  ])('refuses a picture that says a dash beside %s: a style may then draw a size that the text does not say', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it.each([
    ['a word that eases in and out', 'ease-in-out'],
    ['the word of an even pace', 'linear'],
    ['steps', 'steps(4, jump-end)'],
    ['a curve whose second and fourth numbers are from 0 to 1', 'cubic-bezier(0.4, 0, 0.2, 1)'],
    ['a line through stops from 0 to 1 that say no places', 'linear(0, 0.25, 1)'],
  ])('weighs keyframes of a width by the largest that they say where the easing is %s: it stays between the two', (_, easing) => {
    expect(paints(`<style>rect{animation:k 2s ${easing} infinite}@keyframes k{from{width:0px}to{width:400px}}</style><rect width="4" height="38" stroke-dasharray="4 6"/>`)).toBe(1 + 1 + 1 + 4)
  })

  it('takes a spinner whose keyframes write the dash under a curve that stays between its ends', () => {
    const spinner = EVERYDAY_PICTURES['a spinner whose dash the keyframes of a style sheet write']
    expect(spinner).toContain('ease-in-out')
    expect(paintOf(spinner.replace('ease-in-out', 'cubic-bezier(0.4, 0, 0.2, 1)'), () => 0)).toBe(3)
  })

  it('takes a transition where no style sheet says what it begins from, a starting style where nothing says a transition, and an easing that leaves its ends where the picture says no dash', () => {
    expect(paints('<style>rect{width:400px;transition:width 2s}</style><rect width="4" height="38" stroke-dasharray="4 6"/>')).toBe(1 + 1 + 1 + 4)
    expect(paints('<style>rect{width:400px}@starting-style{rect{width:0px}}</style><rect width="4" height="38" stroke-dasharray="4 6"/>')).toBe(1 + 1 + 1 + 4)
    expect(paints('<style>rect{animation:k 1000s linear(1000000,1)}@keyframes k{from{width:0px}to{width:4px}}</style><rect width="4" height="38"/>')).toBe(1 + 1 + 1)
  })

  it('refuses an animation whose values stand before it says that it writes the dash pattern: they are read after the name', () => {
    expect(paints('<path d="M0 0h10"><animate values="5;50" attributeName="stroke-dasharray"/></path>')).toBe('hidden')
  })

  it.each([
    ['says no viewBox: its box is what the HTML around it gives it', 'width="100%" height="100%"', 'hidden'],
    ['says no viewBox, whatever sizes it says: a style of the HTML may give it others', 'width="10" height="10"', 'hidden'],
    ['says a viewBox that a browser does not take', 'viewBox="0 0 0 10" width="100%" height="100%"', 'hidden'],
    ['says a viewBox under a prefix alone: that one is nothing to a browser', 'xmlns:x="urn:x" x:viewBox="0 0 400 300" width="100%" height="100%"', 'hidden'],
    ['says a viewBox: a percent in it is of a box that the picture names', 'viewBox="0 0 400 300" width="100%" height="100%"', 1 + 1 + 1 + 1 + 1 + 81],
  ])('weighs a dashed shape in an svg that stands in a box of HTML only where the svg has a box of its own: it %s', (_, box, painted) => {
    expect(paints(`<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml" style="width:1000000px;height:1000000px"><svg xmlns="http://www.w3.org/2000/svg" ${box}><rect width="100%" height="100%" stroke-dasharray="5 5"/></svg></div></foreignObject>`)).toBe(painted)
  })

  it('takes an svg without a viewBox in a box of HTML where the picture says no dash', () => {
    expect(paints(`<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml" style="width:1000000px;height:1000000px"><svg xmlns="http://www.w3.org/2000/svg" width="100%"><rect width="100%" height="1"/></svg></div></foreignObject>`)).toBe(1 + 1 + 1 + 1 + 1)
  })

  it('takes a style sheet that sizes a box, a moving size and a moving box where the picture says no dash', () => {
    expect(paints('<style>rect{width:50px}</style><rect height="1"/><circle r="1"><animate attributeName="r" values="1;9"/></circle>')).toBe(5)
    expect(paints('<set attributeName="viewBox" to="0 0 450000 450000"/><rect width="100%" height="100%"/>')).toBe(3)
  })

  it.each([
    ['a dash and a dot: by the dot and a gap, not by the average of the four', '<path d="M0 0h1000" stroke-dasharray="8 3 2 3"/>', 1 + 1 + 10],
    ['three lengths, which a browser lays out twice over: by the least two that follow one another', '<path d="M0 0h1000" stroke-dasharray="9 1 5"/>', 1 + 1 + 8],
    ['the last length with the first', '<path d="M0 0h1000" stroke-dasharray="2 9 9 3"/>', 1 + 1 + 10],
    ['199 short lengths and one gap of a million million: by the short ones', `<path d="M0 0h1000" stroke-dasharray="${'1 '.repeat(199)}1e12"/>`, 1 + 1 + 25],
  ])('weighs a pattern of several lengths by its densest part: %s', (_, inside, painted) => {
    expect(paints(inside)).toBe(painted)
  })

  it.each([
    ['a rect', '<rect width="900000" height="1" x:width="0" stroke-dasharray="1"/>', 1 + 1 + 1 + 45_000],
    ['a circle', '<circle r="2000" x:r="0" stroke-dasharray="1"/>', 1 + 1 + 1 + 315],
    ['a line', '<line x2="40000" x:x2="0" stroke-dasharray="1"/>', 1 + 1 + 1 + 1_000],
  ])('reads the size of %s from the attribute without a prefix: one under a prefix is nothing to a browser', (_, shape, painted) => {
    expect(paints(`<g xmlns:x="urn:x">${shape}</g>`)).toBe(painted)
  })

  it('takes a shape of a drawing tool, with its attributes under prefixes beside its sizes, as before', () => {
    expect(paints('<rect width="200" height="300" inkscape:label="box" sodipodi:insensitive="true" stroke-dasharray="4 6"/>')).toBe(1 + 1 + 5)
  })

  it.each([
    ['243 copies of an outline of 27,000 dashes', DASHED_COPIES],
    ['the same outlines, dashed by the group around them', svg(`<g stroke-dasharray="1.85">${many(243, () => `<path d="${rowsOf(100, 1_000)}"/>`)}</g>`)],
    ['the same outlines, dashed by a rule of a style sheet', svg(`<style>path{stroke-dasharray:1.85px}</style>${many(243, () => `<path d="${rowsOf(100, 1_000)}"/>`)}`)],
    ['243 short outlines that each say a length of 100,000 for themselves', svg(many(243, () => '<path d="M0 0h1" pathLength="100000" stroke-dasharray="1.85"/>'))],
    ['one dashed outline that 243 uses copy', svg(`<defs><path id="p" d="${rowsOf(100, 1_000)}" stroke-dasharray="1.85"/></defs>${many(243, () => '<use href="#p"/>')}`)],
    ['one outline of a million dashes', svg(`<path d="${rowsOf(100, 1_000)}" stroke-dasharray="0.05"/>`)],
    ['27,000 outlines of 199 units under 199 short lengths and one long gap', svg(`<path d="${rowsOf(27_000, 199)}" stroke-dasharray="${'1 '.repeat(199)}1e30"/>`)],
    ['nine dashed rects whose width a prefixed attribute seems to take away', svg(`<g xmlns:x="urn:x">${many(9, () => '<rect width="900000" height="1" x:width="0" stroke-dasharray="1"/>')}</g>`)],
    ['eight small rects to which a style sheet gives a width of a million', SIZED_BY_A_SHEET],
    ['eight small circles to which a style sheet gives a round of half a million', ROUND_BY_A_SHEET],
    ['eight rects of one font size in width where the font size is a million', SIZED_BY_A_FONT],
    ['a rect to which its own style gives a size of a million along the line of writing', svg('<rect width="20" height="20" style="inline-size:1000000px" stroke-dasharray="1 1"/>')],
    ['720 rects to which a style sheet gives a size of 4,000 along the line of writing and across it', svg(`<style>rect{inline-size:4000px;block-size:4000px}</style>${many(720, () => '<rect width="20" height="20" stroke-dasharray="1 1"/>')}`)],
    ['a rect of one font size in width where the property that says a font size among other things says a million', svg('<style>g{font:1000000px serif}</style><g><rect width="1em" height="1" stroke-dasharray="1"/></g>')],
    ['an outline of 100,000 units in a box of ten whose stroke keeps its width', DASHES_IN_PIXELS],
    ['an outline of 10,000 units whose dash an animation writes down to a thousandth', DASH_BY_AN_ANIMATION],
    ['eight rects of a hundred percent of a box of a million', PERCENT_OF_A_HUGE_BOX],
  ])('refuses %s', (_, picture) => {
    expect(paintOf(picture, () => 0)).toBe('paints-too-much')
  })

  it('takes a chart with a hundred dashed grid lines, a map with dashed borders of 3,000 corners, and the most dashes that the bound leaves', () => {
    expect(paints(`<g stroke-dasharray="4 4">${many(100, (at) => `<line x1="0" y1="${at * 5}" x2="320" y2="${at * 5}"/>`)}</g>`)).toBe(1 + 1 + 100 * (1 + 2))
    const border = `M0 0${many(3_000, (at) => `l${at % 2 === 0 ? '3 4' : '4 -3'}`)}`
    // Each border weighs 83 for its dashes and 60 for its 6,002 numbers, in a picture as wide as the map; the outline of 300 numbers three.
    const map = (inside: string) => paintOf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100000 100000">${inside}</svg>`, () => 0)
    expect(map(`<path d="${border}" stroke-dasharray="6 3"/><path d="${border}" stroke-dasharray="6 3"/>`)).toBe(1 + 2 * (1 + 83 + 60))
    // Each of the hundred rows crosses the picture of ten units under a stroke of a tenth, with its two ends: 19.5 squares together, 78.
    expect(paints(`<path d="${rowsOf(100, 1_000)}" stroke-dasharray="0.0501"/>`)).toBe(1 + 1 + 49_900 + 3 + 78)
  })
})

describe('a count that cannot be compared with its bound', () => {
  const dashes = '<path d="M0 0h1000000" stroke-dasharray="0.5"/>'
  const past = '1e999'

  it.each([
    ['in the viewBox, beside a size', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${past} 1"><rect width="5" height="5" stroke-dasharray="1"/>${dashes}</svg>`, 'paints-too-much'],
    ['as the width and the height of the picture, beside a size', `<svg xmlns="http://www.w3.org/2000/svg" width="${past}" height="${past}"><rect width="5" height="5" stroke-dasharray="1"/>${dashes}</svg>`, 'hidden'],
    ['at both ends of a line', svg(`<line x1="${past}" x2="${past}" stroke-dasharray="1"/>${dashes}`), 'hidden'],
    ['twice in a path', svg(`<path d="M${past} 0H${past}" stroke-dasharray="1"/>${dashes}`), 'paints-too-much'],
    ['twice in a list of points', svg(`<polyline points="${past},0 ${past},0 0,0" stroke-dasharray="1"/>${dashes}`), 'paints-too-much'],
    ['in steps of a path that add up past the largest number', svg(`<path d="M0 0h1e308h1e308h1e308" stroke-dasharray="1e308"/>${dashes}`), 'paints-too-much'],
  ])('refuses two million dashes beside a number that is written past the largest that a program holds, %s', (_, picture, refused) => {
    expect(paintOf(picture, () => 0)).toBe(refused)
  })

  it.each([
    ['a million copies', copiesOfCopies(6)],
    ['a blend on 12,500 shapes', BLEND_BY_STYLE],
    ['60,000 letters on a path', LETTERS_ON_A_PATH],
  ])('refuses %s beside such a number in a dashed line: no weight of the count is switched off', (_, picture) => {
    expect(paintOf(picture.replace('</svg>', `<line x1="${past}" x2="${past}" stroke-dasharray="1"/></svg>`), () => 0)).toBeTypeOf('string')
  })

  it('reads no number that is written past the largest: an outline ends there, as a browser draws it to its first fault', () => {
    expect(paints(`<path d="M0 0h1000H${past}h1000000" stroke-dasharray="5 5"/>`)).toBe(1 + 1 + 5)
  })

  it('refuses a picture where what a picture inside it paints is not a number', () => {
    expect(paintOf(svg(`<image href="${INNER}"/>`), () => Number.NaN)).toBe('paints-too-much')
  })
})

describe('made pictures of copies', () => {
  it.each([4, 5, 6, 10])('refuses ten copies of ten, %i levels deep', (levels) => {
    expect(paintOf(copiesOfCopies(levels), () => 0)).toBe('paints-too-much')
  })

  it('reckons three levels: 1,000 squares', () => {
    expect(paintOf(copiesOfCopies(3), () => 0)).toBe(6799)
  })

  it('reckons each part once: ten levels of two copies in fewer than 200 steps', () => {
    PAINT_BOUNDS.steps = 200
    const levels = many(10, (at) => `<g id="l${at + 1}"><use href="#l${at}"/><use href="#l${at}"/></g>`)
    expect(paints(`<g id="l0"><rect/></g>${levels}<use href="#l10"/>`)).toBe(15321)
  })

  it('refuses what takes more steps than the reckoning has', () => {
    PAINT_BOUNDS.steps = 20
    expect(paints(many(30, () => '<rect clip-path="url(#none)"/>'))).toBe('paints-too-much')
  })

  it('follows 40,000 copies, each of the next, without a call that calls itself', () => {
    expect(paints(many(40_000, (at) => `<use id="u${at}" href="#u${at + 1}"/>`))).toBe('paints-too-much')
  })

  it.each([
    ['a clip path on the shapes of a clip path', (at: number) => `<clipPath id="l${at + 1}">${many(10, () => `<rect clip-path="url(#l${at})"/>`)}</clipPath>`, '<rect clip-path="url(#l5)"/>'],
    ['a marker in a marker', (at: number) => `<marker id="l${at + 1}">${many(10, () => `<path marker-start="url(#l${at})"/>`)}</marker>`, '<path marker-start="url(#l5)"/>'],
    ['a pattern in a pattern', (at: number) => `<pattern id="l${at + 1}">${many(10, () => `<rect fill="url(#l${at})"/>`)}</pattern>`, '<rect fill="url(#l5)"/>'],
    ['a mask in a mask', (at: number) => `<mask id="l${at + 1}">${many(10, () => `<rect mask="url(#l${at})"/>`)}</mask>`, '<rect mask="url(#l5)"/>'],
    ['an feImage of a shape that wears a filter', (at: number) => `<filter id="l${at + 1}">${many(10, () => `<feImage href="#e${at}"/>`)}</filter><rect id="e${at + 1}" filter="url(#l${at + 1})"/>`, '<rect filter="url(#l5)"/>'],
  ])('refuses five levels of %s', (_, level, last) => {
    expect(paints(`<defs><rect id="e0"/><g id="l0"><rect/></g>${many(5, level)}</defs>${last}`)).toBe('paints-too-much')
  })

  it('refuses many shapes that each wear one large part', () => {
    const part = many(300, () => '<rect/>')
    expect(paints(`<pattern id="p">${part}</pattern>${many(300, () => '<rect fill="url(#p)"/>')}`)).toBe('paints-too-much')
    expect(paints(`<clipPath id="c">${part}</clipPath>${many(100, () => '<rect clip-path="url(#c)"/>')}`)).toBe(1 + 301 + 100 * 302)
  })

  it('refuses a copy whose address an animation sets', () => {
    expect(paints('<g id="big"><rect/><rect/><rect/></g><use href="#none"><set attributeName="href" to="#big"/></use>')).toBe(15)
    expect(paintOf(copiesOfCopies(6).replace('<use href="#l6"/>', '<use href="#l0"><set attributeName="href" to="#l6"/></use>'), () => 0)).toBe('paints-too-much')
    expect(paintOf(copiesOfCopies(6).replace('<use href="#l6"/>', '<use id="u" href="#l0"/><animate href="#u" attributeName="href" values="#l0;#l6"/>'), () => 0)).toBe('paints-too-much')
  })
})

describe('a name that is written in another way', () => {
  it.each([
    ['an id with a numbered reference', '<g id="&#108;5"><rect/></g><use href="#l5"/>'],
    ['an address with a numbered reference', '<g id="l5"><rect/></g><use href="#&#x6c;5"/>'],
    ['an address with a tab and a line break', '<g id="l5"><rect/></g><use href="#l&#9;&#10;5"/>'],
    ['a url( with a numbered reference', '<g id="l5"><rect/></g><rect clip-path="&#117;rl(#l5)"/>'],
    ['a url( with an escape of a style', '<g id="l5"><rect/></g><rect style="clip-path:u\\72 l(#l5)"/>'],
    ['an id with an escape of a style', '<g id="l5"><rect/></g><rect style="clip-path:url(#\\6c 5)"/>'],
    ['an id and an address with a line break written as itself, which is a space', '<g id="l\n5"><rect/></g><use href="#l 5"/>'],
    ['an address with a tab written as itself, for an id with a space', '<g id="l 5"><rect/></g><use href="#l\t5"/>'],
    ['an address with a return and its line feed, which are one space', '<g id="l 5"><rect/></g><use href="#l\r\n5"/>'],
    ['a quoted url( with a line break written as itself', '<g id="l 5"><rect/></g><rect clip-path="url(\'#l\n5\')"/>'],
    ['a quoted url( in a style with a line break written as itself', '<g id="l 5"><rect/></g><rect style="clip-path:url(\'#l\n5\')"/>'],
    ['a quoted url( with a blank at its end', '<g id="l5"><rect/></g><rect clip-path="url(\'#l5 \')"/>'],
    ['an escape of zero, which is the mark of a character that cannot be read', '<g id="l\ufffd5"><rect/></g><rect style="clip-path:url(#l\\0 5)"/>'],
    ['an escape of a number past the last character, which is that mark too', '<g id="l\ufffd5"><rect/></g><rect style="clip-path:url(#l\\110000 5)"/>'],
    ['an escape of the first surrogate, which is that mark too', '<g id="l\ufffd5"><rect/></g><rect style="clip-path:url(#l\\d800 5)"/>'],
    ['an escape of the last surrogate, which is that mark too', '<g id="l\ufffd5"><rect/></g><rect style="clip-path:url(#l\\dfff 5)"/>'],
    ['an escape of the characters on both sides of the surrogates, which are themselves', '<g id="l\ud7ff\ue0005"><rect/></g><rect style="clip-path:url(#l\\d7ff \\e000 5)"/>'],
    ['an escape of six digits and a blank, with a seventh digit that is a letter of the name', '<g id="lA15"><rect/></g><rect style="clip-path:url(#l\\000041 15)"/>'],
  ])('is read as a browser reads it: %s', (_, inside) => {
    expect(paints(inside)).toBe(6)
  })

  it.each([
    ['an escape of a surrogate', '#f\\d800 '],
    ['an escape of a surrogate in capitals, without a blank after it', '#f\\00DBFF'],
  ])('refuses 2,000 shapes that wear a blur whose address is written with %s, as it refuses them by the plain address', (_, address) => {
    const worn = (written: string): string => `<filter id="f\ufffd"><feGaussianBlur stdDeviation="2"/></filter>${`<rect style="filter:url(${written})"/>`.repeat(2_000)}`
    expect(paints(worn('#f\ufffd'))).toBe('paints-too-much')
    expect(paints(worn(address))).toBe('paints-too-much')
  })

  it('keeps a line break that a number writes in an id: it is not the id with a space', () => {
    expect(paints('<g id="l&#10;5"><rect/></g><use href="#l 5"/>')).toBe(4)
  })

  it.each([
    ['an address behind a text of the DOCTYPE', '<use href="&part;"/>'],
    ['an id behind a text of the DOCTYPE', '<g id="&part;"/>'],
    ['a fill behind a text of the DOCTYPE', '<rect fill="&part;"/>'],
    ['a style behind a text of the DOCTYPE', '<rect style="&part;"/>'],
    ['a style sheet behind a text of the DOCTYPE', '<style>&part;</style>'],
    ['an address with a percent sign', '<g id="l5"/><use href="#l%35"/>'],
    ['a url( with a percent sign', '<g id="l5"/><rect clip-path="url(#l%35)"/>'],
    ['a style sheet with a percent sign', '<g id="l5"/><style>rect{clip-path:url(#l%35)}</style>'],
    ['a url( whose escape makes a bracket of the id', '<g id="l)5"/><rect style="clip-path:url(#l\\)5)"/>'],
    ['a url( whose escape makes a quote of the id', '<g id="l5"/><rect style=\'clip-path:url("#l\\"5")\'/>'],
    ['a url( whose escape makes a space of the id', '<g id="l 5"/><rect style="clip-path:url(#l\\20 5)"/>'],
    ['a style sheet whose escape makes a space of the id', '<g id="l 5"/><style>.a{clip-path:url(#l\\ 5)}</style>'],
    ['a url( that the stroke of an escape ends, at the end of a style', '<g id="l5"/><rect style="clip-path:url(#l5\\"/>'],
    ['a quoted url( that the stroke of an escape ends, at the end of a style', '<g id="l5"/><rect style="clip-path:url(\'#l5\\"/>'],
    ['a url( that the stroke of an escape ends, at the end of a style sheet', '<g id="l5"/><style>rect{clip-path:url(#l5\\</style>'],
    ['an animation that writes a class', '<rect><set attributeName="class" to="k5"/></rect>'],
    ['an animation that writes an id', '<rect><set attributeName="id" to="one"/></rect>'],
  ])('refuses a picture that hides a name: %s', (_, inside) => {
    expect(paints(inside)).toBe('hidden')
  })

  it('reads nothing into the stroke of an escape that ends a value which names no part', () => {
    expect(paints('<rect style="fill:red\\"/>')).toBe(2)
  })

  it('lets a namespace and the extensions that a part asks for stand behind a text of the DOCTYPE', () => {
    expect(paintOf('<svg xmlns="&ns_svg;" xmlns:i="&ns_ai;"><foreignObject requiredExtensions="&ns_ai;"/></svg>', () => 0)).toBe(2)
  })

  it.each([
    ['<?xml version="1.0" encoding="UTF-8"?>', 2],
    ["<?xml version='1.0' encoding='windows-1252' standalone='no'?>", 2],
    ['<?xml version="1.0"?>', 2],
    ['<?xml version="1.0" encoding="ISO-2022-JP"?>', 'encoding'],
    ['<?xml version="1.0" encoding="UTF-7"?>', 'encoding'],
    ['<?xml-stylesheet type="text/css" href="style.css"?>', 2],
    ['<?xml-stylesheet type="text/css" href="data:text/css,rect%7Bfill:url(%23l5)%7D"?>', 'hidden'],
    ['<?xml-stylesheet type="text/css" href="#sheet"?>', 'hidden'],
    ['<?xml\nversion="1.0" encoding="ISO-2022-JP"?>', 'encoding'],
    ['<?xml version="1.0" ENCODING="utf-8" encoding="ISO-2022-JP"?>', 'encoding'],
    ['<?xml-stylesheet encoding="ISO-2022-JP" href="style.css"?>', 'encoding'],
    ['<?mso-application progid="Word.Document" encoding="ISO-2022-JP"?>', 2],
  ])('reads an instruction for what it hides: %s', (first, painted) => {
    expect(paintOf(`${first}${svg('<rect/>')}`, () => 0)).toBe(painted)
  })
})

describe('an address inside a picture', () => {
  it.each([
    ['an image', `<image href="${INNER}"/>`],
    ['an image, by a prefixed address in capitals', `<image xlink:href="DATA:Image/SVG+XML;base64,AAAA"/>`],
    ['an address with a tab', `<image href="da&#9;ta:image/svg+xml;base64,AAAA"/>`],
    ['an address with numbered references', `<image href="d&#97;ta:image/svg+xml;base64,AAAA"/>`],
    ['an feImage', `<feImage href="${INNER}"/>`],
    ['HTML in a foreign object', `<foreignObject><img xmlns="http://www.w3.org/1999/xhtml" src="${INNER}"/></foreignObject>`.replace('<foreignObject>', '').replace('</foreignObject>', '')],
  ])('is one more picture where it is the whole of a value: %s', (_, inside) => {
    const inner = vi.fn(() => 7)
    expect(paintOf(svg(inside), inner)).toBe(9)
    expect(inner).toHaveBeenCalledExactlyOnceWith(INNER.replace('data', inside.includes('DATA') ? 'DATA' : 'data').replace('image/svg+xml', inside.includes('DATA') ? 'Image/SVG+XML' : 'image/svg+xml'), 'nothing')
  })

  it.each([
    ['a part', '#part'],
    ['a view', '#svgView(viewBox(0,0,450000,450000))'],
  ])('hides what the picture draws where it names %s of the picture behind a "#": a browser draws another box than the text says', (_, behind) => {
    const inner = vi.fn(() => 7)
    expect(paintOf(svg(`<use href="${INNER}${behind}"/>`), inner)).toBe('hidden')
    expect(paintOf(svg(`<image href="${INNER}${behind}"/>`), inner)).toBe('hidden')
    expect(inner).not.toHaveBeenCalled()
  })

  it('is handed on without a "#" that nothing follows', () => {
    const inner = vi.fn(() => 7)
    expect(paintOf(svg(`<image href="${INNER}# "/>`), inner)).toBe(9)
    expect(inner).toHaveBeenCalledExactlyOnceWith(INNER, 'nothing')
  })

  it('paints once more for every copy of the part that holds it', () => {
    expect(paintOf(svg(`<g id="a"><image href="${INNER}"/></g><use href="#a"/><use href="#a"/>`), () => 10)).toBe(39)
  })

  it('refuses the picture for the reason that the picture inside it is refused', () => {
    expect(paintOf(svg(`<image href="${INNER}"/>`), () => 'too-many' as const)).toBe('too-many')
  })

  it.each([
    ['a PNG', '<image href="data:image/png;base64,AAAA"/>', 1, 'nothing'],
    ['a JPEG, a GIF and a WebP in one list', '<img srcset="data:image/jpeg;base64,AAAA 1x, data:image/gif;base64,AAAA 2x, data:IMAGE/WebP;base64,AAAA 3x"/>', 3, 'nothing'],
    ['a font in a style sheet', '<style>@font-face{font-family:f;src:url(data:font/woff2;base64,AAAA) format("woff2"),url(data:application/x-font-ttf;base64,AAAA)}</style>', 2, 'font'],
    ['an address without a comma', '<image href="data:image/svg+xml"/>', 0, 'anything'],
    ['a word that ends in "data:"', '<text aria-label="metadata: version 2, draft"/>', 0, 'anything'],
    ['a label that says "data:"', '<g id="Data: sales, 2024" aria-label="The data: Q1, Q2"/>', 2, 'anything'],
    ['an address without a type, which a browser takes for plain text', '<image href="data:,x" xlink:href="data:;base64,AAAA"/>', 2, 'nothing'],
    ['a photo whose type is written "image/jpg"', '<image href="data:image/jpg;base64,AAAA"/>', 1, 'nothing'],
    ['a photo in the style of a shape', '<rect style="fill:url(data:image/png;base64,AAAA)"/>', 1, 'nothing'],
    ['pictures of six more types that a browser tells by their bytes', '<img srcset="data:image/bmp;base64,AAAA 1x, data:image/avif;base64,AAAA 2x, data:image/x-icon;base64,AAAA 3x, data:image/tiff;base64,AAAA 4x, data:image/pjpeg;base64,AAAA 5x, data:image/x-png;base64,AAAA 6x"/>', 6, 'nothing'],
    ['a font by four more names that older tools write', '<style>@font-face{font-family:f;src:url(data:application/x-font-otf;base64,AAAA),url(data:application/font-ttf;base64,AAAA),url(data:application/vnd.ms-opentype;base64,AAAA),url(data:application/x-woff;base64,AAAA)}</style>', 4, 'font'],
    ['a font as older tools name it, and as bytes without a kind', '<style>@font-face{font-family:f;src:url(data:font/truetype;base64,AAAA),url(data:font/opentype;base64,AAAA),url(data:application/vnd.ms-fontobject;base64,AAAA),url(data:application/octet-stream;base64,AAAA)}</style>', 4, 'font'],
    ['a type with a blank inside, which a browser takes for no type', '<image href="data:image/svg +xml;base64,AAAA"/>', 1, 'nothing'],
    ['a label with a slash whose words have a blank between them', '<g aria-label="Data: sales figures/2024, Q1"/>', 1, 'anything'],
    ['a long label with a slash whose words have blanks between them', '<g aria-label="Source data: the sales figures of every region and quarter/2024, as sent"/>', 1, 'anything'],
    ['a label with a slash in an attribute that an author names "data-"', '<g data-name="Data: Q1/Q2, 2024"/>', 0, 'anything'],
  ] as const)('counts of an address that is no SVG picture what its photo weighs, asked by its bytes: %s', (_, inside, asked, besides) => {
    const inner = vi.fn<InnerPicture<never>>(() => 7)
    expect(paintOf(svg(inside), inner)).toBe(2 + 7 * asked)
    expect(inner).toHaveBeenCalledTimes(asked)
    // Where a browser paints a picture of the address or nothing, it may be nothing else; a style sheet may name a font; a label may say anything.
    for (const [, otherwise] of inner.mock.calls) expect(otherwise).toBe(besides)
  })

  it.each([
    ['the picture of an image of HTML, a blank after its comma', '<img src="data:image/png;base64, AA AA"/>', ['data:image/png;base64, AA AA']],
    ['an embedded thing of HTML, blanks around its address', '<object data=" data:image/png;base64,AAAA "/>', ['data:image/png;base64,AAAA ']],
    ['the poster of a film', '<video poster="data:image/png;base64,AA(AA"/>', ['data:image/png;base64,AA(AA']],
    ['a background of HTML', `<td background="data:image/png;base64,AA'AA"/>`, [`data:image/png;base64,AA'AA`]],
    ['the value that an animation writes', '<image><set attributeName="href" to="data:image/png;base64, AAAA"/></image>', ['data:image/png;base64, AAAA']],
    ['each address of a list, which a blank ends', '<img srcset="data:image/png;base64,AA(AA 1x, data:image/gif;base64,BBBB 2x"/>', ['data:image/png;base64,AA(AA', 'data:image/gif;base64,BBBB']],
    ['a quoted address in a style, to the mark that closes it', `<rect style="fill:url('data:image/png;base64, AA AA') red"/>`, ['data:image/png;base64, AA AA']],
    ['a quoted address in a mask, to the mark that closes it', `<rect mask='url("data:image/png;base64, AA(AA")'/>`, ['data:image/png;base64, AA(AA'], PAINT_WEIGHTS.styleMask],
    ['an address in brackets in a style, to the first mark', '<rect style="fill:url( data:image/png;base64,AAAA ) red"/>', ['data:image/png;base64,AAAA']],
  ] as [string, string, string[], number?][])('asks a photo to the end of its address as a browser ends it, where a browser paints a picture of it or nothing: %s', (_, inside, addresses, more = 0) => {
    const inner = vi.fn<InnerPicture<never>>(() => 7)
    // An animation is one element more, and a mask weighs by itself.
    expect(paintOf(svg(inside), inner)).toBe(2 + 7 * addresses.length + (inside.includes('<set') ? 1 : 0) + more)
    expect(inner.mock.calls).toEqual(addresses.map((address) => [address, 'nothing']))
  })

  it.each([
    ['in brackets', '<style>.a{background:url(data:image/png;base64,AAAA)}</style>', ['data:image/png;base64,AAAA']],
    ['in a quoted text, blanks inside it', '<style>.a{background:url("data:image/png;base64, AA AA")}</style>', ['data:image/png;base64, AA AA']],
    ['in a quoted text that the sheet does not close', `<style>.a{background:url('data:image/png;base64,AAAA</style>`, ['data:image/png;base64,AAAA']],
  ])('asks an address that a style sheet names as a photo or a font: %s', (_, inside, addresses) => {
    const inner = vi.fn<InnerPicture<never>>(() => 7)
    expect(paintOf(svg(inside), inner)).toBe(2 + 7 * addresses.length)
    expect(inner.mock.calls).toEqual(addresses.map((address) => [address, 'font']))
  })

  it.each([
    ['the words of a comment', '<style>/* the data: sales, costs */ .a{fill:red}</style>', 1],
    ['a selector that asks for an address', '<style>image[href^="data:"], .a{fill:red}</style>', 0],
    ['a selector that asks for a type', `<style>img[src^='data:image/png'], .a{fill:red}</style>`, 0],
  ])('takes "data:" in a style sheet where the sheet names no address for the words that they are: %s', (_, inside, asked) => {
    const inner = vi.fn<InnerPicture<never>>(() => 0)
    expect(paintOf(svg(inside), inner)).toBe(2)
    expect(inner.mock.calls.map(([, otherwise]) => otherwise)).toEqual(new Array(asked).fill('anything'))
  })

  it.each([
    ['in a quoted address of a style', `<rect style="fill:url('data:image/gif;base64,AAAA\\20 AAAA')"/>`],
    ['in a quoted address of a style sheet', '<style>.a{background:url("data:image/gif;base64,AAAA\\20 AAAA")}</style>'],
    ['in an address in brackets, written with six digits', '<rect style="fill:url(data:image/gif,GIF89a\\000028AAAA)"/>'],
    ['in a list of HTML, read as a style would be', '<img srcset="data:image/gif;base64,AAAA\\20 AAAA 1x"/>'],
  ])('hides what the picture draws where an escape makes a mark inside an address that a browser may paint: %s', (_, inside) => {
    expect(paintOf(svg(inside), () => 0)).toBe('hidden')
  })

  it('looks once at the stretch between many addresses and the mark that ends them: twice the addresses ask about twice as often whether a unit is a mark', () => {
    const label = (count: number): string => svg(`<g aria-label="${'data:a,'.repeat(count)}"/>`)
    const asked = (count: number): number => marksAsked(() => expect(paintOf(label(count), () => 0)).toBe(2))
    expect(asked(1_000) / asked(500)).toBeLessThan(3)
  })

  it('takes steps for each address before it is asked, more for a longer head: many addresses before one far comma have not so many', () => {
    const stepsOf = (label: string): number => {
      const work = { steps: 0 }
      expect(paintOf(svg(`<g aria-label="${label}"/>`), () => 0, work)).toBe(2)
      return work.steps
    }
    expect(stepsOf('data:a,b data:a,c') - stepsOf('date:a,b date:a,c')).toBe(2 * Math.ceil((1 + 'data:a'.length) / 4))
    const inner = vi.fn<InnerPicture<never>>(() => 0)
    expect(paintOf(svg(`<g aria-label="${'data:a;'.repeat(10_000)},x"/>`), inner)).toBe('paints-too-much')
    // Each head is 7 units shorter than the one before: the steps of the count are spent after some hundred of them.
    expect(inner.mock.calls.length).toBeLessThan(200)
  })

  it('asks an address once however often a value names it, and each of two that differ only in their middle', () => {
    const photo = (middle: string): string => `data:image/png;base64,${'A'.repeat(40)}${middle}${'A'.repeat(40)}`
    const inner = vi.fn<InnerPicture<never>>(() => 7)
    const rules = [photo('B'), photo('C'), photo('B'), photo('C'), photo('B')].map((address, at) => `.a${at}{background:url(${address})}`).join('')
    expect(paintOf(svg(`<style>${rules}</style>`), inner)).toBe(2 + 7 * 2)
    expect(inner.mock.calls.map(([address]) => address)).toEqual([photo('B'), photo('C')])
  })

  it('is no address where it is the words between two tags', () => {
    // The words under the text are 46 units: four whole tenths.
    expect(paints(`<text>${INNER} and url(#none)</text><desc>data:text/css,x</desc>`)).toBe(3 + 4)
  })

  it.each([
    ['in a url(', `<rect style="background:url(${INNER})"/>`],
    ['in a list', `<img srcset="data:image/png;base64,AAAA 1x, ${INNER} 2x"/>`],
    ['in a style sheet', `<style>div{background:url("${INNER}")}</style>`],
    ['behind an escape of a style sheet', `<style>div{background:url("\\64 ata:image/svg+xml;base64,AAAA")}</style>`],
    ['behind an escape in a style', `<rect style="mask:url(\\64 ata:image/svg+xml;base64,AAAA)"/>`],
    ['behind a tab that is written among the letters of its scheme', `<style>div{background:url("da\tta:image/svg+xml;base64,AAAA")}</style>`],
  ])('hides what the picture draws where it is an SVG picture and not the whole of a value: %s', (_, inside) => {
    const inner = vi.fn<InnerPicture<never>>(() => 7)
    expect(paintOf(svg(inside), inner)).toBe('hidden')
    expect(inner.mock.calls.filter(([address]) => address.toLowerCase().includes('svg'))).toEqual([])
  })

  /** A style sheet that lays a background by an address whose scheme is written as `scheme`, colon and all. */
  const laidBy = (scheme: string): string => `<style>svg{background:url("${scheme}image/svg+xml;base64,AAAA")}</style>`

  it.each([
    ['a tab', laidBy('da\\9 ta:')],
    ['a line feed', laidBy('da\\a ta:')],
    ['a return', laidBy('da\\d ta:')],
    ['a tab where the address has no quotation marks', '<style>svg{background:url(da\\9 ta:image/svg+xml;base64,AAAA)}</style>'],
    ['a tab where a style holds the address', '<rect style="background:url(&quot;da\\9 ta:image/svg+xml;base64,AAAA&quot;)"/>'],
    ['a tab by six digits', laidBy('da\\000009ta:')],
    ['a tab by six digits and a blank', laidBy('da\\000009 ta:')],
    ['a tab with no blank behind its number', laidBy('da\\9ta:')],
    ['a line feed by a capital digit, between capital letters', laidBy('DA\\A TA:')],
    ['a tab before its colon', laidBy('data\\9 :')],
    ['a tab, a line feed and a return at every place', laidBy('d\\9 a\\a t\\d a\\9 :')],
    ['a tab where the address is a photo\'s', '<style>svg{background:url("da\\9 ta:image/png;base64,AAAA")}</style>'],
  ])('hides the picture where an escape writes %s in the scheme of an address: a browser takes it out and reads the address', (_, inside) => {
    const inner = vi.fn<InnerPicture<never>>(() => 7)
    expect(paintOf(svg(inside), inner)).toBe('hidden')
    expect(inner).not.toHaveBeenCalled()
  })

  it.each([
    ['one letter of the scheme is missing', '<rect style="fill:red;x:ata\\9 :1"/>'],
    ['another letter stands among them', '<rect style="fill:red;x:dax\\9 ta:1"/>'],
    ['the escape stands behind the colon', '<rect style="fill:red;x:data:\\9 1"/>'],
  ])('hides nothing for such an escape where %s', (_, inside) => {
    expect(paintOf(svg(inside), () => 7)).toBeTypeOf('number')
  })

  it.each([
    ['a style sheet that another one takes in', '<style>@import url("data:text/css,rect%7Bfill:red%7D");</style>'],
    ['a style sheet in a link', '<link xmlns="http://www.w3.org/1999/xhtml" rel="stylesheet" href="data:text/css,x"/>'],
    ['a page', '<iframe src="data:text/html,x"/>'],
    ['a type that is longer than any picture has', `<image href="data:${'image/svg+xml'.padEnd(60, ' ')},x"/>`],
    ['a label with a slash and no blank inside, where a browser may read an address', '<g aria-label="Data: Q1/Q2, 2024"/>'],
  ])('refuses the picture where it holds what is no picture: %s', (_, inside) => {
    const inner = vi.fn(() => 7)
    expect(paintOf(svg(inside), inner)).toBe('not-a-picture')
    expect(inner).not.toHaveBeenCalled()
  })
})

describe('what a style sheet names', () => {
  const CLIP = '<clipPath id="c"><rect/><rect/></clipPath>'

  it.each([
    ['a class', '.a{clip-path:url(#c)}', 10],
    ['a class among others, after a rule with a quoted text', '.x{font-family:"a{b}";} g > .a.b:hover , .z{clip-path:url(#c)}', 10],
    ['an id', '#one{clip-path:url(#c)}', 10],
    ['a name: the shapes in the clip path are cut from it', 'rect{clip-path:url(#c)}', 13],
    ['a class in a CDATA section', '<![CDATA[.a{clip-path:url(#c)}]]>', 10],
    ['a class, in a quoted address with a tab written as itself, which a browser takes out', '.a{clip-path:url("#\tc")}', 10],
    ['a class, in a quoted address with a blank at its end, which a browser takes off', '.a{clip-path:url("#c ")}', 10],
  ])('is reckoned for the elements that the rule names: %s', (_, sheet, painted) => {
    expect(paints(`<style>${sheet}</style>${CLIP}<rect id="one" class="a"/><rect/>`)).toBe(painted)
  })

  it.each([
    ['an at-rule', '@media all{.a{clip-path:url(#c)}}'],
    ['a selector that the walk does not follow', '*{clip-path:url(#c)}'],
    ['a sheet with an escape', '.a{clip-path:u\\72 l(#c)}'],
  ])('is reckoned for every element where the walk cannot tell: %s', (_, sheet) => {
    expect(paints(`<style>${sheet}</style><clipPath id="c"><rect/></clipPath><rect/>`)).toBe(11)
  })

  it('is read of a style element that the text never closes', () => {
    expect(paintOf('<svg><clipPath id="c"><rect/></clipPath><rect/><style>*{clip-path:url(#c)}', () => 0)).toBe(11)
  })

  it.each([
    ['a brace in an address without quotes, in a block whose two addresses weigh as the pictures of a background', '.a{background:url(x}y);clip-path:url(#c)}', 10 + 2 * 15],
    ['a brace between brackets', '.a{x:(});clip-path:url(#c)}', 10],
    ['a brace between brackets of two kinds', '.a{x:(]});clip-path:url(#c)}', 10],
    ['a rule in a rule, and a brace between brackets', '.o{.a{x:[}];clip-path:url(#c)}}', 10],
    // A value with a bracket before its url( is not looked into: what it names goes down, which is the same for a shape with nothing in it.
    ['a ";" between brackets', '.a{clip-path:x(;fill:) url(#c)}', 10],
  ])('is read under its rule as a browser reads the sheet: %s', (_, sheet, painted) => {
    expect(paints(`<style>${sheet}</style><clipPath id="c"><rect/><rect/></clipPath><rect class="a"/><rect/>`)).toBe(painted)
  })

  it('is reckoned for every element where it stands outside every rule', () => {
    expect(paints('<style>}clip-path:url(#c)</style><clipPath id="c"><rect/></clipPath><rect/>')).toBe(11)
  })

  it('goes down to all that stands in the element where it is a fill', () => {
    expect(paints('<style>.g{fill:url(#p)}</style><pattern id="p"><rect/></pattern><g class="g"><rect/><rect/></g>')).toBe(13)
  })

  it('is cut where it names a part for what stands in that part, as a browser cuts it', () => {
    expect(paints('<style>path{marker-end:url(#arrow)}</style><marker id="arrow"><path/></marker><path/><path/>')).toBe(10)
  })

  it('multiplies with the copies of the element that it names', () => {
    const sheet = `<style>${many(5, (at) => `.k${at + 1}{clip-path:url(#l${at})}`)}</style>`
    const levels = many(5, (at) => `<clipPath id="l${at + 1}">${many(10, () => `<rect class="k${at + 1}"/>`)}</clipPath>`)
    expect(paints(`${sheet}<clipPath id="l0"><rect/></clipPath>${levels}<rect clip-path="url(#l5)"/>`)).toBe('paints-too-much')
  })
})

describe('seven pictures as everyday tools write them, each with a dash beside what changes its measure', () => {
  it.each([
    ['a Mermaid flowchart with dotted edges', 144],
    ['a Mermaid flowchart with no dashed edge, whose style sheet says the dash patterns all the same', 144],
    ['a Plotly chart with a dashed line, whose strokes keep their width', 94],
    ['a map with a dotted border, whose strokes keep their width', 305],
    ['a line icon of one font size a side, drawn by a moving start of its dash', 10],
    ['a spinner whose dash an animation writes', 4],
    ['a spinner whose dash the keyframes of a style sheet write', 3],
  ])('paints within the bound: %s', (name, painted) => {
    expect(paintOf(EVERYDAY_PICTURES[name], () => 0)).toBe(painted)
  })

  it('holds no other picture', () => {
    expect(Object.keys(EVERYDAY_PICTURES)).toHaveLength(7)
  })
})

describe('pictures as drawing tools write them', () => {
  it.each(Object.entries(HONEST_PICTURES))('paint within the bound: %s', (_, picture) => {
    expect(paintOf(picture, () => 3)).toBeTypeOf('number')
  })

  it('paint 25,008 at the most: the scatter plot of 5,000 points', () => {
    expect(Math.max(...Object.values(HONEST_PICTURES).map((picture) => paintOf(picture, () => 3) as number))).toBe(25_008)
  })
})
