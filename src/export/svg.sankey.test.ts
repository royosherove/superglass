// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { sankeysOf } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { bandsDrawn } from '../scene/sankey/bandArrays'
import { barWords } from '../scene/sankey/labelPlace'
import { buildFlatDiagram } from './flat/build'
import { drawnOnPages } from './flat/drawn'
import { toSvgPath } from './flat/path'
import { renderSvg, usedFontCuts } from './svg'

/** The examples of the tab Sankey. */
const EXAMPLES = ['household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens']

/** The file as a document: a file that is not well-formed fails the row. */
function read(svg: string): Document {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const error = doc.querySelector('parsererror')
  if (error) throw new Error(`The SVG is not well-formed: ${error.textContent}`)
  return doc
}

const said = (...points: number[]): string => String.fromCodePoint(...points)

/** A name that is markup: an angle bracket, a letter, an angle bracket, an ampersand, a double and a single quote. */
const MARKUP = said(0x3c, 0x62, 0x3e, 0x26, 0x22, 0x27)

describe('a Sankey in a saved SVG', () => {
  it.each(EXAMPLES)('%s: a path for each band that the stage draws, and no connector where a band is', (id) => {
    const doc = loadSample(id) as ArchDocument
    const file = read(renderSvg(doc).svg)
    const stage = sankeysOf(doc).flatMap((sankey) => bandsDrawn(doc, sankey.id))
    const bands = [...file.querySelectorAll('g[data-band]')]
    expect(stage.length).toBeGreaterThan(3)
    expect(bands.map((band) => band.getAttribute('data-id')).toSorted()).toEqual(stage.map((band) => band.id).toSorted())
    for (const band of bands) {
      expect(band.querySelectorAll('path').length).toBeGreaterThan(0)
      expect(file.querySelectorAll(`g[id^="connector-"][data-id="${band.getAttribute('data-id')}"]`).length).toBe(0)
    }
    // A band is written before both its bars, whatever their layers: no bar is under a band.
    const written = [...file.querySelectorAll('g[data-band], g[data-kind]')]
    for (const band of bands) {
      const { source, target } = doc.edges[band.getAttribute('data-id')!]
      for (const bar of [source.nodeId, target.nodeId]) expect(written.indexOf(band)).toBeLessThan(written.findIndex((group) => group.hasAttribute('data-kind') && group.getAttribute('data-id') === bar))
    }
  })

  it.each(EXAMPLES)('%s: the name and the amount of each bar are text beside it, once', (id) => {
    const doc = loadSample(id) as ArchDocument
    const file = read(renderSvg(doc).svg)
    const stage = sankeysOf(doc).flatMap((sankey) => barWords(doc, sankey.id).filter((words) => words.fits))
    for (const words of stage) {
      const beside = file.querySelector(`g[data-words-for="${words.id}"]`)
      expect([...(beside?.querySelectorAll('tspan') ?? [])].map((span) => [span.textContent, Number(span.getAttribute('x'))])).toEqual(words.lines.map((line) => [line.text, Number(line.x.toFixed(2))]))
      expect(beside?.querySelectorAll('rect').length).toBe(words.plate ? 1 : 0)
    }
    const texts = [...file.querySelectorAll('text')].map((text) => text.textContent)
    for (const line of stage.flatMap((words) => words.lines)) expect(texts.filter((text) => text === line.text).length).toBe(stage.flatMap((words) => words.lines).filter((other) => other.text === line.text).length)
  })

  it('the path of a band is its outline in the flat drawing, filled as strongly as its style is drawn', () => {
    const doc = budget()
    const flat = buildFlatDiagram(doc, { bands: true })
    const file = read(renderSvg(doc).svg)
    for (const band of flat.layers.flatMap((layer) => layer.bands ?? [])) {
      const path = file.querySelector(`g[data-band][data-id="${band.id}"] path`)
      expect(path?.getAttribute('d')).toBe(toSvgPath(band.path))
      expect(Number(path?.getAttribute('fill-opacity'))).toBeCloseTo(band.opacity, 2)
      expect(path?.getAttribute('stroke')).toBeNull()
    }
  })

  it('a band between two bars of two colours is filled with a gradient from the one to the other, and a band of one colour with that colour', () => {
    const doc = budget()
    doc.nodes.Salary.style.fill = '#1d4ed8'
    doc.nodes.Budget.style.fill = '#b45309'
    doc.nodes.Rent.style.fill = '#b45309'
    const flat = buildFlatDiagram(doc, { bands: true })
    const file = read(renderSvg(doc).svg)
    const of = (id: string) => ({ band: flat.layers.flatMap((layer) => layer.bands ?? []).find((band) => band.id === id)!, group: file.querySelector(`g[data-band][data-id="${id}"]`)! })

    const turning = of('e-Salary-Budget')
    const gradient = turning.group.querySelector('linearGradient')!
    const stops = [...gradient.querySelectorAll('stop')]
    expect(turning.band.colour.from).not.toBe(turning.band.colour.to)
    expect([stops[0].getAttribute('stop-color'), stops.at(-1)?.getAttribute('stop-color')]).toEqual([turning.band.colour.from, turning.band.colour.to])
    expect([stops[0].getAttribute('offset'), stops.at(-1)?.getAttribute('offset')]).toEqual(['0', '1'])
    expect(['x1', 'y1', 'x2', 'y2'].map((name) => Number(gradient.getAttribute(name)))).toEqual([turning.band.from.x, turning.band.from.y, turning.band.to.x, turning.band.to.y].map((value) => Number(value.toFixed(2))))
    expect(gradient.getAttribute('gradientUnits')).toBe('userSpaceOnUse')
    expect(turning.group.querySelector('path')?.getAttribute('fill')).toBe(`url(#${gradient.getAttribute('id')})`)

    const plain = of('e-Budget-Rent')
    expect(plain.group.querySelector('linearGradient')).toBeNull()
    expect(plain.group.querySelector('path')?.getAttribute('fill')).toBe(plain.band.colour.from)
  })

  it('a name of markup is written as text, and no id of a gradient is made of a name', () => {
    const doc = budget()
    doc.nodes.Salary.label = MARKUP
    doc.nodes.Salary.style.fill = '#1d4ed8'
    doc.nodes.Budget.label = `blend-band ${MARKUP}`
    const { svg } = renderSvg(doc)
    const file = read(svg)
    expect(file.querySelectorAll('b').length).toBe(0)
    expect(svg).not.toContain(MARKUP.slice(0, 3))
    expect([...file.querySelectorAll('g[data-words-for="Salary"] tspan')].map((span) => span.textContent)[0]).toBe(MARKUP)
    expect(file.querySelector('g[data-band][data-id="e-Salary-Budget"]')?.getAttribute('data-name')).toBe(`${MARKUP} to blend-band ${MARKUP}`)

    const ids = [...file.querySelectorAll('[id]')].map((one) => one.getAttribute('id'))
    expect(new Set(ids).size).toBe(ids.length)
    const gradients = [...file.querySelectorAll('linearGradient')].map((one) => one.getAttribute('id')!)
    expect(gradients.length).toBeGreaterThan(0)
    for (const id of gradients) expect(id).toMatch(/^blend-band(-\d+)?$/)
    const filled = [...svg.matchAll(/url\(([^)]*)\)/g)].map(([, to]) => to)
    expect(filled.toSorted()).toEqual(gradients.map((id) => `#${id}`).toSorted())
  })

  it('a fill of a bar that is no colour reaches no band: the file points at nothing outside itself', () => {
    const doc = budget()
    doc.nodes.Salary.style.fill = `url(${said(0x68, 0x74, 0x74, 0x70)}://example.invalid/a.svg#b)`
    doc.nodes.Budget.style.fill = `red${said(0x22)} onload=${said(0x22)}x`
    const { svg } = renderSvg(doc)
    const file = read(svg)
    expect(svg).not.toContain('example.invalid')
    expect(svg).not.toContain('onload')
    for (const colour of [...file.querySelectorAll('g[data-band] stop')].map((stop) => stop.getAttribute('stop-color'))) expect(colour).toMatch(/^#[0-9a-f]{6}$/)
    for (const fill of [...file.querySelectorAll('g[data-band] path')].map((path) => path.getAttribute('fill'))) expect(fill).toMatch(/^(#[0-9a-f]{6}|url\(#blend-band(-\d+)?\))$/)
  })

  it('the font that the file carries holds the bold of the names, and the count of what the page draws does not fall', () => {
    const doc = loadSample('household-budget') as ArchDocument
    const flat = buildFlatDiagram(doc, { bands: true, states: true })
    expect([...usedFontCuts(flat)].toSorted()).toEqual([...new Set([...usedFontCuts(flat), 'bold', 'regular'])].toSorted())
    expect(drawnOnPages([flat])).toBeGreaterThanOrEqual(drawnOnPages([buildFlatDiagram(doc, { states: true })]))
  })

  it('a drawing without a Sankey is written as it was', () => {
    const doc = loadSample('tiny') as ArchDocument
    expect(buildFlatDiagram(doc, { bands: true, states: true })).toEqual(buildFlatDiagram(doc, { states: true }))
  })
})
