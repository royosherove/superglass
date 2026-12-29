import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { onCommandsChanged, shortcutLabel } from '../../commands/registry'
import { nameOnOneLine, saidName } from '../../drop/words'
import { useRun } from '../../factory'
import { BASIC, OUT, pressedShape, runSays } from '../../factory/words/leanLines'
import { labelWords } from '../../model/noteDocPlain'
import { kindName, namesItsKind } from '../../model/shapeWords'
import type { NodeItem } from '../../model/types'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useShapeOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { stopSaysNow } from '../breakpoints/onStop'
import { CommandButton } from '../chrome/CommandButton'
import { lineStandsAgain, placeLineFailed } from '../chrome/leanStands'
import { countsLabel } from '../chrome/statusText'
import { useCommand } from '../chrome/useCommand'
import { useCounts } from '../chrome/useStatus'
import { flowStands, runStands } from '../factory/readout'
import { RunChip } from '../factory/RunChip'
import { ScenarioPicker } from '../factory/ScenarioPicker'
import { viewRow } from '../factory/viewList'
import { useShapesThere } from '../inside/shapeThere'
import { Tooltip } from '../kit'
import { useRunInHand } from '../runDebug/shown'
import { Chips, onStopChange, PLAY, usePlaysNothing } from './Chips'
import { useSaid } from './hearer'
import { LastSaid, SaidAloud } from './LastSaid'
import { PLACE_FORMS, useLineFit } from './lineFit'
import { PlaceEnd } from './More'
import { insideWhat } from './openDiagram'
import { placeSays } from './places'
import { SaidEarlier } from './SaidEarlier'

/*
 * The place line of the simple UI (UI-v2): where a person is. At its left the open place's name and what it is
 * for, one sentence, the same whatever the drawing holds: what a place needs is said as in the classic UI, by
 * the run's chip on this line and by the view's own card. In Build, in Phases, in Story, in Observe, in Simulate
 * and in Bottleneck, while a run is in hand, the sentence says how the run stands (`runStands` of
 * ../factory/readout.ts), in every one of them but Story with what the key of "Play" does next, else what the
 * place is for. In Basic it says so of the data flow, while it
 * plays and while it was paused with packets on their way (`flowStands` of that file), else no sentence at all.
 * Build's sentence, and Basic's, is followed by the counts of the drawing, which lead Basic's line where it has no sentence, and while one shape is pressed by that
 * shape's name and its kind in their place.
 * Inside a shape's diagram a chip follows, with the
 * way out, and after it the chips of what stands for a while (./Chips.tsx). Then the classic UI's own parts
 * until their spots are built: the scenario's picker, in every place but Build (there the scenario is a row of
 * "More", and the picker stands in the tool line once it is asked for: ./scenarioAsked.ts), the words of a
 * drawing that is a picture and the run's chip. AT ITS RIGHT, after a rule of the line's own, THE APP SPEAKS:
 * what was last said (./LastSaid.tsx) and,
 * while something was not read, "Said earlier" (./SaidEarlier.tsx). THE LINE ENDS IN WHAT NEVER GIVES WAY
 * (./More.tsx): "More". It stands in the strip's cell, in the strip's place. In Basic, which has no places and no run, it says how the data
 * flow stands, or the counts alone, and holds the chips, the app's voice and "More". (2D and 3D are one button of the foot line: ./FootLine.tsx.)
 *
 * The line is laid by the house's measured fit (./lineFit.ts): it is the room, its one inner row the thing, and
 * the sheet draws each of its forms.
 *
 * TWO BOUNDARIES STAND IN THE ROW, because a fault goes to the nearest boundary above the part that threw: what
 * gives way stands in one, the line's end in another, so that a fault of a chip or of what was last said
 * leaves "More" standing, and a fault of "More" the line. A fault of what gives way is the line's own fault,
 * told as the cell's boundary tells it (../chrome/leanStands.ts): the line no longer speaks.
 */

/** The command that goes back out of a shape's diagram (src/commands/defs/diagrams.ts). */
const OUT_COMMAND = 'diagram.close'

/** Words that end in an ellipsis where the line is short of room: whole at a rest of the pointer then. */
function Words({ className, children }: { className: string; children: string }) {
  const [cut, setCut] = useState(false)
  return (
    <Tooltip content={cut ? children : null} side="bottom">
      <span className={className} onPointerEnter={(e) => setCut(e.currentTarget.scrollWidth > e.currentTarget.clientWidth)}>
        {children}
      </span>
    </Tooltip>
  )
}

/** Where the place's name ends in its sentence: before the colon that follows it, else after its first word. */
function nameEnds(says: string): number {
  const colon = says.indexOf(':')
  return colon > 0 ? colon : says.search(/\s|$/)
}

/** Whether the sentence, or one of its two parts, is cut: by an end in "…", or by a part that has left the one line. */
const isCut = (says: HTMLElement): boolean => [says, ...says.children].some((part) => part.scrollWidth > part.clientWidth || part.scrollHeight > part.clientHeight + 1)

/**
 * The place's sentence, in two parts: the place's name, and what the place is for, which gives way from its end
 * where the line is short of room, down to the name (./lean.css). Cut, the sentence is whole at a rest of the
 * pointer.
 */
function Says({ children }: { children: string }) {
  const [cut, setCut] = useState(false)
  const at = nameEnds(children)
  return (
    <Tooltip content={cut ? children : null} side="bottom">
      <span className="lean-place__says" onPointerEnter={(e) => setCut(isCut(e.currentTarget))}>
        <span className="lean-place__name">{children.slice(0, at)}</span>
        <span className="lean-place__what">{children.slice(at)}</span>
      </span>
    </Tooltip>
  )
}

/** Inside a shape's diagram: the word, the shape's name (./openDiagram.ts), and "Out". Nothing on the whole drawing. */
function Inside() {
  // The shape has the name of the phase in hand, which the document does not tell of.
  useShapesThere()
  const where = useDoc((s) => insideWhat(s.doc))
  const out = useCommand(OUT_COMMAND)
  if (where === undefined) return null
  return (
    <span className="lean-place__inside">
      <Words className="lean-place__where">{where}</Words>
      <CommandButton command={OUT_COMMAND} label={out.title ?? OUT} size="sm" tooltipSide="bottom">
        {OUT}
      </CommandButton>
    </span>
  )
}

/** The one pressed shape as the stage draws it, by the phase in hand and by the step of a told story: there while one shape and nothing else is selected. */
function usePressedShape(): NodeItem | undefined {
  const only = useUI(({ selection }) => (selection.nodeIds.length === 1 && selection.edgeIds.length === 0 ? selection.nodeIds[0] : undefined))
  // No shape has an empty id.
  return useShapeOnStage(only ?? '')
}

/**
 * The pressed shape in the house's own words for both: its name as a sentence says a name (on one line, cut
 * where it is long, in quotation marks: ../../drop/words.ts), then the name of its kind
 * (../../model/shapeWords.ts). A shape with no name is said by its kind alone; one that still carries the name
 * of its kind says it once, as the stage's sentence for a screen reader does (../chrome/announce.ts).
 */
function pressedSays(shape: NodeItem): string {
  const kind = kindName(shape)
  const words = labelWords(shape)
  const carriesItsKind = namesItsKind(nameOnOneLine(words), shape)
  return pressedShape(saidName(words, ''), carriesItsKind ? '' : kind)
}

/**
 * What follows Build's sentence, and Basic's: the one pressed shape by its name and its kind; else the counts of
 * the drawing's shapes and connectors, or of what is selected, in the status bar's own words. Never the figure
 * of "show only", which a chip says; nothing on a drawing that holds no shape. The words are no live region: a
 * screen reader hears a press from the stage's own (../chrome/StageStatus.tsx), once.
 */
function Counts() {
  const counts = useCounts()
  const pressed = usePressedShape()
  if (counts.nodes === 0) return null
  return <span className="lean-place__counts">{pressed ? pressedSays(pressed) : countsLabel({ ...counts, shownNodes: null })}.</span>
}

/** Whether the chip of a stop at a breakpoint speaks now: what ./Chips.tsx asks, and no second rule of a stop. */
const stopSpeaks = (): boolean => stopSaysNow() !== null

/** The key of "Play", of a run and of the data flow, as the registry prints it now; undefined where the command has no working key. */
const PLAY_KEY = { factory: (): string | undefined => shortcutLabel(PLAY.factory), basic: (): string | undefined => shortcutLabel(PLAY.basic) }

/**
 * The places of AI factory whose sentence says how a run in hand stands, each with whether it also says what the
 * key of "Play" does next. Story says the state alone: its foot says its keys. Movie, and a place that an
 * extension adds, says what it is for, whatever a run does.
 */
const SAYS_A_RUN: ReadonlyMap<AnyView, { namesKey: boolean }> = new Map<AnyView, { namesKey: boolean }>([
  ['build', { namesKey: true }],
  ['phases', { namesKey: true }],
  ['story', { namesKey: false }],
  ['observe', { namesKey: true }],
  ['simulate', { namesKey: true }],
  ['bottleneck', { namesKey: true }],
])

/**
 * How what plays stands, as the sentence of the open place, with what the key of "Play" does next where the place
 * names that key: in a place of `SAYS_A_RUN` a run in hand, under the name of the place's tab; in Basic the data
 * flow, under the name of Basic's. Each is asked of ../factory/readout.ts, in AI factory the run alone and in Basic
 * the flow alone. Undefined in every other place and where there is nothing to say: a place of AI factory then says
 * what it is for, and Basic says no sentence. Where the run goes by the clock and the computer asks for less motion, nothing plays by itself
 * (`usePlaysNothing` of ./Chips.tsx answers it), so no key is named there: the state alone. The line hears the stores by what the answer is, so the counters of a flow that turn redraw nothing while
 * the answer stands. The words are no live region: a screen reader hears a run from the stage's own
 * (../chrome/announce.ts), once.
 */
function useRunSays(factory: boolean, view: AnyView): string | undefined {
  const plays = factory ? 'factory' : 'basic'
  const playing = useCommand(PLAY[plays]).checked === true
  const inHand = useRunInHand()
  const stopped = useSyncExternalStore(onStopChange, stopSpeaks, stopSpeaks)
  const key = useSyncExternalStore(onCommandsChanged, PLAY_KEY[plays], PLAY_KEY[plays])
  const ofRun = useRun(({ run, status, motion, time, beat, beats }) => (factory ? runStands({ run, status, motion, time, beat, beats, playing, inHand, stopSpeaks: stopped }) : null))
  const ofFlow = useSim(({ stats }) => (factory ? null : flowStands({ playing, stopSpeaks: stopped, stats })))
  const playsNothing = usePlaysNothing()
  const ofPlace = SAYS_A_RUN.get(view)
  const place = factory ? ofPlace && viewRow(view)?.name : BASIC
  const namesKey = factory ? ofPlace?.namesKey && !playsNothing : true
  const stands = factory ? ofRun : ofFlow
  return place === undefined || stands === null ? undefined : runSays(place, stands, namesKey ? key : undefined)
}

/**
 * Everything of the line that gives way where it is short of room: the sentence, the chips, the classic parts
 * and the app's voice. As it mounts it says that the line stands, which ends the veto of a fault
 * (../chrome/leanStands.ts).
 */
function WhatGivesWay() {
  const factory = useUI((s) => s.appMode === 'factory')
  const view = useUI((s) => s.factoryView)
  const anySaid = useSaid((s) => s.said.rows.length > 0)
  const ofRun = useRunSays(factory, view)
  // Basic has no sentence of its own: while no flow is said, the counts lead its line.
  const says = ofRun ?? (factory ? (placeSays(view) ?? '') : undefined)
  // Said twice (the development server mounts twice), it is said once.
  useLayoutEffect(() => lineStandsAgain('place'), [])
  return (
    <>
      {says !== undefined && <Says>{says}</Says>}
      {(!factory || view === 'build') && <Counts />}
      <Inside />
      <Chips />
      {/* The classic strip's own three, under its own rules: without its tabs and its two arrows, which the top line stands for; and in Build without the picker. */}
      {factory && (
        <div className="factory-strip lean-place__run">
          {view !== 'build' && <ScenarioPicker />}
          <RunChip />
        </div>
      )}
      {/* The app's voice, parted from the classic parts by a rule of the line's own: there once something was said in this page. */}
      {anySaid && (
        <span className="lean-place__voice">
          <LastSaid />
          <SaidEarlier />
        </span>
      )}
      {/* Read out, never seen: they take no room in the row. */}
      <SaidAloud />
    </>
  )
}

export function PlaceLine() {
  const room = useRef<HTMLDivElement>(null)
  useLineFit(room, PLACE_FORMS)
  return (
    <div className="lean-place" data-testid="lean-place" ref={room}>
      <div className="lean-place__row">
        <Boundary name="Place line" onCatch={placeLineFailed}>
          <WhatGivesWay />
        </Boundary>
        <Boundary name="More">
          <PlaceEnd />
        </Boundary>
      </div>
    </div>
  )
}
