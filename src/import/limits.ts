import { EXTENT, LIMITS, WORLD } from '../model/validate'

const MEGABYTE = 1024 * 1024

/** Every bound that the readers of the files of other diagram tools share. A format's own bounds stand in the `limits.ts` of its folder. */
export const IMPORT_LIMITS = {
  /**
   * Shapes and zones together, and connectors, that are kept: a file with more of either is refused whole.
   * Why a thousand: the stage draws every shape and every connector of a diagram at once when it is opened.
   */
  ofEach: 1_000,
  /** The same, for a format whose file says no places, so that the drawing is laid out here. */
  laidOfEach: 1_000,
  /** Characters of a label that a diagram keeps. */
  labelCharacters: LIMITS.label,
  /** Characters of all the labels of one file together that a diagram keeps. */
  labelCharactersInAll: 1_000_000,
  /** Characters of the diagram's name and of the name of each layer. */
  name: LIMITS.name,
  /** How far from the middle a shape may stand. */
  place: WORLD,
  /** The least and the most that a side of a shape measures. */
  leastSide: 1,
  mostSide: EXTENT,
  /** Zones in one another: a deeper one joins the last of them. */
  zonesDeep: 32,
  /** Braces, brackets or elements that are open inside one another: one figure for every format. */
  depth: 64,
  /** Lists and objects of a JSON file. */
  jsonBrackets: 524_288,
  /** Bytes of a JSON file that are parsed, after what is cut out of it. */
  jsonParsedBytes: 8 * MEGABYTE,
  /** Layers of a diagram. */
  layers: LIMITS.layers,
  /** How near, in units, an end of a line that is tied to nothing must lie to exactly one shape to be tied to it. */
  tieWithin: 10,
  /** Files of one drop that are read, one after another. */
  readOfADrop: 8,
  /** Bytes handed to a walk at a time. */
  slice: 64 * 1024,
  /** The parts of a file's bytes after each of which a listener is told how far the reading is. */
  parts: 20,
  /** The bytes that the bound of a file is said in. */
  megabyte: MEGABYTE,
} as const
