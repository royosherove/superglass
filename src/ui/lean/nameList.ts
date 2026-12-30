import { namesOnStrip } from '../../docTabs/tabs'
import { NAME_LIST } from '../../factory/words/leanLines'
import { useKeeping } from '../../persistence/status'
import { useDoc } from '../../store/docStore'
import { CASE_OPEN } from '../case/commands'
import { itemsOf } from '../chrome/AppMenus'
import type { CommandEntry, MenuSpec } from '../chrome/menuSpec'
import { DOCUMENT_OPEN } from '../deliver/commands'
import { goToId, TABS } from '../docTabs/commands'
import { useDocTabs } from '../docTabs/store'
import { drawingsKept } from '../docTabs/remembered'
import { ofKept } from '../docTabs/Strip'
import type { MenuItem } from '../kit'
import { inSimpleWords } from './simpleWords'

/*
 * What the drawing's name holds in the simple UI (UI-v2): the list its press opens, and what its button wears.
 * The strip of open drawings is not mounted there, so every other open drawing is a row of the list, and one
 * that has changes which are not saved is marked on the name's button. The rows and the mark are read from the
 * same drawings by the same functions: the list and the button cannot say two things.
 */

/**
 * A command of the classic UI under the simple UI's own word for it; greyed with that word until it is
 * registered. `later`, for a command that a view brings after the page's start: left out until it is registered,
 * and where `whenAvailable` says so while it cannot run. (The list "More" is made of the same two: ./moreRows.ts.)
 */
export const worded = (id: string, label: string, later?: { whenAvailable: boolean }): CommandEntry => ({ type: 'command', id, fallback: label, label, ...(later && { optional: true, whenAvailable: later.whenAvailable }) })
/** A command by the title the registry gives it: left out until it is registered, and where it says so while it cannot run. */
export const titled = (id: string, whenAvailable = false): CommandEntry => ({ type: 'command', id, fallback: id, optional: true, whenAvailable })

/**
 * The list's first rows, written as the classic UI's menus are (../chrome/menuSpec.ts) and made rows by the
 * menus' own machinery: the chords, the greys, the reasons and the recent drawings are the menus'.
 */
const ROWS: MenuSpec = {
  id: 'lean-name',
  // Never drawn: the list hangs under the drawing's name.
  label: '',
  saysWhy: true,
  entries: [
    worded('file.rename', NAME_LIST.rename),
    worded('file.new', NAME_LIST.newDrawing),
    worded('file.open', NAME_LIST.open),
    { type: 'submenu', label: NAME_LIST.recent, entries: [{ type: 'list', source: 'recentDiagrams' }] },
    worded('file.examples', NAME_LIST.examples),
    worded('file.saveAs', NAME_LIST.saveAs),
    worded('file.export', NAME_LIST.export),
    // The two of AI factory are there only while they can run: in Basic the design document stands alone.
    { type: 'submenu', label: NAME_LIST.handOver, entries: [titled(DOCUMENT_OPEN), titled(CASE_OPEN, true), titled('roadmap.show', true)] },
  ],
}

/**
 * The same rows while more than one drawing is open, and under a rule of its own the row that closes the one in
 * front: the command of the classic UI's "Close tab", which can run only then. The rule parts it from "Hand
 * over a document…": a press one row too low closes nothing.
 */
const ROWS_AND_CLOSE: MenuSpec = { ...ROWS, entries: [...ROWS.entries, { type: 'separator' }, worded(TABS.close, NAME_LIST.close)] }

type Kept = ReturnType<typeof ofKept>

/** A drawing that is open, as the strip of open drawings shows it. */
export interface OpenDrawing extends Kept {
  /** Its place on the strip, from 1: the number of its "Go to tab". */
  n: number
  /** Its name as the strip names it: two of one name are told apart. */
  name: string
  front: boolean
}

/** The one in front wears no mark here: whether its work would be lost is the warning's to say, beside the name. */
const IN_FRONT: Kept = { mark: 'none', kept: '' }

/** Where a drawing's changes are kept, as the strip says it, by the road the simple UI has: the list and the name's tip read it here. */
const bySimpleRoad = (kept: Kept): Kept => ({ ...kept, kept: inSimpleWords(kept.kept) })

/** Every open drawing, in the strip's order. */
export function openDrawings(): OpenDrawing[] {
  const { strip, kept } = useDocTabs.getState()
  const here = drawingsKept()
  const names = namesOnStrip(strip.tabs.map((tab) => (tab.key === strip.front ? useDoc.getState().doc.name : (kept[tab.key]?.doc.name ?? ''))))
  return strip.tabs.map((tab, at) => {
    const behind = tab.key === strip.front ? undefined : kept[tab.key]
    return { n: at + 1, name: names[at], front: tab.key === strip.front, ...(behind ? bySimpleRoad(ofKept(behind, here)) : IN_FRONT) }
  })
}

/** The same for a component: drawn again when a drawing is opened, closed, renamed or brought to the front, and when the list of recent diagrams changes, which a mark follows as on the strip. */
export function useOpenDrawings(): OpenDrawing[] {
  useDocTabs()
  useDoc((s) => s.doc.name)
  useKeeping((s) => s.recent)
  return openDrawings()
}

const GRAVER = ['none', 'changes', 'pageOnly'] as const

/** Of the drawings behind the one in front, the one whose changes are least safe: kept by the page alone before kept by this browser. Undefined where none has changes that are not saved. */
export function gravestBehind(open: readonly OpenDrawing[]): OpenDrawing | undefined {
  return open.filter((one) => !one.front && one.mark !== 'none').sort((a, b) => GRAVER.indexOf(b.mark) - GRAVER.indexOf(a.mark))[0]
}

/** The name of the drawing in front as the strip names it, while more than one is open; undefined with one. */
export function nameInFront(open: readonly OpenDrawing[]): string | undefined {
  return open.length > 1 ? open.find((one) => one.front)?.name : undefined
}

/**
 * The list that the drawing's name opens: its rows, then, while more than one drawing is open, the row that closes
 * the one in front and a row for every other open drawing, which runs that drawing's "Go to tab" (so nothing
 * happens while a shape is in hand or a label is typed) and says under its name where its changes are kept,
 * where the strip would draw its dot.
 */
export function nameList(): MenuItem[] {
  const others = openDrawings()
    .filter((one) => !one.front)
    .flatMap((one) => itemsOf({ id: `lean-name-open-${one.n}`, label: '', entries: [worded(goToId(one.n), one.name)] }).map((row) => (one.mark === 'none' ? row : { ...row, description: one.kept })))
  return others.length === 0 ? itemsOf(ROWS) : [...itemsOf(ROWS_AND_CLOSE), { type: 'separator' }, ...others]
}
