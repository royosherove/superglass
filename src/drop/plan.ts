/**
 * What a file becomes when it is let go on the stage, by what it was told to be (`tell.ts`). Pure: the stage's
 * rules for a whole drop (`src/scene/overlay/dropFiles.ts`) ask it for each file.
 */
import { LISTS } from './tell'
import type { Told } from './tell'

/**
 * `artwork`: a shape drawn from an SVG, also from one that carries a draw.io drawing; `image`: a picture shape; `figure`: a shape of parts that stands;
 * `model`: a 3D model that is read and stands as a shape (an STL, a 3MF, a PLY, a GLB, a glTF, an OBJ, an AMF):
 * every form of model that is told is read, so only its reader's refusal keeps a model as a file;
 * `document`: a diagram, which is opened, and a file of another diagram tool (a draw.io file), which is opened as a
 * new diagram;
 * `other`: no shape is drawn from it: it is kept as a file shape where a store may hold it (a CAD file, a file of another 3D program, a PDF, a
 * file of another diagram tool that is not read or was not opened, a JSON that is no diagram: `withFileShapes` of src/scene/overlay/dropFiles.ts), and is nothing where it is empty.
 */
export type Becomes = 'artwork' | 'image' | 'figure' | 'model' | 'document' | 'other'

/** What each word that the teller knows itself becomes. */
const OWN: Partial<Record<Told, Becomes>> = {
  svg: 'artwork',
  'svg-drawio': 'artwork',
  picture: 'image',
  parts: 'figure',
  diagram: 'document',
  glb: 'model',
  gltf: 'model',
  stl: 'model',
  ply: 'model',
  obj: 'model',
  '3mf': 'model',
  amf: 'model',
  step: 'other',
  iges: 'other',
  fbx: 'other',
  collada: 'other',
  usd: 'other',
  blender: 'other',
  empty: 'other',
  'no-diagram': 'other',
  'import-kept': 'other',
}

/** Whether a word is one that the teller says of itself: no row of a list may take it. */
export const isOwnWord = (word: string): boolean => word === 'unknown' || Object.hasOwn(OWN, word)

/** What every told word becomes: the teller's own words, every format of the list, which is opened, and every file that is told and never read, which is kept as a file. */
const BECOMES: ReadonlyMap<string, Becomes> = new Map<string, Becomes>([
  ...Object.entries(OWN),
  ...LISTS.formats.map(({ word }) => [word, 'document'] as const),
  ...LISTS.neverRead.map(({ word }) => [word, 'other'] as const),
])

/** The type a browser gives an SVG. */
export const SVG_TYPE = 'image/svg+xml'

/**
 * The type a told file is handed on with. The roads for pictures read a file by its type, so a type that names
 * another kind than the bytes tell is not passed on: every file that becomes an artwork says that it is an SVG,
 * and any other picture says the type of its signature (`picture`: `pictureType` of its first bytes; null where only its name told).
 */
export function typeTold(told: Told, type: string, picture: string | null): string {
  if (OWN[told] === 'artwork') return SVG_TYPE
  if (told === 'picture' && (type === SVG_TYPE || !type.startsWith('image/'))) return picture ?? type
  return type
}

/** The footprint of a file shape: a page that stands upright in the flat view. */
export const FILE_SHAPE = { width: 96, depth: 120 } as const

/**
 * The most files that one drop adds. Each file is a step of Undo of its own, and the history keeps so many steps
 * (`HISTORY_LIMIT` of src/store/docStore.ts, which this pure folder does not import: a row holds the two equal).
 */
export const MOST_FILES_OF_A_DROP = 200

/** The clear space between two shapes of one drop that stand side by side. */
const BESIDE = 20

/**
 * Where the file after `before` is aimed: beside the shape that file became, on its right, so that the files of
 * one drop stand in a row in the order they were given. `width`: how wide the next shape will be, where that is
 * known before it is made; where it is not, the next is aimed at the edge and makes way to the nearest free spot.
 */
export function besideLast(before: { x: number; z: number; width: number }, width = 0): { x: number; z: number } {
  return { x: before.x + before.width / 2 + BESIDE + width / 2, z: before.z }
}

/** What a told file becomes; undefined where it was not told, and its type and name have the word. */
export function becomes(told: Told): Becomes | undefined {
  return BECOMES.get(told)
}
