import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, DiagramContent, ID, Layer, NodeItem, SubDiagram } from '../../model/types'
import { resolveUiActions, UiActionError } from '../view'

/**
 * Drawings of a harbour dealt by a seed, for the rows that hold how the reader of view commands finds a shape
 * or a layer by what is written on it. Each has two or three diagrams and 20 to 300 shapes in all; what is
 * written on its shapes and layers comes from families that differ in what the rule of a name looks at.
 */

/** The seeds. Shapes and layers are dealt apart, so that neither moves with the other. */
const SHAPES_SEED = 0x5ea10ad
const LAYERS_SEED = 0x7a11e55
const DRAWINGS = 40

const sign = String.fromCodePoint
const NO_BREAK = sign(0xa0)
const WIDE_BLANK = sign(0x3000)
const BYTE_ORDER = sign(0xfeff)
/** Marks that draw nothing and are no white space. */
const UNSEEN = [0x200b, 0x200d, 0xad, 0x202e].map((code) => sign(code))
const PLAIN = ['Quay crane', 'Tide gauge', 'Pilot boat', 'Customs shed', 'Dry dock', 'Signal mast', 'Rope store', 'Ballast pump', 'Net loft', 'Slipway winch']
/** A Greek word in capitals, which ends in a capital sigma. */
const CAPITAL_SIGMA_WORD = sign(0x39f, 0x394, 0x39f, 0x3a3)
const OTHER_SCRIPTS = [
  CAPITAL_SIGMA_WORD,
  // The same word in small letters, with each of the two small sigmas at its end.
  sign(0x3bf, 0x3b4, 0x3bf, 0x3c2),
  sign(0x3bf, 0x3b4, 0x3bf, 0x3c3),
  // A capital I with a dot beside the plain ones.
  `${sign(0x130)}skele`,
  'Iskele',
  'iskele',
  // The sharp s beside its capital.
  `Stra${sign(0xdf)}e`,
  `STRA${sign(0x1e9e)}E`,
  // A Cyrillic letter that looks like the Latin a.
  `Qu${sign(0x430)}y crane`,
  // A Persian word.
  sign(0x628, 0x646, 0x62f, 0x631),
  // One letter written whole, and as a letter with its mark.
  `caf${sign(0xe9)}`,
  `cafe${sign(0x301)}`,
]
/** Words that every object of the language answers to. */
const OWN_WORDS = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty']
const BLANKS = ['', '   ', '\t', `${NO_BREAK}${WIDE_BLANK}`]
/** Ids that every object of the language answers to: some drawings bear them on shapes of the main diagram. */
const OWN_WORD_IDS = ['hasOwnProperty', 'constructor', 'toString', 'valueOf']

type Deal = () => number

/** Numbers from 0 up to 1, the same row for the same seed. */
function dealerOf(seed: number): Deal {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const oneOf = <T>(deal: Deal, list: readonly T[]): T => list[Math.floor(deal() * list.length)]

const swapCase = (text: string): string => [...text].map((letter) => (letter === letter.toLowerCase() ? letter.toUpperCase() : letter.toLowerCase())).join('')

/** The families of what is written: `word` is a plain word, `ids` those dealt before in the same diagram. */
const FAMILIES: Array<(deal: Deal, word: string, ids: readonly ID[]) => string> = [
  (_deal, word) => word,
  (_deal, word) => word,
  (deal, word) => oneOf(deal, [word.toUpperCase(), word.toLowerCase(), swapCase(word)]),
  (deal, word) =>
    oneOf(deal, [word.replace(' ', '   '), ` ${word} `, word.replace(' ', '\t'), word.replace(' ', '\n'), word.replace(' ', NO_BREAK), `${WIDE_BLANK}${word}`, `${word}${BYTE_ORDER}`]),
  (deal, word) => {
    const mark = oneOf(deal, UNSEEN)
    return oneOf(deal, [word.replace(' ', `${mark} `), `${word}${mark}`, `${mark}${word}`])
  },
  (deal) => oneOf(deal, OTHER_SCRIPTS),
  (deal, word, ids) => (ids.length > 0 ? oneOf(deal, ids) : word),
  (deal) => oneOf(deal, [...BLANKS, ...OWN_WORDS]),
]

const dealtName = (deal: Deal, ids: readonly ID[]): string => oneOf(deal, FAMILIES)(deal, oneOf(deal, PLAIN), ids)

/** The layers and the shapes of one diagram; `prefix` begins the ids of its shapes, `diagram` those of its layers. */
function dealtContent(shapeDeal: Deal, layerDeal: Deal, prefix: string, diagram: string, shapeCount: number): DiagramContent {
  const layers: Layer[] = []
  const layerCount = 2 + Math.floor(layerDeal() * 9)
  for (let at = 0; at < layerCount; at++) layers.push(createLayer(dealtName(layerDeal, layers.map((layer) => layer.id)), at, `${diagram}Deck${at}`))
  const nodes: Record<ID, NodeItem> = {}
  for (let at = 0; at < shapeCount; at++) {
    const id = `${prefix}${at}`
    nodes[id] = createNode({ id, layerId: layers[at % layerCount].id, x: at * 200, z: 0, label: dealtName(shapeDeal, Object.keys(nodes)) })
  }
  return { layers, groundLayerId: layers[0].id, nodes, edges: {}, views: [] }
}

export interface SeededDrawing {
  title: string
  doc: ArchDocument
  /** Its diagrams as a stage is named: the main one (null) first, then the inner ones by their ids. */
  stages: Array<ID | null>
}

/**
 * The drawings. The main diagram opens `innerA`, and `innerA` opens `innerB` where there is one, but in every
 * third drawing, where nothing opens it. In every fourth drawing `innerA` bears ids of the main diagram.
 */
export function seededDrawings(): SeededDrawing[] {
  const shapeDeal = dealerOf(SHAPES_SEED)
  const layerDeal = dealerOf(LAYERS_SEED)
  return Array.from({ length: DRAWINGS }, (_, k): SeededDrawing => {
    const inner = k % 2 === 0 ? ['innerA'] : ['innerA', 'innerB']
    const total = 20 + Math.floor(shapeDeal() ** 3 * 281)
    const share = Math.floor(total / (inner.length + 1))
    const doc = createDocument(`Harbour ${k}`)
    Object.assign(doc, dealtContent(shapeDeal, layerDeal, 'm', 'main', total - share * inner.length))
    if (k % 5 === 2) for (const id of OWN_WORD_IDS) doc.nodes[id] = createNode({ id, layerId: doc.groundLayerId, x: 0, z: 400, label: dealtName(shapeDeal, Object.keys(doc.nodes)) })
    const diagrams: Record<ID, SubDiagram> = {}
    for (const id of inner) {
      const prefix = k % 4 === 3 && id === 'innerA' ? 'm' : id.slice(-1).toLowerCase()
      diagrams[id] = { id, name: `Basin ${id.slice(-1)}`, ...dealtContent(shapeDeal, layerDeal, prefix, id, share) }
    }
    doc.diagrams = diagrams
    Object.values(doc.nodes)[0].explodesTo = 'innerA'
    if (inner.length > 1 && k % 3 !== 1) Object.values(diagrams.innerA.nodes)[0].explodesTo = 'innerB'
    return { title: doc.name, doc, stages: [null, ...inner] }
  })
}

/** The diagram of a drawing that a stage names. */
export function stageContent(doc: ArchDocument, stage: ID | null): DiagramContent {
  const content = stage === null ? doc : doc.diagrams?.[stage]
  if (!content) throw new Error(`${doc.name} has no diagram ${stage}`)
  return content
}

/** Five spellings of what is written: as it is, in capitals, in small letters, with other blanks, and both at once. */
const SPELLINGS: Array<(written: string) => string> = [
  (written) => written,
  (written) => written.toUpperCase(),
  (written) => written.toLowerCase(),
  (written) => `  ${written.replace(/ /g, ' \t ')}\n`,
  (written) => `${NO_BREAK}${swapCase(written)}${WIDE_BLANK}`,
]

/** Fifty names that the families do not deal. */
const NOT_DEALT = [
  ...Array.from({ length: 20 }, (_, at) => `Lantern room ${at}`),
  ...PLAIN.map((word) => `${word} annex`),
  ...PLAIN.map((word, at) => `${word.slice(0, 2)}${UNSEEN[at % UNSEEN.length]}${word.slice(2)}`),
  'isPrototypeOf',
  'propertyIsEnumerable',
  '__defineGetter__',
  'toLocaleString',
  '__lookupSetter__',
  'STRASSE',
  'strasse',
  `i${sign(0x307)}skele`,
  'ISKELE',
  `${CAPITAL_SIGMA_WORD}${sign(0x3a3)}`,
]

/**
 * The names that the rows ask of the shapes on one stage of a drawing, each once: every label of the stage in
 * the five spellings, the labels of the other diagrams as written, every seventh id of the drawing, and the
 * fifty that are not dealt.
 */
export function shapeNamesAsked(drawing: SeededDrawing, stage: ID | null): string[] {
  const onStage = Object.values(stageContent(drawing.doc, stage).nodes)
  const elsewhere = drawing.stages.filter((other) => other !== stage).flatMap((other) => Object.values(stageContent(drawing.doc, other).nodes))
  return [
    ...new Set([
      ...onStage.flatMap((shape) => SPELLINGS.map((spell) => spell(shape.label))),
      ...elsewhere.map((shape) => shape.label),
      ...[...onStage, ...elsewhere].filter((_, at) => at % 7 === 0).map((shape) => shape.id),
      ...NOT_DEALT,
    ]),
  ]
}

/** The names that the rows ask of the layers on one stage of a drawing, each once: every name of a layer in the five spellings, every id of a layer, and the fifty that are not dealt. */
export function layerNamesAsked(drawing: SeededDrawing, stage: ID | null): string[] {
  const { layers } = stageContent(drawing.doc, stage)
  return [...new Set([...layers.flatMap((layer) => SPELLINGS.map((spell) => spell(layer.name))), ...layers.map((layer) => layer.id), ...NOT_DEALT])]
}

/** A way in which an action names shapes or layers: `field` is the key that bears the names, and the ids in the answer. */
export interface NameRoad {
  road: string
  field: string
  ask: (names: string[]) => Record<string, unknown>
}

/** The actions that take a list of shapes. */
export const SHAPE_LIST_ROADS: NameRoad[] = [
  { road: 'select', field: 'shapes', ask: (shapes) => ({ type: 'select', shapes }) },
  { road: 'showOnly', field: 'shapes', ask: (shapes) => ({ type: 'showOnly', shapes }) },
  { road: 'fit', field: 'fit', ask: (fit) => ({ type: 'view', fit }) },
]

/** The actions that take one shape, of the stage or of another diagram of the document. */
export const SHAPE_ANYWHERE_ROADS: NameRoad[] = [
  { road: 'pick', field: 'pick', ask: ([pick]) => ({ type: 'playback', do: 'pause', pick }) },
  { road: 'breakpoint', field: 'shape', ask: ([shape]) => ({ type: 'breakpoint', do: 'set', shape }) },
]

/** The actions that take a list of layers. */
export const LAYER_LIST_ROADS: NameRoad[] = [
  { road: 'focus', field: 'layers', ask: (layers) => ({ type: 'focusLayers', layers }) },
  { road: 'hide', field: 'hide', ask: (hide) => ({ type: 'focusLayers', hide }) },
  { road: 'show', field: 'show', ask: (show) => ({ type: 'focusLayers', show }) },
  { road: 'frame', field: 'layers', ask: (layers) => ({ type: 'view', layers }) },
]

/** The action that takes one layer, and refuses a name that several layers bear. */
export const RAISE_ROAD: NameRoad = { road: 'raise', field: 'layer', ask: ([layer]) => ({ type: 'raiseLayer', do: 'raise', layer }) }

export type Said = { ids: ID[] } | { refusal: string }

/** What the reader says to the names that go one road on a stage: the ids that it made of them, or the sentence of its refusal. */
export function saidTo(doc: ArchDocument, stage: ID | null, { field, ask }: NameRoad, names: string[]): Said {
  try {
    const [action] = resolveUiActions(doc, ask(names), { diagram: stage })
    return { ids: [(action as unknown as Record<string, ID | ID[]>)[field]].flat() }
  } catch (error) {
    if (error instanceof UiActionError) return { refusal: error.message }
    throw error
  }
}
