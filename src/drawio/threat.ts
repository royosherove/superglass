/** The turn of an outline that points north, clockwise from east, the way that a style means where it names none. */
export const NORTH = 270

/** What a style says beside the name of its outline, by which a sure sign is told. */
export interface Told {
  dashed: boolean
  pointing: number
  openLeft: boolean
  openRight: boolean
  openTop: boolean
  openBottom: boolean
}

/**
 * A sure sign: the shape of the pack Threat modelling that it is, what its style says beside its name, the turn at
 * which a file draws what the pack draws with no turn, and the side of the shape, as the pack draws it, that says
 * how long the sign is, where one does.
 */
export interface Sign {
  id: string
  told: (style: Told) => boolean
  stands: number
  long?: 'width' | 'depth'
}

const pointsNorth = ({ pointing }: Told): boolean => pointing === NORTH

/** Two lines with the name between them: the sides are off and the top and the bottom are drawn. An outline with every side off is the cell of a table. */
const STORE: Sign = { id: 'threat-data-store', told: ({ openLeft, openRight, openTop, openBottom }) => openLeft && openRight && !openTop && !openBottom, stands: 0, long: 'width' }

/** The pack draws the line bulging to the left, which is how a file draws the arc that it turns by a half. */
const LINE: Sign = { id: 'threat-trust-line', told: ({ dashed }) => dashed, stands: 180, long: 'depth' }

/**
 * THE SURE SIGNS OF A THREAT MODEL, by the name that a style gives the outline of each. A map, since a name is a
 * word of the file. The names of the two gates are those of their outlines and not of the logic: the outline `xor`
 * is the OR node and the outline `or` is the AND node, each where it points north, as a tree draws it.
 */
const OR: Sign = { id: 'threat-or', told: pointsNorth, stands: NORTH }
const AND: Sign = { id: 'threat-and', told: pointsNorth, stands: NORTH }

export const SURE_SIGNS: ReadonlyMap<string, Sign> = new Map<string, Sign>([
  ['partialRectangle', STORE],
  ['mxgraph.dfd.dataStoreID', { ...STORE, told: () => true }],
  ['requiredInterface', LINE],
  ['xor', OR],
  ['or', AND],
])

/** The id of the shape of the pack that an outline of this name is a sure sign of, where its style says the rest of the sign: else empty. */
export function threatShapeOf(name: string, style: Told): string {
  const sign = SURE_SIGNS.get(name)
  return sign?.told(style) ? sign.id : ''
}

const BY_ID: ReadonlyMap<string, Sign> = new Map([...SURE_SIGNS.values()].map((sign) => [sign.id, sign]))

/** The sign that a shape of the catalogue was read from: undefined of a shape that is none of the pack's signs. */
export const signOf = (concept: string | undefined): Sign | undefined => (concept === undefined ? undefined : BY_ID.get(concept))

/** The pack draws the dashes of this shape itself: its file's are no look that was left out. */
export const drawnDashed = (concept: string | undefined): boolean => concept === LINE.id

/** A node of an attack tree: a page that holds one is a tree, and its plain rectangles are the steps of an attack. */
export const isGate = (concept: string | undefined): boolean => concept === OR.id || concept === AND.id

export const ENTITY = 'threat-external-entity'
export const STEP = 'threat-step'
export const BOUNDARY = 'threat-trust-boundary'

/**
 * THE SOFT SIGNS OF A THREAT MODEL, by the name that a style gives the outline of each: the shape of the pack that a
 * plain shape is read as on a page that is a threat model (`soft.ts`), and on no other page, where a circle is a
 * circle. A plain rectangle has no name, or one of two.
 */
export const SOFT_SIGNS: ReadonlyMap<string, string> = new Map([
  ['ellipse', 'threat-process'],
  ['doubleEllipse', 'threat-multi-process'],
  ['', ENTITY],
  ['rect', ENTITY],
  ['rectangle', ENTITY],
])

/** The id of the shape of the pack that an outline of this name is a soft sign of: else empty. */
export const softShapeOf = (name: string): string => SOFT_SIGNS.get(name) ?? ''

/** The marks of a threat model, by the fill and the line in which the shape library of draw.io writes each. */
const MARKS: ReadonlyMap<string, string> = new Map([
  ['#fff2cc #d6b656', 'threat-asset'],
  ['#d5e8d4 #82b366', 'threat-control'],
  ['#f8cecc #b85450', 'threat-actor'],
])

/** The id of the mark that a text in this fill and this line is: else empty. */
export const markOf = (fill: string, line: string): string => MARKS.get(`${fill} ${line}`.toLowerCase()) ?? ''

const SOFTLY_READ: ReadonlySet<string> = new Set([...SOFT_SIGNS.values(), STEP, BOUNDARY, ...MARKS.values()])

/** A shape of the pack that a plain shape was read as: it keeps of its file what `looks.ts` says, and is turned as its kind is. */
export const readSoftly = (concept: string | undefined): boolean => concept !== undefined && SOFTLY_READ.has(concept)

/** White, which a file draws where a person chose no fill, and the fills in which the library writes its shapes. */
const FILLS_NOT_CHOSEN: ReadonlySet<string> = new Set(['#ffffff', '#fff', '#fff2cc', '#d5e8d4', '#f8cecc', '#dae8fc', '#f5f5f5'])

/** A fill that a person chose for a shape: one that the file names and that is neither white nor the library's own. */
export const fillChosen = (fill: string): boolean => fill !== '' && !FILLS_NOT_CHOSEN.has(fill.toLowerCase())
