import { describe, expect, it } from 'vitest'
import { loadOfficialArt } from '../../art'
import { setOfficialResourcesLoader } from '../../art/official/loader'
import { RESOURCES } from '../../art/official/resources'
import { zoneTitle } from '../../geometry/zoneTitle'
import { createDocument, createNode } from '../../model/defaults'
import type { NodeItem, Size3 } from '../../model/types'
import { titleRoomOf } from '../../ui/putIn/reach'
import { onZoneTitle } from '../interaction/zones'
import { cornerTitle, LABEL_LIFT } from '../nodes/labelLayout'
import { LINE_HEIGHT } from '../nodes/textFit'
import { nodeLabelFrame } from '../overlay/labelFrame'
import { MARK_LEAST_PIXELS } from './markRules'
import { signCorner, signEndsAt, signOnStage, signSeat, signSide } from './zoneSignRules'

/*
 * The picture that an AWS account zone wears before its title on the stage: nothing while the pictures of
 * parts have not come, the shipped picture once they have, and the title past it wherever a title is laid,
 * typed, pressed or given room. The rows run in their order: the pictures come in the middle of the file.
 */

const doc = createDocument('Accounts')
const zone = (concept: string, more: Partial<NodeItem> = {}): NodeItem => ({ ...createNode({ id: 'zone', concept, layerId: doc.layers[0].id, label: 'Billing' }), size: { width: 420, depth: 240, height: 0 }, ...more })
const account = zone('aws-account')
const plain = zone('cloud-account')
const STANDS: Size3 = account.size
/** A line and a half of the title of the zone. */
const SIDE = 1.5 * account.style.fontSize * LINE_HEIGHT
/** Between the picture and the first letter of the title: what the rule of the title says. */
const GAP = zoneTitle({ width: 420, fontSize: 0 }, SIDE).west - zoneTitle({ width: 420, fontSize: 0 }).west - SIDE
/** A point of the zone's row of the title, this far east of its west edge. */
const inRow = (east: number) => ({ x: account.position.x - 210 + east, z: account.position.z - 120 + 14 })

/** The pictures of parts as a chunk that the rows hold back until they let it arrive. */
const arrive: ((texts: Readonly<Record<string, string>>) => void)[] = []
setOfficialResourcesLoader(() => new Promise((resolve) => arrive.push(resolve)))

describe('while the pictures of parts have not come', () => {
  it('an AWS account zone wears nothing, and the set is asked for once however often the stage asks', () => {
    expect([signOnStage(account), signOnStage(account), signOnStage(account)]).toEqual([null, null, null])
    expect(signSide(account)).toBe(0)
    expect(arrive).toHaveLength(1)
  })

  it('its title is laid, typed, pressed and given room as the title of a plain zone', () => {
    expect(nodeLabelFrame(doc, account).anchor).toEqual(nodeLabelFrame(doc, plain).anchor)
    expect(nodeLabelFrame(doc, account).wrapWidth).toBe(nodeLabelFrame(doc, plain).wrapWidth)
    expect(titleRoomOf(account)).toBe(titleRoomOf(plain))
    expect(signEndsAt(account, STANDS, 1)).toBe(0)
  })
})

describe('once the pictures of parts have come', () => {
  it('an AWS account zone wears the shipped picture of an account, a line and a half of its title high', async () => {
    arrive[0](RESOURCES)
    await loadOfficialArt('resources')
    const sign = signOnStage(account)
    expect(sign).toMatchObject({ artwork: 'aws-res-organizations-account', side: SIDE, letters: account.style.fontSize })
    expect(sign?.art.elements.map(({ tag, fill, fillRule }) => ({ tag, fill, fillRule }))).toEqual([{ tag: 'path', fill: '#e7157b', fillRule: 'evenodd' }])
    expect(signSide(account)).toBe(SIDE)
  })

  it('a zone of another concept and a shape that is no zone wear none', () => {
    expect(signOnStage(plain)).toBeNull()
    expect(signOnStage({ ...account, kind: 'box' })).toBeNull()
    expect(signOnStage({ ...account, concept: undefined })).toBeNull()
  })

  it('the picture is tucked into the north-west corner where a plain title begins, level with the stage, and lifted as the title is', () => {
    const title = cornerTitle(STANDS, account.style.fontSize)
    expect(signSeat(STANDS, SIDE)).toMatchObject({ x: title.x, z: title.z, y: LABEL_LIFT, towardX: -1, towardZ: -1, across: SIDE })
  })

  it('zoomed out it may grow as far as the shorter side of its zone leaves room between its insets, and never has less room than its own width', () => {
    expect(signSeat(STANDS, SIDE).room).toBe(240 - 2 * zoneTitle({ width: 420, fontSize: 0 }).west)
    expect(signSeat({ width: 30, depth: 30, height: 0 }, SIDE).room).toBe(SIDE)
  })

  it('the title begins past the picture and its lines wrap that much sooner, in the frame it is typed in as on the stage', () => {
    const [signed, bare] = [nodeLabelFrame(doc, account), nodeLabelFrame(doc, plain)]
    expect(signed.anchor.x - bare.anchor.x).toBeCloseTo(SIDE + GAP, 6)
    expect(signed.anchor.z).toBe(bare.anchor.z)
    expect((bare.wrapWidth ?? 0) - (signed.wrapWidth ?? 0)).toBeCloseTo(SIDE + GAP, 6)
    expect(cornerTitle(STANDS, account.style.fontSize, SIDE).sign).toBe(cornerTitle(STANDS, account.style.fontSize).x)
  })

  it('the title is pressed as far east as it now reaches', () => {
    const named = (label: string, concept: string) => zone(concept, { label })
    // A title of twenty letters ends about 180 east of where it begins: past the picture it reaches that much further.
    const reach = (concept: string): number => [...Array(420).keys()].filter((east) => onZoneTitle(named('A title of 20 letters', concept), inRow(east))).length
    expect(reach('aws-account') - reach('cloud-account')).toBeCloseTo(SIDE + GAP, 0)
  })

  it('a title that needs more rows beside the picture is given the room of those rows', () => {
    // A zone in which the title of a plain zone has ten units to spare on its one row.
    const label = 'Payments production'
    const width = label.length * account.style.fontSize * 0.62 + 2 * zoneTitle({ width: 420, fontSize: 0 }).west + 10
    const sized = (concept: string) => zone(concept, { label, size: { width, depth: 240, height: 0 } })
    expect(titleRoomOf(sized('aws-account')) - titleRoomOf(sized('cloud-account'))).toBeCloseTo(account.style.fontSize * 1.3, 6)
  })

  it('a readable title in the corner begins past the picture as it is seen: where it lies at its own size, and where it is kept 14 pixels wide', () => {
    const inset = zoneTitle({ width: 420, fontSize: 0 }).west
    expect(signEndsAt(account, STANDS, 1)).toBeCloseTo(inset + SIDE, 6)
    expect(signEndsAt(account, STANDS, 0.25)).toBeCloseTo(inset * 0.25 + MARK_LEAST_PIXELS, 6)
    expect(signEndsAt(plain, STANDS, 1)).toBe(0)
  })

  it('in a zone with round corners the picture sits past the arc of the corner, and a readable title begins past the picture there', () => {
    const round = zone('aws-account', { style: { ...account.style, radius: 60 } })
    const title = zoneTitle({ width: 420, fontSize: 0, radius: 60 }, SIDE)
    expect(title.sign).toBeCloseTo(36, 9)
    expect(signOnStage(round)?.corner).toBe(60)
    expect(signCorner(STANDS, 60)).toBe(60)
    expect(signCorner(STANDS, 5_000)).toBe(120)
    expect(signSeat(STANDS, SIDE, 60).x).toBeCloseTo(-210 + title.sign, 9)
    expect(signSeat(STANDS, SIDE, 60).z).toBe(signSeat(STANDS, SIDE).z)
    expect(signSeat(STANDS, SIDE, undefined)).toEqual(signSeat(STANDS, SIDE))
    expect(signEndsAt(round, STANDS, 1) - signEndsAt(account, STANDS, 1)).toBeCloseTo(24, 6)
  })

  it('a zone that is too small on the screen for a picture has none, and its title begins in its corner', () => {
    expect(signEndsAt(account, STANDS, 0.02)).toBe(0)
  })

  it('in a zone 60 wide at a radius of 30 the picture is seated by the letters of its title: a gap before the title, whose first letter ends at the east edge', () => {
    const [stands, side, letters] = [{ width: 60, depth: 180, height: 0 }, 25, 14]
    const title = cornerTitle(stands, letters, side, 30)
    const seat = signSeat(stands, side, 30, letters)
    expect(seat.x).toBe(title.sign)
    expect(title.x - (seat.x + side)).toBeCloseTo(cornerTitle(stands, letters, side).x - (signSeat(stands, side).x + side), 9)
    expect(title.x + letters).toBeCloseTo(stands.width / 2, 9)
    expect(seat.x).toBeGreaterThanOrEqual(signSeat(stands, side).x)
  })
})
