// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createEdge, createNode } from '../model/defaults'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import { drawingOf } from '../geometry/testing/homeLoops'
import { dropHomeLoops, homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../model/homeLoop'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { thumbnailMarkup } from '../samples/browser/thumbnail'
import { homeLoops, kitchen, nestedHomeLoops, tiny } from '../samples/testing'
import { homeLoopLabelPlace } from '../scene/homeLoops/labelPlace'
import { loopForLabel } from '../scene/homeLoops/labelsDrawn'
import { loopsToDraw } from '../scene/homeLoops/sheaves'
import { buildFlatDiagram } from './flat/build'
import type { FlatOptions } from './flat/build'
import { headSize } from './flat/connectors'
import { homeLoopBox } from './flat/homeLoops'
import type { FlatHomeLoop } from './flat/types'
import { renderSvg } from './svg'
import { paintedInPdf, slideObjects } from './testing/filesRead'
import type { SlideObject } from './testing/filesRead'

/** The loops of a drawing as the three files draw them: SVG, PDF and PowerPoint. */

const flatLoops = (doc: ArchDocument, options?: FlatOptions): FlatHomeLoop[] => buildFlatDiagram(doc, options).layers.flatMap((layer) => layer.homeLoops)

/** The SVG of a drawing as a page: it parses, and no number in it is none. */
function pageOf(doc: ArchDocument, options?: Parameters<typeof renderSvg>[1]): Document {
  const { svg } = renderSvg(doc, options)
  expect(svg).not.toMatch(/NaN|Infinity|undefined/)
  const page = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(page.querySelector('parsererror')).toBeNull()
  return page
}

/** The groups of the loops in a page, in the order they are drawn. */
const loopsIn = (page: ParentNode): Element[] => [...page.querySelectorAll('g[id^="home-loop-"]')]
const pathsOf = (group: Element): Element[] => [...group.querySelectorAll('path')]
const numbersOf = (path: Element): number[] => (path.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []

/** The same drawing with no loop. */
function withoutLoops(doc: ArchDocument): ArchDocument {
  dropHomeLoops(doc, homeLoopsOf(doc).map((loop) => loop.id))
  return doc
}

describe('a loop in the SVG', () => {
  it.each([
    ['a home with three ends', homeLoops, [['h_east', 4], ['h_north', 4], ['h_southwest', 4]], 12],
    ['loops inside each other', nestedHomeLoops, [['h_checks', 4], ['h_ci', 4], ['h_review', 4], ['h_ticket', 4], ['h_approver', 5]], 21],
  ] as const)('is one group with a path for each stretch of its line and one for each arrowhead: %s', (_, sample, groups, paths) => {
    const loops = loopsIn(pageOf(sample()))
    expect(loops.map((group) => [group.getAttribute('data-id'), pathsOf(group).length])).toEqual(groups)
    expect(loops.flatMap(pathsOf)).toHaveLength(paths)
  })

  it('draws each stretch as a solid line 2.5 wide with round joins and each arrowhead filled, in the colour of the loop', () => {
    const doc = homeLoops()
    const flat = flatLoops(doc)
    const groups = loopsIn(pageOf(doc))
    expect(groups).toHaveLength(flat.length)
    groups.forEach((group, at) => {
      const { stretches, color } = flat[at]
      const paths = pathsOf(group)
      for (const line of paths.slice(0, stretches.length)) {
        expect(['fill', 'stroke', 'stroke-width', 'stroke-linejoin', 'stroke-dasharray'].map((name) => line.getAttribute(name))).toEqual(['none', color, '2.5', 'round', null])
      }
      for (const head of paths.slice(stretches.length)) expect([head.getAttribute('fill'), head.getAttribute('stroke')]).toEqual([color, null])
    })
    expect(flat.map((loop) => loop.color)).toEqual(['#41e0ff', '#3ddc97', '#c4a7ff'])
  })

  it('stands each arrowhead with its tip where the 2D view has it, pointing the way the loop runs there, at the size of a connector’s', () => {
    const doc = homeLoops()
    const flat = flatLoops(doc)
    const { length, halfWidth } = headSize('arrow', flat[0].width)
    const groups = loopsIn(pageOf(doc))
    expect(groups).toHaveLength(flat.length)
    groups.forEach((group, at) => {
      const { stretches, heads } = flat[at]
      pathsOf(group)
        .slice(stretches.length)
        .forEach((path, index) => {
          const [tipX, tipY, leftX, leftY, rightX, rightY] = numbersOf(path)
          const { tip, direction } = heads[index]
          expect(tipX).toBeCloseTo(tip.x, 1)
          expect(tipY).toBeCloseTo(tip.y, 1)
          // The middle of its base lies its length behind the tip, and its base is as wide as a connector's head.
          expect((leftX + rightX) / 2).toBeCloseTo(tip.x - direction.x * length, 1)
          expect((leftY + rightY) / 2).toBeCloseTo(tip.y - direction.y * length, 1)
          expect(Math.hypot(leftX - rightX, leftY - rightY)).toBeCloseTo(2 * halfWidth, 1)
        })
    })
  })

  it('wears a deeper colour on a white page than on the dark canvas of its drawing', () => {
    const doc = homeLoops()
    const strokes = (options: Parameters<typeof renderSvg>[1]) => loopsIn(pageOf(doc, options)).map((group) => pathsOf(group)[0].getAttribute('stroke'))
    expect(strokes({ background: 'document' })).toEqual(['#41e0ff', '#3ddc97', '#c4a7ff'])
    expect(strokes({ background: '#ffffff' })).toEqual(flatLoops(doc, { background: '#ffffff' }).map((loop) => loop.color))
    expect(strokes({ background: '#ffffff' })).not.toContain('#41e0ff')
  })

  it('is named after its two shapes, with an id that no connector between the same two shapes has', () => {
    const doc = homeLoops()
    doc.edges.e_east = createEdge({ id: 'e_east', source: 'n_home', target: 'n_east' })
    const page = pageOf(doc)
    expect(loopsIn(page).map((group) => [group.id, group.getAttribute('data-name')])).toEqual([
      ['home-loop-loop-from-home-to-east', 'Loop from Home to East'],
      ['home-loop-loop-from-home-to-north', 'Loop from Home to North'],
      ['home-loop-loop-from-home-to-south-west', 'Loop from Home to South-west'],
    ])
    expect(page.querySelector('[data-id="e_east"]')?.id).toBe('connector-home-to-east')
    const ids = [...page.querySelectorAll('[id]')].map((element) => element.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('lies over the zones of its layer and under its connectors and its other shapes', () => {
    const doc = homeLoops()
    doc.nodes.n_zone = createNode({ id: 'n_zone', layerId: 'l_ground', kind: 'zone', x: 280, z: 0, size: { width: 900, depth: 500 }, label: 'Zone' })
    doc.edges.e_east = createEdge({ id: 'e_east', source: 'n_home', target: 'n_east' })
    const drawn = [...(pageOf(doc).querySelector('[data-layer-id="l_ground"]')?.children ?? [])].map((group) => group.getAttribute('data-id'))
    expect(drawn.slice(0, 6)).toEqual(['n_zone', 'h_east', 'h_north', 'h_southwest', 'e_east', 'n_home'])
  })

  it('keeps the marks of a stranger’s file inside its attributes: an id, a colour and the names of its two shapes', () => {
    const doc = homeLoops()
    const mark = '"><script>alert(1)</script><g x="'
    doc.nodes.n_home.label = mark
    doc.nodes.n_east.label = `East ${mark}`
    dropHomeLoops(doc, ['h_east'])
    putHomeLoop(doc, { id: mark, home: 'n_home', end: 'n_east', color: mark })
    const page = pageOf(doc)
    expect(page.querySelector('script')).toBeNull()
    const loop = loopsIn(page).find((group) => group.getAttribute('data-id') === mark)
    expect(loop?.getAttribute('data-name')).toContain('<script>alert(1)</script>')
    expect(pathsOf(loop as Element).map((path) => path.getAttribute('stroke') ?? path.getAttribute('fill'))).toEqual(['#41e0ff', '#41e0ff', '#41e0ff', '#41e0ff'])
  })

  it.each([
    ['the kitchen sample', kitchen],
    ['the tiny sample', tiny],
    ['a drawing whose loops were taken away', () => withoutLoops(homeLoops())],
  ])('is not in the file of a drawing without loops, as a group or as an attribute: %s', (_, sample) => {
    const { svg } = renderSvg(sample())
    expect(svg).not.toContain('home-loop')
    expect(svg).not.toContain('Loop from')
  })
})

describe('a loop in the small picture of an example', () => {
  it('is drawn with its line and its arrowheads, under ids of the card’s own', () => {
    const card = thumbnailMarkup(homeLoops(), renderSvg, 'card') ?? ''
    const loops = [...new DOMParser().parseFromString(card, 'image/svg+xml').querySelectorAll('g[id^="card-home-loop-"]')]
    expect(loops.map((group) => [group.getAttribute('data-id'), pathsOf(group).length])).toEqual([['h_east', 4], ['h_north', 4], ['h_southwest', 4]])
  })
})

describe('a loop in the PDF', () => {
  it('is the SVG’s: a stroked line for each stretch and a filled outline for each arrowhead', async () => {
    const [withLoops, without] = [await paintedInPdf(homeLoops()), await paintedInPdf(withoutLoops(homeLoops()))]
    expect(withLoops.stroked - without.stroked).toBe(6)
    expect(withLoops.filled - without.filled).toBe(6)
  })
})

describe('a loop in the deck', () => {
  const ofLoops = (objects: readonly SlideObject[]): SlideObject[] => objects.filter((object) => object.name.startsWith('Loop from '))
  const isHead = (object: SlideObject): boolean => object.name.endsWith(' (arrowhead)')

  it('is a line for each stretch and a short line with an arrowhead for each head, every one named after its two shapes', async () => {
    const names = ofLoops(await slideObjects(homeLoops())).map((object) => object.name)
    expect(names).toEqual(
      ['Home to East', 'Home to North', 'Home to South-west'].flatMap((pair) => [`Loop from ${pair}`, `Loop from ${pair}`, `Loop from ${pair} (arrowhead)`, `Loop from ${pair} (arrowhead)`]),
    )
    // The loop with three stretches is five objects.
    expect(ofLoops(await slideObjects(nestedHomeLoops()))).toHaveLength(21)
  })

  it('is drawn by objects that a person can select and recolour: no picture, each a solid line in the colour of the loop', async () => {
    const objects = ofLoops(await slideObjects(homeLoops()))
    expect(objects).toHaveLength(12)
    for (const object of objects.slice(0, 4)) {
      expect(object.xml).not.toContain('<a:blip')
      expect(object.xml).toMatch(/<a:ln w="\d+">\s*<a:solidFill>\s*<a:srgbClr val="41E0FF"/)
      expect(object.xml).toContain('<a:prstDash val="solid"/>')
      // A stretch is the freeform of a connector's body; a head is a plain line with the triangle that PowerPoint draws at its end.
      expect([object.xml.includes('<a:custGeom>'), object.xml.includes('prst="line"'), object.xml.includes('<a:tailEnd type="triangle"/>')]).toEqual(isHead(object) ? [false, true, true] : [true, false, false])
    }
  })

  it('stands each arrowhead on its line: the short line lies in the box of the stretches it belongs to', async () => {
    const objects = ofLoops(await slideObjects(homeLoops()))
    expect(objects.filter(isHead)).toHaveLength(6)
    for (const head of objects.filter(isHead)) {
      const stretches = objects.filter((object) => !isHead(object) && `${object.name} (arrowhead)` === head.name).map((object) => object.box)
      const reach = (stretches[0].maxX - stretches[0].minX) / 20
      const inOne = stretches.some((box) => head.box.minX >= box.minX - reach && head.box.maxX <= box.maxX + reach && head.box.minY >= box.minY - reach && head.box.maxY <= box.maxY + reach)
      expect(inOne).toBe(true)
    }
  })

  it('lies over the zones of its layer and under its connectors and its other shapes', async () => {
    const doc = homeLoops()
    doc.nodes.n_zone = createNode({ id: 'n_zone', layerId: 'l_ground', kind: 'zone', x: 280, z: 0, size: { width: 900, depth: 500 }, label: 'Zone' })
    doc.edges.e_east = createEdge({ id: 'e_east', source: 'n_home', target: 'n_east' })
    const names = (await slideObjects(doc)).map((object) => object.name)
    const loops = names.flatMap((name, at) => (name.startsWith('Loop from ') ? [at] : []))
    expect(names.indexOf('Zone')).toBeLessThan(loops[0])
    expect(loops[loops.length - 1]).toBeLessThan(names.indexOf('Home to East'))
    expect(names.indexOf('Home to East')).toBeLessThan(names.indexOf('Home'))
  })

  it('writes a colour that is none as one, and the marks of a name as text', async () => {
    const doc = homeLoops()
    const mark = '"><a:evil/><p:sp x="'
    doc.nodes.n_east.label = mark
    homeLoopsOf(doc)[0].color = mark
    const objects = await slideObjects(doc)
    expect(objects.some((object) => object.xml.includes('<a:evil'))).toBe(false)
    const loop = objects.filter((object) => object.xml.includes('Loop from Home to '))
    expect(loop.length).toBeGreaterThanOrEqual(4)
    for (const object of loop.slice(0, 4)) expect(object.xml).toContain('<a:srgbClr val="41E0FF"')
  })

  it('is not in the deck of a drawing without loops', async () => {
    expect(ofLoops(await slideObjects(withoutLoops(homeLoops())))).toEqual([])
    expect(ofLoops(await slideObjects(kitchen()))).toEqual([])
  })
})

describe('the two texts of a loop in a saved file', () => {
  /** The example whose loop from Home to East says a text on each trip: the first holds the marks of markup. */
  const saying = (): ArchDocument => {
    const doc = homeLoops()
    putHomeLoop(doc, patchedHomeLoop(doc, 'h_east', { outLabel: 'asks <b>&', backLabel: 'answers' })!)
    return doc
  }

  it('the flat loop has a label for each text where the 2D view puts a plate of its size, before the arrowhead of its trip, at the size of the text on a line, in the colour of the loop, on a plate that its box takes in', () => {
    const doc = saying()
    const [east, ...others] = flatLoops(doc)
    const onStage = loopForLabel(loopsToDraw(doc, layoutHomeLoops(doc), 1).find((loop) => loop.id === 'h_east')!)
    const [out, back] = (['out', 'back'] as const).map((trip, at) => {
      const { width, height, plate } = east.labels![at]
      return homeLoopLabelPlace(onStage, trip, { halfWidth: width / 2 + plate!.padX, halfHeight: height / 2 + plate!.padY })
    })
    // The way out runs east along the north half and the way back west along the south half: each text stands before the middle of its trip.
    expect(out.x).toBeLessThan(homeLoopLabelPlace(onStage, 'out').x)
    expect(back.x).toBeGreaterThan(homeLoopLabelPlace(onStage, 'back').x)
    const said = { fontSize: connectorTextSize(undefined, doc.settings), color: east.color, align: 'middle', valign: 'middle' }
    expect(east.labels?.map(({ text, x, y, fontSize, color, align, valign }) => ({ text, x, y, fontSize, color, align, valign }))).toEqual([
      { text: 'asks <b>&', x: out.x, y: out.z, ...said },
      { text: 'answers', x: back.x, y: back.z, ...said },
    ])
    const box = homeLoopBox(east)
    for (const { x, y, width, height, plate } of east.labels ?? []) {
      expect(plate).toBeDefined()
      expect([box.minX <= x - width / 2 - plate!.padX, box.maxX >= x + width / 2 + plate!.padX, box.minY <= y - height / 2 - plate!.padY, box.maxY >= y + height / 2 + plate!.padY]).toEqual([true, true, true, true])
    }
    expect(others.some((loop) => 'labels' in loop)).toBe(false)
  })

  it('a loop that says no text is the flat loop that it was, with no key for one; a text of a hidden trip is left out', () => {
    expect(flatLoops(homeLoops()).some((loop) => 'labels' in loop)).toBe(false)
    const doc = saying()
    putHomeLoop(doc, patchedHomeLoop(doc, 'h_east', { hidden: 'out' })!)
    expect(flatLoops(doc)[0].labels?.map((label) => label.text)).toEqual(['answers'])
    putHomeLoop(doc, patchedHomeLoop(doc, 'h_east', { hidden: 'none', outLabel: null, backLabel: null })!)
    expect(flatLoops(doc)).toEqual(flatLoops(homeLoops()))
  })

  it('the SVG draws each text after its loop as the label of a connector, a plate and the words with their marks as text; without a text it is the SVG that it was', () => {
    const labels = [...pageOf(saying()).querySelectorAll('g[data-label-for="h_east"]')]
    expect(labels.map((group) => group.textContent?.trim())).toEqual(['asks <b>&', 'answers'])
    expect(labels.every((group) => group.querySelector('rect') !== null && group.querySelector('b') === null)).toBe(true)
    const doc = saying()
    putHomeLoop(doc, patchedHomeLoop(doc, 'h_east', { outLabel: null, backLabel: null })!)
    const plain = homeLoops()
    plain.id = doc.id
    expect(renderSvg(doc).svg).toBe(renderSvg(plain).svg)
  })

  it.each([
    [
      'every loop of the example',
      (): ArchDocument => {
        const doc = homeLoops()
        for (const { id } of homeLoopsOf(doc)) putHomeLoop(doc, patchedHomeLoop(doc, id, { outLabel: 'asks the planner', backLabel: 'answers' })!)
        return doc
      },
    ],
    [
      'a short loop with a text longer than its trip',
      (): ArchDocument => {
        const doc = drawingOf([{ id: 'h', x: 0, z: 0 }, { id: 'e', x: 190, z: 0 }], [['h', 'e']])
        putHomeLoop(doc, patchedHomeLoop(doc, 'h>e', { outLabel: 'sixty letters of text on the way out of a short loop, here ..', backLabel: 'answers' })!)
        return doc
      },
    ],
  ] as const)('in the SVG the plate of a text meets no arrowhead of its loop, so that each trip still says which way it runs: %s', (_name, make) => {
    const doc = make()
    const page = pageOf(doc)
    const ids = homeLoopsOf(doc).map((loop) => loop.id)
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) {
      const group = loopsIn(page).find((one) => one.getAttribute('data-id') === id)!
      // The arrowheads are the filled paths of the loop: each the three corners of a triangle.
      const heads = pathsOf(group)
        .filter((path) => path.getAttribute('fill') !== 'none')
        .map((path) => {
          const [ax, ay, bx, by, cx, cy] = numbersOf(path)
          return { minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx), minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy) }
        })
      expect(heads, id).toHaveLength(2)
      const plates = [...page.querySelectorAll(`g[data-label-for="${id}"] rect`)].map((rect) => {
        const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((name) => Number(rect.getAttribute(name)))
        return { minX: x, maxX: x + width, minY: y, maxY: y + height }
      })
      expect(plates, id).toHaveLength(2)
      for (const plate of plates) {
        for (const head of heads) expect(plate.minX < head.maxX && plate.maxX > head.minX && plate.minY < head.maxY && plate.maxY > head.minY, `${id}: plate ${JSON.stringify(plate)}, arrowhead ${JSON.stringify(head)}`).toBe(false)
      }
    }
  })

  it('the deck holds each text as words that can be edited, and a deck of loops that say none holds as many objects as before', async () => {
    const [withTexts, without] = [await slideObjects(saying()), await slideObjects(homeLoops())]
    const words = withTexts.filter((object) => /asks &lt;b&gt;&amp;|answers/.test(object.xml))
    expect(words).toHaveLength(2)
    expect(withTexts).toHaveLength(without.length + 2)
  })

  it('the PDF paints a plate for each text over what it painted before', async () => {
    const [withTexts, without] = [await paintedInPdf(saying()), await paintedInPdf(homeLoops())]
    expect(withTexts.stroked).toBe(without.stroked)
    expect(withTexts.filled - without.filled).toBeGreaterThanOrEqual(2)
  })
})
