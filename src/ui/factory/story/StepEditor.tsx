import { ChevronLeft, ChevronRight, TextCursorInput, TriangleAlert } from 'lucide-react'
import { memo, useEffect, useMemo } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { goingSelected } from '../../../commands/selectedByGoing'
import { openScenario, runReader, useRun } from '../../../factory'
import type { Beat, FactoryGraph, Link, Station } from '../../../factory/engine/types'
import { captionCut } from '../../../factory/story/captionFit'
import { readStep, shapeName } from '../../../factory/story/captions'
import { waitInWords } from '../../../factory/story/facts'
import type { StepFacts, StepRow } from '../../../factory/story/facts'
import { formatMoney, formatSpan, kindName, outcomeWords, readingSeconds } from '../../../factory/words'
import { stopOf, stopWords } from '../../../factory/words/stops'
import { factoryOf, TONE_COLORS, workKind } from '../../../model/factory'
import { lookWritten } from '../../../model/shapeDiffers'
import { namesShape } from '../../../model/stepFields'
import type { ArchDocument, Doer, ID, LinkRole, NodeRef, Scenario, ScenarioStep, StepLight, WorkKindId } from '../../../model/types'
import { FACTORY_LIMITS, LIMITS } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { Button, Field, IconButton, Kbd, Row, Section } from '../../kit'
import { runOr, useShellCommand } from '../useShellCommand'
import { addNote, branch, commitDraft, deleteStep, editCaption, fold, looksAtStep, setShows, setStory, showSelection } from './actions'
import { BRANCH_TITLE, FOLD_TITLE, NOTE_TITLE } from './commands'
import { onStage, useStory } from './store'
import type { StoryState } from './store'
import { WordsField } from './StoryHeader'
import { StepLights } from './StepLights'
import { StepLooks } from './StepLooks'
import { ABOUT_ASKS, APPEAR_AT_STEP } from './storyWords'
import { CommandButton } from './TellingOptions'
import { showOpeningTyped } from './openingTyped'
import { useTyped } from './useTyped'
import { callHoldsWords } from '../../../factory/words/callWaits'

/**
 * "Step n of m": the step in hand, as words (docs/design/ai-factory-spec.md, 9.4). Its caption first, which is
 * what the room reads under the drawing, then its title, both typed here; notes for the presenter; the
 * connectors the stop travels; the parts it brings onto the stage; the shapes that look different at it; one line of what the run says of it; and
 * what can be done with it. Before the first step, "The start": the scenario's opening words.
 *
 * The step in hand is the first step the stop on the stage tells, or the one picked among those it tells (a
 * step told together with the one before it, chosen in the list: `useStory.picked`).
 *
 * Typing is a draft (5.6): each key puts the words in `useStory.draft`, where the telling reads them for the
 * stage; Enter or leaving the field writes them to the document once (`commitDraft`, one undo step); Escape
 * drops them. The fields hold no copy of their own: when the draft ends because its step was removed by
 * another change, they show what the document holds and let go of the cursor.
 *
 * A scenario with no story of its own shows the sentences Story writes. The first key typed in its caption or
 * its title keeps the path as a story first, and what was typed is then the draft of that step.
 */
export interface StepEditorProps {
  doc: ArchDocument
  graph: FactoryGraph
  /** The scenario in hand: its opening words are written at the start. */
  scenario: Scenario
  /** The beat on the stage, and its index; null and -1 at the start. */
  beat: Beat | null
  index: number
  /** The step in hand; null at the start and for a path the lead finds by itself. */
  step: ScenarioStep | null
  /** Every step of the document that beat tells, in the order of the story: one, or one and those told together with it. */
  steps: readonly ScenarioStep[]
  /** What the run says of the beat on the stage; null at the start, and while the run cannot be read. */
  row: StepRow | null
  /** How many steps there are. */
  total: number
  /** The scenario is a tour (2.3): it has no lead, so no step of it has a time or a sum to say. */
  tour?: boolean
}

/** The longest notes a step keeps (3.3). */
const NOTES_FIT = 2000

/** How many shapes the line "Shapes that appear at this step" names before it counts the rest. */
const NAMES_SHOWN = 6

const ROLE_WORDS: Record<LinkRole, string> = { flow: 'a hand-off', call: 'a call', uses: 'a use', link: 'a relation' }

const DOER_WORDS: Record<Doer, string> = { agent: 'by an agent', code: 'by code', person: 'by a person', system: 'by a system' }

/* --------------------------------------------------------------------------- moves */

/** One connector a step travels, as the tab prints it. */
interface Move {
  /** "Bedrock", "Pull request": where it leaves and where it arrives. Null when the connector is not in the diagram. */
  ends: { from: string; to: string } | null
  role: LinkRole
  /** The outcome the connector asks for; '' for none. */
  on: string
  /** A call whose caller lets go of its worker while it waits for the answer. */
  letsGo: boolean
  edge: ID
  diagram: ID | null
}

const linksByPlace = new WeakMap<FactoryGraph, Map<string, Link>>()

/** A connector by the diagram it is in and its id there (a diagram that several shapes open has a copy for each: all have the same names). */
function linkOf(graph: FactoryGraph, edge: ID, diagram: ID | null): Link | undefined {
  let links = linksByPlace.get(graph)
  if (!links) {
    links = new Map()
    for (const link of graph.links.values()) {
      const key = `${link.diagram ?? ''}|${link.edgeId}`
      if (!links.has(key)) links.set(key, link)
    }
    linksByPlace.set(graph, links)
  }
  return links.get(`${diagram ?? ''}|${edge}`)
}

function moveOf(graph: FactoryGraph, link: Link | undefined, edge: ID, diagram: ID | null, back: boolean): Move {
  if (!link) return { ends: null, role: 'flow', on: '', letsGo: false, edge, diagram }
  const from = shapeName(graph.stations.get(back ? link.to : link.from))
  const to = shapeName(graph.stations.get(back ? link.from : link.to))
  return { ends: { from, to }, role: link.role, on: link.on, letsGo: link.role === 'call' && link.parks === true, edge, diagram }
}

/** The connectors of the stop on the stage: those the hops of its steps name, or, for a path the lead finds by itself, those the record says it travelled. */
function movesOf(graph: FactoryGraph, beat: Beat | null, steps: readonly ScenarioStep[]): Move[] {
  if (steps.length > 0) {
    return steps.flatMap((step) => step.hops.map((hop) => moveOf(graph, linkOf(graph, hop.edge, hop.diagram ?? null), hop.edge, hop.diagram ?? null, hop.back === true)))
  }
  const { run } = useRun.getState()
  if (!run || !beat) return []
  return readStep(run, graph, beat, runReader()).hops.map((hop) => moveOf(graph, hop.link, hop.link.edgeId, hop.link.diagram, hop.back))
}

/** What a connector is, the outcome it is taken on, and whether its caller frees its place while it waits: "a hand-off, on failed", "a call, frees its place". */
function roleWords(move: Move): string {
  const parts = [ROLE_WORDS[move.role]]
  if (move.on !== '') parts.push(`on ${outcomeWords(move.on)}`)
  if (move.letsGo) parts.push(callHoldsWords(true))
  return parts.join(', ')
}

/** How many frames the Design tab is given to draw the fields of what was just selected: about half a second. */
const DESIGN_FRAMES = 30

/**
 * Brings "In a run" of the Design tab to the top of its panel. The Build view marks the fields of what is
 * selected (`data-build-run`, where its own "Edit what it does in a run" puts the keyboard): the section that
 * holds them is the one.
 */
function showInARun(frames = DESIGN_FRAMES): void {
  if (typeof document === 'undefined' || typeof requestAnimationFrame !== 'function') return
  requestAnimationFrame(() => {
    const fields = [...document.querySelectorAll<HTMLElement>('.side [data-build-run]')].find((one) => one.offsetParent !== null)
    const section = fields?.closest('.k-section')
    if (!section) {
      if (frames > 0) showInARun(frames - 1)
      return
    }
    if (typeof section.scrollIntoView === 'function') section.scrollIntoView({ block: 'start' })
  })
}

/**
 * Selects the connectors of a step that are in the diagram on the stage and shows the Design tab at "In a run",
 * where what a connector does in a run is set. `inside`: the shape whose diagram the step is in; null for a
 * step of the main diagram.
 */
function changeInDesign(doc: ArchDocument, moves: readonly Move[], inside: string | null): void {
  const open = doc.openDiagramId ?? null
  const edgeIds = moves.filter((move) => move.diagram === open && doc.edges[move.edge] !== undefined).map((move) => move.edge)
  const ui = useUI.getState()
  if (edgeIds.length === 0) {
    // The stage goes to a step's diagram once; a person who then opened or closed a diagram by hand is told the way back.
    if (moves.every((move) => move.ends === null)) ui.toast('The connector of this step is no longer in the diagram.')
    else if (inside !== null) ui.toast(`This connector is inside ${inside}. Open the diagram inside ${inside} first.`)
    else ui.toast('This connector is not in the diagram on the stage. Go back to the diagram above first.')
    return
  }
  ui.select({ nodeIds: [], edgeIds })
  goingSelected(useUI.getState().selection)
  if (!ui.panels.inspector) ui.togglePanel('inspector')
  if (!ui.showUI) ui.setShowUI(true)
  ui.setSidePanel('design')
  showInARun()
}

function KindTile({ doc, kind }: { doc: ArchDocument; kind: WorkKindId }) {
  return (
    <span className="story-kind">
      <span className="story-kind__tile" style={{ '--tone': workKind(doc, kind).color } as CSSProperties} />
      {kindName(doc, kind)}
    </span>
  )
}

/* ------------------------------------------------------------- brings onto the stage */

const shapesByPlace = new WeakMap<FactoryGraph, Map<string, Station>>()

/** A shape by the diagram it is in and its id there. */
function shapeAt(graph: FactoryGraph, ref: NodeRef): Station | undefined {
  let shapes = shapesByPlace.get(graph)
  if (!shapes) {
    shapes = new Map()
    for (const station of graph.stations.values()) {
      const key = `${station.diagram ?? ''}|${station.nodeId}`
      if (!shapes.has(key)) shapes.set(key, station)
    }
    shapesByPlace.set(graph, shapes)
  }
  return shapes.get(`${ref.diagram ?? ''}|${ref.node}`)
}

/** Shapes by name, the first `room` of them: "Agents, Models". */
function namesOf(graph: FactoryGraph, shapes: readonly NodeRef[], room: number): string {
  return shapes
    .slice(0, room)
    .map((ref) => shapeName(shapeAt(graph, ref)))
    .join(', ')
}

/** Names with how many shapes they leave unsaid: "Agents, Models and 4 more". */
const andMore = (names: string, more: number): string => (more > 0 ? `${names} and ${more} more` : names)

/** The shapes a step brings onto the stage, by name: "Agents, Models"; past six, the first six "and 4 more"; "nothing" for none. */
function showsWords(graph: FactoryGraph, shows: readonly NodeRef[]): string {
  return shows.length === 0 ? 'nothing' : andMore(namesOf(graph, shows, NAMES_SHOWN), shows.length - NAMES_SHOWN)
}

/** A connector by its two ends: "Coding agent to Tools"; "a connector" for one that the drawing no longer holds. */
function connectorName(graph: FactoryGraph, edge: ID, diagram: ID | null): string {
  const { ends } = moveOf(graph, linkOf(graph, edge, diagram), edge, diagram, false)
  return ends ? `${ends.from} to ${ends.to}` : 'a connector'
}

/** What a step lights beside the work, shapes and connectors by name; past six, the first six "and 3 more"; "nothing" for none. */
function lightsWords(graph: FactoryGraph, lights: readonly StepLight[]): string {
  if (lights.length === 0) return 'nothing'
  const names = lights.slice(0, NAMES_SHOWN).map((light) => (namesShape(light) ? shapeName(shapeAt(graph, light)) : connectorName(graph, light.edge, light.diagram ?? null)))
  return andMore(names.join(', '), lights.length - NAMES_SHOWN)
}

/**
 * The shapes that look different at a step, by name: first those that the step itself gives a look, then those
 * that wear the look of an earlier step; six names in all, then how many more; "none" for none. No name and no
 * colour of a look is said.
 */
function looksWords(graph: FactoryGraph, { fromThis, fromEarlier }: ReturnType<typeof looksAtStep>): string {
  const all = fromThis.length + fromEarlier.length
  if (all === 0) return 'none'
  const here = namesOf(graph, fromThis, NAMES_SHOWN)
  const earlier = namesOf(graph, fromEarlier, Math.max(0, NAMES_SHOWN - fromThis.length))
  return andMore([here && `from this step: ${here}`, earlier && `from earlier steps: ${earlier}`].filter(Boolean).join('; '), all - NAMES_SHOWN)
}

/**
 * Whether a shape of that line wears a look at the step: the look of an earlier step, or one that the step
 * itself gives it. Of several looks that a step holds of one shape the last one says, and `asDrawn` gives none.
 */
function looksWorn(step: ScenarioStep, { fromThis, fromEarlier }: ReturnType<typeof looksAtStep>): boolean {
  const held = Array.isArray(step.looks) ? step.looks.flatMap((one) => lookWritten(one) ?? []) : []
  return fromEarlier.length > 0 || fromThis.some((ref) => held.findLast((look) => look.node === ref.node && look.diagram === ref.diagram)?.asDrawn !== true)
}

/* --------------------------------------------------------------------------- facts */

/** The shape the stop on the stage arrives at, as the run says it; null where nothing moved and while the run cannot be read. */
function arrivesAt(graph: FactoryGraph, beat: Beat | null): Station | null {
  const { run } = useRun.getState()
  if (!run || !beat) return null
  try {
    return readStep(run, graph, beat, runReader()).last?.to ?? null
  } catch {
    // A run that is about to be worked out again may no longer fit the drawing: the wait is then said without its place.
    return null
  }
}

/**
 * One line of what the run says of a step: when, how long, by whom, how it ended, and the money so far. A wait
 * is said as the plate on the stage says it (`waitInWords`: "waits 2.6 days for an answer"); `at` is the shape
 * the step arrives at. The line is about the lead (9.4): a tour, which has none, has no such line.
 */
function factsLine(facts: StepFacts, at: Station | null): ReactNode[] {
  const parts: ReactNode[] = [facts.clock]
  if (facts.waited > 0) parts.push(`waits ${waitInWords(facts, at)}`)
  parts.push(facts.took > 0 ? `takes ${formatSpan(facts.took)}` : 'takes no time')
  if (facts.by) parts.push(DOER_WORDS[facts.by])
  if (facts.outcome !== '') {
    parts.push(
      <span className="story-step__outcome" style={{ '--tone': TONE_COLORS[facts.tone] } as CSSProperties}>
        {outcomeWords(facts.outcome)}
      </span>,
    )
  }
  if (facts.lap > 1) parts.push(`lap ${facts.lap}`)
  parts.push(`${formatMoney(facts.cost)} so far`)
  return parts
}

/** "53 characters, about 4 s to read". */
function countWords(text: string): string {
  const characters = [...text.trim()].length
  return `${characters} ${characters === 1 ? 'character' : 'characters'}, about ${formatSpan(Math.round(readingSeconds(text)))} to read`
}

/* --------------------------------------------------------------------------- arrows */

function StepArrow({ command, label, icon, disabled, otherwise }: { command: string; label: string; icon: ReactNode; disabled: boolean; otherwise: () => void }) {
  const state = useShellCommand(command)
  return (
    <IconButton
      size="sm"
      icon={icon}
      label={label}
      shortcut={state.chord}
      disabled={disabled || !state.enabled}
      data-command={command}
      onClick={() => runOr(command, otherwise)}
    />
  )
}

/* ----------------------------------------------------------------------- the editor */

type Draft = NonNullable<StoryState['draft']>

/** The words of a step that can be typed here. */
type Part = 'say' | 'title' | 'notes'

/** What the document holds of a step, as its field shows it. */
function heldOf(step: ScenarioStep, part: Part): string {
  return part === 'say' ? step.say : (step[part] ?? '')
}

/**
 * Keeps the words still being typed for a step that leaves the stage: `commitDraft()` writes them to the step
 * they were typed for (one undo step). When another scenario was taken in hand by code while the field had the
 * cursor (an agent, a script), that step is not in the scenario in hand any more: a toast then says where the
 * words went. A step that is gone has nowhere to keep them: the actions of the view end such a draft and say so.
 */
function keepDraft(stepId: ID): void {
  const { draft } = useStory.getState()
  if (!draft || draft.step !== stepId) return
  const holds = (scenario: { steps: readonly ScenarioStep[] }): boolean => scenario.steps.some((step) => step.id === stepId)
  const elsewhere = holds(openScenario()) ? undefined : factoryOf(useDoc.getState().doc).scenarios.find(holds)
  const before = useDoc.getState().doc
  commitDraft()
  if (!elsewhere || useDoc.getState().doc === before) return
  const at = elsewhere.steps.findIndex((step) => step.id === stepId)
  useUI.getState().toast(`What you were typing is kept in step ${at + 1} of ${elsewhere.name}.`)
}

export const StepEditor = memo(function StepEditor({ doc, graph, scenario, beat, index, step, steps, row, total, tour = false }: StepEditorProps) {
  const draft = useStory((state) => state.draft)
  const wanted = useStory((state) => state.focus)
  const working = useRun((state) => state.status === 'working')
  const next = useShellCommand('run.stepForward')
  const keeping = useShellCommand('scenario.fromHere')
  const captioning = useShellCommand('story.caption')
  const opening = useTyped(scenario.about, (text) => setStory({ about: text }), scenario.id, showOpeningTyped)
  const stepId = step?.id ?? null
  const onStop = beat !== null
  // Where the stop arrives, for the words of a wait: read when the stop or the drawing changes, not for a key typed.
  const arrives = useMemo(() => arrivesAt(graph, beat), [graph, beat])

  // Words still being typed when their step leaves the stage are kept, not lost.
  useEffect(() => {
    if (stepId === null) return
    return () => keepDraft(stepId)
  }, [stepId])

  // A command asked for a field that is not there (no stop on the stage; notes, where no step of the document
  // is in hand): the wish is dropped, so that no field takes the cursor some time later.
  useEffect(() => {
    if (working) return
    const missing = wanted === 'notes' ? stepId === null : (wanted === 'caption' || wanted === 'title') && !onStop
    if (missing) useStory.setState({ focus: null })
  }, [wanted, stepId, onStop, working])

  // A draft that ends because its step is gone (removed by another change, 5.6): the field that had the cursor
  // shows what the document holds from then on, and lets go of the cursor, so that the next key is not typed
  // into another step.
  useEffect(
    () =>
      useStory.subscribe((state, before) => {
        if (state.draft !== null || before.draft === null) return
        const gone = before.draft.step
        if (openScenario().steps.some((one) => one.id === gone)) return
        const field = document.activeElement
        if (field instanceof HTMLElement && field.matches('.story-step input, .story-step textarea')) field.blur()
      }),
    [],
  )

  const arrows = (
    <>
      <StepArrow command="run.stepBack" label="Previous step" icon={<ChevronLeft />} disabled={index < 0} otherwise={() => useRun.getState().stepBack()} />
      <StepArrow command="run.stepForward" label="Next step" icon={<ChevronRight />} disabled={index >= total - 1} otherwise={() => useRun.getState().stepForward()} />
    </>
  )

  if (!beat) {
    return (
      <Section title="The start" className="story-step" actions={arrows}>
        <Field label="Opening words" stack hint="Shown under the drawing before the first step.">
          <WordsField {...opening} lines={2} maxLength={FACTORY_LIMITS.text} placeholder={ABOUT_ASKS} />
        </Field>
        <p className="story-note">
          {total === 0 ? (
            'This scenario has no steps to go through.'
          ) : !next.chord ? (
            'Nothing has moved yet. Go to the next step for the first one.'
          ) : scenario.steps.length > 0 ? (
            <>
              Nothing has moved yet. Press <Kbd chord={next.chord} /> for the first step.
            </>
          ) : (
            <>
              Nothing has moved yet. Press <Kbd chord={next.chord} /> to step through what the work does by itself.
            </>
          )}
        </p>
      </Section>
    )
  }

  const mine = step !== null && draft !== null && draft.step === step.id ? draft : null
  // Told together with the step before it: not the first step its stop tells.
  const together = step !== null && steps.length > 1 && steps[0].id !== step.id
  const say = mine?.say ?? step?.say ?? row?.say ?? ''
  const title = mine?.title ?? (step ? (step.title ?? '') : (row?.title ?? ''))
  const notes = mine?.notes ?? step?.notes ?? ''
  // What the stage shows for this step: the words typed, or the sentence Story writes while the stop has none.
  const shown = say.trim() !== '' || together ? say : (row?.say ?? '')
  // Too long for the stage: its own wrap would cut the caption (src/factory/story/captionFit.ts), whatever its count of characters.
  const tooLong = captionCut(shown) !== null
  // A path with no story can be typed in while it can be kept: the first key keeps it.
  const locked = step === null && !keeping.enabled

  /** The first key typed in the caption or the title of a path with no story keeps the path as a story first (9.4). */
  const typeOnPath = (part: 'say' | 'title', text: string): void => {
    const sentence = row?.say ?? ''
    editCaption()
    const now = onStage()
    // The path is a story now and the stage is still on this step, with the sentence that stood here: what was
    // typed is its draft, and the cursor stays where it is. Otherwise the key was spent on keeping the path.
    if (!now.told || !now.step || now.step.say !== sentence) return
    const typed: Draft = { step: now.step.id }
    if (text !== heldOf(now.step, part)) typed[part] = text
    useStory.setState({ focus: null, draft: typed[part] === undefined ? null : typed })
  }

  const type = (part: Part, text: string): void => {
    if (!step) {
      if (part !== 'notes') typeOnPath(part, text)
      return
    }
    const now = useStory.getState().draft
    const typed: Draft = now !== null && now.step === step.id ? { ...now } : { step: step.id }
    // Words typed back to what the document holds are no draft.
    if (text === heldOf(step, part)) delete typed[part]
    else typed[part] = text
    useStory.setState({ draft: typed.say === undefined && typed.title === undefined && typed.notes === undefined ? null : typed })
  }
  const keep = (): void => {
    if (useStory.getState().draft !== null) commitDraft()
  }
  const drop = (): void => {
    if (useStory.getState().draft !== null) useStory.setState({ draft: null })
  }
  /** Escape in the caption: what was typed is dropped, and said once, so that nobody thinks the words were kept. */
  const dropCaption = (): void => {
    const typed = useStory.getState().draft?.say !== undefined
    drop()
    if (typed) useUI.getState().toast('Not kept: the caption is as it was.')
  }

  const moves = movesOf(graph, beat, steps)
  const number = row?.number ?? index + 1
  const becomes = row !== null && row.facts.kindBefore !== row.facts.kindAfter
  const shows = step?.shows ?? []
  const lights = step?.lights ?? []
  const looks = looksAtStep()
  // The name a step told together with the one before has in the list: its hop in words.
  const listed = together ? row?.folded.find((one) => one.id === step.id)?.title : row?.title

  return (
    <Section title={stopOf(stopWords(scenario), number, total)} className="story-step" actions={arrows}>
      {row?.problem && (
        <p className="story-step__problem">
          <TriangleAlert aria-hidden="true" />
          <span>{row.problem}</span>
        </p>
      )}
      <Field
        className="story-step__caption"
        label={
          <>
            Caption
            <IconButton
              size="sm"
              icon={<TextCursorInput />}
              label={captioning.title ?? 'Write the caption'}
              shortcut={captioning.chord}
              disabled={!captioning.enabled}
              data-command="story.caption"
              onClick={() => runOr('story.caption', editCaption)}
            />
          </>
        }
        stack
        hint={
          together && shown.trim() === '' ? (
            <span className="story-step__count">Told together with the step before. Type a caption to tell it by itself.</span>
          ) : (
            <>
              Shown under the drawing at this step.{' '}
              <span className="story-step__count" data-long={tooLong ? '' : undefined} style={tooLong ? ({ '--tone': TONE_COLORS.warn } as CSSProperties) : undefined}>
                {countWords(shown)}
                {tooLong && '. The stage shows three lines.'}
              </span>
            </>
          )
        }
      >
        <WordsField
          value={say}
          onChange={(text) => type('say', text)}
          onDone={keep}
          onCancel={dropCaption}
          lines={3}
          readOnly={locked}
          maxLength={FACTORY_LIMITS.text}
          focusName="caption"
          data-story-place="caption"
          placeholder={step === null || together ? undefined : row?.say}
        />
      </Field>
      <Field label="Title" stack>
        <WordsField
          value={title}
          onChange={(text) => type('title', text)}
          onDone={keep}
          onCancel={drop}
          readOnly={locked}
          maxLength={LIMITS.name}
          focusName="title"
          placeholder={step === null ? undefined : (listed ?? 'A short name for lists')}
        />
      </Field>
      {step !== null && (
        <Field label="Notes for the presenter" stack>
          <WordsField
            value={notes}
            onChange={(text) => type('notes', text)}
            onDone={keep}
            onCancel={drop}
            lines={3}
            maxLength={NOTES_FIT}
            focusName="notes"
            placeholder="Never on the stage"
          />
        </Field>
      )}

      {moves.length > 0 && (
        <div className="story-moves" role="group" aria-label="Moves">
          <span className="story-moves__label">Moves</span>
          <ul className="story-moves__list">
            {moves.map((move, i) => (
              <li key={i} className="story-moves__move">
                <span className="story-moves__ends">{move.ends ? `${move.ends.from} to ${move.ends.to}` : 'A connector that is no longer in the diagram'}</span>
                {move.ends && <span className="story-moves__role">{roleWords(move)}</span>}
              </li>
            ))}
          </ul>
          {becomes && row && (
            <p className="story-moves__becomes">
              <KindTile doc={doc} kind={row.facts.kindBefore} /> becomes <KindTile doc={doc} kind={row.facts.kindAfter} />
            </p>
          )}
          <Button size="sm" variant="ghost" className="story-moves__design" onClick={() => changeInDesign(doc, moves, row?.facts.inside ?? null)}>
            Change what it becomes in Design
          </Button>
        </div>
      )}

      {step !== null && (
        <div className="story-shows" role="group" aria-label={APPEAR_AT_STEP}>
          <span className="story-moves__label">{APPEAR_AT_STEP}</span>
          <div className="story-shows__row">
            <span className="story-shows__names">{showsWords(graph, shows)}</span>
            <CommandButton size="sm" command="story.shows" otherwise={showSelection}>
              Use the selection
            </CommandButton>
            {shows.length > 0 && (
              <Button size="sm" onClick={() => setShows(null)}>
                Nothing
              </Button>
            )}
          </div>
        </div>
      )}

      {step !== null && <StepLooks stepId={step.id} line={looksWords(graph, looks)} worn={looksWorn(step, looks)} />}

      {step !== null && <StepLights line={lightsWords(graph, lights)} lit={lights.length > 0} />}

      {row && !tour && (
        <p className="story-step__facts">
          {factsLine(row.facts, arrives).map((part, i) => (
            <span key={i}>{part}</span>
          ))}
        </p>
      )}

      <Row wrap gap={1}>
        <CommandButton size="sm" command="story.note" otherwise={addNote}>
          {NOTE_TITLE}
        </CommandButton>
        <CommandButton size="sm" command="story.fold" otherwise={fold} aria-pressed={together}>
          {FOLD_TITLE}
        </CommandButton>
        <CommandButton size="sm" variant="danger" command="story.deleteStep" otherwise={deleteStep}>
          Delete this step
        </CommandButton>
        <CommandButton size="sm" command="story.branch" otherwise={branch}>
          {BRANCH_TITLE}
        </CommandButton>
      </Row>
    </Section>
  )
})
