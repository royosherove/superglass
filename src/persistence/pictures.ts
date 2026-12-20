import { insideHomes } from '../files/homes'
import { pictureOf } from '../model/explanationRead'
import { readsAsMarkdown } from '../model/noteDoc'
import { picturesNamed } from '../model/noteDocBlocks'
import { PICTURE_GONE } from '../model/noteDocPictures'
import type { ArchDocument, ExplanationBlock, ID, NodeItem } from '../model/types'
import { isEmbeddedImage } from '../model/validate'
import { useDoc } from '../store/docStore'
import { picturesBack } from './slot'
import { wordInUse } from './storage'

/**
 * The pictures that did not fit in the autosaved copy of a diagram.
 *
 * The autosaved copy lives in the browser's local storage, which a diagram can be restored from before the first
 * frame is drawn, but which holds only a few megabytes: a handful of screenshots outgrow it. The pictures that
 * had to be left out of that copy are kept here instead, in IndexedDB, which has room for them but can only be
 * read a moment after the page has started. A reload therefore brings the diagram back at once and its largest
 * pictures a moment later.
 *
 * Everything here is best effort and silent: a browser without IndexedDB, or one that refuses it, simply keeps
 * no pictures, which is what the person is told when they are missing.
 */

/** What the person is told when a diagram comes back from the browser without pictures it had. */
export const PICTURES_MISSING =
  'This diagram was too large to keep in the browser with its pictures, so they are missing. ' +
  'Open the file you saved to get them back.'

// The database is named with the technical word that the browser is on, asked at every opening, so that a
// drawing's pictures lie under the word that its text lies under. This is its one store.
const STORE = 'pictures'

/** The pictures left out of one document's stored copy, by where they belong (see `PictureHome.key`). */
export type PictureSet = Record<string, string>

/** Names a shape's picture: the diagram inside a shape it is in (none for the main diagram) and its shape. */
function shapeKey(diagram: ID | null, node: ID): string {
  return `${diagram ?? ''}\n${node}`
}

/**
 * Names a picture of a sticky note: its shape as a shape's key names it, then its number, which stays the
 * picture's own for as long as the note has it (`pictures` of a shape, model/types.ts). It has two line breaks:
 * no shape's key and no key of an explanation's picture reads so.
 */
function noteKey(diagram: ID | null, node: ID, number: number): string {
  return `${shapeKey(diagram, node)}\n${number}`
}

/**
 * Names a picture of an explanation by what an edit of the words around it cannot move: its explanation, which
 * of the explanation's pictures it is (the third of four), and what it shows. The stored copy is written at
 * once and the pictures left out of it a moment later (`autosave.ts`), so a page that is left in between comes
 * back with the copy of one version and the pictures of the version before. Named so, each picture still finds
 * its own block there, and a block whose explanation has other pictures by then finds none: a picture never
 * comes back under what another one shows. (The number of the block among all blocks moved with every line of
 * words written above it.)
 *
 * It has three line breaks where a shape's key has one, and no id holds a line break: no shape's key reads so,
 * and whoever reads it as a shape's (a build from before explanations had pictures) finds no shape under it
 * and passes it over.
 */
function blockKey(explanation: ID, nth: number, of: number, shows: string): string {
  return `\n${explanation}\n${nth + 1} of ${of}\n${shows}`
}

/** Opens the database of a technical word: of the word that the browser is on where none is named. */
function open(word: string | null = null): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null)
        return
      }
      const request = indexedDB.open(word ?? wordInUse(), 1)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/** Whether pictures can be kept at all in this browser. */
export function canKeepPictures(): boolean {
  return typeof indexedDB !== 'undefined'
}

/**
 * Keeps the pictures left out of a document's stored copy, in place of any kept for it before; null forgets
 * them. Resolves to whether they are safely kept (never rejects).
 */
export function keepPictures(documentId: ID, pictures: PictureSet | null): Promise<boolean> {
  return open().then(
    (db) =>
      new Promise<boolean>((resolve) => {
        if (!db) {
          resolve(false)
          return
        }
        const done = (ok: boolean): void => {
          resolve(ok)
          db.close()
        }
        try {
          const transaction = db.transaction(STORE, 'readwrite')
          transaction.oncomplete = () => done(true)
          // No room, or the browser refused: the pictures are not kept.
          transaction.onerror = () => done(false)
          transaction.onabort = () => done(false)
          if (pictures) transaction.objectStore(STORE).put(pictures, documentId)
          else transaction.objectStore(STORE).delete(documentId)
        } catch {
          done(false)
        }
      }),
  )
}

function read(documentId: ID, keptIn: string | null): Promise<PictureSet | null> {
  return open(keptIn).then(
    (db) =>
      new Promise<PictureSet | null>((resolve) => {
        if (!db) {
          resolve(null)
          return
        }
        try {
          const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(documentId)
          request.onsuccess = () => {
            const value: unknown = request.result
            resolve(typeof value === 'object' && value !== null ? (value as PictureSet) : null)
            db.close()
          }
          request.onerror = () => {
            resolve(null)
            db.close()
          }
        } catch {
          resolve(null)
          db.close()
        }
      }),
  )
}

/**
 * A place of a document where a picture lives: a shape of kind image, a picture of a sticky note, or a picture
 * of an explanation. ONE rule for all: every picture that is found, left out of the stored copy, kept, lent or given back is reached
 * through its home, wherever it lives. `put` and `clear` change the document they were found in: a draft, or
 * a document nobody else holds.
 */
export interface PictureHome {
  /** Names the place among the pictures kept for a document (`PictureSet`). */
  key: string
  /** The picture that is there. */
  picture: string | undefined
  /** True where a picture belongs and none is there. */
  empty: boolean
  /**
   * True where what was kept is put back although nothing is missing: a file's bytes, which lie inside the
   * document or in the workspace's store alike. Never counted as a missing picture.
   */
  wants?: boolean
  /** True for what may be put there: what a file may hold in this place. What was kept is outside data like any other. */
  accepts: (value: unknown) => value is string
  put: (picture: string) => void
  clear: () => void
}

/** True for what the validator lets through as a shape's picture: an embedded image, and nothing that could load or run. */
const isShapePicture = (value: unknown): value is string => typeof value === 'string' && isEmbeddedImage(value)
/** True for what the reader of explanations lets through as a picture (`pictureOf`): the rule of a sticky note's picture too. */
const isBlockPicture = (value: unknown): value is string => pictureOf(value) !== null

/** The shapes of one diagram that hold a picture, or are image shapes without one. */
function* shapeHomes(shapes: Record<ID, NodeItem> | undefined, diagram: ID | null): Generator<PictureHome> {
  for (const [id, shape] of Object.entries(shapes ?? {})) {
    const picture = typeof shape?.imageSrc === 'string' ? shape.imageSrc : undefined
    // A picture shape that names a file of the document's table shows that file: it misses no picture.
    const empty = shape?.kind === 'image' && shape.imageSrc === undefined && shape.file === undefined
    if (picture === undefined && !empty) continue
    yield {
      key: shapeKey(diagram, id),
      picture,
      empty,
      accepts: isShapePicture,
      put: (given) => {
        shape.imageSrc = given
      },
      clear: () => {
        delete shape.imageSrc
      },
    }
  }
}

/**
 * The pictures of the sticky notes of one diagram that read as Markdown: each picture that is there, and each
 * that is gone while a line of the note still names it, which is a picture that is missed. One that is gone
 * and that no line names was taken out by a person: it is no place of a picture any more.
 */
function* noteHomes(shapes: Record<ID, NodeItem> | undefined, diagram: ID | null): Generator<PictureHome> {
  for (const [id, shape] of Object.entries(shapes ?? {})) {
    const pictures = shape?.pictures
    if (!Array.isArray(pictures) || !readsAsMarkdown(shape)) continue
    const named = pictures.includes(PICTURE_GONE) ? picturesNamed(shape.label, pictures.length) : null
    for (const [n, picture] of pictures.entries()) {
      const gone = picture === PICTURE_GONE
      if (gone && !named?.has(n + 1)) continue
      yield {
        key: noteKey(diagram, id, n + 1),
        picture: gone ? undefined : picture,
        empty: gone,
        accepts: isBlockPicture,
        put: (given) => {
          pictures[n] = given
        },
        clear: () => {
          pictures[n] = PICTURE_GONE
        },
      }
    }
  }
}

/** What finds the homes among the shapes of one diagram. */
type HomesOfShapes = (shapes: Record<ID, NodeItem> | undefined, diagram: ID | null) => Generator<PictureHome>

/** The homes among the shapes of the document, in whichever of its diagrams. */
function* inEveryDiagram(doc: ArchDocument, homes: HomesOfShapes): Generator<PictureHome> {
  // The diagram on the stage holds its shapes on top; the ones it was reached through wait on the trail.
  const open = doc.openDiagramId ?? null
  yield* homes(doc.nodes, open)
  for (const frame of doc.trail ?? []) yield* homes(frame.nodes, frame.diagramId)
  const onStage = new Set<ID | null>([open, ...(doc.trail ?? []).map((frame) => frame.diagramId)])
  for (const [id, diagram] of Object.entries(doc.diagrams ?? {})) if (!onStage.has(id)) yield* homes(diagram?.nodes, id)
}

/** The shapes of the document that hold a picture or miss one, in whichever of its diagrams. */
function* shapePictureHomes(doc: ArchDocument): Generator<PictureHome> {
  yield* inEveryDiagram(doc, shapeHomes)
}

type PictureBlock = Extract<ExplanationBlock, { block: 'picture' }>

/** The pictures of the document's explanations, each block of the kind in its place, with its picture or without. */
function* blockHomes(doc: ArchDocument): Generator<PictureHome> {
  for (const [id, explanation] of Object.entries(doc.explanations ?? {})) {
    const pictures = (explanation?.blocks ?? []).filter((block): block is PictureBlock => block?.block === 'picture')
    for (const [n, block] of pictures.entries()) {
      yield {
        key: blockKey(id, n, pictures.length, block.alt),
        picture: block.src,
        empty: block.src === undefined,
        accepts: isBlockPicture,
        put: (given) => {
          block.src = given
        },
        clear: () => {
          delete block.src
        },
      }
    }
  }
}

/** Every place of the document where a picture lives or is missing: its shapes', its sticky notes', then its explanations'. */
export function* pictureHomes(doc: ArchDocument): Generator<PictureHome> {
  yield* shapePictureHomes(doc)
  yield* inEveryDiagram(doc, noteHomes)
  yield* blockHomes(doc)
  // And the bytes of the files it keeps inside itself (src/files/homes.ts): left out and put back as a picture is.
  yield* insideHomes(doc)
}

function emptyAmong(homes: Iterable<PictureHome>): number {
  let empty = 0
  for (const home of homes) if (home.empty) empty += 1
  return empty
}

/** How many image shapes of the document, in whichever of its diagrams, have no picture. */
export function withoutPicture(doc: ArchDocument): number {
  return emptyAmong(shapePictureHomes(doc))
}

/** The restore that was begun last; settled where none is under way. */
let restoring: Promise<void> = Promise.resolve()

/** Resolves once the pictures that were last asked back are on the stage, or are known to be missing: whoever copies the drawing whole waits for it. */
export function picturesRestored(): Promise<void> {
  return restoring
}

/**
 * Puts back the pictures that were left out of the stored copy of the open document, once they have been read.
 * Not a change to the diagram: nothing is added to the undo history and the unsaved mark stays as it is.
 *
 * @param whenMissing called when some of the document's image shapes, sticky notes or explanations are still without a picture afterwards
 * @param keptUnder the document id the pictures were kept under, when it is not this document's own (a version
 *   of a diagram that was made a diagram of its own keeps its pictures where the original's are)
 * @param keptIn the technical word whose database the pictures were kept in, when it is not the word that the
 *   browser is on (a drawing that is opened from a row of another word); that database is read and not written
 */
export function restorePictures(documentId: ID, whenMissing: () => void, keptUnder: ID = documentId, keptIn: string | null = null): void {
  if (!canKeepPictures()) {
    whenMissing()
    return
  }
  restoring = read(keptUnder, keptIn).then((pictures) => {
    const state = useDoc.getState()
    if (state.doc.id !== documentId) return
    if (pictures) {
      const wasDirty = state.dirty
      const before = state.doc
      state.apply(
        (d) => {
          for (const home of pictureHomes(d)) {
            const kept = Object.hasOwn(pictures, home.key) ? pictures[home.key] : undefined
            if ((home.empty || home.wants) && home.accepts(kept)) home.put(kept)
          }
        },
        { history: false },
      )
      if (!wasDirty) useDoc.setState({ dirty: false })
      picturesBack(before, useDoc.getState().doc)
    }
    if (emptyAmong(pictureHomes(useDoc.getState().doc)) > 0) whenMissing()
  })
}
