import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { nodeLabelPlacement } from '../../model/defaults'
import { resolveNodeFactory } from '../../model/factory'
import { nodeBaseY, nodeStandingHeight, rotateLocal } from '../../model/geometry'
import type { ArchDocument, CameraPose, NodeItem } from '../../model/types'
import { orbitPose } from '../../samples/builder'
import { loadSample } from '../../samples/index'
import { BADGE_UNDER, badgeBox, badgeClears, badgeSpot, pinUnder } from '../factory/badgeRules'
import type { Box } from '../factory/plateLayout'
import { CAPTION_GAP, captionWidth, CORNER_INSET, cornerLabelWidth, faceLabelBox } from '../nodes/labelLayout'
import { displayText, wrapLines } from '../nodes/labelText'
import { fontVariant } from '../nodes/textFit'
import { FOV_DEG } from '../stage/constants'
import { boxesMeet, isSmall, layOutNames, lensPixels, lineWidth, NAME_AIR, nameBlock, nameOrder, namesInHand, ownSize, readableSize, seenAcross, wordsOnTwoLines } from './nameRules'
import type { NameAsk, NameLayout, NameRank, NameStage, Pt } from './nameRules'
import { layoutSaid } from './testkit'

/**
 * The reference drawing "Agent platform 2027" as it opens in 3D, by the pure rule alone: its saved view
 * "Overview" on the stage of a window of 1280 x 720 (932 x 614 px), in Build, with no run and nothing in hand.
 *
 * The camera and where a point is seen are worked out here, with no scene (the arithmetic of the reference's own
 * test, copied: nothing is imported from it). What this knows and what it does not: every shape's box as seen,
 * every name's block from the label font's own advances, the four lines under shapes that the app has as the
 * diagram opens, as the stage paints them (the two sources that send by themselves, Mail agent and Access
 * policy); no bar of the interface, no layer's tab, no tag, and the font's table where
 * the browser measures the words. So its number is its own: with the stack it holds 37 names, five of them on
 * two lines, where the app shows 38 with six (measured in the app).
 */

const STAGE = { width: 932, height: 614 }
/** That stage and those of the two shorter windows the reference's own test tries: 1366 x 650 and 1280 x 600. */
const WINDOWS = [STAGE, { width: 1018, height: 544 }, { width: 932, height: 494 }]
const OVERVIEW = orbitPose([-70, 390, 100], 45, 41, 6600)
/** The four lines under shapes as the stage paints them, in pixels of the stage (measured in the app): "every 30 days", "every 15 min", "4 at once, 2 min", "allowed 100%". */
const LINES: Record<string, { width: number; height: number }> = {
  'Month-end': { width: 69, height: 18 },
  'Mail stream': { width: 62, height: 18 },
  'Mail agent': { width: 77, height: 18 },
  'Access policy': { width: 67, height: 18 },
}
/** The two sources that send by themselves: the reference's own test holds their lines apart. */
const SOURCES = ['Mail stream', 'Month-end']

function cameraOf(pose: CameraPose, stage = STAGE): PerspectiveCamera {
  const camera = new PerspectiveCamera(FOV_DEG, stage.width / stage.height, 1, 100_000)
  const [x, y, z] = pose.position
  const [tx, ty, tz] = pose.target
  camera.position.set(x, y, z)
  camera.lookAt(new Vector3(tx, ty, tz))
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

function seenOn(camera: PerspectiveCamera, x: number, y: number, z: number, stage = STAGE): Pt {
  const seen = new Vector3(x, y, z).project(camera)
  return { x: (seen.x * 0.5 + 0.5) * stage.width, y: (0.5 - seen.y * 0.5) * stage.height }
}

interface Opening {
  doc: ArchDocument
  asks: NameAsk[]
  stage: NameStage
  label: (id: string) => string
  sizes: Array<{ label: string; own: number; drawnAt: number }>
}

function opening(stage = STAGE): Opening {
  const doc = loadSample('agent-platform-2027')
  if (!doc) throw new Error('the reference is not among the samples')
  const camera = cameraOf(OVERVIEW, stage)
  const forward = new Vector3()
  camera.getWorldDirection(forward)
  const degree = new Map<string, number>()
  for (const edge of Object.values(doc.edges)) {
    degree.set(edge.source.nodeId, (degree.get(edge.source.nodeId) ?? 0) + 1)
    degree.set(edge.target.nodeId, (degree.get(edge.target.nodeId) ?? 0) + 1)
  }
  const starts = new Set<string>()
  for (const scenario of doc.factory?.scenarios ?? []) for (const start of scenario.starts ?? []) if (!start.at.diagram) starts.add(start.at.node)
  const shapes: Array<{ id: string; box: Box }> = []
  const lines: Array<{ id: string | null; box: Box }> = []
  const ranks: Array<NameRank & { ask: NameAsk }> = []
  const sizes: Opening['sizes'] = []
  let index = 0
  for (const node of Object.values(doc.nodes) as NodeItem[]) {
    const at = index++
    const base = nodeBaseY(doc, node)
    const top = base + nodeStandingHeight(node)
    const seen = (dx: number, dz: number, y: number): Pt => {
      const turned = rotateLocal(node, dx, dz)
      return seenOn(camera, node.position.x + turned.x, y, node.position.z + turned.z, stage)
    }
    const halfWide = node.size.width / 2
    const halfDeep = node.size.depth / 2
    const corners = [
      [-halfWide, -halfDeep],
      [halfWide, -halfDeep],
      [halfWide, halfDeep],
      [-halfWide, halfDeep],
    ]
    const ground = corners.map(([dx, dz]) => seen(dx, dz, base))
    const all = [...ground, ...corners.map(([dx, dz]) => seen(dx, dz, top))]
    const box: Box = {
      x: Math.min(...all.map((p) => p.x)),
      y: Math.min(...all.map((p) => p.y)),
      width: Math.max(...all.map((p) => p.x)) - Math.min(...all.map((p) => p.x)),
      height: Math.max(...all.map((p) => p.y)) - Math.min(...all.map((p) => p.y)),
    }
    const zone = node.kind === 'zone'
    if (!zone) shapes.push({ id: node.id, box })
    const text = displayText(node.label)
    if (node.kind === 'text' || node.kind === 'note' || text === '') continue
    const placement = nodeLabelPlacement(node)
    const lies = placement === 'below' ? 'under' : placement === 'corner' ? 'corner' : 'face'
    const drawnAt = node.style.fontSize
    const variant = fontVariant(node.style.bold, node.style.italic)
    const wrapAt = lies === 'under' ? captionWidth(node.size) : lies === 'corner' ? cornerLabelWidth(node.size, drawnAt) : faceLabelBox(node.kind, node.size, drawnAt).maxWidth
    const words = wrapLines(text, wrapAt, (line) => lineWidth(line, drawnAt, variant))
    const size = readableSize(drawnAt)
    const widthOf = (line: string): number => lineWidth(line, size, variant)
    const block = nameBlock(words.map(widthOf), size)
    const two = wordsOnTwoLines(words, lies, size, widthOf)
    // Where today's name lies, and how large it is seen there.
    const lying = lies === 'under' ? [0, halfDeep + CAPTION_GAP] : lies === 'corner' ? [-halfWide + CORNER_INSET, -halfDeep + CORNER_INSET] : [0, 0]
    const lyingY = lies === 'under' ? base : base + node.size.height
    const here = seen(lying[0], lying[1], lyingY)
    const along = seen(lying[0] + 1, lying[1], lyingY)
    const up = seen(lying[0], lying[1] - 1, lyingY)
    const turned = rotateLocal(node, lying[0], lying[1])
    const depth = new Vector3(node.position.x + turned.x, lyingY, node.position.z + turned.z).sub(camera.position).dot(forward)
    const scale = { facing: lensPixels(stage.height, depth, FOV_DEG), seen: seenAcross({ x: along.x - here.x, y: along.y - here.y }, { x: up.x - here.x, y: up.y - here.y }) }
    sizes.push({ label: text, own: ownSize(drawnAt, scale), drawnAt })
    const wears = LINES[text]
    if (wears) {
      const spot = badgeSpot(node)
      const pin = pinUnder(seen(spot.x, spot.z, base), badgeClears(node).map((clear) => seen(clear.x, clear.z, base)))
      lines.push({ id: node.id, box: badgeBox(pin, wears) })
    }
    let source = false
    try {
      source = resolveNodeFactory(doc, node).role === 'source'
    } catch {
      source = false
    }
    ranks.push({
      id: node.id,
      pointed: false,
      selected: false,
      lit: false,
      sign: null,
      ends: starts.has(node.id) || source || node.sim?.role === 'sink',
      zone,
      degree: degree.get(node.id) ?? 0,
      area: node.size.width * node.size.depth,
      index: at,
      ask: { id: node.id, width: block.width, height: block.height, lies, shape: box, corners: zone ? ground : undefined, top: lies === 'under' ? here.y : undefined, line: wears ?? null, onTwoLines: two ? { width: two.width, height: two.height } : undefined },
    })
  }
  const hand = namesInHand(ranks)
  const asks = nameOrder(ranks).map((rank) => ({ ...rank.ask, hand: hand.has(rank.id) }))
  return { doc, asks, stage: { frame: stage, before: [], signs: [], tabs: [], lines, shapes }, label: (id) => displayText(doc.nodes[id]?.label ?? id), sizes }
}

describe('the reference as it opens in 3D, by the rule alone', () => {
  const open = opening()
  const layout = layOutNames(open.asks, open.stage)
  const shown = new Set([...layout.names.keys()].map(open.label))
  /** The names of a layout that stand on two lines, each with its place. */
  const onTwoLines = (from: NameLayout): string[] => [...from.names.values()].filter((put) => put.twoLines).map((put) => `${open.label(put.id)} ${put.place}`).sort()

  it('has 51 names, every one of them under its floor: 1 to 3 px tall as it is seen', () => {
    expect(open.asks.length).toBe(51)
    for (const name of open.sizes) {
      expect(isSmall(name.own, name.drawnAt), name.label).toBe(true)
      expect(name.own, name.label).toBeGreaterThan(0.8)
      expect(name.own, name.label).toBeLessThan(3)
    }
  })

  it('puts where work comes in or goes out first: Partner, Month-end, Mail stream, Monitor and Task board', () => {
    expect(open.asks.slice(0, 5).map((ask) => open.label(ask.id)).sort()).toEqual(['Mail stream', 'Monitor', 'Month-end', 'Partner', 'Task board'])
  })

  it('shows a readable name for 33 of the 51 shapes or more, Month-end, Partner and Task board among them', () => {
    expect(layout.names.size).toBeGreaterThanOrEqual(33)
    expect(layout.names.size).toBe(SHOWN)
    for (const label of ['Month-end', 'Partner', 'Task board']) expect(shown.has(label), label).toBe(true)
  })

  it('holds 37 names with the stack, as the app lays them out, five of them on two lines: the bar on paper (the app, with its tabs, bars and the browser’s measure, shows 38)', () => {
    const stacked = layOutNames(open.asks, open.stage, { stack: true })
    expect(stacked.names.size).toBe(STACKED)
    expect(STACKED).toBe(37)
    expect(onTwoLines(stacked)).toEqual(['Fetch ledgers left', 'LLM gateway under', 'Mail stream over', 'Review app under', 'Tool gateway over'])
    const names = new Set([...stacked.names.keys()].map(open.label))
    for (const label of ['Month-end', 'Partner', 'Task board', 'Mail agent']) expect(names.has(label), label).toBe(true)
    // What the stack costs on paper: Mail agent's line hangs under its name and takes the room two names had,
    // and with Tools gone Tool gateway stands on two lines where AWS Bedrock would.
    const only = (a: ReadonlySet<string>, b: ReadonlySet<string>): string[] => [...a].filter((label) => !b.has(label)).sort()
    expect(only(shown, names)).toEqual(['AWS Bedrock', 'Reconcile', 'Tools'])
    expect(only(names, shown)).toEqual(['Mail agent runtime', 'Tool gateway'])
  })

  it('stands five names of several words on two lines, AWS Bedrock among them, and every name on one line where it stands without them', () => {
    expect(onTwoLines(layout)).toEqual(['AWS Bedrock over', 'Fetch ledgers left', 'LLM gateway under', 'Mail stream over', 'Review app under'])
    // The layout on one line alone: what the rule gave before a name could stand on two.
    const onOne = layOutNames(open.asks.map((ask) => ({ ...ask, onTwoLines: undefined })), open.stage)
    expect(onOne.names.size).toBe(SHOWN - 5)
    for (const [id, put] of onOne.names) expect(layout.names.get(id), open.label(id)).toEqual(put)
  })

  it('says why a name does not show: Lead agent, by the font’s table, would cover more than a third of a neighbour', () => {
    // On the stage, where the browser measures the words (a little narrower than the table), Lead agent stands
    // over its shape: measured in the app. By the table alone it has no free place, and the layout says which
    // rule kept it from each.
    const lead = open.asks.find((ask) => open.label(ask.id) === 'Lead agent')
    expect(lead).toBeDefined()
    expect(shown.has('Lead agent')).toBe(false)
    expect(layout.why.get(lead!.id)).toBe(
      'under: a name before it; over: a third of another shape; right: nearer another shape; left: nearer another shape; on two lines: under: a name before it; over: a name before it; right: a name before it; left: a name before it',
    )
    // Pointed at, it is named all the same.
    expect(layOutNames([{ ...lead!, hand: true }, ...open.asks.filter((ask) => ask !== lead)], open.stage).names.get(lead!.id)?.hand).toBe(true)
  })

  it('stacks Mail agent with the stack tried (its picture, its name, its line 6 px under the name), and neither source: under either the name would cover a neighbour', () => {
    const stacked = layOutNames(open.asks, open.stage, { stack: true })
    const under = [...stacked.names.values()].filter((put) => put.line !== null)
    expect(under.map((put) => open.label(put.id))).toEqual(['Mail agent'])
    expect(under[0].place).toBe('under')
    expect(under[0].line!.y - (under[0].box.y + under[0].box.height)).toBe(BADGE_UNDER)
    for (const source of SOURCES) expect([...stacked.names.values()].find((put) => open.label(put.id) === source)?.line ?? null, source).toBeNull()
  })

  it('shows five of the eight zones’ titles or more', () => {
    const zones = [...layout.names.keys()].filter((id) => open.doc.nodes[id].kind === 'zone')
    expect(zones.length).toBeGreaterThanOrEqual(5)
  })

  it('stands every name nearest its own shape, whole inside the stage, and none within 2 px of another', () => {
    const puts = [...layout.names.values()]
    for (const put of puts) {
      expect(put.near, open.label(put.id)).toBe(true)
      expect(put.forced).toBe(false)
      expect(put.box.x).toBeGreaterThanOrEqual(0)
      expect(put.box.y).toBeGreaterThanOrEqual(0)
      expect(put.box.x + put.box.width).toBeLessThanOrEqual(STAGE.width)
      expect(put.box.y + put.box.height).toBeLessThanOrEqual(STAGE.height)
    }
    for (let i = 0; i < puts.length; i++) for (let j = i + 1; j < puts.length; j++) expect(boxesMeet(puts[i].box, puts[j].box, NAME_AIR), `${open.label(puts[i].id)} / ${open.label(puts[j].id)}`).toBe(false)
  })

  it('stands no name on the four lines under shapes', () => {
    expect(open.stage.lines.map((line) => open.label(line.id ?? '')).sort()).toEqual(['Access policy', 'Mail agent', 'Mail stream', 'Month-end'])
    for (const put of layout.names.values()) for (const line of open.stage.lines) expect(boxesMeet(put.box, line.box, NAME_AIR), open.label(put.id)).toBe(false)
  })

  // The reference's own test holds the two lines apart in three windows by an arithmetic that knows no readable
  // name (src/samples/factory/agentPlatform.test.ts, "stands the lines under Month-end and Mail stream apart").
  // Here the names are on and the stack is tried, in the same three windows: a window of 1280 x 720, a maximised
  // browser on a screen of 1366 x 768 and a window of 1280 x 600.
  it.each(WINDOWS)('keeps both lines under Month-end and Mail stream with the names on, on a stage of $width x $height: neither gives way, and no name lies on either', (stage) => {
    const there = opening(stage)
    expect(there.stage.lines.map((line) => there.label(line.id ?? '')).sort()).toEqual(['Access policy', 'Mail agent', 'Mail stream', 'Month-end'])
    const stacked = layOutNames(there.asks, there.stage, { stack: true })
    // Where each line hangs with the names on: under its shape's name where the two are stacked, else where the stage hangs it.
    const hung = there.stage.lines.map((line) => ({ id: line.id ?? '', was: line.box, box: stacked.names.get(line.id ?? '')?.line ?? line.box }))
    // A line that hangs under its name is no nearer the other source's line than the stage had the two.
    const [one, other] = hung.filter((line) => SOURCES.includes(there.label(line.id)))
    expect(other).toBeDefined()
    if (!boxesMeet(one.was, other.was)) expect(boxesMeet(one.box, other.box), 'the two lines lie on each other').toBe(false)
    for (const put of stacked.names.values()) {
      for (const line of hung) {
        if (put.id === line.id && put.line !== null) {
          // Its own line, stacked: picture, name, line, and the line the same 6 px under the name.
          expect(line.box.y - (put.box.y + put.box.height), there.label(put.id)).toBe(BADGE_UNDER)
          continue
        }
        expect(boxesMeet(put.box, line.box, NAME_AIR), `${there.label(put.id)} on the line of ${there.label(line.id)}`).toBe(false)
      }
    }
  })

  it('leaves no shape with more than a third of its picture under names that are not its own', () => {
    for (const shape of open.stage.shapes) {
      const on = layout.cover.get(shape.id) ?? 0
      expect(on / Math.max(1, shape.box.width * shape.box.height), open.label(shape.id)).toBeLessThanOrEqual(1 / 3 + 1e-9)
    }
  })

  it('names every shape that is pointed at, each nearest its own shape or said not to be', () => {
    let named = 0
    for (const ask of open.asks) {
      const pointed = [{ ...ask, hand: true }, ...open.asks.filter((other) => other.id !== ask.id)]
      const put = layOutNames(pointed, open.stage).names.get(ask.id)
      if (put?.hand) named++
    }
    expect(named).toBe(51)
  })

  it('is laid out by the shapes near each name as by the walk over every shape: in one go, with the stack, and in its two layouts', () => {
    const bothLayouts = (everyShape: boolean): unknown[] => {
      const first = layOutNames(open.asks, open.stage, { phase: 'first', stack: true, everyShape })
      const begun = layoutSaid(first)
      return [begun, layoutSaid(layOutNames(open.asks, open.stage, { phase: 'second', stack: true, from: first, everyShape }))]
    }
    expect(layoutSaid(layout)).toEqual(layoutSaid(layOutNames(open.asks, open.stage, { everyShape: true })))
    expect(layoutSaid(layOutNames(open.asks, open.stage, { stack: true }))).toEqual(layoutSaid(layOutNames(open.asks, open.stage, { stack: true, everyShape: true })))
    expect(bothLayouts(false)).toEqual(bothLayouts(true))
  })
})

/** What the pure rule gives on "Overview" at 932 x 614 with the four lines: the test's own number (it knows no bar, no tab and no tag). */
const SHOWN = 38
/** And with the stack, as the app lays its names out: the bar on paper. */
const STACKED = 37
