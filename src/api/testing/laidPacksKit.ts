import type { ConceptGroup } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import type { ShapeSaid } from '../../packs/shape'

/**
 * Made-up packs as a look at a workspace hands them, for the rows of a batch that runs with their shapes laid.
 * The kept shapes are asked by the reader of the packs and by that batch alone, so this file names their shape
 * by the reader's own type and does not load the module that keeps them.
 */

type ReadShape = ShapeSaid<ShapeKind, ConceptGroup>

/** A shape as the app's reader makes it of a file: its name, its label and its hint all differ, so that a row can tell which of them an answer holds. */
export const readShape = (file: string, more: Partial<ReadShape> = {}): ReadShape => ({ id: file, name: `Name of ${file}`, group: 'Work and code', kind: 'box', label: `Label of ${file}`, hint: `Hint of ${file}`, ...more })

/** A pack that is read, under the name that its row of the list says: `pictured` names the files of its shapes that have a picture of their own beside them. */
export const readPackWithPictures = (folder: string, name: string, pictured: readonly string[], ...shapes: ReadShape[]) => ({ folder, name, stands: 'read' as const, shapes: shapes.map((shape) => ({ file: shape.id, shape, picture: pictured.includes(shape.id) })) })

/** A pack that is read and whose shapes have no picture of their own. */
export const readPack = (folder: string, name: string, ...shapes: ReadShape[]) => readPackWithPictures(folder, name, [], ...shapes)

/**
 * A way to read pictures as a look hands it beside its packs: the text that `texts` holds for "<folder>/<file>",
 * nothing for any other asking. Each asking is written into `asked`, so that a row counts them.
 */
export const wayToRead =
  (texts: ReadonlyMap<string, string>, asked: string[] = []) =>
  (folder: string, file: string): string | null => {
    asked.push(`${folder}/${file}`)
    return texts.get(`${folder}/${file}`) ?? null
  }
