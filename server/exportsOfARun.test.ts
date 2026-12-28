import { describe, expect, it } from 'vitest'
import { EXPORT_WHATS, Exporter, isOfARun } from './render'
import type { ExportWhat } from './render'

/** The kinds of export that a scenario is worked out for. */
const OF_A_RUN = ['story', 'results', 'trace', 'bottleneck', 'movie']

const KINDS = Object.keys(EXPORT_WHATS) as ExportWhat[]

describe('which exports are of a run', () => {
  it.each(KINDS)('is said of every kind: %s', (what) => {
    expect(isOfARun(what)).toBe(OF_A_RUN.includes(what))
  })

  it.each(KINDS)('decides which text takes a place in the line of runs: %s', (what) => {
    expect(Exporter.worksRun('md', { what })).toBe(OF_A_RUN.includes(what))
  })

  it.each(KINDS)('a step past the first or a piece of work is of a run for the diagram and for the kinds of a run: %s', (what) => {
    const works = what === 'diagram' || OF_A_RUN.includes(what)
    expect([Exporter.worksRun('png', { what, beat: 2 }), Exporter.worksRun('png', { what, work: 'lead' })]).toEqual([works, works])
    expect(Exporter.worksRun('png', { what })).toBe(false)
  })

  it('leaves a word that names no kind to the refusal of the export: it is asked as a text of a run', () => {
    expect(Exporter.worksRun('md', { what: 'lantern' })).toBe(true)
    expect(Exporter.worksRun('png', { what: 'lantern' })).toBe(false)
    expect(Exporter.worksRun('md', { what: 'constructor' })).toBe(true)
  })
})
