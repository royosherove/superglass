import { describe, expect, it } from 'vitest'
import { ZONE_TAB, zoneTab } from '../../geometry/zoneTab'
import { NO_ZONE_WALLS, ZONE_WALLS_USUAL, zoneFrameDrawn, zoneWallStrength } from '../../geometry/zoneWall'
import { mix } from '../../model/colors'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { BRACKETS, TAB } from '../../model/zoneWords'
import type { Plate } from '../factory/plate'
import { DIMMED_OPACITY } from '../nodes/constants'
import type { SheetsUI } from '../stage/sheets/surface'
import { NAME_BLEED, paintName, plateOffset, plateOver, tabReach } from './namePaint'
import type { NameTab, NameWords } from './namePaint'
import { NAME_AIR, NAME_FLOOR, NAME_PAD, namePlaces, readAgainst, TAB_OUT, tabInZone, tabSeen, titleOnTabAt } from './nameRules'
import type { NameAsk, Pt, ZoneOfTab } from './nameRules'
import { titleAgainst } from './standsOn'
import { roomBeforeMark, roomInZone } from './titleMark'

/*
 * The small tab under the readable title of a zone whose title is on a tab: where it lies, by figures; what it
 * is painted in; and how the plate of the name holds it.
 */

const GROUND = '#0f2440'
const GREY = '#8a94a6'

/** The letters that the title of the zone lies in, in units, and the pixels a unit where the readable title takes over from it. */
const LETTERS = 15
const LIMIT = NAME_FLOOR / LETTERS
/** A zone of 440 by 300 as the tab is asked for it: level, with the wall of its kind. */
const zone = (more: Partial<ZoneOfTab> = {}): ZoneOfTab => ({
  size: { width: 440, height: 0, depth: 300 },
  rotation: 0,
  fontSize: LETTERS,
  signWidth: 0,
  radius: undefined,
  cut: false,
  lineWidth: 2,
  walls: ZONE_WALLS_USUAL,
  frame: undefined,
  ...more,
})
/** The north-west corner of the zone as it is seen, and the block of the readable title where the names stand it: 4 px in, 3 px under. */
const CORNER = { x: 100, y: 50 }
const IN = { x: 4, y: 3 }
const block = (width: number, height: number) => ({ x: CORNER.x + IN.x, y: CORNER.y + IN.y, width, height })
/** The tab of the stage under those words: the rule of the plate for them in the letters that the title lies in. */
const onStage = (of: ZoneOfTab, words: { width: number; height: number }) => zoneTab(of, { width: ((words.width - NAME_PAD * 2) * LETTERS) / NAME_FLOOR, height: ((words.height - NAME_PAD * 2) * LETTERS) / NAME_FLOOR })
/** The small tab at every zoom from where the readable title takes over down to a tenth of a pixel a unit. */
const walked = (of: ZoneOfTab, words: { x: number; y: number; width: number; height: number }) => {
  const seen: Array<ReturnType<typeof tabSeen>> = []
  for (let pixels = LIMIT; pixels >= 0.1; pixels -= 0.002) seen.push(tabSeen(of, CORNER, pixels, words, NAME_FLOOR))
  return seen
}

/** The four corners of the zone of 440 by 300 as a flat stage shows them, north-west first. */
const seenFlat = (pixels: number): Pt[] => [CORNER, { x: CORNER.x + 440 * pixels, y: CORNER.y }, { x: CORNER.x + 440 * pixels, y: CORNER.y + 300 * pixels }, { x: CORNER.x, y: CORNER.y + 300 * pixels }]
/** The title of that zone as the names are asked for it, with a block of readable words. */
const asked = (pixels: number, more: Partial<NameAsk> = {}): NameAsk => ({ id: 'z', width: 72, height: 15, lies: 'corner', shape: { x: CORNER.x, y: CORNER.y, width: 440 * pixels, height: 300 * pixels }, corners: seenFlat(pixels), ...more })
const inCorner = (ask: NameAsk) => namePlaces(ask).find(({ place }) => place === 'corner')!.box

describe('the small tab under the readable title of a zone, where it lies', () => {
  it('is the tab that the stage draws where the letters of the title are exactly as large as the readable ones', () => {
    const letters = 15
    const pixels = NAME_FLOOR / letters
    // The words as the stage measures them, in units, and as the names do, in pixels with the pixel of their rim all round.
    const words = { width: 96, height: 18 }
    for (const framed of [zone({ frame: BRACKETS }), zone({ walls: NO_ZONE_WALLS })]) {
      const stage = zoneTab({ ...framed, fontSize: letters }, words)
      const at = inCorner(asked(pixels, { onTab: titleOnTabAt(framed, pixels, NAME_FLOOR) ?? undefined, width: words.width * pixels + NAME_PAD * 2, height: words.height * pixels + NAME_PAD * 2 }))
      const small = tabSeen(framed, CORNER, pixels, at, NAME_FLOOR)
      if (!stage || !small) throw new Error('no tab')
      // Each side on the whole pixel nearest to where the stage draws it.
      expect(at.x + small.left).toBe(Math.round(CORNER.x + stage.west * pixels))
      expect(at.y + small.top).toBe(Math.round(CORNER.y + stage.north * pixels))
      expect(at.x + small.right).toBe(Math.round(CORNER.x + stage.east * pixels))
      expect(at.y + small.bottom).toBe(Math.round(CORNER.y + stage.south * pixels))
      expect(small.round).toEqual([stage.corners.northWest, stage.corners.northEast, stage.corners.southEast, stage.corners.southWest].map((radius) => Math.round(radius * pixels * 10) / 10))
    }
  })

  it('begins at the free floor inside a frame that is narrower than the title stands in, and under the words on a wall: never at the corner', () => {
    const pixels = 0.7
    const begins = (framed: ZoneOfTab): { x: number; y: number; rim: number } => {
      const at = inCorner(asked(pixels, { onTab: titleOnTabAt(framed, pixels, NAME_FLOOR) ?? undefined }))
      const small = tabSeen(framed, CORNER, pixels, at, NAME_FLOOR)
      if (!small) throw new Error('no tab')
      return { x: at.x + small.left - CORNER.x, y: at.y + small.top - CORNER.y, rim: small.left }
    }
    for (const framed of [zone({ frame: BRACKETS }), zone({ frame: 'dashed' }), zone({ walls: NO_ZONE_WALLS })]) {
      const inset = zoneFrameDrawn(framed.size, framed.lineWidth, framed.walls, framed.frame).inset
      expect(inset).toBeGreaterThan(0)
      expect(begins(framed)).toMatchObject({ x: Math.round(inset * pixels), y: Math.round(inset * pixels) })
    }
    // A wall is wider than the title stands in: the plate is whole under the words and the soft part of their rim, on the wall.
    const wall = zoneFrameDrawn(zone().size, 2, ZONE_WALLS_USUAL).inset
    expect(wall).toBeGreaterThan(12)
    expect(begins(zone()).rim).toBe(-NAME_BLEED)
    expect(begins(zone()).x).toBeGreaterThan(0)
    expect(begins(zone()).x).toBeLessThan(wall * pixels)
    // The wall is wider than a kerb, and a kerb wider than the line of a zone whose walls are not shown.
    expect(begins(zone()).x).toBeGreaterThan(begins(zone({ frame: BRACKETS })).x)
    expect(begins(zone({ frame: BRACKETS })).x).toBeGreaterThan(begins(zone({ walls: NO_ZONE_WALLS })).x)
  })

  it('far out, where the readable words end past it, goes on to their end and the air of a name, and never past the free edge of the floor', () => {
    const pixels = 0.08
    const wide = zone({ size: { width: 2000, height: 0, depth: 300 } })
    const words = block(60, 16)
    const bare = zoneTab({ ...wide, fontSize: NAME_FLOOR / pixels }, { width: 58 / pixels, height: 14 / pixels })
    if (!bare) throw new Error('no tab')
    // The rule of the plate alone would end before the words do.
    expect(bare.east * pixels).toBeLessThan(IN.x + words.width)
    expect(bare.south * pixels).toBeLessThan(IN.y + words.height)
    expect(tabSeen(wide, CORNER, pixels, words, NAME_FLOOR)).toMatchObject({ right: words.width + NAME_AIR, bottom: words.height + NAME_AIR })
    // A zone that is seen narrower than the words: the plate ends with the floor inside the frame, east and south.
    const narrow = tabSeen(zone(), CORNER, pixels, words, NAME_FLOOR)
    const inset = zoneFrameDrawn(zone().size, 2, ZONE_WALLS_USUAL).inset
    expect(narrow && narrow.right + IN.x).toBe(Math.round((440 - inset) * pixels))
    expect(narrow && narrow.bottom + IN.y).toBe(Math.round(21))
    expect((300 - inset) * pixels).toBeGreaterThan(21)
  })

  it('is none where the zone keeps its title with no plate, and none on a stage that shows no unit', () => {
    const words = block(60, 16)
    expect(tabSeen(zone(), CORNER, 0.4, words, NAME_FLOOR)).not.toBeNull()
    for (const without of [zone({ cut: true }), zone({ rotation: 45 })]) expect(tabSeen(without, CORNER, 0.4, words, NAME_FLOOR)).toBeNull()
    for (const pixels of [0, -1, Number.NaN]) expect(tabSeen(zone(), CORNER, pixels, words, NAME_FLOOR)).toBeNull()
  })

  it('is none at every zoom where the tab of the stage is cut to a round floor: a plate that is gone does not come back', () => {
    const pill = zone({ size: { width: 440, height: 0, depth: 140 }, radius: 70 })
    const circle = zone({ size: { width: 300, height: 0, depth: 300 }, radius: 150 })
    for (const round of [zone({ radius: 40 }), zone({ radius: 60 }), zone({ radius: 150 }), pill, circle]) {
      for (const words of [block(60, 16), block(38, 16), block(90, 16)]) {
        const said = `${round.size.width} by ${round.size.depth}, round by ${round.radius}, words of ${words.width}`
        expect(onStage(round, words)?.cut, said).toBeDefined()
        const seen = walked(round, words)
        expect(seen.length).toBeGreaterThan(300)
        // No plate comes after a zoom that showed none, and here none is shown at all.
        expect(seen.findIndex((tab, at) => at > 0 && tab !== null && seen[at - 1] === null), said).toBe(-1)
        expect(seen.filter((tab) => tab !== null), said).toEqual([])
      }
    }
    // A zone with the corners of its kind keeps its plate at every one of those zooms.
    expect(walked(zone(), block(60, 16)).every((tab) => tab !== null)).toBe(true)
  })

  it('is none where the tab of the stage lies on the floor whole and the plate as large as it is drawn would be cut', () => {
    const little = zone({ radius: 30 })
    const words = block(60, 16)
    expect(onStage(little, words)?.cut).toBeUndefined()
    expect(tabSeen(little, CORNER, 0.4, words, NAME_FLOOR)).not.toBeNull()
    // Here the readable words take the plate on into the arc of the north-east corner of the floor.
    const pixels = 0.157
    const inset = zoneFrameDrawn(little.size, 2, ZONE_WALLS_USUAL).inset
    const ends = (IN.x + words.width + NAME_AIR) / pixels
    expect(ends).toBeGreaterThan(440 - 30)
    expect(ends).toBeLessThan(440 - inset)
    expect(tabSeen(little, CORNER, pixels, words, NAME_FLOOR)).toBeNull()
  })

  it('stays on a zone whose corners are so little round that the tab of the stage lies on the floor whole, its corners round where they lie in a corner of the floor', () => {
    // As round as the zone of the browser case, under the same wall and title.
    const little = zone({ radius: 30 })
    const floor = 30 - zoneFrameDrawn(little.size, 2, ZONE_WALLS_USUAL).inset
    expect(floor).toBeGreaterThan(0)
    expect(onStage(little, block(60, 16))).toMatchObject({ corners: { northWest: floor, northEast: 0, southEast: ZONE_TAB.round, southWest: 0 } })
    expect(onStage(little, block(60, 16))?.cut).toBeUndefined()
    /** A radius as it is seen, to a tenth of a pixel. */
    const seen = (radius: number, pixels: number): number => Math.round(radius * pixels * 10) / 10
    expect(tabSeen(little, CORNER, LIMIT, block(60, 16), NAME_FLOOR)?.round).toEqual([seen(floor, LIMIT), 0, seen(ZONE_TAB.round, LIMIT), 0])
    expect(tabSeen(little, CORNER, 0.4, block(60, 16), NAME_FLOOR)?.round).toEqual([seen(floor, 0.4), 0, seen(ZONE_TAB.round, 0.4), 0])
    // Far out, where the readable words take the plate on to the free edge of the floor, its north-east corner goes round with the floor there.
    const pixels = 0.1
    const far = tabSeen(little, CORNER, pixels, block(38, 16), NAME_FLOOR)
    expect(far && far.right + IN.x).toBe(Math.round((440 - 30 + floor) * pixels))
    expect(far?.round).toEqual([seen(floor, pixels), seen(floor, pixels), 0, 0])
  })
})

describe('the readable title of a zone on a tab, where it begins', () => {
  it('begins where the lying title begins as it is seen: where one takes over from the other neither the words nor the plate move by a pixel', () => {
    const letters = 15
    const pixels = NAME_FLOOR / letters
    const onTab = titleOnTabAt(zone(), pixels, NAME_FLOOR)
    if (!onTab) throw new Error('no beginning')
    const box = inCorner(asked(pixels, { onTab }))
    // The lying title begins 12 units in and 12 under; the words of a name begin a pixel of rim inside its block.
    expect(Math.abs(box.x + NAME_PAD - (CORNER.x + 12 * pixels))).toBeLessThanOrEqual(0.5)
    expect(Math.abs(box.y + NAME_PAD - (CORNER.y + 12 * pixels))).toBeLessThanOrEqual(0.5)
    // The plate of the stage, for the same words in units, and the small one for the block of the name: east and south, where it lies free on the floor.
    const stage = zoneTab({ ...zone(), fontSize: letters }, { width: (box.width - NAME_PAD * 2) / pixels, height: (box.height - NAME_PAD * 2) / pixels })
    const small = tabSeen(zone(), CORNER, pixels, box, NAME_FLOOR)
    if (!stage || !small) throw new Error('no tab')
    expect(Math.abs(box.x + small.right - (CORNER.x + stage.east * pixels))).toBeLessThanOrEqual(1)
    expect(Math.abs(box.y + small.bottom - (CORNER.y + stage.south * pixels))).toBeLessThanOrEqual(1)
  })

  it('the words have air on the plate on every side, whatever the frame of the zone', () => {
    const pixels = NAME_FLOOR / 15
    for (const framed of [zone(), zone({ frame: BRACKETS }), zone({ frame: 'dashed' }), zone({ walls: NO_ZONE_WALLS })]) {
      const box = inCorner(asked(pixels, { onTab: titleOnTabAt(framed, pixels, NAME_FLOOR) ?? undefined }))
      const small = tabSeen(framed, CORNER, pixels, box, NAME_FLOOR)
      if (!small) throw new Error('no tab')
      for (const air of [NAME_PAD - small.left, NAME_PAD - small.top, small.right - (box.width - NAME_PAD), small.bottom - (box.height - NAME_PAD)]) expect(air).toBeGreaterThanOrEqual(NAME_AIR)
    }
  })

  it('goes in with the frame as the stage is seen smaller, and far out stands where the title of every zone stands', () => {
    const plain = (pixels: number) => inCorner(asked(pixels))
    const tabbed = (pixels: number) => inCorner(asked(pixels, { onTab: titleOnTabAt(zone(), pixels, NAME_FLOOR) ?? undefined }))
    expect(plain(0.6)).toEqual({ x: CORNER.x + IN.x, y: CORNER.y + IN.y, width: 72, height: 15 })
    expect(tabbed(0.6)).toEqual({ ...plain(0.6), x: CORNER.x + Math.round(12 * 0.6 - NAME_PAD), y: CORNER.y + Math.round(12 * 0.6 - NAME_PAD) })
    // Never nearer its corner than the title of a zone without the word: 4 pixels in, 3 under.
    for (const pixels of [0.4, 0.3, 0.2, 0.08]) {
      expect(tabbed(pixels).x).toBeGreaterThanOrEqual(plain(pixels).x)
      expect(tabbed(pixels).y).toBeGreaterThanOrEqual(plain(pixels).y)
    }
    expect(tabbed(0.2)).toEqual(plain(0.2))
    expect(titleOnTabAt(zone(), 0, NAME_FLOOR)).toBeNull()
  })

  it('past a sign before the title, and past the arc of a round corner, as the lying title', () => {
    const pixels = 0.7
    const signed = titleOnTabAt(zone({ signWidth: 20 }), pixels, NAME_FLOOR)
    const bare = titleOnTabAt(zone(), pixels, NAME_FLOOR)
    // The sign and its gap of half the inset stand before the words; the row is the same.
    expect(signed && bare && signed.x - bare.x).toBeCloseTo((20 + 6) * pixels, 6)
    expect(signed?.y).toBe(bare?.y)
    const round = titleOnTabAt(zone({ radius: 40 }), pixels, NAME_FLOOR)
    expect(round && bare && round.x).toBeGreaterThan(bare?.x ?? Number.NaN)
  })

  it('the room of the corner is counted from there: the line under the title, and the break before the mark of a zone', () => {
    const pixels = 0.7
    const corners = seenFlat(pixels)
    const onTab = titleOnTabAt(zone(), pixels, NAME_FLOOR)
    if (!onTab) throw new Error('no beginning')
    expect(roomInZone(corners, 0, 0, onTab)).toBe(Math.floor(corners[1].x - IN.x - (CORNER.x + onTab.x) - 0.5))
    expect(roomInZone(corners, 0, 0, onTab)).toBeLessThan(roomInZone(corners))
    // A mark that the block would reach: the title breaks before it, by the room from where it begins.
    const mark = { box: { x: CORNER.x + 60, y: CORNER.y + 4, width: 16, height: 16 }, drawn: { width: 72, height: 15 } }
    expect(roomBeforeMark(asked(pixels, { mark, onTab }))).toBe(Math.floor(mark.box.x - NAME_AIR - (CORNER.x + onTab.x) - 0.5))
    expect(roomBeforeMark(asked(pixels, { mark, onTab }))).toBeLessThan(roomBeforeMark(asked(pixels, { mark })))
  })
})

describe('the small tab under the readable title of a zone, in its zone as that is seen', () => {
  const pixels = 0.7
  const onTab = titleOnTabAt(zone(), pixels, NAME_FLOOR) ?? undefined
  const box = inCorner(asked(pixels, { onTab }))
  const tab = tabSeen(zone(), CORNER, pixels, box, NAME_FLOOR)
  if (!tab) throw new Error('no tab')
  const moved = (corners: readonly Pt[], x: number, y: number): Pt[] => corners.map((corner) => ({ x: corner.x + x, y: corner.y + y }))

  it('lies in a level zone, whichever way the corners of the zone go round', () => {
    const corners = seenFlat(pixels)
    expect(tabInZone(tab, box, corners)).toBe(true)
    expect(tabInZone(tab, box, [corners[0], corners[3], corners[2], corners[1]])).toBe(true)
  })

  it('may leave the zone by two pixels and no more', () => {
    const out = (box.x + tab.left - CORNER.x) + TAB_OUT
    expect(tabInZone(tab, box, moved(seenFlat(pixels), out, 0))).toBe(true)
    expect(tabInZone(tab, box, moved(seenFlat(pixels), out + 1, 0))).toBe(false)
    expect(tabInZone(tab, box, moved(seenFlat(pixels), 0, box.y + tab.top - CORNER.y + TAB_OUT + 1))).toBe(false)
  })

  it('leaves a zone that is seen tilted, where the corner is the point of a diamond, and one whose corner is seen elsewhere', () => {
    // A zone seen from the opening angle: its north-west corner the point on the left of a diamond.
    const diamond: Pt[] = [CORNER, { x: CORNER.x + 260, y: CORNER.y - 90 }, { x: CORNER.x + 440, y: CORNER.y + 10 }, { x: CORNER.x + 180, y: CORNER.y + 100 }]
    expect(tabInZone(tab, box, diamond)).toBe(false)
    // Turned by a quarter, and by a half: the corner that the title is laid from is seen in the north-east of its zone, and in the south-east.
    const [wide, deep] = [440 * pixels, 300 * pixels]
    expect(tabInZone(tab, box, [CORNER, { x: CORNER.x, y: CORNER.y + wide }, { x: CORNER.x - deep, y: CORNER.y + wide }, { x: CORNER.x - deep, y: CORNER.y }])).toBe(false)
    expect(tabInZone(tab, box, [CORNER, { x: CORNER.x - wide, y: CORNER.y }, { x: CORNER.x - wide, y: CORNER.y - deep }, { x: CORNER.x, y: CORNER.y - deep }])).toBe(false)
    // A figure of no area holds nothing.
    expect(tabInZone(tab, box, [CORNER, CORNER, CORNER, CORNER])).toBe(false)
  })
})

/** One zone alone on the ground, its title on a tab or not. */
function drawing(titleAs?: string): { doc: ArchDocument; zone: NodeItem; ui: SheetsUI } {
  const doc = createDocument('t')
  doc.settings.background = GROUND
  const layerId = doc.layers[0].id
  const node = createNode({ id: 'z', layerId, kind: 'zone', x: 0, z: 0, size: { width: 440, depth: 300 } })
  const made: NodeItem = { ...node, style: { ...node.style, fill: GREY, opacity: 0.16, ...(titleAs === undefined ? {} : { titleAs }) } }
  doc.nodes.z = made
  return { doc, zone: made, ui: { viewMode: '2d', activeLayerId: layerId, focusLayerIds: [], exporting: false, presenting: false, showUI: true } }
}

describe('the small tab under the readable title of a zone, its colour', () => {
  it('is the colour of the zone at the strength of its wall over the floor of the zone', () => {
    const { doc, zone: tabbed, ui } = drawing(TAB)
    const floor = mix(GROUND, GREY, 0.16)
    expect(titleAgainst(doc, tabbed, ui)).toEqual({ rim: GROUND, floor, tab: mix(floor, GREY, zoneWallStrength(0.16)) })
    // Fainter while the layer of the zone is out of focus, as the floor is.
    const away = { ...ui, focusLayerIds: ['another'] }
    const faint = mix(GROUND, GREY, 0.16 * DIMMED_OPACITY)
    expect(titleAgainst(doc, tabbed, away)).toEqual({ rim: GROUND, floor: faint, tab: mix(faint, GREY, zoneWallStrength(0.16) * DIMMED_OPACITY) })
  })

  it('is no colour for a zone whose style lays no tab: what its title is read against is what it was', () => {
    for (const word of [undefined, 'corner', 'banner']) {
      const { doc, zone: plain, ui } = drawing(word)
      expect(titleAgainst(doc, plain, ui).tab).toBeUndefined()
      expect(titleAgainst(doc, plain, ui)).toEqual({ rim: GROUND, floor: mix(GROUND, GREY, 0.16) })
    }
  })

  it('is what the words are read against in the corner of the zone alone, and only where a tab is drawn', () => {
    const { doc, zone: tabbed, ui } = drawing(TAB)
    const against = titleAgainst(doc, tabbed, ui)
    expect(readAgainst(against, 'corner', true)).toBe(against.tab)
    expect(readAgainst(against, 'corner')).toBe(against.floor)
    expect(readAgainst(against, 'north-east', true)).toBe(against.floor)
    for (const place of ['above', 'south-west'] as const) expect(readAgainst(against, place, true)).toBe(GROUND)
    const plain = drawing()
    expect(readAgainst(titleAgainst(plain.doc, plain.zone, plain.ui), 'corner', true)).toBe(mix(GROUND, GREY, 0.16))
  })
})

/** A plate whose canvas notes, in their order, the outline that is filled and the words that are painted. */
function notingPlate(): { plate: Plate; said: string[]; size: { x: number; y: number } } {
  const said: string[] = []
  const size = { x: 0, y: 0 }
  const context = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    lineWidth: 1,
    font: '',
    textBaseline: '',
    textAlign: '',
    lineJoin: '',
    lineCap: '',
    setTransform: () => undefined,
    clearRect: () => undefined,
    fillRect: () => undefined,
    strokeText: () => undefined,
    beginPath: () => void said.push('begin'),
    moveTo: (x: number, y: number) => void said.push(`from ${x},${y}`),
    arcTo: (x: number, y: number, _x: number, _y: number, radius: number) => void said.push(`corner ${x},${y} round ${radius}`),
    closePath: () => void said.push('close'),
    fill() {
      said.push(`fill ${this.fillStyle}`)
    },
    fillText(text: string) {
      said.push(`words ${text} ${this.fillStyle}`)
    },
  }
  const plate = {
    canvas: { width: 0, height: 0, getContext: () => context },
    texture: { needsUpdate: false, dispose: () => undefined },
    uniforms: { size: { value: { set: (x: number, y: number) => void Object.assign(size, { x, y }) } }, uvScale: { value: { set: () => undefined } } },
    painted: '',
  } as unknown as Plate
  return { plate, said, size }
}

const INK = '#f5f8fa'
const PAINT = '#3d4b63'
const title = (tab?: NameTab | null): NameWords => ({ lines: ['Orchard'], size: NAME_FLOOR, bold: true, italic: false, ink: INK, rim: tab ? tab.paint : GROUND, align: 'left', resolution: 2, tab })

describe('the small tab under the readable title of a zone, as it is painted', () => {
  it('is painted first, whole, in its paint, with the words over it, on a plate as much larger as it reaches past the block', () => {
    const { plate, said, size } = notingPlate()
    const block = paintName(notingPlate().plate, title())
    const tab: NameTab = { left: -6, top: -5, right: block.width + 9, bottom: block.height + 6, round: [0, 0, 3, 0], paint: PAINT }
    const made = paintName(plate, title(tab))
    expect(made).toEqual(block)
    const reach = tabReach(tab, made)
    expect(reach).toEqual({ left: 6 - NAME_BLEED, top: 5 - NAME_BLEED, right: 9 - NAME_BLEED, bottom: 6 - NAME_BLEED })
    expect(size).toEqual({ x: made.width + NAME_BLEED * 2 + reach.left + reach.right, y: made.height + NAME_BLEED * 2 + reach.top + reach.bottom })
    // The tab reaches past the block on every side: its outline is the plate's.
    expect(said).toEqual(['begin', 'from 0,0', `corner ${size.x},0 round 0`, `corner ${size.x},${size.y} round 3`, `corner 0,${size.y} round 0`, 'corner 0,0 round 0', 'close', `fill ${PAINT}`, `words Orchard ${INK}`])
    // And the plate stands that much off its block: its middle to the side the tab reaches further, its top over the block.
    expect(plateOffset(null, reach)).toBe((reach.right - reach.left) / 2)
    expect(plateOver(reach)).toBe(NAME_BLEED + reach.top)
  })

  it('makes the plate no larger where the block and the soft part of the rim hold it', () => {
    const { plate, said, size } = notingPlate()
    const made = paintName(plate, title({ left: 0, top: -NAME_BLEED, right: 2, bottom: 10, round: [0, 0, 0, 0], paint: PAINT }))
    expect(size).toEqual({ x: made.width + NAME_BLEED * 2, y: made.height + NAME_BLEED * 2 })
    expect(said[1]).toBe(`from ${NAME_BLEED},0`)
    expect(plateOffset(null, tabReach(null, made))).toBe(0)
    expect(plateOver()).toBe(NAME_BLEED)
  })

  it('is not painted twice for the same tab, and anew for another side or another paint', () => {
    const { plate, said } = notingPlate()
    const tab: NameTab = { left: -6, top: -5, right: 30, bottom: 22, round: [0, 0, 3, 0], paint: PAINT }
    const fills = (): number => said.filter((one) => one.startsWith('fill')).length
    paintName(plate, title(tab))
    paintName(plate, title({ ...tab }))
    expect(fills()).toBe(1)
    paintName(plate, title({ ...tab, right: 31 }))
    paintName(plate, title({ ...tab, right: 31, paint: '#445577' }))
    expect(fills()).toBe(3)
  })

  it('a title with no tab is painted with no outline at all, on the plate it had', () => {
    for (const none of [undefined, null]) {
      const { plate, said, size } = notingPlate()
      const made = paintName(plate, title(none))
      expect(said).toEqual([`words Orchard ${INK}`])
      expect(size).toEqual({ x: made.width + NAME_BLEED * 2, y: made.height + NAME_BLEED * 2 })
    }
  })
})
