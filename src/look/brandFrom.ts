import { show, showId, showSome, showWhole } from '../api/fields'
import { defaultShapeTheme } from '../art/registry'
import { settingsInside } from '../model/backgroundOf'
import { conceptById, DEFAULT_EDGE_STYLE, DEFAULT_SETTINGS } from '../model/defaults'
import { shapeTest } from '../model/shapeFilter'
import type { ShapeFilter } from '../model/shapeFilter'
import { lookOfPose, startViewOf } from '../model/startView'
import { shapeThemeOf } from '../model/themes'
import type { ArchDocument, Color, EdgeItem, ID, Layer, NodeItem, NodeStyle } from '../model/types'
import { count as counted } from '../model/validate'
import {
  applyBrand,
  CONNECTOR_GROUPS,
  diagramsOf,
  fontAsWritten,
  isBand,
  isUsualLayer,
  laidByKept,
  LAYER_GROUPS,
  mainViews,
  markCameWithFill,
  NO_DIAGRAM,
  sameIn,
  says,
  SETTINGS_GROUPS,
  SHAPE_GROUPS,
  shapesComeIn,
  shows,
  undressed,
  usualStyle,
  wordOf,
} from './brand'
import type { Brand, BrandKept, BrandRule, BrandSettings, Group } from './brand'
import { BRAND_FORMAT, BRAND_LIMITS, BRAND_VERSION, readBrand } from './brandRead'
import { READS } from './palette'
import { groundsOfCanvas, groundsOfName, readsOn } from './reads'

/**
 * A BRAND OUT OF A DRAWING THAT LOOKS RIGHT: what somebody chose in it, as the brand (./brand.ts) that gives the
 * same look to other drawings.
 *
 * THE LAW: laid on the drawing that it came from, the brand changes nothing. A rule turns every shape that still
 * is as it came. So a rule is made only of a word that every shape it holds for was given: it says the value that
 * most of them wear, and the others keep their own, as any value that was chosen does. Where some shapes of a sort
 * were given a word and others not, no rule says it, and the answer names those that were not. In the end the
 * brand is laid on the drawing as a trial, and a word that would turn something is taken out again.
 *
 * A drawing that wears a brand already hands its rules on, and what was chosen since is said after them.
 */
export interface BrandFrom {
  /** The brand as its file says it. */
  file: Record<string, unknown>
  brand: Brand
  /** What was taken and what was left, a phrase or a sentence each. */
  took: string[]
  left: string[]
}

/** A drawing whose every colour is the usual one has no look to take. */
export const NOTHING_TO_TAKE = 'It wears the usual look, so there is nothing to take. Style it until it looks right, then ask again.'

type Said = Record<string, unknown>
/** One shape with the ground that its diagram is drawn on and what it came with. */
interface Shape {
  node: NodeItem
  canvas: readonly Color[]
  usual: NodeStyle
}

/** The words of a group that a thing wears; of a gradient its two ends, for its middle follows from them. */
function worn(group: Group, item: object): Said {
  const words = Object.fromEntries(group.flatMap((word) => (wordOf(item, word) === undefined ? [] : [[word, wordOf(item, word)]])))
  const [colour, from, to] = group
  if (from !== undefined && to !== undefined && words[from] !== undefined && words[to] !== undefined) delete words[colour]
  return words
}

/** The words that most of the things wear, and how many: the first of them in the drawing where two are worn as often. Nothing where most wear none. */
function mostWorn(group: Group, items: readonly object[]): { words: Said; by: number } | undefined {
  const worns = new Map<string, { words: Said; by: number }>()
  for (const item of items) {
    const words = worn(group, item)
    const key = JSON.stringify(words)
    const seen = worns.get(key)
    if (seen) seen.by += 1
    else worns.set(key, { words, by: 1 })
  }
  let most: { words: Said; by: number } | undefined
  for (const one of worns.values()) if (!most || one.by > most.by) most = one
  return most && Object.keys(most.words).length > 0 ? most : undefined
}

const file = (parts: object): Record<string, unknown> => ({ format: BRAND_FORMAT, version: BRAND_VERSION, ...parts })
/** A brand that is taken holds no picture: nobody is asked to judge one. */
const noPicture = (): { refusal: string } => ({ refusal: 'a brand that is taken from a drawing has no picture.' })
/** Whether the reader of brands takes these parts as they are written. */
const canSay = (parts: object): boolean => readBrand(file({ name: 'x', ...parts }), noPicture).faults.length === 0

const plural = (count: number, one: string): string => `${counted(count)} ${one}${count === 1 ? '' : 's'}`
/** The words of a brand in a phrase: `"fill" #4a1d3f`. */
const phrase = (words: object): string =>
  Object.entries(words)
    .filter(([, value]) => value !== null)
    .map(([word, value]) => `${word} ${typeof value === 'string' && value.startsWith('#') ? value : show(value)}`)
    .join(', ')

/* ------------------------------------------------------------ shapes */

/** A rule in the making: what it asks, how that is said, and the shapes of the drawing that it holds for. */
interface Sort {
  where: ShapeFilter
  said: string
  shapes: Shape[]
}

const held = (where: ShapeFilter, shapes: readonly Shape[]): Shape[] => {
  const holds = shapeTest(NO_DIAGRAM, where)
  return shapes.filter(({ node }) => holds(node))
}

/** Every shape but a zone: a zone holds shapes, and wears another look than they do. */
const ALL_BUT_ZONES: ShapeFilter = { not: { kind: ['zone'] } }

/** The sorts of the drawing, the widest first, so that a rule for a sort stands over one for more shapes: all but zones, each kind that has shapes of no concept, each concept. */
function sortsOf(shapes: readonly Shape[]): Sort[] {
  const conceptOf = ({ node }: Shape): string | undefined => (conceptById(node.concept) ? node.concept : undefined)
  const kinds = new Set(shapes.filter((shape) => conceptOf(shape) === undefined).map(({ node }) => node.kind))
  const concepts = new Set(shapes.flatMap((shape) => conceptOf(shape) ?? []))
  const all = held(ALL_BUT_ZONES, shapes)
  return [
    ...(new Set(all.map((shape) => conceptOf(shape) ?? shape.node.kind)).size > 1 ? [{ where: ALL_BUT_ZONES, said: 'all shapes but zones', shapes: all }] : []),
    ...[...kinds].map((kind): Sort => {
      const others = [...new Set(held({ kind: [kind] }, shapes).flatMap((shape) => conceptOf(shape) ?? []))]
      const where: ShapeFilter = { kind: [kind], ...(others.length > 0 && others.length <= BRAND_LIMITS.values && { not: { concept: others } }) }
      return { where, said: `"${kind}"`, shapes: held(where, shapes) }
    }),
    ...[...concepts].map((concept): Sort => ({ where: { concept: [concept] }, said: show(concept), shapes: held({ concept: [concept] }, shapes) })),
  ]
}

interface RulesTaken {
  rules: Array<BrandRule & { said: string }>
  left: string[]
  /** The shapes that got a colour and whose mark stayed in the one that it came with. */
  marks: Set<ID>
}

/** The rules that the shapes of a drawing show, over those of the brand that it wears. `given`: whether a shape was given the words of a group. */
function rulesOf(sorts: readonly Sort[], given: (shape: Shape, group: Group) => boolean): RulesTaken {
  const rules: RulesTaken['rules'] = []
  const left: string[] = []
  const marks: RulesTaken['marks'] = new Set()
  /** What the rules so far say of a shape. */
  const over = new Map<Shape, Said>()
  for (const { where, said, shapes } of sorts) {
    const style: Said = {}
    for (const group of SHAPE_GROUPS) {
      const drawn = shapes.filter(({ node }) => shows(node, group[0]))
      const chosen = drawn.filter((shape) => given(shape, group))
      if (chosen.length === 0) continue
      const most = mostWorn(group, chosen.map(({ node }) => node.style))
      if (!most) continue
      const words = phrase(most.words)
      const wide = where === ALL_BUT_ZONES
      if (chosen.length < drawn.length) {
        const usual = drawn.filter((shape) => !chosen.includes(shape))
        // Said once, for the sort: what all shapes together lack is said of the sorts that lack it.
        if (!wide) left.push(`${words} of ${said}: ${usual.length} of ${drawn.length} ${usual.length === 1 ? 'has' : 'have'} the usual look there (${showSome(usual.map(({ node }) => node.id), showId, 6)}), and a rule would turn ${usual.length === 1 ? 'it' : 'them'}. Give ${usual.length === 1 ? 'it' : 'them'} the same and take the brand again, or let it be.`)
        continue
      }
      if (wide && most.by * 2 <= drawn.length) continue
      if (drawn.every((shape) => JSON.stringify(worn(group, over.get(shape) ?? {})) === JSON.stringify(most.words))) continue
      if (!canSay({ shapes: [{ where, style: most.words }] })) {
        left.push(`${words} of ${said}: a brand cannot say it.`)
        continue
      }
      const unread = group[0] === 'textColor' && drawn.some(({ node, canvas }) => sameIn(group, node.style, most.words) && !readsOn(node.style.textColor, groundsOfName(node, canvas), READS.words))
      if (unread) {
        left.push(`${words} of ${said}: it cannot be read on every ground that it stands on. "auto" can.`)
        continue
      }
      Object.assign(style, most.words)
    }
    // Where a shape got its colour and its mark stayed as it came, the brand must say so: beside a colour it lays the automatic ink.
    if ('fill' in style && style.markColor === undefined) {
      const marked = shapes.filter(({ node, usual }) => !markCameWithFill(node, usual) || node.style.markColor !== usual.markColor)
      const asCame = marked.filter(({ node, usual }) => node.style.markColor === usual.markColor)
      for (const { node } of asCame) marks.add(node.id)
      if (asCame.length > 0) style.markColor = null
      else if (marked.length > 0 && shapes.some((shape) => over.get(shape)?.markColor === null)) style.markColor = 'auto'
    }
    if (Object.keys(style).length === 0) continue
    for (const shape of shapes) over.set(shape, { ...over.get(shape), ...style })
    rules.push({ where, style, said })
  }
  return { rules: joined(rules), left, marks }
}

/** Rules for concepts that say the same, as one: a list in "where" means any of them. */
function joined(rules: RulesTaken['rules']): RulesTaken['rules'] {
  const out: RulesTaken['rules'] = []
  for (const rule of rules) {
    const { concept } = rule.where
    const twin = concept && out.find((one) => Array.isArray(one.where.concept) && one.where.concept.length < BRAND_LIMITS.values && JSON.stringify(one.style) === JSON.stringify(rule.style))
    if (twin) {
      twin.where = { concept: [twin.where.concept, concept].flat() as string[] }
      twin.said = `${twin.said}, ${rule.said}`
    } else out.push({ ...rule })
  }
  return out
}

/* ------------------------------------------------------------ connectors, layers, the canvas */

/** What most of the connectors, or of the layers, were given, word by word. `most`: how many must wear a value, of how many. */
function wordsOf<T extends object>(items: readonly T[], what: string, idOf: (item: T) => ID, groups: readonly Group[], isUsual: (group: Group, item: T) => boolean, key: 'connectors' | 'layers', enough: (by: number, of: number) => boolean, left: string[]): Said {
  const words: Said = {}
  for (const group of groups) {
    const chosen = items.filter((item) => !isUsual(group, item))
    const most = mostWorn(group, chosen)
    if (!most) continue
    const usual = items.filter((item) => isUsual(group, item))
    if (usual.length > 0) {
      left.push(`${phrase(most.words)} of ${what}: ${usual.length} of ${items.length} ${usual.length === 1 ? 'has' : 'have'} the usual look there (${showSome(usual.map(idOf), showId, 6)}), and a brand would turn ${usual.length === 1 ? 'it' : 'them'}.`)
    } else if (!enough(most.by, items.length)) left.push(`the ${group[0]} of ${what}: each says its own, and none of them stands for all.`)
    else if (canSay({ [key]: most.words })) Object.assign(words, most.words)
    else left.push(`${phrase(most.words)} of ${what}: a brand cannot say it.`)
  }
  return words
}

function settingsOf(doc: ArchDocument, left: string[]): BrandSettings | undefined {
  const words: Said = {}
  const take = (said: Said): void => {
    if (canSay({ settings: said })) Object.assign(words, said)
    else left.push(`${phrase(said)}: a brand cannot say it.`)
  }
  for (const group of SETTINGS_GROUPS) if (!sameIn(group, doc.settings, DEFAULT_SETTINGS) && Object.keys(worn(group, doc.settings)).length > 0) take(worn(group, doc.settings))
  if (shapeThemeOf(doc) !== defaultShapeTheme()) take({ shapeTheme: shapeThemeOf(doc) })
  if (doc.settings.shapeFontSize !== undefined) take({ shapeFontSize: doc.settings.shapeFontSize })
  return Object.keys(words).length > 0 ? (words as BrandSettings) : undefined
}

/* ------------------------------------------------------------ the whole */

/** How often a brand in the making is laid as a trial at the most: each time takes out what turned something, and a second time is seldom needed. */
const MOST_TRIALS = 6

/** Takes the words out of the rules, but for the first `held` of them, that would turn a shape of the drawing. False where none of them would. */
function withoutWhatTurns(brand: Brand, held: number, before: ArchDocument, after: ArchDocument): boolean {
  const was = new Map(diagramsOf(before).map(({ id, content }) => [id, content]))
  const tests = (brand.shapes ?? []).map(({ where }) => shapeTest(NO_DIAGRAM, where))
  let taken = false
  const takeOut = (words: object, group: Group): void => {
    for (const word of group) if (word in words) taken = delete (words as Said)[word]
  }
  for (const { id, content } of diagramsOf(after)) {
    const old = was.get(id)
    if (!old || old === content) continue
    for (const [nodeId, node] of Object.entries(content.nodes)) {
      const stood = old.nodes[nodeId]
      if (stood === node) continue
      const turned = SHAPE_GROUPS.filter((group) => !sameIn(group, stood.style, node.style))
      brand.shapes?.forEach(({ style }, at) => {
        if (at < held || !tests[at](node)) return
        for (const group of turned) {
          takeOut(style, group)
          // The mark on a shape follows its colour: where no rule says the mark, the colour turned it.
          if (group[0] === 'markColor') takeOut(style, SHAPE_GROUPS[0])
        }
      })
    }
    for (const [edgeId, edge] of Object.entries(content.edges)) if (edge !== old.edges[edgeId]) for (const group of CONNECTOR_GROUPS) if (!sameIn(group, old.edges[edgeId].style, edge.style)) takeOut(brand.connectors ?? {}, group)
    content.layers.forEach((layer, at) => {
      for (const group of LAYER_GROUPS) if (!sameIn(group, old.layers[at], layer)) takeOut(brand.layers ?? {}, group)
    })
  }
  return taken
}

/** The things of a drawing that its brand laid as they are, which are nobody's choice since: asked by laying that brand on what is there. */
const laidBy = (kept: BrandKept | undefined, group: Group, item: object, words: (kept: BrandKept) => object): boolean => kept !== undefined && says(group, words(kept)) && sameIn(group, item, words(kept))

/** The brand of a drawing under a name, or null where it wears the usual look. Pure: the drawing is never changed. */
export function brandFrom(given: ArchDocument, name: string): BrandFrom | null {
  const look = given.settings.palette
  const doc = look === undefined ? given : undressed(given)
  const kept = doc.settings.brand
  const drawing = shapesComeIn(doc)
  const left: string[] = []

  const contents = diagramsOf(doc).map(({ id, content }) => ({ content, canvas: groundsOfCanvas(settingsInside(doc.settings, id === null ? undefined : doc.diagrams?.[id])) }))
  const shapes = contents.flatMap(({ content, canvas }) => Object.values(content.nodes).map((node): Shape => ({ node, canvas, usual: usualStyle(node, drawing) })))
  const laid = new Map(kept ? shapes.map((shape) => [shape, laidByKept(kept, shape.node, drawing)]) : [])
  /** Whether somebody gave a shape these words: it did not come with them, no brand laid them, and the ink of its mark did not come with its colour. */
  const isGiven = (shape: Shape, group: Group): boolean => {
    const { style } = shape.node
    if (sameIn(group, style, shape.usual)) return false
    const words = laid.get(shape)
    if (words && says(group, words) && sameIn(group, style, words)) return false
    return group[0] !== 'markColor' || !markCameWithFill(shape.node, shape.usual)
  }
  const taken = rulesOf(sortsOf(shapes), isGiven)
  left.push(...taken.left)
  if (taken.marks.size > 0) left.push(`an ink for the mark on ${plural(taken.marks.size, 'shape')} (${showSome([...taken.marks], showId, 6)}): it kept the one that it came with, and the brand leaves it so. Where it does not read on the new colour, give those shapes "markColor": "auto" and take the brand again.`)

  const settings = settingsOf(doc, left)
  const lines = contents.flatMap(({ content }) => Object.values(content.edges)).filter((edge) => !isBand(edge))
  const styles = lines.map(({ style, id }) => ({ ...style, id }))
  const connectors = { ...kept?.connectors, ...wordsOf(styles, 'the connectors', ({ id }) => id, CONNECTOR_GROUPS, (group, style) => sameIn(group, style, DEFAULT_EDGE_STYLE) || laidBy(kept, group, style, (one) => one.connectors ?? {}), 'connectors', () => true, left) }
  const sheets = contents.flatMap(({ content }) => content.layers)
  // Layers often say apart what lies on them by a colour each: one that not most of them wear stands for none.
  const layers = { ...kept?.layers, ...wordsOf<Layer>(sheets, 'the layers', ({ id }) => id, LAYER_GROUPS, (group, layer) => isUsualLayer(group, layer) || laidBy(kept, group, layer, (one) => one.layers ?? {}), 'layers', (by, of) => by * 2 > of, left) }
  const start = startViewOf(mainViews(doc))
  const from = start && lookOfPose(start.pose)
  if (start && !from) left.push('the start view: it looks from a place of its own, and a brand says "iso", "top", "front" or "side" alone.')

  const before = kept?.shapes ?? []
  const room = BRAND_LIMITS.rules - before.length
  if (taken.rules.length > room) left.push(`${plural(taken.rules.length - room, 'rule')}: a brand holds ${BRAND_LIMITS.rules} at most.`)
  const added = taken.rules.slice(0, Math.max(0, room))
  const brand: Brand = {
    name,
    ...(settings && { settings }),
    shapes: [...before.map(({ where, style }) => ({ where, style: { ...style } })), ...added.map(({ where, style }) => ({ where, style }))],
    connectors,
    layers,
    ...(from && { start: { look: from } }),
    ...(kept?.font && { font: fontAsWritten(kept.font) }),
  }
  let turn = applyBrand(doc, brand, kept)
  for (let trial = 1; turn.doc !== doc && trial < MOST_TRIALS; trial++) {
    // Each trial asks a brand of its own: what it made ready of the last one is of other rules.
    if (!withoutWhatTurns(brand, before.length, doc, turn.doc)) break
    turn = applyBrand(doc, { ...brand }, kept)
  }
  const rules = (brand.shapes ?? []).filter(({ style }) => Object.keys(style).length > 0)
  const result: Brand = { name, ...(settings && { settings }), ...(rules.length > 0 && { shapes: rules }), ...(Object.keys(connectors).length > 0 && { connectors }), ...(Object.keys(layers).length > 0 && { layers }), ...(brand.start && { start: brand.start }), ...(brand.font && { font: brand.font }) }
  if (!settings && !result.shapes && !result.connectors && !result.layers) return null

  const shown = added.filter(({ style }) => Object.keys(style).length > 0)
  const took = [
    ...(settings ? [phrase(settings)] : []),
    ...(kept ? [`the ${plural(before.length, 'rule')} of ${showWhole(kept.name)}, which it wears`] : []),
    ...shown.map(({ said, style }) => `${said}: ${phrase(style)}`),
    ...(result.connectors ? [`connectors: ${phrase(result.connectors)}`] : []),
    ...(result.layers ? [`layers: ${phrase(result.layers)}`] : []),
    ...(from ? [`the start view "${from}"`] : []),
    ...(result.font ? [`the font ${showWhole(result.font.name)}`] : []),
  ]
  left.push(...alsoLeft(given, turn.doc === doc ? undefined : turn.count.shapes + turn.count.connectors + turn.count.layers, turn.count.left, lines))
  return { file: file(result), brand: result, took, left }
}

/** What no brand says, each where the drawing has it. */
function alsoLeft(doc: ArchDocument, turns: number | undefined, own: { shapes: number; connectors: number; ids: ID[] }, lines: readonly EdgeItem[]): string[] {
  const canvases = Object.values(doc.diagrams ?? {}).filter(({ background }) => background !== undefined).length
  const things = own.shapes + own.connectors
  const marked = lines.some(({ style }) => (['dash', 'arrowStart', 'arrowEnd'] as const).some((word) => style[word] !== DEFAULT_EDGE_STYLE[word]))
  return [
    ...(things > 0 ? [`what ${plural(own.shapes, 'shape')} and ${plural(own.connectors, 'connector')} wear otherwise than most of their sort: ${showSome(own.ids, showId, 12)}.`] : []),
    ...(marked ? ['dashes and arrowheads: they say what a connector means.'] : []),
    ...(canvases > 0 ? [`the background of ${plural(canvases, 'diagram')} inside shapes: each is that diagram's own.`] : []),
    ...(doc.settings.backgroundPicture === undefined ? [] : ['the picture on the canvas.']),
    ...(doc.settings.palette === undefined ? [] : [`the look "${doc.settings.palette}": the colours under it were taken. "palette": "${doc.settings.palette}" beside "brand" lays it over them.`]),
    ...(turns === undefined ? [] : [`${plural(turns, 'thing')} that went back to the usual look after its brand was laid: this brand turns them again.`]),
  ]
}
