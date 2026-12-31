import { nameInMarksWhole } from '../../api/labelSaid'
import { copyImageToClipboard, quickExport } from '../../export'
import type { ExportFormat } from '../../export'
import { useEmbedRow } from '../../export/dialog/embed/embedRow'
import { EMBED_WORDS } from '../../export/dialog/embed/embedWords'
import { useExportRun } from '../../export/dialog/run'
import { FORMATS } from '../../import/formats'
import { isInsideSubDiagram } from '../../model/diagrams'
import { NAME } from '../../name.mjs'
import {
  canReopenPrevious,
  downloadRepairs,
  downloadSetAside,
  hasRepairs,
  openFromFile,
  reopenPrevious,
  saveAs,
  saveToFile,
  setAsideKind,
  startNewDocument,
} from '../../persistence'
import { canOpenOther, offersOtherReadings, openOther } from '../../persistence/drawioAsShapes'
import type { MessageOpens } from '../../persistence/drawioAsShapes'
import { inPractice } from '../../persistence/practice'
import { CLEAR_KEEPS, clearRecentList, openRecentRow, RECENT_ROWS, recentRows, reopenPreviousFromWorkspace } from '../../persistence/recentList'
import type { RecentRow } from '../../persistence/recentList'
import { openWorkspaceDiagram } from '../../remote'
import { inNewTab } from '../../ui/docTabs/openTabs'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { forgetCommandMeta, splitDefs } from '../meta'
import type { DrawioAsked } from '../../drawio'
import type { CommandDef } from '../meta'
import { getCommand, registerCommands, unregisterCommands } from '../registry'
import { reasonOf } from './reasons'

const EXPORTS: Array<{ format: ExportFormat; title: string; keywords: string; key?: string }> = [
  { format: 'png', title: 'Export as PNG', keywords: 'image picture screenshot bitmap', key: 'Shift+Mod+E' },
  { format: 'jpeg', title: 'Export as JPEG', keywords: 'image picture photo jpg' },
  { format: 'webp', title: 'Export as WebP', keywords: 'image picture web' },
  { format: 'svg', title: 'Export as SVG', keywords: 'vector drawing scalable illustrator figma' },
  { format: 'pdf', title: 'Export as PDF', keywords: 'document print page vector' },
  { format: 'pptx', title: 'Export as PowerPoint', keywords: 'pptx slides deck presentation keynote editable' },
  { format: 'mp4', title: 'Export as MP4 video', keywords: 'movie film recording animation turntable' },
  { format: 'webm', title: 'Export as WebM video', keywords: 'movie film recording animation' },
  { format: 'gif', title: 'Export as animated GIF', keywords: 'animation loop movie' },
  { format: 'glb', title: 'Export as 3D model (GLB)', keywords: 'gltf mesh blender three model object' },
  { format: 'json', title: `Export as ${NAME.display} file (JSON)`, keywords: 'data backup source document' },
]

function exportCommand(entry: (typeof EXPORTS)[number]): CommandDef {
  return {
    id: `file.export.${entry.format}`,
    title: entry.title,
    group: 'File',
    keys: entry.key ? [entry.key] : undefined,
    keywords: `${entry.keywords} save download share`,
    run: () => quickExport(entry.format),
    enabled: () => !useUI.getState().exporting,
    meta: { hint: 'With the usual settings, straight to a download' },
  }
}

/** True while the Export window would show a run in the place of its rows: a picture is being taken, or a run of the window has begun. */
const exportUnderWay = () => useUI.getState().exporting || useExportRun.getState().phase === 'running'

/** Why there is nothing to reopen and nothing to clear: the list has no diagram but the one on the stage. */
const NO_OTHER_YET = 'No other diagram has been open here yet'

/** The row of File, Recent diagrams that the command `file.recent.<slot>` opens, when the list goes that far. */
const recentRow = (slot: number): RecentRow | undefined => recentRows().find((row) => row.slot === slot)

function reopenCommands(): CommandDef[] {
  const commands: CommandDef[] = [
    {
      id: 'file.reopenPrevious',
      title: 'Reopen previous diagram',
      group: 'File',
      // Reads as undoing the New or the Open, which the undo history itself cannot do.
      keys: ['Alt+Mod+Z'],
      keywords: 'restore recover back last earlier undo new open swap',
      // A diagram of the workspace comes back from the workspace, as its row of the list brings it; any other as this browser kept it.
      run: () => void (reopenPreviousFromWorkspace(openWorkspaceDiagram) || reopenPrevious()),
      enabled: () => canReopenPrevious(),
      meta: {
        hint: 'The one that was open before the last New, Open or example',
        unavailable: NO_OTHER_YET,
      },
    },
  ]
  // One for each row of the menu that opens something: the first row is the diagram on the stage. A list that is
  // longer than the menu is whole in the dialog of `file.recent.all`.
  for (let slot = 1; slot < RECENT_ROWS; slot++) {
    commands.push({
      id: `file.recent.${slot}`,
      title: `Reopen recent diagram ${slot}`,
      group: 'File',
      keywords: 'restore recover back last file files earlier history list open diagrams switch',
      run: async () => {
        const row = recentRow(slot)
        if (row) await inNewTab(() => openRecentRow(row, openWorkspaceDiagram))
      },
      enabled: () => recentRow(slot) !== undefined,
      meta: {
        // The words a person has for the list: typed whole, each finds the rows that open a diagram before anything else.
        names: ['recent', 'recently'],
        // The diagram's name first: typed into the list of commands, it finds the command that opens it.
        hint: () => {
          const row = recentRow(slot)
          return row && `${row.name}, ${row.detail}`
        },
        unavailable: 'There is no diagram that far back',
      },
    })
  }
  commands.push({
    id: 'file.recent.all',
    // The menu's and the dialog's own words: one name. Typed into the list of commands, "recent diagrams" still
    // finds the newest diagram first, as it did before this command: the list holds that (../palette/stepsAside.ts).
    title: 'All recent diagrams…',
    group: 'File',
    keywords: 'all recent diagrams every whole older more unsaved reopen restore recover history files list',
    run: () => useUI.getState().openDialog('recentAll'),
    enabled: () => recentRow(1) !== undefined,
    meta: { unavailable: NO_OTHER_YET },
  })
  commands.push({
    id: 'file.recent.clear',
    // Not in the menu's own words ("Recent diagrams"): typed into the list of commands, those find the rows
    // that open a diagram, and clearing is never the first answer to them.
    title: 'Clear the list of what was opened lately',
    group: 'File',
    keywords: 'forget remove empty recent private audience tidy',
    run: () => clearRecentList(),
    enabled: () => recentRow(1) !== undefined,
    meta: { hint: CLEAR_KEEPS, unavailable: NO_OTHER_YET },
  })
  return commands
}

/** Why nothing of a repair is on offer: the reason of the list of repairs and of the copy from before them. */
const OPENED_WITHOUT_REPAIRS = 'This diagram opened without repairs'

function recoveryCommands(): CommandDef[] {
  return [
    // The browser can be keeping one of two copies, and one download hands over whichever it is. Each has a
    // command of its own so that the row says which: a copy that could not be opened at all, or the diagram on
    // the stage as it was found before it was repaired.
    {
      id: 'file.downloadSetAside',
      title: 'Download the diagram that could not be opened',
      group: 'File',
      keywords: 'recover rescue broken damaged copy kept browser set aside save',
      run: () => downloadSetAside(),
      enabled: () => setAsideKind() === 'unread',
      meta: { unavailable: 'This browser opened every diagram it kept' },
    },
    {
      id: 'file.downloadAsFound',
      title: 'Download the diagram as it was before the repairs',
      group: 'File',
      keywords: 'recover rescue original untouched damaged copy kept browser found repaired set aside save',
      run: () => downloadSetAside(),
      enabled: () => setAsideKind() === 'asFound',
      meta: {
        hint: 'The copy this browser kept, untouched',
        // The row is greyed in more states than "restored whole": on a first run, in a new diagram and while a
        // copy that could not be opened at all is waiting, nothing was restored. The reason is the one the list
        // of repairs gives then; a diagram that was repaired but has no copy on hand (it came from a file, or
        // the browser had no room for one) says that instead.
        unavailable: () => (hasRepairs() ? 'That copy was not kept' : OPENED_WITHOUT_REPAIRS),
      },
    },
    {
      id: 'file.repairs',
      title: 'Download the list of what was repaired',
      group: 'File',
      keywords: 'warnings fixed changed report problems opened file text',
      run: () => downloadRepairs(),
      enabled: () => hasRepairs(),
      meta: { unavailable: OPENED_WITHOUT_REPAIRS },
    },
  ]
}

function shapesSelected(): boolean {
  return useUI.getState().selection.nodeIds.length > 0
}

/** What tells the command of one other reading of a draw.io page from that of the other. */
const OTHER_READINGS: Record<DrawioAsked, Pick<CommandDef, 'id' | 'title'> & { meta: { hint: string; unavailable: string } }> = {
  shapes: {
    id: 'file.openAsShapes',
    title: 'Open as shapes instead',
    meta: { hint: 'The draw.io page of this Sankey, as its shapes and connectors', unavailable: 'The diagram in front is not the Sankey of a draw.io page that can still be opened as shapes' },
  },
  sankey: {
    id: 'file.openAsSankey',
    title: 'Open as a Sankey instead',
    meta: { hint: 'The draw.io page of this diagram, with its wide connectors as the bands of a Sankey', unavailable: 'The diagram in front is not a draw.io page with wide connectors that can still be opened as a Sankey' },
  },
}

/**
 * THE OTHER READING OF A draw.io PAGE, offered by the message about its file: the shapes of a page that opened as
 * a Sankey, or the Sankey of a page whose wide connectors were turned down as one. The registry holds each
 * command only while there is such a reading to open (src/persistence/drawioAsShapes.ts lays it and takes it
 * away), so the list of commands shows it then and at no other time. `named`: the pages that a message names:
 * the command then opens one of those, whatever is in front; with none, the diagram in front.
 */
const openOtherReading = (reading: DrawioAsked, named?: readonly string[]): CommandDef => ({
  ...OTHER_READINGS[reading],
  group: 'File',
  // No word beside its title: "draw.io" and "sankey" lead to the commands that they led to before this one.
  enabled: () => canOpenOther(reading, named),
  // In a tab of its own beside the first reading, as File, Open lands a second diagram: neither reading is lost.
  run: () => inNewTab(() => openOther(reading, named)),
})

function takeAway(id: string): void {
  unregisterCommands([id])
  forgetCommandMeta([id])
}

function layOtherReading(reading: DrawioAsked, offered: boolean): void {
  const { id } = OTHER_READINGS[reading]
  if (!offered) takeAway(id)
  else if (!getCommand(id)) registerCommands(splitDefs([openOtherReading(reading)]))
}

/** The command of the message about the draw.io file that was opened last, and how many such commands were ever laid: each has an id of its own. */
let ofMessage: string | null = null
let messagesLaid = 0

/**
 * THE COMMAND OF ONE MESSAGE: it opens the other reading of the pages that the message names and of no other
 * diagram, so the button beside a message acts on the file of that message whatever stands in front. It is in no
 * list, and it is taken away when the next draw.io file is opened: the button of an older message then goes.
 */
function layOfMessage(opens: MessageOpens | null): string | undefined {
  if (ofMessage !== null) takeAway(ofMessage)
  ofMessage = opens && `${OTHER_READINGS[opens.reading].id}.ofMessage${++messagesLaid}`
  if (opens === null || ofMessage === null) return undefined
  registerCommands(splitDefs([{ ...openOtherReading(opens.reading, opens.pages), id: ofMessage, hidden: true }]))
  return ofMessage
}

export function fileCommands(): CommandDef[] {
  offersOtherReadings({ lay: layOtherReading, ofMessage: layOfMessage })
  return [
    {
      id: 'file.new',
      title: 'New diagram',
      group: 'File',
      keys: ['Alt+Mod+N'],
      keywords: 'blank empty start fresh create document',
      run: () => startNewDocument(),
      // A practice drawing goes on no list as it is replaced (`src/persistence/practice.ts`).
      meta: { hint: () => (inPractice() ? 'This practice drawing is not kept' : 'The open one is kept and can be reopened') },
    },
    {
      id: 'file.open',
      title: 'Open diagram',
      group: 'File',
      keys: ['Mod+O'],
      // Typing the name of a format of another diagram tool finds it: every format of the list brings its words.
      keywords: `load file import browse document json ${FORMATS.map((format) => format.keywords).join(' ')}`,
      // Works from inside a text field too, where the browser would otherwise open its own file dialog.
      allowInInputs: true,
      // In a tab of its own beside the diagram in front, which stays as it is (src/docTabs/landing.ts).
      run: () => inNewTab(() => openFromFile()),
    },
    {
      id: 'file.save',
      title: 'Save diagram',
      group: 'File',
      keys: ['Mod+S'],
      keywords: 'download file write store document json',
      allowInInputs: true,
      // Saving is safe under any dialog, and the browser's own "save page" must never answer instead.
      allowInDialogs: true,
      run: () => saveToFile(),
    },
    {
      id: 'file.saveAs',
      title: 'Save diagram as',
      group: 'File',
      keys: ['Shift+Mod+S'],
      keywords: 'copy another name place version duplicate file download write',
      allowInInputs: true,
      allowInDialogs: true,
      run: () => saveAs(),
      meta: { hint: 'Always asks where the file goes' },
    },
    ...reopenCommands(),
    {
      id: 'file.examples',
      title: 'Browse examples',
      group: 'File',
      keys: ['Alt+Mod+O'],
      keywords: 'samples templates gallery starter demo',
      run: () => useUI.getState().openDialog('examples'),
    },
    {
      id: 'file.rename',
      title: 'Rename diagram',
      group: 'File',
      keywords: 'name title document',
      run: () => {
        const ui = useUI.getState()
        // The name is edited in the top bar, so the interface has to be there.
        if (!ui.showUI) ui.setShowUI(true)
        ui.setRenamingDocument(true)
      },
      meta: {
        // Inside a shape's diagram "the diagram" could be taken for the one that is open: say which it is.
        hint: () => {
          const doc = useDoc.getState().doc
          return isInsideSubDiagram(doc) ? `The whole document, ${nameInMarksWhole(doc.name)}, not the diagram that is open inside a shape` : undefined
        },
      },
    },
    {
      id: 'file.export',
      title: 'Export',
      group: 'File',
      keys: ['Mod+E'],
      keywords: 'save as download share image video slides pdf powerpoint options',
      allowInInputs: true,
      run: () => useUI.getState().openDialog('export'),
      meta: { hint: 'Choose a format and its options' },
    },
    {
      id: 'file.exportSeveral',
      title: 'Export several diagrams…',
      group: 'File',
      keywords: 'all gallery contact sheet zip many',
      run: () => useUI.getState().openDialog('exportSeveral'),
      meta: { hint: 'Live on one page, or as pictures' },
    },
    {
      id: 'file.embed',
      title: EMBED_WORDS.row,
      group: 'File',
      keywords: 'iframe',
      run: () => {
        useEmbedRow.getState().take()
        useUI.getState().openDialog('export')
      },
      enabled: () => !exportUnderWay(),
      meta: { hint: 'The block to paste into a page of your own, in the Export window' },
    },
    ...EXPORTS.map(exportCommand),
    ...recoveryCommands(),
    {
      id: 'file.copyImage',
      title: 'Copy as image',
      group: 'File',
      keys: ['Alt+Shift+C'],
      keywords: 'clipboard picture screenshot png paste share slack',
      run: () => copyImageToClipboard(),
      enabled: () => !useUI.getState().exporting,
      meta: { hint: 'A picture of the view, ready to paste elsewhere' },
    },
    {
      id: 'file.copyImage.selection',
      title: 'Copy selection as image',
      group: 'File',
      keys: ['Alt+Shift+Mod+C'],
      keywords: 'clipboard picture png paste selected shapes',
      run: () => copyImageToClipboard('selection'),
      enabled: () => shapesSelected() && !useUI.getState().exporting,
      // Two reasons, each in the sentence of the command that rests for it: Copy, and Copy as image.
      meta: {
        hint: 'A picture of the selected shapes, ready to paste elsewhere',
        unavailable: () => reasonOf(shapesSelected() ? 'file.copyImage' : 'edit.copy'),
      },
    },
  ]
}
