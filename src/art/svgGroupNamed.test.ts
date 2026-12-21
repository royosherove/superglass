import { describe, expect, it } from 'vitest'
import type { Artwork } from './parse'
import { artworkFromText } from './registry'
import { middleOf, runKey, runSvg } from './run'
import type { Run } from './run'
import { artGroup } from './svg'

/**
 * The group of a picture in a larger drawing (`artGroup`) fills an element that runs with the gradient that its
 * caller names for the run. Told of no name it writes one flat colour, as it did.
 */

/** A run along a line. */
type Line = Extract<Run, { kind: 'linear' }>

const DAWN: Line = {
  kind: 'linear',
  x1: 0,
  y1: 0,
  x2: 0,
  y2: 60,
  stops: [
    { offset: 0, color: '#f08c00' },
    { offset: 1, color: '#5f3dc4' },
  ],
}

const TIDE: Line = {
  kind: 'linear',
  x1: 0,
  y1: 0,
  x2: 90,
  y2: 0,
  stops: [
    { offset: 0, color: '#0ca678' },
    { offset: 1, color: '#1864ab' },
  ],
}

const beaconText = (head: string, tower: string, pane: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 60">${head}` +
  `<rect x="3" y="3" width="84" height="54" fill="${tower}" data-role="body"/>` +
  `<circle cx="24" cy="30" r="10" fill="${tower}"/>` +
  `<rect x="50" y="20" width="30" height="20" fill="${pane}"/>` +
  '<path d="M5 5h10v10z" fill="#222222"/></svg>'

function pictureOf(text: string): Artwork {
  const art = artworkFromText(text)
  if (!art) throw new Error('The text is no picture.')
  return art
}

/** A beacon, 90 by 60: its tower (the body) and a disc on it run as `DAWN`, a pane as `TIDE`, a wedge is plain. */
const beacon = pictureOf(beaconText(`<defs>${runSvg(DAWN, 1)}${runSvg(TIDE, 2)}</defs>`, 'url(#g1)', 'url(#g2)'))
/** The same beacon with each fill in the middle colour of its run. */
const plainBeacon = pictureOf(beaconText('', middleOf(DAWN), middleOf(TIDE)))

const dawn = middleOf(DAWN)
const at = { cx: 310, cy: 140, width: 180, depth: 120, rotation: 20, fill: dawn, opacity: 0.6 }
const byKey = (run: Run): string => (runKey(run) === runKey(TIDE) ? 'tide' : 'dawn')
/** A copy of the beacon whose pane says `run`, laid by hand, in the middle colour of that run. */
const withPane = (run: Run): Artwork => ({ ...beacon, elements: beacon.elements.map((element, i) => (i === 2 ? { ...element, run, fill: middleOf(run) } : element)) })

describe('the group of a picture in a file that names its runs', () => {
  it('fills each element that runs with the name that the file says for its run', () => {
    const asked: Run[] = []
    const group = artGroup(beacon, at, (run) => {
      asked.push(run)
      return byKey(run)
    })
    expect(group).toContain('<rect x="3" y="3" width="84" height="54" fill="url(#dawn)"/>')
    expect(group).toContain('<circle cx="24" cy="30" r="10" fill="url(#dawn)"/>')
    expect(group).toContain('<rect x="50" y="20" width="30" height="20" fill="url(#tide)"/>')
    expect(group).toContain('<path d="M5 5h10v10z" fill="#222222"/>')
    expect(asked.map(runKey)).toEqual([runKey(DAWN), runKey(DAWN), runKey(TIDE)])
  })

  it('differs from the group in flat colours by those fills alone', () => {
    const named = artGroup(beacon, at, byKey)
    expect(named.replaceAll('url(#dawn)', dawn).replaceAll('url(#tide)', middleOf(TIDE))).toBe(artGroup(plainBeacon, at))
  })

  it('is the group in flat colours, to the byte, where the file names no run', () => {
    expect(artGroup(beacon, at)).toBe(artGroup(plainBeacon, at))
    expect(artGroup(beacon, at, () => null)).toBe(artGroup(plainBeacon, at))
  })

  it('writes a body under another colour in that colour without asking, and the disc beside it runs still', () => {
    const asked: Run[] = []
    const group = artGroup(beacon, { ...at, fill: '#2b8a3e' }, (run) => {
      asked.push(run)
      return byKey(run)
    })
    expect(group).toContain('<rect x="3" y="3" width="84" height="54" fill="#2b8a3e"/>')
    expect(group).toContain('<circle cx="24" cy="30" r="10" fill="url(#dawn)"/>')
    expect(asked.map(runKey)).toEqual([runKey(DAWN), runKey(TIDE)])
  })

  it.each([
    ['of one colour', { ...TIDE, stops: TIDE.stops.slice(0, 1) }],
    ['along a line of no length', { ...TIDE, x2: 0 }],
    ['out of a circle of no radius', { kind: 'radial', cx: 65, cy: 30, r: 0, stops: TIDE.stops }],
  ] as const)('does not ask for a run %s: the element is its one colour', (_, run) => {
    const asked: Run[] = []
    const group = artGroup(withPane(run), at, (said) => {
      asked.push(said)
      return 'dawn'
    })
    expect(group).toContain(`<rect x="50" y="20" width="30" height="20" fill="${middleOf(run)}"/>`)
    expect(asked.map(runKey)).toEqual([runKey(DAWN), runKey(DAWN)])
  })

  it('asks with the run as it is kept, along a line and out of a circle', () => {
    const asked: Run[] = []
    const ask = (run: Run): string => {
      asked.push(run)
      return 'pane'
    }
    expect(artGroup(withPane({ ...TIDE, x2: 90.00049 }), at, ask)).toContain('<rect x="50" y="20" width="30" height="20" fill="url(#pane)"/>')
    expect(artGroup(withPane({ kind: 'radial', cx: 65, cy: 30, r: 15, stops: TIDE.stops }), at, ask)).toContain('<rect x="50" y="20" width="30" height="20" fill="url(#pane)"/>')
    const panes = asked.filter((run) => runKey(run) !== runKey(DAWN))
    expect(panes).toEqual([
      { ...TIDE, x2: 90 },
      { kind: 'radial', cx: 65, cy: 30, r: 15, stops: TIDE.stops },
    ])
  })
})
