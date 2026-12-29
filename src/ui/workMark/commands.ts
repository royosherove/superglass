import { toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { openScenario, stageScope } from '../../factory'
import { scenariosListed } from '../../model/scenarioNamed'
import { showPropertiesRow } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { shapeOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { workLeaves } from '../../workMark/leaves'
import { countMarks, toldApart } from '../../workMark/marked'
import {
  ALL_MARKED,
  CLEAR_KEYWORDS,
  CLEAR_TITLE,
  MARK_HINT,
  MARK_KEYWORDS,
  MARK_NAMES,
  MARK_TITLE,
  marksCleared,
  NO_MARKS,
  NO_SOURCE,
  nothingLeaves,
  SELECT_A_SHAPE,
  shapeNamed,
  SHAPES_ALONE,
  SOURCES_HINT,
  SOURCES_KEYWORDS,
  sourcesMarked,
  SOURCES_TITLE,
} from '../../workMark/words'
import type { Travels } from '../../workMark/words'
import { someNames } from '../wrap/words'
import { clearAllMarks, markEachShape } from './edits'
import { MARK_CLEAR, MARK_SOURCES, WORK_MARK } from './ids'
import { kindInRun } from './inRun'
import { MARK_ROW } from './MarkRow'
import { sources, unmarkedSources } from './sources'

/**
 * The commands of a mark (src/workMark), in both interfaces (./ids.ts names them): one brings the keyboard to
 * the row of the selected shapes' properties where the mark is set, one gives every shape where work starts a
 * colour of its own, one takes every mark of the drawing away. None has a key of its own: the list of commands
 * finds them by what a person would type ("dot colour", "track", "where it came from").
 */

/**
 * How many scenarios the sources are those of, counted as the picker lists them (`scenariosListed`): every one
 * on AI factory's main diagram; one where there is none to choose (Basic, a diagram inside a shape).
 */
function scenariosCovered(): number {
  if (useUI.getState().appMode !== 'factory' || stageScope() !== '') return 1
  return scenariosListed(useDoc.getState().doc, openScenario().id).length
}

/**
 * Marks every source that has no mark, and says how the sources are told apart now: each by its colour, some
 * by their forms, or, with more sources than looks to give, which of them look the same (by the names that the stage draws).
 */
function markSources(): void {
  const travels: Travels = useUI.getState().appMode === 'factory' ? 'work' : 'data'
  const ids = unmarkedSources()
  markEachShape(ids, travels)
  const { doc } = useDoc.getState()
  const { byForm, alike } = toldApart(doc, sources(), travels)
  const named = someNames(alike.map((node) => shapeNamed(shapeOnStage(doc, node).label))).text
  toast(sourcesMarked(ids.length, scenariosCovered(), { byForm, alike: alike.length, named }, travels), 'success')
}

function clearMarks(): void {
  const count = countMarks(useDoc.getState().doc)
  clearAllMarks()
  toast(marksCleared(count), 'success')
}

/**
 * Why "Mark what leaves this shape…" cannot run, or nothing when it can: no shape is selected, or, in AI
 * factory, work can leave none of the selected ones (each takes no part in a run, or is a budget), so its
 * properties have no row for a mark. In Basic every shape can send data, and the properties show a shape's
 * data flow, with the row, for shapes alone: with a connector selected too the command has nowhere to go.
 */
function whyNoMark(): string | undefined {
  const { appMode, selection } = useUI.getState()
  const shapes = selection.nodeIds
  if (shapes.length === 0) return SELECT_A_SHAPE
  if (appMode !== 'factory') return selection.edgeIds.length > 0 ? SHAPES_ALONE : undefined
  const kinds = shapes.map(kindInRun)
  return kinds.some(workLeaves) ? undefined : nothingLeaves(shapes.length, kinds.filter((kind) => kind === 'budget').length)
}

export function workMarkCommands(): CommandDef[] {
  return [
    {
      id: WORK_MARK,
      title: MARK_TITLE,
      group: 'Edit',
      keywords: MARK_KEYWORDS,
      // The keyboard goes to the row "What leaves here looks like": the arrow keys choose, Tab goes on to the colour.
      run: () => showPropertiesRow(MARK_ROW),
      enabled: () => whyNoMark() === undefined,
      meta: { hint: MARK_HINT, unavailable: whyNoMark, names: MARK_NAMES },
    },
    {
      id: MARK_SOURCES,
      title: SOURCES_TITLE,
      group: 'Edit',
      keywords: SOURCES_KEYWORDS,
      run: markSources,
      enabled: () => unmarkedSources().length > 0,
      meta: { hint: SOURCES_HINT, unavailable: () => (sources().length === 0 ? NO_SOURCE : ALL_MARKED) },
    },
    {
      id: MARK_CLEAR,
      title: CLEAR_TITLE,
      group: 'Edit',
      keywords: CLEAR_KEYWORDS,
      run: clearMarks,
      enabled: () => countMarks(useDoc.getState().doc) > 0,
      meta: { unavailable: NO_MARKS },
    },
  ]
}
