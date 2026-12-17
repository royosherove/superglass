import { FILE_LIMITS } from '../files/limits'
import { EXTENT, LIMITS, WORLD } from '../model/validate'
import { XML_LIMITS, XML_MOST_VALUE_BYTES } from '../solid/model/xml'

/** Every bound on a draw.io file that is read into a diagram. The sentences that name them are in `words.ts`. */
export const DRAWIO_LIMITS = {
  /** Bytes of a file: a larger one is refused before it is read. */
  fileBytes: FILE_LIMITS.file,
  /**
   * Bytes that the first page of a file unpacks to at the most, where it is saved in the compressed form: a page
   * that unpacks to more is refused. As many as a file may have, so that a file opens in the compressed form
   * whenever it would open in the plain one.
   */
  unpackedBytes: FILE_LIMITS.file,
  /**
   * Bytes of a compressed page that are handed to the unpacking at a time. Deflate makes about a thousand bytes
   * of one at the most, so a browser may hold about 4 MB ready and unread: what one piece unpacks to.
   */
  packedPiece: 4096,
  /** The bytes that the bound of a file is said in. */
  megabyte: 1024 * 1024,
  /** Bytes handed to the walk at a time. */
  slice: 64 * 1024,
  /** The parts of a file's bytes after each of which a listener is told how far the reading is. */
  parts: 20,
  /**
   * Cells of each kind that are kept: the connectors, and the cells that are none and have a parent. A file with more of either is refused whole.
   * Why a thousand: the stage draws every shape and every connector of a diagram at once when it is opened, whichever
   * file it came from, and a diagram of more than about a thousand of each keeps the page from answering for many
   * seconds. The reader itself takes a file of any size within the bound of bytes in about a second.
   */
  ofEach: 1_000,
  /** Parents of a cell, one in another, whose corners are added to its place. */
  parents: 32,
  /** Elements that are open inside each other. */
  openElements: XML_LIMITS.depth,
  /** Bytes of a label that are read: as many as the walk hands of a value at the most. */
  labelBytes: XML_MOST_VALUE_BYTES,
  /** Characters of a label that a diagram keeps. */
  labelCharacters: LIMITS.label,
  /**
   * Characters of all the labels of one file together that a diagram keeps: the label that passes it is cut to
   * the room that is left, and every label after it is empty. Why a million: the stage lays out every label of a
   * diagram when it is opened, and ten times as many keep the page from answering for many seconds.
   */
  labelCharactersInAll: 1_000_000,
  /** Bytes of a style that are read. */
  styleBytes: 8_192,
  /** Bytes of an id by which a cell is named. */
  idBytes: 64,
  /** Characters of a number. */
  numberCharacters: 32,
  /** How far from the middle a shape may stand. */
  place: WORLD,
  /** The least and the most that a side of a shape measures. */
  leastSide: 1,
  mostSide: EXTENT,
  /** Layers of a diagram: what lies on a later layer of the file stands on the last of them. */
  layers: LIMITS.layers,
  /** Characters of the diagram's name and of the name of each layer. */
  name: LIMITS.name,
} as const

/** The looks that are not carried and that a person would miss: a shape or a connector whose style sets one of them is counted. */
export const LOOKS_NOT_CARRIED = ['rotation', 'dashed', 'gradientColor', 'shadow', 'sketch', 'flipH', 'flipV', 'startArrow'] as const
