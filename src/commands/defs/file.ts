import { copyImageToClipboard, quickExport } from '../../export'
import type { ExportFormat } from '../../export'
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
import { inPractice } from '../../persistence/practice'
import { CLEAR_KEEPS, clearRecentList, openRecentRow, RECENT_ROWS, recentRows, reopenPreviousFromWorkspace } from '../../persistence/recentList'
import type { RecentRow } from '../../persistence/recentList'
import { openWorkspaceDiagram } from '../../remote'
import { inNewTab } from '../../ui/docTabs/openTabs'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { CommandDef } from '../meta'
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

export function fileCommands(): CommandDef[] {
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
          return isInsideSubDiagram(doc) ? `The whole document, “${doc.name}”, not the diagram that is open inside a shape` : undefined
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
