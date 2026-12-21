import { FILE_LIMITS } from '../files/limits'
import { EXTENT, LIMITS, WORLD } from '../model/validate'
import { XML_LIMITS, XML_MOST_VALUE_BYTES } from '../solid/model/xml'

/** Every bound on a draw.io file that is read into a diagram. The sentences that name them are in `words.ts`. */
export const DRAWIO_LIMITS = {
  /** Bytes of a file: a larger one is refused before it is read. */
  fileBytes: FILE_LIMITS.file,
  /**
   * Bytes of an SVG picture that is asked for the drawing it carries: as many as an SVG picture may have to be
   * drawn. A larger one is refused before a byte of it is looked at.
   */
  pictureBytes: FILE_LIMITS.pictureBytes,
  /**
   * Pages of a file that are read, each into a diagram of its own: the pages after them are counted. Why twelve:
   * more diagrams than the app shows side by side, and few enough that a file of many small pages is read in the
   * time of one large page.
   */
  pages: 12,
  /**
   * Bytes that the pages of a file unpack to together at the most, where they are saved in the compressed form:
   * the page that passes them, and every page after it, is not read. As many as a file may have, so that a file
   * opens in the compressed form whenever it would open in the plain one.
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
   * Cells of each kind that are kept of the pages of a file together: the connectors, and the cells that are none
   * and have a parent. A page that would pass either is not read, and the cells of such a page do not count.
   * Why a thousand: the stage draws every shape and every connector of a diagram at once when it is opened, whichever
   * file it came from, and a diagram of more than about a thousand of each keeps the page from answering for many
   * seconds. Why of all pages together: each page becomes a diagram that is kept beside the others, so a file of
   * many pages costs no more than the one diagram that a file could be before. The reader itself takes a file
   * of any size within the bound of bytes in about a second.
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
  /**
   * Values of a shape that are held, as bytes, for the labels that name them between percent signs: a value after
   * them is not held, and a placeholder that names it stays as written.
   */
  valuesOfAShape: 64,
  /**
   * Bytes of the names and the values that are held of the shapes of one page together. Why four megabytes: a
   * page of a thousand shapes with a kilobyte of data each has a quarter of it.
   */
  valueBytesOfAPage: 4 * 1024 * 1024,
  /**
   * Placeholders of all the labels of a file together that a value is looked up for: one after them stays as
   * written, and so does every label after the one that holds it. Why a hundred thousand: a label may hold twenty thousand, each is looked up on every shape above
   * its own, and a file made of such labels would otherwise take ten seconds where it takes a third of one.
   */
  placeholders: 100_000,
  /**
   * Bytes of the values that the labels of a file are filled with together: a placeholder whose value they leave
   * no room for stays as written. A value is cleaned in every label that shows it: the bound holds that work to
   * what a file may show, however often its labels name a value. Why four megabytes: the labels of a file keep a
   * million characters in all, and a character has four bytes at the most.
   */
  valueBytesShown: 4 * 1024 * 1024,
  /** Bytes of a style that are read. */
  styleBytes: 8_192,
  /** Bytes of an id by which a cell is named. */
  idBytes: 64,
  /** Characters of a number. */
  numberCharacters: 32,
  /** The smallest size of words that is kept: smaller words are not read well on the stage, and are drawn in the size of the app. */
  leastTextSize: 8,
  /** How far from the middle a shape may stand. */
  place: WORLD,
  /** The least and the most that a side of a shape measures. */
  leastSide: 1,
  mostSide: EXTENT,
  /** Layers of a diagram: what lies on a later layer of the file stands on the last of them. */
  layers: LIMITS.layers,
  /** Characters of the diagram's name and of the name of each layer. */
  name: LIMITS.name,
  /** Cells of the table rows of one label whose words are told apart: the label of a table with more is its words alone. */
  tableCells: 240,
  /** Rows of a legend beside its name, the row of its heads among them: a table with more stays what it was. */
  legendRows: 30,
  /** Letters of the id of a row of a legend: a first cell with more is words of its row. */
  legendId: 12,
} as const

/** A place along one axis, held within how far from the middle a shape may stand. */
export const withinPlace = (value: number): number => Math.max(-DRAWIO_LIMITS.place, Math.min(DRAWIO_LIMITS.place, value))

/** The looks that are not carried and that a person would miss: a shape or a connector whose style sets one of them is counted. */
export const LOOKS_NOT_CARRIED = ['gradientColor', 'shadow', 'sketch', 'flipH', 'flipV'] as const
