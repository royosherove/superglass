/*
 * What Delete says went, in the simple UI (UI-v2), where what the app says stands at the right of the place
 * line: the classic UI's Delete says nothing. Pure, and in the first download: the delete's deed reads it
 * (src/commands/defs/edit.ts). A picked loop, the line from a shape out to another and back, has its own sentence.
 */

/** The longest name of a shape the sentence spells out in full, as the status bar cuts one. */
const NAME_LIMIT = 24

/** What went: the one shape's name (empty where it has none), or how many shapes; and how many connectors, the selected ones and those that went with their shapes. */
export interface Deleted {
  name?: string
  shapes: number
  connectors: number
  /** Where it went from, in words that follow what went: "from every phase". Absent: the sentence says none. */
  from?: string
}

function shortened(name: string): string {
  const flat = name.replace(/\s+/g, ' ').trim()
  return flat.length > NAME_LIMIT ? `${flat.slice(0, NAME_LIMIT - 1).trimEnd()}…` : flat
}

/**
 * "Deleted Dreaming. ⌘Z brings it back." · "Deleted Dreaming and 2 connectors. ⌘Z brings them back." ·
 * "Deleted 3 shapes. ⌘Z brings them back." · "Deleted 3 shapes and 4 connectors. ⌘Z brings them back." ·
 * "Deleted 2 connectors. ⌘Z brings them back." · "Deleted Dreaming from every phase. ⌘Z brings it back.".
 * `undoKey`: Undo's key as the page prints it now; where it
 * prints none the sentence names the command. `leftEmpty`: what became of the layers the delete took the last
 * thing off, as their own rule says it without the way back (src/model/layersLeft.ts), where there are any: it
 * stands between what went and the way back, which is then of all of it: "Deleted Dreaming. The layer “Agents”
 * had nothing left on it and was removed. ⌘Z brings them back.".
 */
export function deletedSays({ name, shapes, connectors, from }: Deleted, undoKey: string | undefined, leftEmpty = ''): string {
  const lines = connectors === 0 ? '' : connectors === 1 ? '1 connector' : `${connectors} connectors`
  const things = shapes === 0 ? '' : shapes === 1 ? shortened(name ?? '') || 'a shape' : `${shapes} shapes`
  const what = [[things, lines].filter((part) => part !== '').join(' and '), from ?? ''].filter((part) => part !== '').join(' ')
  const one = shapes + connectors === 1 && leftEmpty === ''
  return [`Deleted ${what}.`, leftEmpty, `${undoKey ?? 'Undo'} brings ${one ? 'it' : 'them'} back.`].filter((part) => part !== '').join(' ')
}

/**
 * What Delete says of the picked loop that went: "Deleted the loop. ⌘Z brings it back." · "Deleted the loop from
 * every phase. ⌘Z brings it back." `undoKey` and `from` as `deletedSays` takes them.
 */
export function loopDeletedSays(undoKey: string | undefined, from?: string): string {
  return `Deleted ${['the loop', from ?? ''].filter((part) => part !== '').join(' ')}. ${undoKey ?? 'Undo'} brings it back.`
}
