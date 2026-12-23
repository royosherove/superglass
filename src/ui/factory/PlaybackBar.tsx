import { Ellipsis, Footprints, GitCompareArrows, LocateFixed, Pause, Play, Presentation, SkipBack, StepBack, StepForward, Zap } from 'lucide-react'
import { useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import { toast } from '../../commands/context'
import { followSays } from '../../commands/defs/factory'
import { commandUnavailable } from '../../commands/meta'
import { startPresenting } from '../../commands/present'
import { getCommand, isEnabled, spaceGoesOn } from '../../commands/registry'
import { graphOfRun, RUN_SPEEDS, useRun } from '../../factory'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { useDoc } from '../../store/docStore'
import { useRunDebug } from '../../store/runDebug'
import { isBuiltInView, useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { IconButton, MenuButton, Slider, Toolbar, ToolbarGroup, Tooltip } from '../kit'
import { STEP_CARD } from '../runDebug/ids'
import { toggleCard } from '../runDebug/shown'
import { CARD_TITLE } from '../runDebug/words'
import type { MenuItem } from '../kit'
import { ALL_OF_IT, BAREST, barLeasts, fitBar, fitFewButtons } from './barFit'
import type { BarFit } from './barFit'
import { playheadWords, runOnStage, scrubberOf, speedLabel } from './readout'
import { COMPARE_AS_DRAWN_TITLE, playWords } from './shellWords'
import { useFactoryViewParts } from './slots'
import { runOr, useShellCommand, workingChord } from './useShellCommand'
import { FACTORY_VIEW_INFO, viewName } from './views'
import './factory.css'

/**
 * The playback bar, floating at the bottom of the stage where Basic has its flow bar (docs/design/
 * ai-factory-core.md, 1.2; docs/design/ai-factory-spec.md, 2.2).
 *
 * UNTIL A RUN IS ON THE STAGE it is three buttons and Present, and nothing else: Play, Next step, Send one,
 * Present. Build opens that way (quiet at rest: nothing has run, so there is nothing to scrub, follow or
 * compare); the rest appears with the first run. A press of Play on a diagram in which no shape takes part
 * makes no run for the bar (`runOnStage` in readout.ts): the strip goes on saying "Nothing to run yet", or
 * nothing where a connector carries data, and the bar stays the few buttons.
 *
 * WITH A RUN it is all of it: back to the start, step back, play or pause, step forward, send one; the scrubber
 * and where the playhead is; speed, follow, compare; Present, in a group of its own in every view; and at its
 * right end the open view's own buttons.
 *
 * Every button runs its command (`run.*`, `factory.present`) and shows that command's chord, so the bar, the
 * keys, the menu and the palette cannot drift apart; the scrubber and the speeds, which are not commands, drive
 * `useRun`. A button whose words depend on what a press would do takes them from its command (Follow, Compare),
 * and one whose command cannot run is greyed and says why after its name, in the command's own words. It stays
 * within reach of the pointer and of the arrow keys for that, as the views' own greyed buttons at the bar's
 * right end do (Simulate's "Push it").
 *
 * With a run: two toolbars with the scrubber between them, not one: a toolbar is one Tab stop whose arrow keys
 * move between its controls, and a scrubber's arrow keys scrub. Tab goes: the transport, the scrubber, the rest.
 *
 * On a stage too narrow for all of it the bar is never squeezed: parts of it give way, in the order barFit.ts
 * says (the words, then Send one, Follow and Compare into a "More" menu, with the way back to the stepping card while that card is put away, then the speeds into it, the scrubber
 * last), so nothing in it ever lies over anything else and every control stays within reach. Present and the
 * view's own buttons never give way. Where the bar stands (the centre of the stage, or the room beside the view
 * controls) is decided there too; how wide its parts are is measured here (`useBarFit`).
 */
export function PlaybackBar() {
  const view = useUI((s) => s.factoryView)
  const { Extras } = useFactoryViewParts(view)
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const playing = useRun((s) => s.playing)
  const loopsAlone = useLoopsAlone((s) => s.playing)
  const motion = useRun((s) => s.motion)
  const time = useRun((s) => s.time)
  const beat = useRun((s) => s.beat)
  const beats = useRun((s) => s.beats)
  const speed = useRun((s) => s.speed)
  const following = useRun((s) => s.followCase !== null)
  const comparing = useRun((s) => s.comparing !== null)
  const follow = useShellCommand('run.follow')
  const compare = useShellCommand('run.compare')
  // The card that steps a piece of work was put away: its button stands in the bar for the way back, and only then, so that with the card up the bar is as it was.
  const stepCardAway = useRunDebug((s) => s.cardAway)
  // Whether a run is on the stage for the bar. The drawing has a say in it (a record of nothing, of a drawing in
  // which nothing takes part, is no run), so it is asked again when the document is another one.
  const onStage = useDoc(() => runOnStage(run, graphOfRun()))
  /** Whether the scenario was playing when the scrubber was taken hold of: it plays on from where it is let go. */
  const wasPlaying = useRef(false)
  const room = useRef<HTMLDivElement>(null)
  const head = { run, motion, time, beat, beats }
  // While a run is still being worked out the scrubber already goes over the whole of it, so it does not
  // stretch under the pointer as the record grows; the playhead goes no further than what is known.
  const length = run ? Math.max(run.ended, status === 'working' ? run.scenario.clock.lasts : 0) : 0
  const scrub = scrubberOf(head, length)
  const words = playheadWords(head)
  // The words are as wide as what they say: a step number, or a day and a time. Their room is measured for each.
  const fit = useBarFit(room, onStage, motion, words ?? '')
  const name = isBuiltInView(view) ? FACTORY_VIEW_INFO[view].name : viewName(view)

  const worded = fit.level === 0
  const folded = fit.level >= 2
  const speedInMenu = fit.level >= 3

  // Lit while the loops play alone too: no run is made for them, so the bar stays as it is, at rest where no run is on the stage.
  const plays = playing || loopsAlone
  const play = (
    <BarButton
      command="run.toggle"
      icon={plays ? <Pause /> : <Play />}
      label={playWords(plays, motion)}
      active={plays}
      otherwise={() => useRun.getState().toggle()}
    />
  )
  const stepForward = (
    <BarButton
      command="run.stepForward"
      twin="run.stepForward.page"
      icon={<StepForward />}
      label="Next step"
      otherwise={() => useRun.getState().stepForward()}
    />
  )
  const send = (
    <ToolbarGroup data-part="send">
      <BarButton command="run.sendOne" icon={<Zap />} label={SEND_ONE} otherwise={sendOne} />
    </ToolbarGroup>
  )
  // In a group of its own, in every view, and never in the "More" menu.
  const present = (
    <ToolbarGroup key="present" data-part="present">
      <BarButton command="factory.present" icon={<Presentation />} label={PRESENT} otherwise={startPresenting} />
    </ToolbarGroup>
  )

  if (!onStage) {
    return (
      <div className="factory-playback">
        <div ref={room} className="factory-playback__room" data-place={fit.centred ? 'centre' : 'beside'}>
          <div
            className="factory-playback__bar"
            role="group"
            aria-label="Playback"
            data-stage-bar=""
            data-testid="playback-bar"
            data-run="none"
            data-motion={motion}
            style={fit.least > 0 ? { minWidth: fit.least } : undefined}
          >
            <Toolbar flat aria-label="Play, step, send and present">
              <ToolbarGroup data-part="transport">
                {play}
                {stepForward}
              </ToolbarGroup>
              {send}
              {present}
            </Toolbar>
          </div>
        </div>
      </div>
    )
  }

  const slider = (
    <Slider
      aria-label={motion === 'beats' ? 'Step of the scenario' : 'Time in the scenario'}
      value={scrub.value}
      min={scrub.min}
      max={scrub.max}
      step={scrub.step}
      showValue={false}
      disabled={scrub.disabled}
      format={() => words ?? ''}
      onChange={(value) => {
        const state = useRun.getState()
        if (state.motion === 'beats') state.seekBeat(value - 1)
        else state.seek(value)
      }}
      onChangeStart={() => {
        wasPlaying.current = useRun.getState().playing
        if (wasPlaying.current) useRun.getState().pause()
      }}
      onChangeEnd={() => {
        if (wasPlaying.current) useRun.getState().play()
        wasPlaying.current = false
      }}
    />
  )

  return (
    <div className="factory-playback">
      <div ref={room} className="factory-playback__room" data-place={fit.centred ? 'centre' : 'beside'}>
        <div
          className="factory-playback__bar"
          role="group"
          aria-label="Playback"
          data-stage-bar=""
          data-testid="playback-bar"
          data-run="on"
          data-fit={fit.level}
          data-motion={motion}
          style={fit.least > 0 ? { minWidth: fit.least } : undefined}
        >
          <Toolbar flat aria-label="Play and step">
            <ToolbarGroup data-part="transport">
              <BarButton command="run.restart" icon={<SkipBack />} label="Back to the start" otherwise={() => useRun.getState().restart()} />
              <BarButton
                command="run.stepBack"
                twin="run.stepBack.page"
                icon={<StepBack />}
                label="Previous step"
                otherwise={() => useRun.getState().stepBack()}
              />
              {play}
              {stepForward}
            </ToolbarGroup>
            {!folded && send}
          </Toolbar>

          {fit.level < BAREST && (
            <div className="factory-playback__scrub">
              <div
                className="factory-playback__track"
                data-notches={scrub.notches > 0 ? scrub.notches : undefined}
                style={{ '--notches': Math.max(1, scrub.notches) } as CSSProperties}
                {...spaceGoesOn}
              >
                {/* Without the words beside it, the scrubber says where the playhead is when it is pointed at. */}
                <Tooltip content={worded ? '' : (words ?? '')}>{slider}</Tooltip>
              </div>
              {worded && (
                <span className="factory-playback__readout" data-testid="playback-readout">
                  {words}
                </span>
              )}
            </div>
          )}
          {/* The words while they are not shown, off the page: how wide they are says when they fit again. */}
          {!worded && (
            <span className="factory-playback__ruler" aria-hidden="true">
              {words}
            </span>
          )}

          <Toolbar flat aria-label={folded ? 'More playback controls, and present' : 'Speed, follow, compare and present'}>
            {!speedInMenu && (
              <ToolbarGroup key="speed" data-part="speed">
                <Tooltip content="Speed">
                  <span className="factory-playback__speed-wrap">
                    <MenuButton label={speedLabel(speed)} className="factory-playback__speed" items={speedItems} />
                  </span>
                </Tooltip>
              </ToolbarGroup>
            )}
            {folded ? (
              <ToolbarGroup key="more" data-part="more">
                <MenuButton
                  label={moreSays(speedInMenu, stepCardAway)}
                  icon={<Ellipsis />}
                  items={speedInMenu ? moreItemsWithSpeed : moreItems}
                />
              </ToolbarGroup>
            ) : (
              <ToolbarGroup key="fold" data-part="fold">
                <BarButton
                  command="run.follow"
                  icon={<LocateFixed />}
                  label={followSays()}
                  active={follow.checked ?? following}
                  otherwise={followOrStop}
                />
                {stepCardAway && <BarButton command={STEP_CARD} icon={<Footprints />} label={CARD_TITLE} otherwise={toggleCard} />}
                <BarButton
                  command="run.compare"
                  icon={<GitCompareArrows />}
                  label={compareSays(comparing, compare.title)}
                  active={comparing}
                  otherwise={compareOrStop}
                />
              </ToolbarGroup>
            )}
            {present}
            {Extras && (
              <ToolbarGroup key="extras" aria-label={`${name} view`} data-part="extras" data-testid="playback-extras">
                <Boundary key={view} name={`${name} buttons`}>
                  <Extras />
                </Boundary>
              </ToolbarGroup>
            )}
          </Toolbar>
        </div>
      </div>
    </div>
  )
}

const SEND_ONE = 'Send one piece of work now'
const PRESENT = 'Present'
/** What Compare says while it compares: what a press does then. Before that, with no command registered, `COMPARE_AS_DRAWN_TITLE`. */
const STOP_COMPARING = 'Stop comparing'

/**
 * What the Compare control says: what a press would do. While nothing is compared that is the command's own
 * title, which says what the run would be set beside: "Compare with no what-if" while a what-if is on the stage
 * (docs/design/ai-factory-spec.md, 5.3), "Compare with the drawing without this scenario’s changes" otherwise. The commands keep that
 * title up to date, so the bar, the menu and the palette say one thing.
 */
function compareSays(comparing: boolean, title: string | undefined): string {
  return comparing ? STOP_COMPARING : (title ?? COMPARE_AS_DRAWN_TITLE)
}

/** What the "More" menu is called: what it holds, the way back to the stepping card among it only while that card is put away. */
function moreSays(withSpeed: boolean, withStepCard: boolean): string {
  const held = ['send one', 'follow', ...(withStepCard ? ['step through'] : []), 'compare', ...(withSpeed ? ['speed'] : [])]
  return `More: ${held.slice(0, -1).join(', ')} and ${held[held.length - 1]}`
}

/** A reason as a sentence, for a toast: the commands write theirs without a full stop. */
const asSentence = (why: string): string => (/[.!?…]$/.test(why) ? why : `${why}.`)

/**
 * A button of the bar: it runs its command, shows the command's chord and greys out while the command is off.
 *
 * Greyed, it says why after its name, in the command's own words: the tooltip is where a button says its name.
 * It is greyed for a person and not disabled for the browser (`aria-disabled`; the look is in factory.css), so
 * that the pointer and the arrow keys of the bar still reach it and its tooltip. Pressed, it says why once more,
 * in a toast, and does nothing else.
 *
 * The two step commands each have a hidden twin that carries their second chord (7.1: PageDown and PageUp, the
 * chords that still work with single-character shortcuts off). While the command's own chord is not one that
 * works, the button shows the twin's, for as long as the twin would run: with a shape selected those two keys
 * raise and lower it instead.
 */
function BarButton({
  command,
  twin,
  icon,
  label,
  active,
  otherwise,
}: {
  command: string
  /** A hidden command that does the same on another chord. */
  twin?: string
  icon: ReactNode
  label: string
  active?: boolean
  /** What to do while no command with that id exists. */
  otherwise: () => void
}) {
  const state = useShellCommand(command)
  const other = useShellCommand(twin ?? command)
  const chord = state.chord ?? (twin && other.enabled ? other.chord : undefined)
  const off = !state.enabled
  const why = state.unavailable
  return (
    <IconButton
      icon={icon}
      label={why ? `${label}. ${why}` : label}
      shortcut={chord}
      active={active}
      aria-disabled={off || undefined}
      data-command={command}
      onClick={() => {
        if (!off) runOr(command, otherwise)
        else if (why) toast(asSentence(why))
      }}
    />
  )
}

/* ------------------------------------------------------------- what gives way */

/** What the bar has room for and where it stands, and how narrow it may then be, in px (0 = not measured). */
type Fitted = BarFit & { least: number }

const UNMEASURED: Fitted = { ...ALL_OF_IT, least: 0 }

/** What is known of the parts that are not in the bar at every level, from when they were. */
interface Kept {
  /** What the words were measured for: they are wider in time than in beats. */
  told: string
  words: number
  wordsGap: number
  sendOne: number
  folded: number
  speed: number
  track: number
  margin: number
}

/** The stage must be this much wider than a fuller bar needs before the bar takes it: no flicker on the edge between two. */
const SPARE = 2

/**
 * How much of the bar fits the stage, and where it stands (barFit.ts). Looked at whenever something in the bar
 * may have changed size: the words (`said`), what has given way, and the stage or the open view's own buttons,
 * which change size without the bar being drawn again. `told` names what the words are about: their room is
 * kept for as long as that is the same, so that the bar does not change while something plays.
 *
 * `whole`: a run is on the stage and the bar is all of it. Until then it is a few buttons with nothing to give
 * way, and only where it stands is looked at; the bar that comes with the first run starts with all of it.
 */
function useBarFit(room: RefObject<HTMLDivElement | null>, whole: boolean, told: string, said: string): Fitted {
  const [fit, setFit] = useState<Fitted>(UNMEASURED)
  const [looks, lookAgain] = useReducer((count: number) => count + 1, 0)
  const kept = useRef<Kept>({ told: '', words: 0, wordsGap: 0, sendOne: 0, folded: 0, speed: 0, track: 72, margin: 0 })

  useLayoutEffect(() => {
    const measured = room.current ? (whole ? measureBar(room.current, fit, kept.current, told) : measureFewButtons(room.current)) : null
    if (!measured) return
    const { stage, least, clear, margin } = measured
    // The few buttons have nothing to give way: only where they stand is decided, and their own width is their least.
    const fitted = (width: number): BarFit => (whole ? fitBar(width, least, clear, margin) : fitFewButtons(width, least[0], clear))
    let next = fitted(stage)
    if (isBetter(next, fit)) {
      // More of the bar, or the centre, only when it fits with a little to spare; what is shown now fits meanwhile.
      const spared = fitted(stage - SPARE)
      next = isBetter(spared, fit) ? spared : fit
    }
    const narrowest = Math.ceil(least[next.level])
    if (next.level !== fit.level || next.centred !== fit.centred || narrowest !== fit.least) {
      setFit({ level: next.level, centred: next.centred, least: narrowest })
    }
  }, [room, whole, fit, told, said, looks])

  useLayoutEffect(() => {
    const stage = room.current?.parentElement
    if (!stage || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => lookAgain())
    observer.observe(stage)
    // The toolbar the open view's own buttons are in: they come, go and change in number without the bar drawing
    // again. It is another element once the bar is all of it, so it is looked for again then.
    const rest = room.current?.querySelector('.factory-playback__bar > .k-toolbar:last-child')
    if (rest) observer.observe(rest)
    return () => observer.disconnect()
  }, [room, whole])

  return fit
}

/** True when `a` is the better place to be: the order `fitBar` goes down, the centre first, then the fullest. */
function isBetter(a: BarFit, b: BarFit): boolean {
  const rank = (fit: BarFit) => (fit.centred ? fit.level : fit.level + 2)
  return rank(a) < rank(b)
}

/**
 * Measures the bar of a few buttons, as `measureBar` measures all of it: the stage's width, the bar's own (the
 * same at every level: nothing in it gives way), and what the view controls take of the stage. Null while
 * nothing is laid out.
 */
function measureFewButtons(room: HTMLElement): { stage: number; least: number[]; clear: number; margin: number } | null {
  const bar = room.querySelector<HTMLElement>('.factory-playback__bar')
  const stage = room.parentElement?.getBoundingClientRect().width ?? 0
  // What is in it, not what a least width set on it before makes of it.
  const width = bar?.querySelector(':scope > .k-toolbar')?.getBoundingClientRect().width ?? 0
  if (!bar || !(stage > 0) || !(width > 0)) return null
  const px = (value: string) => parseFloat(value) || 0
  const barStyle = getComputedStyle(bar)
  const whole = width + px(barStyle.paddingLeft) + px(barStyle.paddingRight) + px(barStyle.borderLeftWidth) + px(barStyle.borderRightWidth)
  return { stage, least: [whole, whole, whole, whole, whole], clear: px(getComputedStyle(room).paddingRight), margin: 0 }
}

/**
 * Measures the bar as it is drawn at `now`: the stage's width, how narrow the bar can be at each level
 * (`barLeasts`), and what the view controls and the bar's own margin take of the stage. Null while nothing is
 * laid out (a test's DOM, a hidden tab): the bar is then left as it is.
 */
function measureBar(
  room: HTMLElement,
  now: BarFit,
  kept: Kept,
  told: string,
): { stage: number; least: number[]; clear: number; margin: number } | null {
  const bar = room.querySelector<HTMLElement>('.factory-playback__bar')
  const stage = room.parentElement?.getBoundingClientRect().width ?? 0
  if (!bar || !(stage > 0)) return null
  const width = (selector: string) => bar.querySelector(selector)?.getBoundingClientRect().width ?? 0
  const first = width(':scope > .k-toolbar:first-child')
  const second = width(':scope > .k-toolbar:last-child')
  if (!(first > 0) || !(second > 0)) return null
  const px = (value: string) => parseFloat(value) || 0

  // The parts that come and go are measured while they are in the bar (it starts with all of them), and kept.
  if (now.level < 2) {
    // A group of one button, with the hairline that parts it from the group before.
    const one = width('[data-part="send"]')
    kept.sendOne = first - width('[data-part="transport"]')
    kept.folded = width('[data-part="fold"]') - one
    // Without the speed button the menu's group is the toolbar's first, and has no hairline before it.
    kept.speed = width('[data-part="speed"]') + kept.sendOne - width('[data-part="send"] button')
  }
  const track = bar.querySelector('.factory-playback__track')
  if (track) kept.track = px(getComputedStyle(track).minWidth) || kept.track
  const scrub = bar.querySelector('.factory-playback__scrub')
  if (scrub && now.level === 0) kept.wordsGap = px(getComputedStyle(scrub).columnGap)
  // The widest the words have been since they began to say this: their room does not come and go as they change.
  if (kept.told !== told) {
    kept.told = told
    kept.words = 0
  }
  kept.words = Math.max(kept.words, width('.factory-playback__readout, .factory-playback__ruler'))

  const barStyle = getComputedStyle(bar)
  const roomStyle = getComputedStyle(room)
  // Beside the view controls the room's left padding is the bar's own margin; at the centre it mirrors the right.
  if (!now.centred) kept.margin = px(roomStyle.paddingLeft)
  const least = barLeasts({
    frame: px(barStyle.paddingLeft) + px(barStyle.paddingRight) + px(barStyle.borderLeftWidth) + px(barStyle.borderRightWidth),
    gap: px(barStyle.columnGap),
    transport: first + (now.level >= 2 ? kept.sendOne : 0),
    sendOne: kept.sendOne,
    rest: second + (now.level >= 2 ? kept.folded : 0) + (now.level >= 3 ? kept.speed : 0),
    folded: kept.folded,
    speed: kept.speed,
    track: kept.track,
    words: kept.words + kept.wordsGap,
  })
  return { stage, least, clear: px(roomStyle.paddingRight), margin: kept.margin }
}

/* ------------------------------------------------------------------ the menus */

function sendOne(): void {
  useRun.getState().sendOne()
}

/** Follows the first piece of work of the run, or stops following. */
function followOrStop(): void {
  const state = useRun.getState()
  if (state.followCase !== null) state.follow(null)
  else state.follow(state.run?.items.find((item) => !item.call)?.case ?? null)
}

function compareOrStop(): void {
  const state = useRun.getState()
  state.compare(state.comparing ? null : 'asDrawn')
}

/**
 * A row that runs a command of 7.1, with its chord; when no such command exists it does the plain thing. A row
 * whose command cannot run is greyed and says why under its name, in the command's own words.
 */
function commandRow(id: string, label: string, icon: ReactNode, otherwise: () => void): MenuItem {
  const command = getCommand(id)
  const off = command ? !isEnabled(command) : false
  return {
    id,
    label,
    icon,
    description: off ? commandUnavailable(id) : undefined,
    shortcut: workingChord(id),
    disabled: off,
    onSelect: () => runOr(id, otherwise),
  }
}

/** The "More" menu: what the bar has no room for, saying and doing what its buttons do. */
function moreItems(): MenuItem[] {
  const comparing = useRun.getState().comparing !== null
  return [
    commandRow('run.sendOne', SEND_ONE, <Zap />, sendOne),
    commandRow('run.follow', followSays(), <LocateFixed />, followOrStop),
    ...(useRunDebug.getState().cardAway ? [commandRow(STEP_CARD, CARD_TITLE, <Footprints />, toggleCard)] : []),
    commandRow('run.compare', compareSays(comparing, getCommand('run.compare')?.title), <GitCompareArrows />, compareOrStop),
  ]
}

/** The same with the speeds under it, where the bar has no room for the speed button either. */
function moreItemsWithSpeed(): MenuItem[] {
  return [...moreItems(), { type: 'separator' }, { type: 'label', label: `Speed: ${speedLabel(useRun.getState().speed)}` }, ...speedItems()]
}

/** The speed menu: every speed on offer, then the two stepping commands, which is where their keys are shown. */
function speedItems(): MenuItem[] {
  const { speed } = useRun.getState()
  const step = (id: string, label: string, direction: 1 | -1): MenuItem => {
    const command = getCommand(id)
    const atEnd = direction > 0 ? speed >= RUN_SPEEDS[RUN_SPEEDS.length - 1] : speed <= RUN_SPEEDS[0]
    return {
      id,
      label,
      shortcut: workingChord(id),
      disabled: atEnd || (command ? !isEnabled(command) : false),
      onSelect: () => runOr(id, () => (direction > 0 ? useRun.getState().faster() : useRun.getState().slower())),
    }
  }
  return [
    ...RUN_SPEEDS.map(
      (s): MenuItem => ({
        id: `speed-${s}`,
        label: speedLabel(s),
        checked: Math.abs(s - speed) < 1e-9,
        onSelect: () => useRun.getState().setSpeed(s),
      }),
    ),
    { type: 'separator' },
    step('run.slower', 'Slower', -1),
    step('run.faster', 'Faster', 1),
  ]
}

