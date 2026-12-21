import { describe, expect, it } from 'vitest'
import { hearingWhatADocumentLeavesOut, tellNobody } from '../art/drawn'
import { middleOf, runSvg, runSvgUnder } from '../art/run'
import type { Run } from '../art/run'
import type { ArchDocument } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import { renderFlatSvg, renderSvg } from './svg'
import type { SvgOptions } from './svg'
import { drawingOfPictures, entriesOf, fillsNamed, idsOf, kite, lantern, plainLantern, ROSE_TO_NAVY, signalLantern, TEAL_TO_OCHRE } from './testing/lanterns'
import { sankeyBesideCounted } from './testing/sankeyCounted'

/**
 * The SVG of a drawing shows a fill of a picture that runs from one colour to the next: its gradient lies once
 * in the head of the file, under an id that the file makes, and each fill that runs names it. A drawing in which
 * nothing runs is the text that it was.
 */

const svgOf = (doc: ArchDocument, opts: SvgOptions = {}): string => renderSvg(doc, opts).svg
const saidOf = async (doc: ArchDocument, opts: SvgOptions = {}): Promise<string> => (await hearingWhatADocumentLeavesOut(async (tell) => renderSvg(doc, { ...opts, tell }))).leftOut
const entry = (run: Run, id: string) => ({ id, text: runSvgUnder(run, id) })
const teal = middleOf(TEAL_TO_OCHRE)

/** A gradient as the file writes it: an id of the file, numbers, and colours of six digits. */
const NUMBER = '-?[0-9]+(?:\\.[0-9]+)?'
const STOPS = `(?:<stop offset="${NUMBER}" stop-color="#[0-9a-f]{6}"/>)+`
const ENTRY = new RegExp(
  `^(?:<linearGradient id="run-fill(?:-[0-9]+)?" gradientUnits="userSpaceOnUse" x1="${NUMBER}" y1="${NUMBER}" x2="${NUMBER}" y2="${NUMBER}">${STOPS}</linearGradient>` +
    `|<radialGradient id="run-fill(?:-[0-9]+)?" gradientUnits="userSpaceOnUse" cx="${NUMBER}" cy="${NUMBER}" r="${NUMBER}">${STOPS}</radialGradient>)$`,
)

describe('the SVG of a drawing whose pictures run', () => {
  it('holds one entry for two shapes that wear one picture, and the fills of both name it', () => {
    const svg = svgOf(drawingOfPictures([{ text: lantern(TEAL_TO_OCHRE) }, { text: lantern(TEAL_TO_OCHRE) }]))
    expect(entriesOf(svg)).toEqual([entry(TEAL_TO_OCHRE, 'run-fill')])
    expect(fillsNamed(svg)).toEqual(['run-fill', 'run-fill', 'run-fill', 'run-fill'])
  })

  it('holds two different runs under two ids, in the order of the shapes that use them, and each fill names its own', () => {
    const svg = svgOf(drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: lantern(TEAL_TO_OCHRE) }]))
    expect(entriesOf(svg)).toEqual([entry(ROSE_TO_NAVY, 'run-fill'), entry(TEAL_TO_OCHRE, 'run-fill-2')])
    expect(fillsNamed(svg)).toEqual(['run-fill', 'run-fill-2', 'run-fill-2', 'run-fill-2'])
  })

  it('holds the same run of two different pictures once', () => {
    const svg = svgOf(drawingOfPictures([{ text: kite(TEAL_TO_OCHRE) }, { text: lantern(TEAL_TO_OCHRE) }]))
    expect(entriesOf(svg)).toEqual([entry(TEAL_TO_OCHRE, 'run-fill')])
    expect(fillsNamed(svg)).toEqual(['run-fill', 'run-fill', 'run-fill'])
  })

  it('holds one entry for 2,000 shapes of one picture', () => {
    const svg = svgOf(drawingOfPictures(Array.from({ length: 2000 }, () => ({ text: kite(ROSE_TO_NAVY) }))))
    expect(entriesOf(svg)).toEqual([entry(ROSE_TO_NAVY, 'run-fill')])
    expect(fillsNamed(svg)).toHaveLength(2000)
    expect(new Set(fillsNamed(svg))).toEqual(new Set(['run-fill']))
  })

  it('lays the entries in one element of the head, before the first thing that is drawn', () => {
    const svg = svgOf(drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }]))
    const head = `  <defs>\n    ${runSvgUnder(ROSE_TO_NAVY, 'run-fill')}\n    ${runSvgUnder(TEAL_TO_OCHRE, 'run-fill-2')}\n  </defs>\n`
    expect(svg.split('<defs>')).toHaveLength(2)
    expect(svg.indexOf(head)).toBeGreaterThan(svg.indexOf('</title>'))
    expect(svg.indexOf(head)).toBeLessThan(svg.indexOf('<rect'))
    expect(svg.indexOf(head)).toBeLessThan(svg.indexOf('<g'))
  })

  it('holds nothing in an entry but its id, numbers and colours of six digits', () => {
    const svg = svgOf(drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: kite({ kind: 'linear', x1: -3.5, y1: 0.125, x2: 140, y2: 99.75, stops: ROSE_TO_NAVY.stops }) }]))
    expect(entriesOf(svg)).toHaveLength(3)
    for (const { text } of entriesOf(svg)) expect(text).toMatch(ENTRY)
  })

  it('says nothing of a gradient', async () => {
    expect(await saidOf(drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }]))).toBe('')
  })

  it('runs on a see-through shape and on a turned shape', () => {
    const svg = svgOf(drawingOfPictures([{ text: kite(TEAL_TO_OCHRE), style: { opacity: 0.5 } }, { text: kite(TEAL_TO_OCHRE), more: { rotation: 30 } }]))
    expect(entriesOf(svg)).toEqual([entry(TEAL_TO_OCHRE, 'run-fill')])
    expect(fillsNamed(svg)).toEqual(['run-fill', 'run-fill'])
    expect(svg).toContain('opacity="0.5"><polygon points="70,4 132,50 70,96 8,50" fill="url(#run-fill)"/>')
    expect(svg).toContain('rotate(30)')
  })

  it('writes a run out of a circle that a picture made by hand holds', () => {
    const ripple: Run = { kind: 'radial', cx: 70, cy: 50, r: 46, stops: ROSE_TO_NAVY.stops }
    const flat = buildFlatDiagram(drawingOfPictures([{ text: kite(TEAL_TO_OCHRE) }]), { tell: tellNobody })
    const layers = flat.layers.map((layer) => ({
      ...layer,
      shapes: layer.shapes.map((shape) => (shape.art ? { ...shape, fill: middleOf(ripple), art: { ...shape.art, elements: shape.art.elements.map((element) => ({ ...element, fill: middleOf(ripple), run: ripple })) } } : shape)),
    }))
    const { svg } = renderFlatSvg({ ...flat, layers })
    expect(entriesOf(svg)).toEqual([entry(ripple, 'run-fill')])
    expect(entriesOf(svg)[0].text).toMatch(/^<radialGradient id="run-fill" gradientUnits="userSpaceOnUse" cx="70" cy="50" r="46">/)
    expect(fillsNamed(svg)).toEqual(['run-fill'])
  })
})

describe('a picture under a colour that is not its own, in the SVG of a drawing', () => {
  it('is flat on a recoloured copy beside a body that runs in its own colour', () => {
    const svg = svgOf(drawingOfPictures([{ text: kite(TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE), style: { fill: '#2b8a3e' } }]))
    expect(entriesOf(svg)).toEqual([entry(TEAL_TO_OCHRE, 'run-fill')])
    expect(fillsNamed(svg)).toEqual(['run-fill'])
    expect(svg).toContain('<polygon points="70,4 132,50 70,96 8,50" fill="#2b8a3e"/>')
  })

  it.each([
    ['a shape in a colour of the person’s', drawingOfPictures([{ text: kite(ROSE_TO_NAVY), style: { fill: '#2b8a3e' } }])],
    ['a picture in one ink', drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE), style: { iconMode: 'mono' } }])],
    ['a picture as outlines', drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE), style: { iconMode: 'outline' } }])],
    ['a mark in a mark colour', drawingOfPictures([{ text: signalLantern(ROSE_TO_NAVY, TEAL_TO_OCHRE), style: { fill: '#2b8a3e', markColor: '#fcc419' } }])],
  ])('makes no entry and says nothing: %s', async (_, doc) => {
    const svg = svgOf(doc)
    expect(entriesOf(svg)).toEqual([])
    expect(fillsNamed(svg)).toEqual([])
    expect(svg).not.toContain('<defs>')
    expect(await saidOf(doc)).toBe('')
  })
})

describe('a drawing in which no picture runs, as an SVG', () => {
  const running = drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: lantern(TEAL_TO_OCHRE) }])
  /** The same drawing, each shape wearing its lantern in the middle colours. */
  const plain = structuredClone(running)
  plain.nodes.s1.artSvg = plainLantern(ROSE_TO_NAVY, TEAL_TO_OCHRE)
  plain.nodes.s2.artSvg = plainLantern(TEAL_TO_OCHRE)

  it('gains no element: it is the text of the drawing whose pictures run without its entries, each fill in its middle colour', () => {
    const svg = svgOf(plain)
    expect(svg).not.toContain('<defs>')
    expect(svg).not.toContain('url(')
    const flattened = svgOf(running)
      .replace(/ {2}<defs>\n(?: {4}<linearGradient.*\n)+ {2}<\/defs>\n/, '')
      .replaceAll('url(#run-fill)', middleOf(ROSE_TO_NAVY))
      .replaceAll('url(#run-fill-2)', teal)
    expect(flattened).toBe(svg)
  })

  it('is the text that a drawing whose pictures run has where one colour is asked for', () => {
    expect(svgOf(running, { pictures: 'one-colour', tell: tellNobody })).toBe(svgOf(plain))
  })
})

describe('the SVG of a drawing whose pictures run, asked for one colour', () => {
  it('holds no entry and tells once that each gradient is one colour', async () => {
    const doc = drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }])
    expect(entriesOf(svgOf(doc, { pictures: 'one-colour', tell: tellNobody }))).toEqual([])
    expect(await saidOf(doc, { pictures: 'one-colour' })).toBe('Each gradient of a picture is one colour in this file: the colour at its middle.')
  })
})

describe('the ids of the gradients of a file', () => {
  it('are taken by no shape and no layer that is named as one, and every id of the file stands once', () => {
    const doc = drawingOfPictures([
      { text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE), more: { label: 'run-fill' } },
      { text: kite(TEAL_TO_OCHRE), more: { label: 'run-fill-2' } },
      { text: kite(ROSE_TO_NAVY), more: { label: 'Run fill' } },
    ])
    doc.layers[0].name = 'run-fill'
    const svg = svgOf(doc)
    const ids = idsOf(svg)
    expect(entriesOf(svg).map(({ id }) => id)).toEqual(['run-fill', 'run-fill-2'])
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.filter((id) => id === 'run-fill' || id === 'run-fill-2')).toHaveLength(2)
    expect(ids).toEqual(expect.arrayContaining(['layer-1-run-fill', 'shape-run-fill', 'shape-run-fill-2', 'shape-run-fill-3']))
  })

  it('are the file’s own whatever a picture names its gradients: a text that names them as the file does is read by what they say', () => {
    // The text names the teal run as the file names its first and the rose run as its second, and uses the rose one first.
    const text =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 100"><defs>${runSvgUnder(TEAL_TO_OCHRE, 'run-fill')}${runSvgUnder(ROSE_TO_NAVY, 'run-fill-2')}</defs>` +
      '<rect x="10" y="6" width="120" height="88" fill="url(#run-fill-2)" data-role="body"/><circle cx="70" cy="50" r="22" fill="url(#run-fill)"/></svg>'
    const svg = svgOf(drawingOfPictures([{ text }]))
    expect(entriesOf(svg)).toEqual([entry(ROSE_TO_NAVY, 'run-fill'), entry(TEAL_TO_OCHRE, 'run-fill-2')])
    expect(fillsNamed(svg)).toEqual(['run-fill', 'run-fill-2'])
  })

  it('are sixty for the sixty different runs of one picture, and each fill of two shapes that wear it names its own', () => {
    const runs: Run[] = Array.from({ length: 60 }, (_, at) => ({ kind: 'linear', x1: 0, y1: 0, x2: at + 1, y2: 0, stops: ROSE_TO_NAVY.stops }))
    const strips = runs.map((_, at) => `<rect x="${at * 2}" y="0" width="2" height="100" fill="url(#g${at + 1})"/>`).join('')
    const text = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 100"><defs>${runs.map((run, at) => runSvg(run, at + 1)).join('')}</defs>${strips}</svg>`
    const svg = svgOf(drawingOfPictures([{ text }, { text }]))
    const ids = runs.map((_, at) => (at === 0 ? 'run-fill' : `run-fill-${at + 1}`))
    expect(entriesOf(svg)).toEqual(runs.map((run, at) => entry(run, ids[at])))
    expect(fillsNamed(svg)).toEqual([...ids, ...ids])
    expect(new Set(idsOf(svg)).size).toBe(idsOf(svg).length)
  })

  it('are taken by no band that is named as one, and no gradient of a band takes one of theirs', () => {
    const { doc } = sankeyBesideCounted(3)
    const worn = drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }]).nodes.s1
    doc.nodes.s1 = { ...worn, layerId: doc.layers[0].id }
    const flat = buildFlatDiagram(doc, { states: true, bands: true, tell: tellNobody })
    const layers = flat.layers.map((layer) => ({ ...layer, bands: layer.bands?.map((band, at) => ({ ...band, name: at === 0 ? 'run-fill' : 'run-fill-2', blend: ['#0b7285', '#e67700'] })) }))
    const { svg } = renderFlatSvg({ ...flat, layers })
    const ids = idsOf(svg)
    expect(entriesOf(svg).map(({ id }) => id).filter((id) => id.startsWith('run-'))).toEqual(['run-fill', 'run-fill-2'])
    expect(entriesOf(svg).map(({ id }) => id).filter((id) => id.startsWith('blend-'))).toHaveLength(3)
    expect(ids).toEqual(expect.arrayContaining(['band-run-fill', 'band-run-fill-2']))
    expect(new Set(ids).size).toBe(ids.length)
    expect(fillsNamed(svg).filter((id) => id.startsWith('run-'))).toEqual(['run-fill', 'run-fill-2'])
  })
})
