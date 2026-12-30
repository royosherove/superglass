/**
 * A DROP THAT BRINGS SEVERAL DIAGRAMS: each opens in a tab of its own, one after another in the order in which the
 * browser hands them over, and the one that was opened last is in front. A file that cannot be opened stops none
 * after it. No diagram takes the place of one that is open: once every tab is taken the rest is not opened. What
 * was opened, what was not and why is one message (src/drop/diagramsSaid.ts).
 */
import { WHY_NOT } from '../../docTabs/words'
import { diagramsOpenedWords } from '../../drop/diagramsSaid'
import { isNoDiagram } from '../../drop/noDiagram'
import type { Lists } from '../../drop/tell'
import { saidName } from '../../drop/words'
import { HEAD, headKind } from '../../factory/traces'
import { showPicked } from '../../persistence/files'
import type { Opener } from '../../persistence/files'
import { notify } from '../../persistence/notify'
import { useUI } from '../../store/uiStore'
import { tabsForSeveral } from '../../ui/docTabs/openTabs'
import type { LandsAs, TabsForSeveral } from '../../ui/docTabs/openTabs'
import { formatTold, isTheOpeners, kindIn, openingWords, storable } from './dropFiles'
import type { DropOptions, FileLike } from './dropFiles'
import { dropUnderWay } from './dropUnderWay'
import { reason } from './notify'

/** What a file is asked of what is in it, where its first bytes and its name leave that open. */
export interface AsksOfFile<F> {
  isNoDiagram: (file: F) => Promise<boolean>
  /** Whether it is a recorded run. */
  isRun: (file: F) => Promise<boolean>
  /** Whether a text that need not hold a diagram (Markdown) has one in a fenced block. */
  hasBlock: (file: F) => Promise<boolean>
}

/** The diagram files of a drop and its recorded runs, each in the order in which they came. */
export interface DiagramsAmong<F> {
  diagrams: F[]
  runs: F[]
}

/**
 * Which files of a drop are diagrams that open. A format that opens only where it came alone (a definition file,
 * Markdown) is kept as a file among pictures and other files. Where every file is a diagram nothing is kept, and
 * beside one of another format nothing is either: there such a file opens as well, where a diagram is in it.
 * In the AI factory interface a recorded run is told from a diagram. One file that may be a diagram, or none, is
 * asked nothing: the plan of the drop has it.
 */
export async function diagramsAmong<F extends FileLike>(files: readonly F[], options: DropOptions<F>, asks: AsksOfFile<F>): Promise<DiagramsAmong<F>> {
  const formatOf = (file: F) => formatTold(options.told?.get(file), options.lists)
  const maybe = files.filter((file) => kindIn(file, options, true) === 'document')
  if (maybe.length < 2) return { diagrams: maybe, runs: [] }
  const diagrams: F[] = []
  const runs: F[] = []
  for (const file of maybe) {
    const format = formatOf(file)
    if (format ? format.quietWhenKept && !(await asks.hasBlock(file)) : false) continue
    if (!format && options.traces && options.told?.get(file) !== 'diagram' && (await asks.isRun(file))) runs.push(file)
    else if (await isTheOpeners(file, options, asks.isNoDiagram)) diagrams.push(file)
  }
  const opensAmongOthers = (file: F): boolean => !formatOf(file)?.aloneInADrop
  const nothingIsKept = diagrams.length === (options.beside ?? files).length || diagrams.some(opensAmongOthers)
  return { diagrams: nothingIsKept ? diagrams : [], runs }
}

/** Whether the whole text of a file is no diagram at all. One that cannot be read is left to the opener, which says why. */
export async function textIsNoDiagram(file: File): Promise<boolean> {
  try {
    return isNoDiagram(await file.text())
  } catch {
    return false
  }
}

/** The window's answers, with these formats. A file that cannot be read is no run and holds no block. */
export const asksOfFile = ({ formats }: Lists): AsksOfFile<File> => ({
  isNoDiagram: textIsNoDiagram,
  isRun: async (file) => {
    try {
      // A character is four bytes at the most.
      const kind = headKind(await file.slice(0, HEAD * 4).text())
      return kind === 'run' || kind === 'trace'
    } catch {
      return false
    }
  },
  hasBlock: async (file) => {
    try {
      if (!storable(file)) return false
      const { fencedBlocks } = await import('../../import/markdown/fences')
      return fencedBlocks(new Uint8Array(await file.arrayBuffer()), formats).length > 0
    } catch {
      return false
    }
  },
})

/** What became of one file of the drop: where its diagram landed, or `refused`, and what its door said of it. */
interface OneOpened {
  as: LandsAs | 'refused'
  said: string[]
  /** Its door had more to say than that it was opened. */
  more: boolean
  action?: string
  /** What the drop says of it where it is kept as a file instead: `it` after the sentence of its shape, where there is one. */
  kept?: { it: string | undefined }
}

/** What is said of each file that is kept as a file since its reader did not open it: after the sentence of its shape, and where the store does not take it. */
export interface KeptInstead {
  said: ReadonlyMap<File, string>
  unkept: ReadonlyMap<File, string>
}

/** Opens one file by the door that opens any, which asks these tabs where its diagram lands and says nothing itself. */
async function openOne(file: File, lists: Lists, tabs: TabsForSeveral): Promise<OneOpened> {
  const one: OneOpened = { as: 'refused', said: [], more: false }
  let drawing = ''
  const opener: Opener = {
    lands: (diagram) => {
      drawing = diagram
      one.as = tabs.lands(diagram)
      return one.as === 'tab'
    },
    says: (message, tone, action) => {
      one.said.push(message)
      one.more ||= tone !== 'success' || action !== undefined
      one.action = action
    },
    keepsAs: (it) => {
      if (storable(file)) one.kept = { it }
    },
  }
  try {
    const opened = await showPicked({ file, handle: null }, lists, opener)
    if (one.as === 'open') await tabs.comesToFront(drawing)
    else if (one.as === 'tab' && !opened) one.as = 'refused'
  } catch (err) {
    console.error(`Could not open ${file.name}`, err)
    return { as: 'refused', said: [`${saidName(file.name, 'One file')} could not be opened. ${reason(err)}`], more: true }
  }
  return one
}

/** Whether the diagrams of a drop are being opened: nothing else that is let go is taken meanwhile. */
let opening = false
export const isOpeningDiagrams = (): boolean => opening

/** Nothing takes the stage before a room, nor under a capture in progress. */
const stageIsTaken = (): boolean => useUI.getState().presenting || useUI.getState().exporting

/**
 * Opens the diagrams of a drop, each in a tab of its own, and says so in one message. `left`: the names of the
 * files of the drop that are neither diagrams nor recorded runs. Esc ends it at its next file.
 *
 * @returns null once the message is said. Where no file opened and each is a text that a drop keeps as a file then,
 *   nothing was said: what is said of each, for the drop that goes on as one without a diagram
 */
export async function openDiagrams({ diagrams, runs }: DiagramsAmong<File>, left: readonly string[], options: DropOptions<File> & { lists: Lists }): Promise<KeptInstead | null> {
  const isOfOtherTool = (file: File): boolean => formatTold(options.told?.get(file), options.lists) !== undefined
  const tabs = tabsForSeveral()
  const drop = dropUnderWay(diagrams.length, openingWords(diagrams.length, diagrams.some(isOfOtherTool)))
  const notes: Array<{ file: string; said: string; action?: string }> = []
  const refused: Array<{ file: File; why: string; kept: OneOpened['kept'] }> = []
  const already: string[] = []
  let opened = 0
  let next = 0
  let noTab = 0
  opening = true
  try {
    for (; next < diagrams.length && noTab === 0 && !drop.stopped() && !stageIsTaken(); next++) {
      const file = diagrams[next]
      drop.says()
      const one = await openOne(file, options.lists, tabs)
      if (one.as === 'tab') {
        opened = tabs.stood()
        if (one.more) notes.push({ file: file.name, said: one.said.join(' '), action: one.action })
      } else if (one.as === 'open') already.push(file.name)
      else if (one.as === 'full') noTab = diagrams.length - next
      else refused.push({ file, why: one.said.join(' '), kept: one.kept })
    }
  } finally {
    opening = false
    drop.ends()
  }
  if (refused.length === diagrams.length && refused.every(({ kept }) => kept)) {
    const withSentence = refused.flatMap(({ file, why, kept }) => (kept?.it ? [{ file, why, it: kept.it }] : []))
    return { said: new Map(withSentence.map(({ file, it }) => [file, it])), unkept: new Map(withSentence.map(({ file, why }) => [file, why])) }
  }
  const { message, tone } = diagramsOpenedWords({
    opened,
    notes,
    refused: refused.map(({ why }) => why),
    already,
    runs: runs.map(({ name }) => name),
    left,
    noTab,
    full: WHY_NOT.full,
    stopped: noTab > 0 ? 0 : diagrams.length - next,
  })
  // A command that one file's sentence offers is offered with it, where no other file's sentence stands beside it.
  notify(message, tone, notes.length === 1 ? notes[0].action : undefined)
  return null
}
