import type { ConceptSpec } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import type { PlacingSpec } from '../../store/uiStore'
import { forgetCommandMeta, splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { holdInput, registerCommands, unregisterCommands } from '../registry'

/**
 * The commands that add the shapes of the packs a person copied into their workspace: one a shape, there while
 * its pack is read. They are laid when the packs are read and taken away with a pack that went, as a shape
 * theme's command follows its set (./themes.ts). The list of commands shows them behind its own rows
 * (../palette/model.ts), so a pack's shape never takes a row from one of the app's.
 */

/** A copied pack's shape as its command adds it: the concept the model holds, and its own picture as the importer rebuilt it. */
export interface CopiedShape {
  concept: ConceptSpec
  artSvg?: string
  /** Reads the shape's own picture, which the laying of its pack does not read; gone once it was read, whatever came of it. */
  owed?: () => Promise<void>
}

/** The picks that still read a picture, by their command's id: each ends with whether its shape came into the hand. */
const reading = new Map<string, Promise<boolean>>()

/** A key that types, edits or moves: one pressed without Cmd, Ctrl or Alt, the function keys apart, which are the browser's own. */
const isPlain = (event: KeyboardEvent): boolean => !(event.metaKey || event.ctrlKey || event.altKey) && !/^F\d+$/.test(event.key)

/**
 * A pick while its shape's picture is read: a pick and nothing else. Until the picture is in, the drawing takes no
 * command (`holdInput`), and a plain key is spent here: the letters of a name typed at once after the pick remove,
 * arm and open nothing, and reach no field. Escape or a press of the pointer calls the pick off. Ends with whether
 * the pick still stands.
 */
function readsAsAPick(shape: CopiedShape, owed: () => Promise<void>): Promise<boolean> {
  return new Promise((ends) => {
    const letGo = holdInput(`a pick reads the picture of ${shape.concept.id}`)
    let over = false
    const end = (stands: boolean): void => {
      if (over) return
      over = true
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', callOff, true)
      letGo()
      ends(stands)
    }
    const callOff = (): void => end(false)
    const onKey = (event: KeyboardEvent): void => {
      if (!isPlain(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.key === 'Escape') callOff()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', callOff, true)
    const read = (): void => end(true)
    void owed().then(read, read)
  })
}

/**
 * The pick of this command that is still on its way into the hand: a copied shape that owes its picture reads it
 * first, and is armed when this ends. It ends with false where the shape was not armed after all. Null for every
 * other command, and once the pick has ended. A list lands such a pick when it ends, as it lands the pick of any
 * other shape at once (../palette/pickLands.ts).
 */
export function shapeOnItsWay(command: string): Promise<boolean> | null {
  return reading.get(command) ?? null
}

/** What the id of every command that adds a concept begins with (./insert.ts, `conceptAdded`): the concept's id follows. */
const ADDS_CONCEPT = 'insert.concept.'

/** What is armed for the next press on the drawing: the concept, or with a picture of its own the shape whole, which carries that picture into the drawing. */
function placingOf({ concept, artSvg }: CopiedShape): PlacingSpec {
  return artSvg === undefined ? { concept: concept.id } : { own: { concept: concept.id, artSvg, size: concept.size } }
}

function addsCopiedShape(shape: CopiedShape): CommandDef {
  const { concept } = shape
  const id = `${ADDS_CONCEPT}${concept.id}`
  return {
    id,
    title: concept.name,
    group: 'Insert',
    keywords: [concept.label, concept.words ?? '', concept.hint, concept.group, 'pack shape add insert'].join(' '),
    run: () => {
      const arm = (): void => useUI.getState().startPlacing(placingOf(shape))
      if (!shape.owed) return arm()
      // A shape that still owes its picture is armed once the picture is read, so that it lands as its file draws
      // it; not where the person called the pick off meanwhile.
      const pick: Promise<boolean> = readsAsAPick(shape, shape.owed).then((stands) => {
        if (reading.get(id) === pick) reading.delete(id)
        if (stands) arm()
        return stands
      })
      reading.set(id, pick)
    },
    checked: () => {
      const { tool, placing } = useUI.getState()
      return tool === 'place' && (placing?.concept ?? placing?.own?.concept) === concept.id
    },
    meta: { hint: concept.hint, swatch: concept.style?.fill },
  }
}

/** The shapes whose commands the last laying registered, by their command's id. */
const laid = new Map<string, CopiedShape>()

/**
 * The shape of a copied pack's command as a pick lands it, for a list that lands its pick itself: the shape
 * whole with its own picture, which is read first where the shape still owes it; no shape where the person called
 * the pick off while it was read. Null for every other command.
 */
export function copiedShapePicked(command: string): Promise<PlacingSpec | null> | null {
  const shape = laid.get(command)
  if (!shape) return null
  if (!shape.owed) return Promise.resolve(placingOf(shape))
  return readsAsAPick(shape, shape.owed).then((stands) => (stands ? placingOf(shape) : null))
}

/** Lays the commands of the shapes that copied packs bring, in place of the ones laid before. */
export function layCopiedShapeCommands(shapes: readonly CopiedShape[]): void {
  if (laid.size > 0) {
    unregisterCommands([...laid.keys()])
    forgetCommandMeta([...laid.keys()])
  }
  laid.clear()
  const defs = shapes.map((shape) => {
    const def = addsCopiedShape(shape)
    laid.set(def.id, shape)
    return def
  })
  if (defs.length > 0) registerCommands(splitDefs(defs))
}
