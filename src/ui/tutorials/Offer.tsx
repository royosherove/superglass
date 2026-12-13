import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { runCommand, shortcutLabel } from '../../commands/registry'
import type { CameraPose } from '../../model/types'
import { useKeeping } from '../../persistence/status'
import { SAMPLES } from '../../samples'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { standsAtFirstRun } from '../../scene/stage/freeNow'
import { wheelTurnsMade } from '../../scene/stage/framings'
import { poseToView } from '../../scene/stage/math'
import { framingIsAutomatic } from '../../scene/stage/Rig'
import { useDoc } from '../../store/docStore'
import { doors, lengthOf } from '../../tutorials/doors'
import type { Door } from '../../tutorials/doors'
import type { OfferKind } from '../../tutorials/progress'
import { cameraRests, standing, until } from '../../tutorials/waiting'
import { placeWelcome } from '../factory/welcomeOnce'
import { Button } from '../kit'
import { usePlace } from './usePlace'
import type { Placing } from './usePlace'
import './tutorials.css'

/**
 * The offer of a first run: one small card at the top of the stage that says there are tutorials, to a newcomer
 * on the first-run example and, once, to a person whose browser already holds a drawing. Whether it is due is
 * decided once for each page load, outside this component (./mount.tsx, by `offerDue`); so is that the browser
 * remembers it the moment it appears, and that a button, an edit or another diagram takes it away for good.
 *
 * It is a card of its own, never the welcome card's, and the two are never on the stage together. It stands
 * where the welcome card would (`placeWelcome`, asked as it is) and says so itself (`data-stage-bar`), so a
 * drawing the stage frames by itself is framed clear of it, in Basic too, whose stage is told while a card of
 * a first run stands (`standsAtFirstRun`); the first-run example, which opens on a view of its own, is framed
 * for it once (`useRoomOverFirstRun`). It NEVER takes the keyboard: the person's hands are on the stage, and
 * every key of the app works while it shows.
 */

/** The tutorial the card offers: the first row of the table of tutorials, which says its title, how long it is and what it is about. */
function offeredDoor(): Door {
  return doors()[0]
}

/** The card's title, whoever it is shown to: the place it offers. */
const OFFER_TITLE = 'Tutorials'

/**
 * What the card says under its title: to a newcomer of the tutorial it offers, in that tutorial's own words (what
 * it is about goes on after a colon, so its first letter is small there), and to a person whose own drawing is on
 * the stage.
 */
function offerText(kind: OfferKind, offered: Door): string {
  if (kind === 'own') return 'Each is a few small tasks on a practice drawing. Your own drawing is not touched.'
  const about = offered.about.charAt(0).toLowerCase() + offered.about.slice(1)
  return `${offered.title} is ${lengthOf(offered)}: ${about}`
}

/** Where the welcome card would stand, by the welcome card's own rule: it keeps off everything on the stage but the selection's toolbar. */
const OFFER_PLACING: Placing = {
  place: (stage, others, heightAt) => placeWelcome(stage, others, heightAt),
  givesWay: '.seltool',
}

/* ------------------------------------------------------------ room for the card over the first-run example */

/** The view over the first-run example was settled in this page load, once: it was framed for the card, or the person had moved it before the card could ask. */
let roomSettled = false

/** The diagram on the stage: the document, and the diagram inside a shape that is open in it. */
function diagramOnStage(): string {
  const { doc } = useDoc.getState()
  return `${doc.id} ${doc.openDiagramId ?? ''}`
}

/**
 * The pose the first-run example opens on: its saved view of the name the example says (`SampleInfo.opens`),
 * which the app's start goes to a few frames after the stage is up (`showOpeningView`,
 * src/samples/browser/open.ts). Null for an example that names none.
 */
function openingPose(): CameraPose | null {
  const name = SAMPLES.find((sample) => sample.id === useKeeping.getState().firstRunSample)?.opens?.view
  return useDoc.getState().doc.views.find((view) => view.name === name)?.pose ?? null
}

/** How far the camera may rest from a pose, in the drawing's units, and still stand on it: a glide ends a hair off the pose it was sent to. */
const SAME_PLACE = 1
/** How far a zoom may be from a pose's and still be that zoom, as a share of it. */
const SAME_ZOOM = 0.01
/** How far apart two angles of a view may be and still be one way of looking, in radians. */
const SAME_WAY = 0.01

/** Whether the camera stands on a pose: where it is, what it looks at, and how. */
function standsOn(now: CameraPose, pose: CameraPose): boolean {
  const near = (a: readonly number[], b: readonly number[]): boolean => a.every((n, i) => Math.abs(n - b[i]) < SAME_PLACE)
  return now.projection === pose.projection && near(now.position, pose.position) && near(now.target, pose.target) && Math.abs(now.zoom - pose.zoom) <= SAME_ZOOM * pose.zoom
}

/**
 * Whether the camera looks the same way from two poses: the stage's own framing keeps the way the camera
 * looks, a person's turn of the view does not. (The height only says a pose's scale, which is not asked.)
 */
function looksTheSameWay(a: CameraPose, b: CameraPose): boolean {
  const [one, other] = [poseToView(a, 1), poseToView(b, 1)]
  return a.projection === b.projection && Math.abs(one.azimuth - other.azimuth) < SAME_WAY && Math.abs(one.polar - other.polar) < SAME_WAY
}

/** What the example was framed over for the card: what the person has done since is held against it as the card goes. */
interface Framed {
  /** The pose the example opened on: the one that is put back. */
  pose: CameraPose
  diagram: string
  /** What undo takes back: an edit makes it another. */
  past: readonly unknown[]
  /** How many moves of the view the person had asked for (the wheel, a key, a zoom button, the view cube). */
  turns: number
}

/**
 * Whether the view is still the stage's to frame, as it was when the card asked: the person has not moved or
 * turned the view since. A fit of their own after a move of theirs is the stage's framing again and theirs all
 * the same: the count of their moves says so.
 */
function viewIsTheStages(framed: Framed, camera: CameraApi): boolean {
  return wheelTurnsMade() === framed.turns && framingIsAutomatic() && looksTheSameWay(camera.getPose(), framed.pose)
}

/**
 * What the card asks of the camera as it leaves the page, where it had the example framed for itself. Only of
 * the diagram it framed: another one that has come onto the stage since (another drawing, a diagram inside a
 * shape) is the stage's to frame, and stays so. After an edit of the drawing the person's hand is at work and
 * the view stays under it: a pan by nothing makes a view that is still the stage's theirs, since the stage
 * would else frame the drawing anew for the card that has gone, as it follows every card while the framing is
 * its own. Else the pose the example opened on is put back, where the view is still the stage's to frame.
 */
function giveViewBack(framed: Framed, camera: CameraApi): void {
  if (diagramOnStage() !== framed.diagram) return
  if (useDoc.getState().past !== framed.past) {
    if (framingIsAutomatic()) camera.panBy(0, 0, { animate: false })
  } else if (viewIsTheStages(framed, camera)) void camera.setPose(framed.pose, { animate: true })
}

/**
 * Room for the card over the first-run example. That example opens on a view of its own (`openingPose`), which
 * is not the stage's own framing: the stage follows no card that comes there, and the card would lie over the
 * top of the drawing. So once the camera rests on that view, everything is framed, ONCE in a page load: that
 * is the stage's own framing, which keeps the drawing clear of the card for as long as the person leaves the
 * view alone. A camera that rests elsewhere was moved by the person before the card could ask: nothing is
 * asked. When the card leaves the page it gives the view back (`giveViewBack`). Never on a person's own
 * drawing: there the view is theirs from the start.
 */
function useRoomOverFirstRun(firstRun: boolean): void {
  useEffect(() => {
    if (!firstRun || roomSettled) return
    let onPage = true
    let framed: Framed | null = null
    void (async () => {
      // The stage frames the drawing by itself, clear of the card, until the camera is placed: by the app's
      // start, on the view the example opens on, or by the person.
      const placed = (): boolean => bridge.camera !== null && !framingIsAutomatic()
      if (!(await until(() => !onPage || placed())) || !onPage) return
      await cameraRests(standing)
      const camera = bridge.camera
      if (!onPage || camera === null) return
      roomSettled = true
      const opening = openingPose()
      if (opening === null || !standsOn(camera.getPose(), opening)) return
      framed = { pose: opening, diagram: diagramOnStage(), past: useDoc.getState().past, turns: wheelTurnsMade() }
      camera.fit('all')
    })()
    return () => {
      onPage = false
      if (framed !== null && bridge.camera !== null) giveViewBack(framed, bridge.camera)
    }
  }, [firstRun])
}

export interface FirstRunCardProps {
  /** The card stands over the first-run example: the example is framed for it once. */
  firstRun: boolean
  title: string
  /** What the card says under its title. */
  text: ReactNode
  /** What marks the card as the one it is, for whoever looks for it on the page. */
  mark: Record<`data-${string}`, string>
  /** The card is on the page: the browser remembers that it was shown. */
  onAppear: () => void
  /** The card's buttons. */
  children: ReactNode
}

/**
 * The frame of a card of a first run, which the offer of tutorials and the card that says the app is agent
 * native share: where it stands (`OFFER_PLACING`), that it says so to the stage (Basic's too, for as long as it
 * is on the page), and the room over the first-run example. It hears no key and never takes the keyboard.
 */
export function FirstRunCard({ firstRun, title, text, mark, onAppear, children }: FirstRunCardProps) {
  const card = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const textId = useId()
  const place = usePlace(card, OFFER_PLACING)

  useEffect(() => onAppear(), [onAppear])
  useEffect(() => {
    standsAtFirstRun(true)
    return () => standsAtFirstRun(false)
  }, [])
  useRoomOverFirstRun(firstRun)

  return (
    <div
      ref={card}
      className="tutorial-card tutorial-offer"
      role="region"
      aria-labelledby={titleId}
      aria-describedby={textId}
      data-stage-bar=""
      {...mark}
      data-placed={place ? '' : undefined}
      style={place ? { left: place.left, top: place.top, width: place.width } : undefined}
    >
      <h2 id={titleId} className="tutorial-card__title">
        {title}
      </h2>
      <p id={textId} className="tutorial-offer__text">
        {text}
      </p>
      <div className="tutorial-card__foot">{children}</div>
    </div>
  )
}

export interface OfferProps {
  kind: OfferKind
  /** The card is on the page: the browser remembers that it was offered. */
  onAppear: () => void
  /** The card goes for good. */
  onGone: () => void
}

export default function Offer({ kind, onAppear, onGone }: OfferProps) {
  const offered = offeredDoor()
  const startCommand = `help.tutorial.${offered.id}`

  /** The offered tutorial starts: in this tab where it holds nothing of a person's, else in a tab beside. Where it is not offered, the list. */
  const start = (): void => {
    onGone()
    if (!runCommand(startCommand)) runCommand('help.tutorials')
  }

  const all = (): void => {
    onGone()
    runCommand('help.tutorials')
  }

  return (
    <FirstRunCard firstRun={kind === 'firstRun'} title={OFFER_TITLE} text={offerText(kind, offered)} mark={{ 'data-tutorial-offer': kind }} onAppear={onAppear}>
      <Button size="sm" variant="primary" data-tutorial-button="start" data-command={startCommand} onClick={start}>
        Start {offered.title}
      </Button>
      <Button size="sm" shortcut={shortcutLabel('help.tutorials')} data-tutorial-button="all" data-command="help.tutorials" onClick={all}>
        All tutorials
      </Button>
      <Button size="sm" data-tutorial-button="notNow" onClick={onGone}>
        Not now
      </Button>
    </FirstRunCard>
  )
}
