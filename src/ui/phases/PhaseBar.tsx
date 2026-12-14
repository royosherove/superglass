import { Ellipsis } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { MouseEvent, ReactNode, RefObject } from 'react'
import { ALL_PHASES_AT_ONCE } from '../../api/roadmapText'
import { keyHint } from '../../commands/context'
import { getCommand, runCommand } from '../../commands/registry'
import { newsOf, planRemovePhase } from '../../model/phases'
import type { MergeInto, RemovalPlanned } from '../../model/phases'
import type { ID, Phase } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Dialog, FloatWindow, MenuButton, TextField, Tooltip } from '../kit'
import { useTextSize } from '../settings/textSizeChoices'
import type { MenuItem } from '../kit'
import { comeInWith, keepFresh, nameIt, removePhase, showPhase, takeBackFresh } from './actions'
import { namesRow, plannedFromTheFirst, windowWidth } from './barMath'
import { barParts, onBarPartsChanged, windowSeat } from './barParts'
import { useFactDrawn } from './factDrawn'
import { inViewOfPhases, phaseHoldsIn } from './hold'
import { COMES_IN_ID, GONE_FROM_ID, pressedByKey, useKeyboardAsked } from './keyboardAsked'
import { ComesInField, GoneFromField } from './marks'
import { Picker } from './Picker'
import { PhaseNamed, Plate } from './Plate'
import { askRemoval, keyboardOnBar, rename, showFirstCard, usePhaseBar } from './store'
import { useStageFrame } from './windowFrame'
import { placeWindow, putWindowAway, usePhasesWindow } from './windowKept'
import { useStoryLine } from './useStoryLine'
import * as words from './words'
import './phases.css'

/**
 * THE PHASES' WINDOW, at the top of the stage where a phase holds it: everything of phases a person sees over the
 * drawing, found with no key, in ONE window (the kit's `FloatWindow`).
 *
 * Where a phase holds the stage (./hold.ts), on a drawing that has phases. ITS HEAD: its
 * name, the phase in hand by name with its place and its one number (`PhaseNamed` of ./Plate.tsx, at the app's
 * own sizes: ./phases.css), and the x at its right, which puts the window away (./windowKept.ts: the view's chip
 * "Show phases" stays and brings it back; Escape never puts it away). ITS BODY: the phases by name between their
 * two arrows (./Picker.tsx; press a name: the stage shows the drawing as of it; the window is as wide as its names
 * need whole, up to the stage's room (`windowWidth` of ./barMath.ts); where that room ends a name is cut, and
 * before the names give way to one name the menu gives its words up and stands as its sign: `namesRow` of
 * ./barMath.ts) and a "+" after them, which adds
 * a phase with its name ready to type (Escape there takes the new phase back; with its name it is one step of
 * Undo: `addPhase` of ./actions.ts); "All phases at once" apart from them, a menu for the list itself; what the phase in hand brings in
 * words, on one line with the parts other seats register (./barParts.ts: the roadmap's chooser and button, the
 * view's "Present");
 * IN THAT LINE'S PLACE, while something is selected, the two fields "Comes in with" and "Gone from" of it (one row
 * for the other: the window is as tall with a selection as without, and nothing under it steps); and, when they
 * apply, the story's line and the first card. In every other view the stage shows every phase and NOTHING of phases stands
 * over it. IN BASIC it is the same window; what is of a run of AI factory (the roadmap's number and button, "Present", the
 * story's line) is not drawn there, each by its own part. What a run on the stage is of is said in the status line in every
 * view of AI factory, this one too (./statusVoice.ts): the window is as tall with a run as without. A drawing with no phases, the
 * hidden interface: nothing is drawn, but while presenting from the view "Phases": there the phase on the
 * stage is named on a plate (./Plate.tsx). OUTSIDE THAT VIEW the window's seat is drawn here too (`Seat`): the
 * view "Phases" stands the same two things in its own card.
 *
 * A PERSON MOVES IT BY ITS HEAD (the kit's part: a pointer, a finger, or the arrow keys on its grip): it stays
 * inside the stage's free part (./windowFrame.ts), and its place is kept in this browser (./windowKept.ts). Moved,
 * it carries `data-moved` and stands in a layer of its own that takes no press, not in the band: it ends no strip
 * of the stage's top (`--ph-h` is not told), and the stage's room knows it as one fixed thing where it stands. A
 * double press on its head (not on the phase's name, which renames) puts it back, and so do "Change phases" and
 * the list of commands.
 *
 * Keys, with no chord of the app: the arrows, Home and End move the phase while the picker has the keyboard,
 * Shift+Enter renames (F2 too, on a keyboard that has it), Escape gives the keyboard back to the stage.
 */

export function PhaseBar({ hidden = false }: { hidden?: boolean }) {
  const holds = useUI(phaseHoldsIn)
  const walked = useUI(inViewOfPhases)
  const showUI = useUI((s) => s.showUI)
  const presenting = useUI((s) => s.presenting)
  const away = usePhasesWindow((s) => s.away)
  const phases = useDoc((s) => s.doc.phases)
  const renaming = usePhaseBar((s) => phases?.find((phase) => phase.id === s.renaming))
  const fresh = usePhaseBar((s) => s.fresh?.phase)
  const has = phases !== undefined && phases.length > 0
  const drawn = !hidden && holds && has
  const bar = drawn && showUI && !away
  // The phase that "+" made closes the step of its press where its name's field is left (`NameField`). Where that
  // field is not drawn at all (the window put away or hidden, another view, another phase's name asked for, the
  // phase gone with its drawing) the phase stands as it is: no step stays open with nothing on the screen to close it.
  const fieldOfFresh = bar && renaming !== undefined && renaming.id === fresh
  useEffect(() => {
    if (!fieldOfFresh) {
      keepFresh()
      return
    }
    // While a step is open the page saves nothing and takes no change from the server in: a page that is left with
    // the name still open keeps the phase, so that neither waits on a field that nobody is at.
    const pageLeft = (): void => {
      if (document.visibilityState === 'hidden') keepFresh()
    }
    document.addEventListener('visibilitychange', pageLeft)
    return () => document.removeEventListener('visibilitychange', pageLeft)
  }, [fieldOfFresh, fresh])
  return (
    <>
      {bar && <Bar phases={phases} renaming={renaming} />}
      {holds && has && !walked && <Seat phases={phases} chip={drawn && showUI && away} />}
      {drawn && walked && !showUI && presenting && <Plate phases={phases} />}
    </>
  )
}

/* ------------------------------------------------------- the window's seat */

/**
 * WHAT STANDS WITH THE WINDOW OUTSIDE THE VIEW "PHASES", from the slot (./barParts.ts): the window's word to the
 * stage's room, through a capture too, and the chip that brings a window back that a person put away.
 */
function Seat({ phases, chip }: { phases: readonly Phase[]; chip: boolean }) {
  const seat = useSyncExternalStore(onBarPartsChanged, windowSeat, windowSeat)
  if (!seat) return null
  return (
    <>
      {chip && <Away>{seat.away(phases)}</Away>}
      {seat.room()}
    </>
  )
}

/** The chip in the window's own seat, the band at the stage's top: it tells the stage its height as the window does, so what stands under the band starts where the chip ends. */
function Away({ children }: { children: ReactNode }) {
  const chip = useRef<HTMLDivElement>(null)
  useHeightTold(chip, true)
  return (
    <div className="ph-band">
      <div ref={chip} className="ph-away" data-stage-bar="">
        {children}
      </div>
    </div>
  )
}

/* ------------------------------------------------------- where a phase holds */

function Bar({ phases, renaming }: { phases: readonly Phase[]; renaming: Phase | undefined }) {
  const at = useUI((s) => s.phaseAt)
  const inHand = phases.find((phase) => phase.id === at)
  const card = usePhaseBar((s) => s.card)
  const drawing = useDoc((s) => s.doc.id)
  const selected = useUI((s) => s.selection.nodeIds.length + s.selection.edgeIds.length > 0)
  const story = useStoryLine(inHand)
  const moved = usePhasesWindow((s) => s.at)
  const within = useStageFrame(moved !== null)
  const bar = useRef<HTMLDivElement>(null)
  const barWidth = useWidth(bar)
  const textStep = useTextSize().step
  const names = phases.map((phase) => phase.name)
  const row = namesRow(names, barWidth, textStep)
  useKeyboardAsked(bar)
  useHeightTold(bar, moved === null)
  return (
    <div className={moved ? 'ph-moved' : 'ph-band'}>
      <FloatWindow
        ref={bar}
        className="ph-bar"
        title={words.BAR_NAME}
        head={<Named phase={inHand} phases={phases} />}
        closeLabel={words.WINDOW.hide.title}
        onClose={hideWindow}
        moveTitle={words.MOVE_WINDOW}
        at={moved}
        onPlace={placeWindow}
        within={within}
        style={{ width: windowWidth(names, textStep) }}
        data-testid="phase-bar"
      >
        <div className="ph-row">
          {renaming ? <NameField phase={renaming} /> : <Picker phases={phases} inHand={inHand} fits={row !== null} letters={row?.letters} />}
          <AddPhase />
          <Tooltip content={words.ALL_AT_ONCE_TIP}>
            <Button size="sm" variant="ghost" className="ph-all" aria-pressed={at === null} onClick={() => showPhase(null)} data-testid="phase-all">
              {ALL_PHASES_AT_ONCE}
            </Button>
          </Tooltip>
          <MenuButton label={words.MENU_NAME} items={menuRows} icon={row?.menuAsSign ? <Ellipsis /> : undefined} />
        </div>
        {selected ? (
          <Marks phases={phases} />
        ) : (
          <div className="ph-row ph-row--quiet">
            <News inHand={inHand} first={inHand === phases[0]} />
            <Parts />
          </div>
        )}
        {story && (
          <div className="ph-row ph-row--warn">
            <span className="ph-warn__says" role="status" title={story.says} data-testid="phase-story">
              {story.says}
            </span>
            {story.fits && <SwitchStory to={story.fits} />}
          </div>
        )}
        {card === drawing && phases.length > 1 && <FirstCard first={phases[0]} second={phases[1]} inHand={inHand} />}
      </FloatWindow>
      <RemovalQuestion phases={phases} />
    </div>
  )
}

/**
 * The "+" straight after the names (after the second arrow, where they do not fit): one press is the menu's
 * "Add a phase", found without opening the menu, and it is named by that command's own words.
 */
function AddPhase() {
  return (
    <Tooltip content={words.TITLES.add}>
      <Button size="sm" className="ph-add" aria-label={words.TITLES.add} onClick={() => void runCommand('phase.add')} data-testid="phase-add">
        +
      </Button>
    </Tooltip>
  )
}

/** The x. Pressed by a key, the keyboard goes to what brings the window back: the chip's "Show phases". */
function hideWindow(press: MouseEvent): void {
  putWindowAway()
  if (pressedByKey(press)) keyboardOnBar('show')
}

/**
 * The phase in hand by name, in the window's head: its own sentence is the head's tooltip (and the dock's
 * row). With none in hand, that every phase is drawn (the row of the news says what that means).
 */
function Named({ phase, phases }: { phase: Phase | undefined; phases: readonly Phase[] }) {
  const factDrawn = useFactDrawn()
  return (
    <div className="ph-named" title={phase?.about} onDoubleClick={phase && ((press) => renameByItsName(press, phase.id))} data-testid="phase-named">
      {phase ? (
        <PhaseNamed phase={phase} phases={phases} factDrawn={factDrawn} />
      ) : (
        <div className="ph-plate__head">
          <span className="ph-plate__name">{ALL_PHASES_AT_ONCE}</span>
        </div>
      )}
    </div>
  )
}

/** A double press on the phase's name renames it, as on a radio. It is the name's: the head it stands in is not sent to its first place by it. */
function renameByItsName(press: MouseEvent, phase: ID): void {
  if (!(press.target instanceof Element) || !press.target.closest('.ph-plate__name')) return
  press.stopPropagation()
  rename(phase)
}

/** The bar's width: it chooses the form of its names by it. Unknown (no layout): everything fits. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(Number.POSITIVE_INFINITY)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

/**
 * Tells the stage where the bar ends, as it is drawn (`--ph-h`, read by ./phases.css): what stands under the bar
 * starts there, whatever the bar holds (the story's line, the first card). AT ITS FIRST PLACE ALONE: a window a
 * person moved ends nothing of the stage's top, and what stood under it starts at the stage's top again.
 */
function useHeightTold(bar: RefObject<HTMLElement | null>, atFirstPlace: boolean): void {
  useLayoutEffect(() => {
    const element = bar.current
    const stage = element?.closest<HTMLElement>('.app__stage')
    if (!atFirstPlace || !element || !stage || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => stage.style.setProperty('--ph-h', `${element.offsetHeight}px`))
    observer.observe(element)
    return () => {
      observer.disconnect()
      stage.style.removeProperty('--ph-h')
    }
  }, [bar, atFirstPlace])
}

/**
 * The rows of the bar's menu: each runs its command and is named and greyed by it. After the list's own rows,
 * the window's: how it is moved by keys, and, while a person has moved it, the way back to its place.
 */
function menuRows(): MenuItem[] {
  const home = usePhasesWindow.getState().at ? (['phase.windowHome'] as const) : []
  return (['phase.add', 'phase.rename', 'phase.earlier', 'phase.later', 'phase.remove', 'phase.windowMove', ...home] as const).map((id) => {
    const command = getCommand(id)
    return { id, command: id, label: command?.title ?? id, disabled: !(command?.enabled?.() ?? true), danger: id === 'phase.remove', onSelect: () => void runCommand(id) }
  })
}

function NameField({ phase }: { phase: Phase }) {
  const [name, setName] = useState(phase.name)
  /** Leaves the field: on Enter only when the name was taken (a refused name stays to be put right), always when the field is left. */
  const leave = (commit: boolean, always: boolean): void => {
    if ((commit && nameIt(phase.id, name)) || always) {
      keepFresh()
      rename(null)
      keyboardOnBar()
    }
  }
  return (
    <TextField
      autoFocus
      size="sm"
      className="ph-name"
      aria-label={words.nameOfPhase(phase.name)}
      value={name}
      maxLength={40}
      onChange={setName}
      onFocus={(event) => event.target.select()}
      onBlur={() => leave(true, true)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Escape') takeBackFresh()
        leave(event.key === 'Enter', event.key === 'Escape')
      }}
    />
  )
}

function News({ inHand, first }: { inHand: Phase | undefined; first: boolean }) {
  const empty = useUI((s) => s.phaseHolds?.shapes.length === 0)
  const line = useDoc((s) => (inHand ? words.newsLine(inHand.name, newsOf(s.doc, inHand.id), first, empty) : words.ALL_AT_ONCE_LINE))
  return (
    <span className="ph-news" role="status" title={line} data-testid="phase-news">
      {line}
    </span>
  )
}

function Parts() {
  const parts = useSyncExternalStore(onBarPartsChanged, barParts, barParts)
  return parts.map((part) => <Fragment key={part.id}>{part.render()}</Fragment>)
}

/** Beside the story's line: one press takes the story that fits the phase in hand. */
function SwitchStory({ to }: { to: ID }) {
  const press = (): void => {
    useUI.getState().setScenario(to)
    // The button goes with the line it stands beside: the keyboard stays on the bar.
    keyboardOnBar()
  }
  return (
    <Button size="sm" onClick={press} data-testid="phase-story-fits">
      {words.SWITCH_STORY}
    </Button>
  )
}

/** "Comes in with" and "Gone from" for whatever is selected (./marks.tsx): one row, in the place of the news' row. */
function Marks({ phases }: { phases: readonly Phase[] }) {
  return (
    <div className="ph-row" data-testid="phase-marks">
      <span className="ph-mark">{words.COMES_IN_WITH}</span>
      <ComesInField id={COMES_IN_ID} phases={phases} />
      <span className="ph-mark">{words.GONE_FROM}</span>
      <GoneFromField id={GONE_FROM_ID} phases={phases} />
    </div>
  )
}

function FirstCard({ first, second, inHand }: { first: Phase; second: Phase; inHand: Phase | undefined }) {
  // What is drawn now comes in with the phase in hand: the card names that one. With the first in hand (a drawing that
  // had no shape at the first press) or none (all phases at once) it is there from the first: the card says where to draw first.
  const comesInWith = inHand === first ? undefined : inHand
  // Joined to a string, so that the card is drawn again only when the planned shapes are others.
  const planned = useDoc((s) => plannedFromTheFirst(s.doc).join())
  const shapes = planned === '' ? [] : planned.split(',')
  return (
    <div className="ph-card" role="note" data-testid="phase-card">
      <div className="ph-card__says">
        <p>{comesInWith ? words.firstCard(first.name, comesInWith.name) : words.firstCardFromTheFirst(first.name, second.name)}</p>
        {shapes.length > 0 && (
          <Button size="sm" onClick={() => comeInWith(second.id, { nodes: shapes, edges: [] })} data-testid="phase-planned">
            {words.plannedOffer(shapes.length, second.name)}
          </Button>
        )}
      </div>
      <Button size="sm" onClick={() => showFirstCard(null)}>
        {words.GOT_IT}
      </Button>
    </div>
  )
}

/** A way a removed phase's changes can go, with the phase that takes them. */
interface MergeWay {
  into: MergeInto
  heir: Phase
}

function deletesSomething(plan: RemovalPlanned): boolean {
  return plan.ok && plan.deleted.shapes.length + plan.deleted.connectors.length > 0
}

/** The ways for the phase at `at`, the phase before first: each only where that phase is there. */
function mergeWays(phases: readonly Phase[], at: number): MergeWay[] {
  const ways: Array<{ into: MergeInto; heir: Phase | undefined }> = [
    { into: 'before', heir: phases[at - 1] },
    { into: 'after', heir: phases[at + 1] },
  ]
  return ways.filter((way): way is MergeWay => way.heir !== undefined)
}

/**
 * The question before a phase is removed: where its changes go, and under each way what becomes of the things
 * that name the phase and what will be deleted, in the model's own counts; a way the model refuses says why. The
 * keyboard stands on the first way, the phase before where there is one, and its button shows the key: Return
 * takes it. The only phase has no way: it is removed, or kept.
 */
function RemovalQuestion({ phases }: { phases: readonly Phase[] }) {
  const removing = usePhaseBar((s) => s.removing)
  const at = phases.findIndex((phase) => phase.id === removing)
  if (at < 0) return null
  const { doc } = useDoc.getState()
  const { id, name } = phases[at]
  const news = newsOf(doc, id)
  const says = (plan: RemovalPlanned) => (plan.ok ? words.removalSays(name, plan, news, phases[at + 1]?.name, phases[at - 1]?.name) : [words.refusalSays(plan.why)]).map((sentence) => <p key={sentence}>{sentence}</p>)
  const ways = mergeWays(phases, at).map((way) => ({ ...way, plan: planRemovePhase(doc, id, way.into) }))
  return (
    <Dialog
      open
      width={520}
      title={words.removeTitle(name)}
      onClose={() => askRemoval(null)}
      footer={
        <>
          <Button onClick={() => askRemoval(null)}>{words.KEEP_IT}</Button>
          {ways.map(({ into, heir }, index) => (
            <Button key={into} variant="danger" shortcut={index === 0 ? 'Enter' : undefined} onClick={() => removePhase(id, into)} data-testid={`phase-merge-${into}`} data-autofocus={index === 0 ? true : undefined}>
              {words.mergeInto(words.shortName(heir.name))}
            </Button>
          ))}
          {ways.length === 0 && (
            <Button variant="danger" onClick={() => removePhase(id)} data-testid="phase-remove-now">
              {words.REMOVE_IT}
            </Button>
          )}
        </>
      }
    >
      <div className="ph-question" data-testid="phase-question">
        {ways.map(({ into, heir, plan }) => (
          <section key={into} className="ph-question__way" data-testid={`phase-way-${into}`}>
            <h3>{words.mergeInto(heir.name)}</h3>
            {says(plan)}
          </section>
        ))}
        {ways.length === 0 && says(planRemovePhase(doc, id))}
        <p>{words.undoBringsBack(keyHint('edit.undo'), ways.some(({ plan }) => deletesSomething(plan)))}</p>
      </div>
    </Dialog>
  )
}
