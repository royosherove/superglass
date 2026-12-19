import { isOutsideSet, shapeThemes, subscribeShapeThemes } from '../../art'
import type { ShapeTheme } from '../../art'
import { BY_HAND_WORDS, drawsByHand, LINES_SAID, linesTurned } from '../../freehand/words'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { currentDoc, keyHint } from '../context'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { getCommand, registerCommands, unregisterCommands } from '../registry'
import { ICON_SET, NEXT_ICON_SET, OLD_NAME, OLD_WORDS } from './themeWords'

/**
 * Shape themes (ARCHITECTURE.md section 4.13): the same diagram drawn with another set of pictures. There is
 * one command per theme and one that steps through them, so a diagram can be flipped from look to look
 * without touching anything else in it.
 *
 * A person reads "icon set" (./themeWords.ts): the titles, the View menu's row and what is said after a change
 * say that one word. The code and the field of a drawing's file keep "theme", and the list of commands still
 * finds these rows by it.
 */

/** How the id of a theme's command begins. */
const OF_A_THEME = 'theme.'

/** The command that steps through the themes. A theme may not take its id. */
const NEXT = `${OF_A_THEME}next`

function commandId(theme: ShapeTheme): string {
  return `${OF_A_THEME}${theme.id}`
}

/** The themes that have a command of their own. */
function listedThemes(): ShapeTheme[] {
  return shapeThemes().filter((theme) => commandId(theme) !== NEXT)
}

/**
 * True for the id of the command of a set there is right now. The order of the list of commands asks it what a row is (../palette/order.ts): the id's form is `commandId`'s alone.
 * It is asked for every command at every key, so the sets are listed only for an id that begins as theirs do.
 */
export function isSetCommand(id: string): boolean {
  return id.startsWith(OF_A_THEME) && listedThemes().some((theme) => commandId(theme) === id)
}

function currentTheme(): ShapeTheme | undefined {
  const id = shapeThemeOf(currentDoc())
  return shapeThemes().find((theme) => theme.id === id)
}

/** The theme `theme.next` goes to: the one after the diagram's own, round to the first again. */
function themeAfterCurrent(): ShapeTheme | undefined {
  const themes = shapeThemes()
  if (themes.length < 2) return undefined
  const id = shapeThemeOf(currentDoc())
  return themes[(themes.findIndex((theme) => theme.id === id) + 1) % themes.length]
}

/** How many shapes a theme switch drew differently, in every diagram of the document. */
function reskinned(before: ArchDocument, after: ArchDocument): number {
  // A shape the switch left alone is still the very same object (model/themes.ts).
  const differing = (was: Record<ID, NodeItem> | undefined, now: Record<ID, NodeItem>) =>
    was === now ? 0 : Object.keys(now).filter((id) => was?.[id] !== now[id]).length
  let count = differing(before.nodes, after.nodes)
  for (const [id, diagram] of Object.entries(after.diagrams ?? {})) count += differing(before.diagrams?.[id]?.nodes, diagram.nodes)
  for (const [index, frame] of (after.trail ?? []).entries()) count += differing(before.trail?.[index]?.nodes, frame.nodes)
  return count
}

/** The toast of the latest theme switch, while it may still be on screen. */
let said: number | null = null

/**
 * Says which theme the diagram is in now. Stepping through the themes is done several times in a row, so each
 * message takes the place of the one before: what is on screen always names the theme that is on the stage.
 */
function say(message: string): void {
  const ui = useUI.getState()
  if (said !== null) ui.dismissToast(said)
  ui.toast(message)
  said = useUI.getState().toasts.at(-1)?.id ?? null
}

/** Draws the document in a theme and says so, with the way back. */
function switchTo(theme: ShapeTheme): void {
  const before = currentDoc()
  const previous = currentTheme()
  useDoc.getState().setShapeTheme(theme.id)
  const after = currentDoc()
  if (after === before) {
    say(`The ${ICON_SET.toLowerCase()} is already ${theme.name}.`)
    return
  }
  const back = `Undo${keyHint('edit.undo')} brings back ${previous?.name ?? 'the set it had'}.`
  // A set that draws lines by hand changes every line; otherwise only shapes from the concept library have a
  // look per theme, and a diagram of plain boxes stays as it is.
  const lines = linesTurned(before.settings, after.settings)
  const changed = lines ? ` ${LINES_SAID[lines]}` : reskinned(before, after) === 0 ? ' No shape here changes with it.' : ''
  say(`${ICON_SET}: ${theme.name}.${changed} ${back}`)
}

function themeCommand(theme: ShapeTheme): CommandDef {
  return {
    id: commandId(theme),
    title: `${ICON_SET}: ${theme.name}`,
    group: 'View',
    keywords: `${theme.id.replaceAll('-', ' ')} ${drawsByHand(theme.id) ? `${BY_HAND_WORDS} ` : ''}icons pictures artwork art skin reskin restyle look style pack set concepts factory switch change ${OLD_WORDS}`,
    run: () => switchTo(theme),
    checked: () => shapeThemeOf(currentDoc()) === theme.id,
    meta: { names: [OLD_NAME], ...(theme.description ? { hint: theme.description } : {}) },
  }
}

/**
 * The commands for the shape themes there are right now. Themes can also be added while the app runs
 * (`registerShapeTheme` in src/art): see `refreshThemeCommands`.
 */
export function themeCommands(): CommandDef[] {
  return [
    ...listedThemes().map(themeCommand),
    {
      id: NEXT,
      title: NEXT_ICON_SET,
      group: 'View',
      keys: ['Shift+T'],
      keywords: `cycle switch change icons pictures artwork art skin reskin restyle look style pack set concepts factory ${OLD_WORDS}`,
      run: () => {
        refreshThemeCommands()
        const next = themeAfterCurrent()
        if (next) switchTo(next)
      },
      enabled: () => shapeThemes().length > 1,
      meta: {
        names: [OLD_NAME],
        hint: () => {
          const next = themeAfterCurrent()
          return next ? `To ${next.name}` : `There is only one ${ICON_SET.toLowerCase()}`
        },
      },
    },
  ]
}

/**
 * Adds the commands of shape themes that were registered after the commands were. Costs next to nothing when
 * there is no new theme, so it runs wherever the list is about to matter: when the palette opens and before
 * stepping to the next theme.
 * @returns how many commands were added
 */
export function refreshThemeCommands(): number {
  const added = listedThemes().filter((theme) => !getCommand(commandId(theme)))
  if (added.length > 0) registerCommands(splitDefs(added.map(themeCommand)))
  return added.length
}

/** The commands this file gave to sets from outside the build, by command id: what is taken away when such a set goes. */
const addedSets = new Set<string>()

// A set from outside the build (an extension's: its id begins "x-") comes and goes while the app runs, and its
// command follows the registry's news: there the moment the set is added, so that `theme.<id>` runs by its id
// before the palette was ever opened, and gone the moment the set is switched off or taken out. A set that is
// changed is given back and taken in: its command is made again, with its new name. Every other set is as it
// was: the shipped sets have their commands from the start, and a theme a test or a script registers late gets its
// command when the list is refreshed (`refreshThemeCommands`).
subscribeShapeThemes(() => {
  const there = listedThemes().filter((theme) => isOutsideSet(theme.id))
  const ids = new Set(there.map(commandId))
  const gone = [...addedSets].filter((id) => !ids.has(id))
  for (const id of gone) addedSets.delete(id)
  if (gone.length > 0) unregisterCommands(gone)
  const came = there.filter((theme) => !addedSets.has(commandId(theme)))
  for (const theme of came) addedSets.add(commandId(theme))
  if (came.length > 0) registerCommands(splitDefs(came.map(themeCommand)))
})
