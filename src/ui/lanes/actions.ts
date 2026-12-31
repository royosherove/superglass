import { connectorsThrough, planTidy } from '../../api/connectorTidy'
import { currentDoc, reachableEdges, reachableNodes, toast } from '../../commands/context'
import { runCommand, shortcutLabel } from '../../commands/registry'
import { factoryGraph, stageScope } from '../../factory/runStore'
import { betweenOf, pairsOf } from '../../factory/teams/between'
import { NO_TEAM_ANYWHERE } from '../../factory/teams/words'
import { applyLanes, keepFirst, lanesOf, placesOf, planLanes, putBack } from '../../lanes'
import type { LanesRefusal, Places } from '../../lanes'
import type { ArchDocument } from '../../model/types'
import { arrangedSays, BACK_GONE, BACK_NOT_HERE, BACK_NOTHING, IN_LANES_ALREADY, mixedSays, NOTHING_MOVES, oneLane, putBackSays } from '../../lanes/words'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sayOfStep } from '../connectors/arrange/saidOfStep'
import { arrangedFacts } from '../connectors/arrange/sentences'
import { legendTitle } from '../factory/legendContent'
import { fitBesideLegend } from './fit'
import { laidHere, memoryId, placesFor, remember } from './memory'
import { NO_TEAM_LANE, teamLanes } from './teams'
import type { TeamLanes } from './teams'

/**
 * The press "Arrange in lanes by team" and the press back. Each is ONE step of Undo. THE WINDOW'S PART of an
 * arrangement is here: which shapes may move and which connectors are within reach (as Arrange's command asks
 * them), the sides of the moved shapes' connectors chosen anew (Arrange's `planTidy`), the lens, the message
 * and the fitted view. The plan, its carrying out and the way back are src/lanes.
 */

const lanesNow = (): TeamLanes => teamLanes(currentDoc(), factoryGraph(), stageScope())
const memoryNow = (): string => memoryId(currentDoc(), stageScope())
const undoKey = (): string => shortcutLabel('edit.undo') ?? ''

function refusalSays(refusal: LanesRefusal): string {
  if (refusal.why === 'nothing-moves') return NOTHING_MOVES
  return refusal.why === 'one-lane' && refusal.lane.key !== NO_TEAM_LANE ? oneLane(refusal.lane.title) : NO_TEAM_ANYWHERE
}

/** The hand-offs between two teams, as the legend of the lens "Teams" counts them. */
function handOffsBetween(): number {
  return pairsOf(betweenOf(factoryGraph())).reduce((sum, pair) => sum + pair.handOffs, 0)
}

/** Whether the drawing has a saved view, or a film's camera mark, that was set by a pose: such a one looks where it looked. */
function looksByPose(doc: ArchDocument): boolean {
  return doc.views.length > 0 || (doc.factory?.movies ?? []).some((movie) => movie.marks.some((mark) => typeof mark.view === 'object' && 'position' in mark.view))
}

/** The view in front shows the teams from now on. Answers what to say of it: null where it showed them already. */
function showTeams(): string | null {
  const ui = useUI.getState()
  if (ui.lens[ui.factoryView] === 'teams') return null
  ui.setLens('teams')
  return legendTitle('teams')
}

export function arrangeInLanes(): void {
  const doc = currentDoc()
  const { lanes, laneOf } = lanesNow()
  const movable = new Set(
    reachableNodes()
      .filter((node) => !node.locked)
      .map((node) => node.id),
  )
  const reach = new Set(reachableEdges().map((edge) => edge.id))
  const plan = planLanes(doc, laneOf, lanes, { movable, reach, grid: doc.settings.gridSize })
  if (!plan.ok) {
    toast(refusalSays(plan))
    return
  }
  if (Object.keys(plan.places).length === 0) {
    const shows = showTeams()
    toast(shows === null ? IN_LANES_ALREADY : `${IN_LANES_ALREADY} ${shows}.`)
    return
  }
  // The sides of the moved shapes' connectors are chosen on a copy that stands in the lanes already.
  const inLanes = structuredClone(doc)
  applyLanes(inLanes, plan)
  const ends = [...reach].filter((id) => doc.edges[id].source.nodeId in plan.places || doc.edges[id].target.nodeId in plan.places)
  const tidy = planTidy(inLanes, ends, true)
  const held = laidHere(doc, stageScope())
  useDoc.getState().apply((draft) => {
    applyLanes(draft, plan)
    for (const planned of Object.values(tidy.edges)) draft.edges[planned.id] = planned
  }, { placesOfFile: true })
  const after = currentDoc()
  // The store kept none of it and said why.
  if (after === doc) return
  const fresh = placesOf(doc, after)
  const kept = remember(memoryNow(), held ? keepFirst(held, fresh, after) : fresh)
  const arranged = arrangedSays({ shapes: plan.shapes, lanes: plan.lanes.length, handOffs: handOffsBetween(), shows: showTeams(), undo: undoKey(), kept, views: looksByPose(after) })
  const mixed = plan.mixed.filter((zone) => zone.keys.filter((key) => key !== NO_TEAM_LANE).length > 1).length
  const before = connectorsThrough(doc)
  const through = [...connectorsThrough(after)].filter((id) => !before.has(id)).length
  // Arrange's sentence counts shapes, as the first message does: a zone that stayed is none.
  const stayed = plan.stayed.filter((id) => doc.nodes[id].kind !== 'zone').length
  const facts = arrangedFacts({ handMade: plan.gaveUp.length, through, stayed })
  sayOfStep([arranged, 'success'], [mixed > 0 ? mixedSays(mixed) : ''], [facts])
  fitBesideLegend()
}

/** The places that can be put back now, or the sentence that says why none can. */
function placesToPutBack(): Places | string {
  const doc = currentDoc()
  const held = laidHere(doc, stageScope())
  if (held !== null) return held
  if (placesFor(memoryNow()) !== null) return BACK_GONE
  const { lanes, laneOf } = lanesNow()
  return lanesOf(doc, laneOf, lanes).apart ? BACK_NOT_HERE : BACK_NOTHING
}

/** Why "Put the shapes back as before the lanes" cannot run right now, or null when it can. */
export function whyNotBack(): string | null {
  const places = placesToPutBack()
  return typeof places === 'string' ? places : null
}

/**
 * The places stay kept after the press back: the shapes then no longer stand where the lanes put them, so the
 * command is greyed and says so, and Undo of the press back (the lanes again) finds the way back still there.
 */
export function putShapesBack(): void {
  const places = placesToPutBack()
  if (typeof places === 'string') return
  const doc = currentDoc()
  let shapes = 0
  useDoc.getState().apply((draft) => {
    shapes = putBack(draft, places)
  }, { placesOfFile: true })
  // The store kept none of it and said why.
  if (currentDoc() === doc) return
  sayOfStep([putBackSays(shapes, undoKey()), 'success'])
  runCommand('view.fit')
}
