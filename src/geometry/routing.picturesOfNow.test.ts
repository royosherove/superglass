import { describe, expect, it } from 'vitest'
import { officialArtReady, packArtwork, registerShapeTheme } from '../art'
import { setOfficialRestLoader } from '../art/official/loader'
import { REST } from '../art/official/rest'
import type { ArchDocument, ID, Vec3 } from '../model/types'
import type { RoutedEdge } from './routeTypes'
import { getRoutes } from './routing'
import { makeDoc } from './testing/drawing'
import { along, FILLS_ITS_SQUARE, fromTheOutline, insideThePicture, rowOfThree, SQUARE, WIDE_AND_LOW } from './testing/onThePicture'

/** A set of this file's own, laid twice under one id: a picture that came later takes the place of the first. */
const SET = { id: 'x-rowpics', name: 'Row pictures', description: '' }

/** The longest head of a line 2.5 wide (`arrowSize` of the stage). */
const HEAD = 15

const routeOf = (doc: ArchDocument, id: ID): RoutedEdge => getRoutes(doc).get(id) as RoutedEdge
const endOf = (route: RoutedEdge): Vec3 => route.samples[route.samples.length - 1]

describe('a connector ends on the picture that its shape has now', () => {
  it('for the same document, after another picture took the place of the one it was routed to', () => {
    registerShapeTheme(SET, { gate: FILLS_ITS_SQUARE, kiln: WIDE_AND_LOW })
    const doc = rowOfThree(SET.id)
    const third = doc.nodes.third
    const before = endOf(routeOf(doc, 'long'))
    expect(fromTheOutline(third, before)).toBeLessThan(1e-6)

    registerShapeTheme(SET, { kiln: FILLS_ITS_SQUARE })
    // The end that was worked out for the low picture stands this far inside the one that fills the square.
    expect(insideThePicture(third, before)).toBeCloseTo(18.75, 6)
    const after = routeOf(doc, 'long')
    expect(fromTheOutline(third, endOf(after))).toBeLessThan(1e-6)
    expect(Math.max(...along(after, after.length - HEAD).map((point) => insideThePicture(third, point)))).toBeLessThan(1e-6)
  })

  it('and a connector that passes the shape goes round the picture that it has now', () => {
    registerShapeTheme(SET, { post: WIDE_AND_LOW })
    const doc = makeDoc(
      [
        { id: 'from', kind: 'roundedBox', x: 0, z: 0, size: SQUARE },
        { id: 'between', art: `${SET.id}/post`, label: '', x: 220, z: 0, size: { width: 192, depth: 192, height: 18 } },
        { id: 'to', kind: 'roundedBox', x: 440, z: 0, size: SQUARE },
      ],
      [{ id: 'passes', source: 'from', target: 'to' }],
    )
    const deepest = (route: RoutedEdge): number => Math.max(...along(route).map((point) => insideThePicture(doc.nodes.between, point)))
    const before = routeOf(doc, 'passes')
    expect(deepest(before)).toBe(0)

    registerShapeTheme(SET, { post: FILLS_ITS_SQUARE })
    // The way round the low picture runs through the one that fills the square.
    expect(deepest(before)).toBeCloseTo(20, 6)
    expect(deepest(routeOf(doc, 'passes'))).toBe(0)
  })

  it('when an official picture arrives that is not the square that stood in for it', async () => {
    const BRAKET = 'tiles/aws-braket'
    let arrive: (texts: Readonly<Record<string, string>>) => void = () => undefined
    setOfficialRestLoader(() => new Promise((resolve) => (arrive = resolve)))
    const doc = makeDoc(
      [
        { id: 'from', kind: 'roundedBox', x: 0, z: 0, size: SQUARE },
        { id: 'to', art: BRAKET, x: 0, z: 300, size: SQUARE },
      ],
      [{ id: 'down', source: 'from', target: 'to' }],
    )
    const before = endOf(routeOf(doc, 'down'))
    expect(fromTheOutline(doc.nodes.to, before)).toBeLessThan(1e-6)

    // The pictures of the app keep the outline of their square: a made-up one that is low shows that the router follows.
    const standIn = packArtwork(BRAKET)
    arrive(Object.fromEntries(Object.keys(REST).map((id) => [id, WIDE_AND_LOW])))
    await officialArtReady()
    expect(packArtwork(BRAKET)).not.toBe(standIn)
    expect(fromTheOutline(doc.nodes.to, before)).toBeCloseTo(18.75, 6)
    expect(fromTheOutline(doc.nodes.to, endOf(routeOf(doc, 'down')))).toBeLessThan(1e-6)
  })
})

describe('nothing is worked out twice', () => {
  const plain = (): ArchDocument =>
    makeDoc(
      [
        { id: 'a', kind: 'roundedBox', x: 0, z: 0, size: SQUARE },
        { id: 'b', kind: 'roundedBox', x: 300, z: 200, size: SQUARE },
      ],
      [{ id: 'joins' }],
    )

  it('the same Map of routes comes back while no picture of the drawing is another, whatever set comes', () => {
    registerShapeTheme(SET, { gate: FILLS_ITS_SQUARE, kiln: FILLS_ITS_SQUARE })
    const [pictures, boxes] = [rowOfThree(SET.id), plain()]
    const [ofPictures, ofBoxes] = [getRoutes(pictures), getRoutes(boxes)]
    expect(getRoutes(pictures)).toBe(ofPictures)

    registerShapeTheme({ id: 'x-otherrow', name: 'Other row', description: '' }, { gate: WIDE_AND_LOW })
    registerShapeTheme(SET, { vat: WIDE_AND_LOW })
    expect(getRoutes(pictures)).toBe(ofPictures)
    expect(getRoutes(boxes)).toBe(ofBoxes)
  })

  it('a picture that is another costs one new Map, in which a connector that it does not touch keeps its route', () => {
    registerShapeTheme(SET, { gate: FILLS_ITS_SQUARE, kiln: WIDE_AND_LOW })
    const [pictures, boxes] = [rowOfThree(SET.id), plain()]
    const [ofPictures, ofBoxes] = [getRoutes(pictures), getRoutes(boxes)]

    registerShapeTheme(SET, { kiln: FILLS_ITS_SQUARE })
    const anew = getRoutes(pictures)
    expect(anew).not.toBe(ofPictures)
    expect(anew.get('long')).not.toBe(ofPictures.get('long'))
    expect(anew.get('leaves')).toBe(ofPictures.get('leaves'))
    expect(getRoutes(pictures)).toBe(anew)
    expect(getRoutes(boxes)).toBe(ofBoxes)
  })
})
