import { getCommand } from '../commands/registry'
import type { ID, Selection } from '../model/types'
import { hearEnds, onItsDrawing, play } from '../record/player'
import type { Replay } from '../record/player'
import { drawMark, holdsPointer, markAt } from '../record/pointerMark'
import { stateAt } from '../record/take'
import type { Take, TakeMoment } from '../record/take'
import { layerAt } from '../record/takeLayer'
import { selectedAt } from '../record/takeSelected'
import { bridge } from '../scene/bridge'
import { loadPlateFonts } from '../scene/factory/plate'
import { namesBegin } from '../scene/names'
import { standCorner } from '../scene/handles/crowding'
import { filmModelKeeps, filmModelLaid, filmModelMade } from '../scene/miniature/filmModelLaid'
import { picturesOnTheirWay } from '../scene/nodes/imageTextures'
import type { Hover } from '../store/canvasToolsHidden'
import type { FilmCardLaid } from '../store/filmCardLaid'
import { useUI } from '../store/uiStore'
import { MODES, RECORD_TAKE, RECORDINGS_COMMAND } from '../ui/modes/words'
import { NOTHING_RECORDED, SAVES_ON_ITS_DRAWING, STAGE_IS_HELD } from '../ui/record/recordWords'
import type { CaptureSession, PixelSize } from './capture'
import type { CardPhotos } from './cardPhoto'
import { downloadBlob, exportFileName } from './download'
import { cardAt, cardDrawer, someCard } from './filmCard'
import type { FilmCard } from './filmCard'
import { drawLabel, labelAt, someLabel } from './filmLabel'
import type { CommandSays, FilmLabel } from './filmLabel'
import { FORMAT_NAME, storyLimit } from './filmLimits'
import { hoverLaid } from './hoverLaid'
import type { HoverLaid } from './hoverLaid'
import type { VideoFormat, VideoPlan } from './video'
import { layersLaid } from './viewOut'

/**
 * The film of a take (../record/take.ts): an MP4, a GIF or a WebM of the canvas alone, drawn again from the take
 * and never captured while a person works. One maker for the three kinds: they differ in where the pictures go
 * (the sinks of ./video) and in how many there are in a second. For each picture of the film the take says what stood at that millisecond
 * (`stateAt`), the player of takes lays it on the stage on its loan of the drawing (../record/player.ts), and
 * the stage draws it with its frame loop stopped, as it draws every clip. So the same take gives the same
 * pictures every time, at any speed of the machine (the encoder may write them as other bytes), and the film
 * holds what a picture of the stage holds: no handle, no bar and, unless it is asked for, no grid.
 *
 * THE TOOLS OF THE CANVAS ARE SHOWN WHERE THEY ARE ASKED FOR. With `canvasTools` the store says, for as long as
 * the pictures are drawn, that this film shows them (../store/canvasToolsHidden.ts): from before the first moment
 * that a sink sees to whatever ends the film. The grid reads it: the film then shows the grid in the parts of the
 * take in which the drawing showed its grid, as the canvas draws it. And for each picture the film lays what the
 * take held selected at that millisecond in a field of its own (`filmSelection`), which the outline of a shape
 * and the handles read: the selection of the person is never written by a film and is in no picture of it.
 * The handles of the loop that the film laid as picked read the same store at rest, and the view cube reads it
 * for the pictures of the 3D view (../scene/stage/cubeShown.ts): the film lays nothing more for either.
 * The connection dots stand at rest round the one shape that the film laid as selected and round the shape that
 * it laid as under the pointer (../scene/interaction/view/ConnectionDots.tsx): they read those two fields and
 * place themselves as each picture is drawn, so the stage is drawn no more often for them.
 * The layer that was in hand is laid in a field of its own too (`filmLayerId`): its sheet is drawn with the wide
 * frame and the stronger wash that it had on the screen (../scene/stage/sheets/surface.ts, `layerDrawnInHand`). A
 * take that does not say which layer was in hand shows every sheet alike.
 * In a picture of the 3D view a laid shape wears what stands beside it, the move arrows and the handle of its
 * height, at the corner that the camera of that picture gives: where the camera comes to another corner than at
 * the picture before, the page takes a turn and the stage is drawn once more for that picture (`besideStands`).
 *
 * WHAT THE POINTER DID IS SHOWN WHERE IT IS ASKED FOR. With `hover` the store says so in a flag of its own
 * (`filmShowsHover`): the shape and the connector that were under the pointer wear their highlight and the loop
 * that lit up under the resting pointer is lit, with the ring of its home. The film lays the whole entry of the
 * take (`filmHover`) where the hover or the tools are asked for, and each mark on the stage asks the flag that it
 * belongs to (../store/canvasToolsHidden.ts): a hover that came or went costs one drawing. While the card of a
 * shape stands the dots run along its connectors by the clock of the take (./hoverLaid.ts). And where the pointer
 * rested on a shape or a connector until its card came, the film shows that card from when it came until it went, as
 * the take noted it (./filmCard.ts).
 * Where the small 3D model stood over a shape with a diagram inside, the stage draws it as it stood
 * (../scene/miniature/FilmMiniature.tsx). The first picture that shows one waits until it is made, and where it
 * cannot be made the film goes on without it.
 * The card is that of the app itself: the film lays it (`filmCard`), it stands on the page unseen, and the film draws
 * a photograph of it (./cardPhoto.ts), and over it the dots of its small map at the beat of those on the stage
 * (./mapDots.ts). Where this browser makes none, or one is refused, the film draws the head of
 * the card in its place, its name and its kind (./filmCard.ts): no film fails for its card.
 *
 * THE POINTER, THE LABEL AND THE CARD ARE DRAWN ON A COPY. Where the pointer is asked for and the take holds where
 * a hand moved it, or labels are asked for and the take says one (./filmLabel.ts), or the hover is
 * asked for and a card stood in the take, each picture is copied to a canvas of the film's own, the label of the
 * take at that millisecond is drawn on the copy, then its card and over both the arrow
 * (../record/pointerMark.ts), and the sink reads the copy. The stage is never drawn on. The arrow and the card are
 * as large beside the drawing as they were on the screen, in every size of the film. A label and a card are written
 * in the letters of the plates of the stage, which are loaded before the film waits for the stage. A label says the
 * phase that held the stage and, for as long as it takes to read, the title of a command that was chosen, as
 * the table of commands of this app has it at the saving (`commandSaid`).
 *
 * THE DATA FLOW IS THE TAKE'S. With each picture the player asks of the flow what the take was asked by that
 * millisecond, and the time of the picture then steps it, the frame loop stopped: every film of a take holds
 * the same packets, as they flowed, and the flow of the person is theirs again with the drawing.
 *
 * THE DRAWING IS THE PLAYER'S LOAN. Everything that ends a replay ends the film: its end, `signal`, a key or a
 * press anywhere on the page, a move between diagrams, another drawing that comes, an error. Whichever it is, the capture
 * ends, the drawing is the person's again as the player gives it back, and no file is made of a film that was
 * not drawn to its last picture.
 *
 * IT HEARS FROM THE TURN IT IS ASKED FOR. Before the loan the film waits: for the encoder, for another capture,
 * for a diagram that moves. What ends a replay stops the film in that time too and is spent as the player
 * spends it (`hearEnds`), so a key that was meant for the film never works on the drawing.
 *
 * A GIF TAKES ITS COLOURS FROM THE WHOLE TAKE. Before its first picture the stage shows moments all along the
 * take, the last one its end, and the sink learns its colours from them: a take that begins on an empty canvas
 * still has the colours of what came later. No time of the flow passes in those moments, and the first picture
 * starts the flow of the take from the press anew: the film holds the packets of a film that learnt nothing.
 * In a film that shows labels the last of those moments holds the panel of one, whether the take says one
 * there or not, and in a film that shows cards one of them holds a card: their colours are colours of the film.
 *
 * A SHAPE STANDS WITH ITS PICTURE. The picture of an image shape comes after the shape: the stage answers the
 * shape in a frame, the browser reads the picture, and it is drawn at its turn, in a frame again
 * (../scene/nodes/NodePicture.tsx). A picture of the film in which a drawing came, and a moment that a GIF
 * learns from, draw the stage again until no shape waits for a picture that it will draw, three seconds at the
 * most; no time of the flow passes. A film of a drawing without pictures waits for nothing. Where a picture
 * does not come in that time the film is made without it, as the stage shows it then.
 *
 * The plan is pure. What encodes and what captures is asked for when a film is made, not when this file is read.
 */

/** The kinds of file a take is saved as, in the order they are offered: the first is the one that slides take. */
export const TAKE_KINDS = ['mp4', 'gif', 'webm'] as const satisfies readonly VideoFormat[]

/** The sizes of a film: the shape of the canvas, or Full HD with all that the canvas showed inside it. */
export const TAKE_SIZES = ['recorded', 'fullHd'] as const
export type TakeFilmSize = (typeof TAKE_SIZES)[number]

/**
 * What a person chooses of a film: its kind of file, its size, whether it shows what the pointer did (the
 * highlight, the lit loop, the card), whether it shows the pointer itself, whether it shows the tools that lie in
 * the canvas (the grid) and whether it writes labels (the name of the phase that held the stage, the title of a
 * command that was chosen); where one of the four is not said it does not.
 */
export interface TakeFilmChoice {
  readonly kind: VideoFormat
  readonly size: TakeFilmSize
  readonly hover?: boolean
  readonly pointer?: boolean
  readonly canvasTools?: boolean
  readonly labels?: boolean
}

/** The film until something else is chosen. */
export const TAKE_FILM_FIRST: TakeFilmChoice = { kind: 'mp4', size: 'recorded' }

/**
 * A film of a take: its pictures a second (the rate a take is recorded at; a GIF has half), the longest side
 * of a film in the shape of the canvas, its least side, and Full HD.
 */
export const TAKE_FILM = { fps: 30, gifFps: 15, side: 1920, least: 16, fullHd: { width: 1920, height: 1080 } } as const

/** What is said of a take that is longer than a film of this kind may be. A GIF is short: the sentence names the kind that is not. */
export function takeTooLong(kind: VideoFormat): string {
  const minutes = storyLimit(kind) / 60
  const refused = `A take of more than ${minutes === 1 ? 'one minute' : `${minutes} minutes`} cannot be saved as ${FORMAT_NAME[kind]}.`
  return kind === 'gif' ? `${refused} Save it as ${FORMAT_NAME.mp4}.` : refused
}

/** The canvas in drawn pixels, as a film of it is planned; null before the stage stands. */
export function canvasPixels(): PixelSize | null {
  const root = bridge.root
  if (!root) return null
  const dpr = root.viewport.dpr || 1
  return { width: root.size.width * dpr, height: root.size.height * dpr }
}

export interface TakeFilmPlan extends PixelSize {
  readonly kind: VideoFormat
  readonly fps: number
  readonly frames: number
}

/**
 * Why a take of this length, in milliseconds, is no film of this kind, as a sentence; null where it is one. A
 * take is held to the bound of its kind by its whole milliseconds: the part of a length under one millisecond
 * does not count, so a take of 1,800 pictures that a script made, each a hair more than a thirtieth of a second,
 * is a GIF of one minute. It is never cut to fit.
 */
export function takeRefused(length: number, kind: VideoFormat = TAKE_FILM_FIRST.kind): string | null {
  if (!(length > 0)) return NOTHING_RECORDED
  return Math.floor(length) > storyLimit(kind) * 1000 ? takeTooLong(kind) : null
}

/**
 * The film of a take of `length` milliseconds on a canvas of this size in drawn pixels. As recorded it has the
 * shape of the canvas, never larger than it, its longest side `TAKE_FILM.side` at the most and both sides even;
 * in Full HD it is 1920 by 1080 whatever the canvas. One picture for each thirtieth of a second of the take, for
 * each fifteenth in a GIF.
 */
export function planTakeFilm(length: number, canvas: PixelSize, { kind, size }: TakeFilmChoice = TAKE_FILM_FIRST): TakeFilmPlan {
  const fps = kind === 'gif' ? TAKE_FILM.gifFps : TAKE_FILM.fps
  const timed = { kind, fps, frames: Math.max(1, Math.round((length / 1000) * fps)) }
  if (size === 'fullHd') return { ...TAKE_FILM.fullHd, ...timed }
  const scale = Math.min(1, TAKE_FILM.side / Math.max(canvas.width, canvas.height, 1))
  const even = (side: number): number => Math.max(TAKE_FILM.least, 2 * Math.floor((side * scale) / 2))
  return { width: even(canvas.width), height: even(canvas.height), ...timed }
}

/** The millisecond of the take that the picture `index` of its film shows. */
export function frameMs(plan: TakeFilmPlan, index: number): number {
  return (index * 1000) / plan.fps
}

/**
 * The millisecond of a take of `length` that the sink of a film learns its colours from as the moment `index`
 * of `count`: in rising order from the press, the last one the end of the take.
 */
export function learnMs(length: number, index: number, count: number): number {
  return count > 1 ? (length * index) / (count - 1) : 0
}

/**
 * The milliseconds of a take that the sink of a film learns its colours from, in rising order (`learnMs`). Where a
 * card comes at `card` the moment nearest to it is that one, never the first and never the end: a card may stand
 * for less than lies between two moments, and its colours are colours of the film.
 */
export function learnsAt(length: number, count: number, card: number | null): number[] {
  const moments = Array.from({ length: count }, (_, index) => learnMs(length, index, count))
  if (card === null || count < 3) return moments
  const near = moments.slice(1, -1).reduce((best, ms, at) => (Math.abs(ms - card) < Math.abs(moments[best] - card) ? at + 1 : best), 1)
  return moments.map((ms, at) => (at === near ? card : ms))
}

/**
 * How a film of this size holds the stage, both in pixels: how many pixels of the film one pixel of the screen
 * is, and where the corner of the box of the stage lies in the film. All that the stage showed is inside the
 * film, in its middle, as the capture lays it (`containScale` of ./capture).
 */
export function stageInFilm(film: PixelSize, stage: PixelSize): { scale: number; left: number; top: number } {
  const scale = Math.min(film.width / stage.width, film.height / stage.height)
  return { scale, left: (film.width - stage.width * scale) / 2, top: (film.height - stage.height * scale) / 2 }
}

/** Said where this browser gives no canvas to copy the pictures of a film to: of a film that shows the pointer, and of one that writes labels alone. */
export const NO_COPY_FOR_POINTER = 'This browser cannot draw the pointer into a film. Turn off Pointer and save again.'
export const NO_COPY_FOR_LABEL = 'This browser cannot write words into a film. Turn off the tick that writes them and save again.'

/**
 * The command that cancels what is in hand or clears the selection, and the one that opens the list of commands,
 * by their ids (../commands/defs/tools.ts, `FIND_A_COMMAND` of ../commands/defs/help.ts). The files of the
 * commands are not read here: they read the take, which reads this file.
 */
const CANCELS = 'tool.cancel'
const OPENS_THE_LIST = 'help.palette'

/**
 * The commands of which a label says nothing though a person can choose them: the two of Record itself, since a
 * film says what was done to the drawing; the one that cancels; and the one that opens the list of commands,
 * since the row that is chosen there follows it and is said.
 */
const saysNothing = (id: string): boolean => id === MODES.record.command || id === RECORD_TAKE.command || id === RECORDINGS_COMMAND.command || id === CANCELS || id === OPENS_THE_LIST

/**
 * What a label says of a command: its title and its group as the table of commands has them now. Null for an id
 * that the table does not know, for a hidden command, whose title is no word for a film, and for those of
 * `saysNothing`.
 */
export const commandSaid: CommandSays = (id) => {
  const command = getCommand(id)
  return !command || command.hidden || saysNothing(id) ? null : { title: command.title, group: command.group }
}

/** What a film draws over its pictures: the arrow of the pointer, the labels of a take that says one, and the cards of a take in which one stood; `label` and `card` are each one of them. */
interface DrawnOver {
  readonly pointer: boolean
  readonly label: FilmLabel | null
  readonly card: FilmCard | null
}

/**
 * The pictures of a film with what is drawn over them: a canvas of the size of the film, which the sink reads in
 * place of the stage's. `copy` lays on it the picture that the stage's canvas holds, whole, over it the label of
 * the take at `ms`, then its card and over both the mark of the pointer. With `learns` a moment that says no label
 * or has no card holds one all the same: a sink that learns its colours from the copy learns those of both.
 * `stage`: the size of the stage on the screen. `photos`: the photographs of the cards, with none where every card
 * is the small one; a card of which there is no photograph is the small one too. `mapBeat`: how the dots of the
 * small map in a photograph stand.
 */
function picturesDrawnOver(take: Take, drawn: HTMLCanvasElement, film: PixelSize, stage: PixelSize, onTop: DrawnOver, photos: CardPhotos | null, mapBeat: HoverLaid['mapBeat']): { canvas: HTMLCanvasElement; copy: (ms: number, learns?: boolean) => void } {
  const canvas = document.createElement('canvas')
  canvas.width = film.width
  canvas.height = film.height
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error(onTop.pointer ? NO_COPY_FOR_POINTER : NO_COPY_FOR_LABEL)
  const held = stageInFilm(film, stage)
  const { scale, left, top } = held
  const drawSmall = cardDrawer(stage, held)
  /** The small card keeps off the small model where no label is written, and there is none while that is in hand. */
  const drawCard: typeof drawSmall = (to, card, at, label) => {
    const [model] = filmModelKeeps()
    const keptOff = label ?? (model ? { left: left + model.x * scale, top: top + model.y * scale, width: model.width * scale, height: model.height * scale } : null)
    if (!filmModelLaid()?.inHand) drawSmall(to, card, at, keptOff)
  }
  return {
    canvas,
    copy(ms, learns = false) {
      // The picture takes the place of the last one, its clear pixels too; the label, the card and the mark are laid over it.
      pen.globalCompositeOperation = 'copy'
      pen.drawImage(drawn, 0, 0, film.width, film.height)
      pen.globalCompositeOperation = 'source-over'
      const label = onTop.label && drawLabel(pen, labelAt(take, ms, commandSaid) ?? (learns ? onTop.label : null), film)
      const at = onTop.pointer || onTop.card ? markAt(take, ms) : null
      if (onTop.card && !photos?.draw(pen, held, mapBeat(ms))) drawCard(pen, cardAt(take, ms) ?? (learns && !photos ? onTop.card : null), at, label)
      const mark = onTop.pointer ? at : null
      if (mark) drawMark(pen, mark.ring, left + mark.x * stage.width * scale, top + mark.y * stage.height * scale, scale)
    },
  }
}

/** The photographer of the cards of a film; null where this browser makes no photograph of a card: the film is made all the same, with the small card. */
async function photosOfCards(stage: HTMLElement, scale: number, signal: AbortSignal): Promise<CardPhotos | null> {
  try {
    const { cardPhotos } = await import('./cardPhoto')
    return await cardPhotos(stage, scale, signal)
  } catch {
    return null
  }
}

export interface FilmHears extends Partial<TakeFilmChoice> {
  /** Told how far the film is, from 0 to 1. */
  progress?: (fraction: number) => void
  /** Aborting it stops the film, which then rejects with an `AbortError`. */
  signal?: AbortSignal
}

/** Longest a picture waits for the names of the shapes that came in it. */
const NAMES_PATIENCE = 600

/**
 * How a picture of a film waits for the pictures of the stage that came in it: it looks every `step`
 * milliseconds, `looks` times at the most, which is three seconds. At each look `passes` seconds of the time of
 * the stage pass: a stage begins to draw few heavy pictures in one moment of its time, and the next has its
 * turn in a later one. A data flow moves by no pixel in all the looks together.
 */
const PICTURES_PATIENCE = { step: 30, looks: 100, passes: 1e-6 } as const

/** What one picture of a film shows that may have come with it. */
export interface Shown {
  readonly state: TakeMoment['state']
  readonly look: TakeMoment['look']
  /** What is selected; null in a film that shows none. */
  readonly selected: Selection | null
  /** What is under the pointer, and the picked loop; null in a film that shows none. */
  readonly hover: Hover | null
  /** The card laid on the page; null in a film whose cards are the small ones. */
  readonly card: FilmCardLaid | null
  /** The layer in hand; null in a film that shows none. */
  readonly layer: ID | null
}

/**
 * Whether something came with this picture: it is the first, or it shows another thing than the one before. The
 * outline, the handles, the ring and the frame of what came stand a frame later, so such a picture is drawn again
 * before it is kept.
 */
export const cameWith = (now: Shown, before: Shown | null): boolean => before === null || (Object.keys(now) as Array<keyof Shown>).some((what) => now[what] !== before[what])

/** What a plan says of a camera that moves, in degrees; the sink of a GIF reads it to know that the first picture does not hold every colour. */
const CAMERA_MOVES = 1

/**
 * The plan as the sink reads it: the drawing's own background, nothing of a run. A GIF is told that the camera
 * moves, as the camera of a take may and as its drawing does.
 */
function asClip(plan: TakeFilmPlan): VideoPlan {
  return { ...plan, format: plan.kind, duration: plan.frames / plan.fps, orbit: plan.kind === 'gif' ? CAMERA_MOVES : 0, flow: false, spread: false, dive: false, background: 'document', quality: 'high', playback: null, run: true }
}

/**
 * Makes the film of `take` in the kind and size asked for (an MP4 as recorded where nothing is said): one video
 * track and no sound, or a GIF that loops. With `pointer` it shows the pointer of the take as a drawn arrow, with
 * a ring at a press; a take that holds no pointer gives the film that it gives without. With `hover` it shows
 * the highlight of the shape or the connector that was under the pointer, the loop that lit up with the ring of
 * its shape, the card of what the pointer rested on, and while the card of a shape stands the dots
 * that run along its connectors. With `canvasTools` it
 * shows the grid where the drawing of the take showed its grid, the outline and the handles of what the take
 * held selected, the picked loop in the colour of a selection with the ring of its shape and its handles, the
 * connection dots of the shape under the pointer, and in the pictures of the 3D view the frame of the layer that
 * was in hand and the view cube, in the corner of the stage as the film holds it. With `labels` it writes, on a panel at the bottom of each picture in which a phase held the
 * stage, the name of that phase and its place among the phases, and in the pictures after a command was chosen
 * the title of that command and its group; a take that says no label gives the film that it gives without. Rejects with a sentence where the take is no film of that kind, where
 * this browser cannot write the kind, where another drawing has taken the stage since the press or
 * where a drag or an export holds the drawing (nothing is touched in any of these); with an `AbortError` where
 * it was ended before its last picture; with the error itself where the encoder or the capture failed. The
 * drawing, its steps of Undo, its mark, the view and the selection are the person's again in every case.
 * A take that is no film of the kind, by its length or for having none, is of whoever asked: that rejection
 * bears the `status` 400, by which a server answers it. Every other rejection is of the page and bears none.
 */
export async function filmTake(take: Take, { kind = TAKE_FILM_FIRST.kind, size = TAKE_FILM_FIRST.size, hover: hovers = false, pointer = false, canvasTools = false, labels = false, progress, signal }: FilmHears = {}): Promise<Blob> {
  const refused = takeRefused(take.length, kind)
  if (refused) throw Object.assign(new Error(refused), { status: 400 })
  const onTop: DrawnOver = { pointer: pointer && holdsPointer(take), label: labels ? someLabel(take, commandSaid) : null, card: hovers ? someCard(take) : null }
  const over = new AbortController()
  const stop = (): void => over.abort()
  if (signal?.aborted) stop()
  signal?.addEventListener('abort', stop)
  // No button is spared, before the loan as on it: a key or a press anywhere on the page ends the film, on its
  // own button too.
  const unhear = hearEnds(stop)
  try {
    const [video, capture] = await Promise.all([import('./video'), import('./capture')])
    if (!(await video.canRecord(kind))) throw new Error(video.cannotRecordMessage(kind))
    // A pen that is asked for letters which the page has not used yet writes in others, without a word.
    if (onTop.label || onTop.card) await loadPlateFonts()

    return await capture.withCaptureLock(async () => {
      over.signal.throwIfAborted()
      await capture.whenDiagramIsSteady(over.signal)
      const root = bridge.root
      const pixels = canvasPixels()
      if (!root || !pixels) throw new Error(STAGE_IS_HELD)
      const plan = planTakeFilm(take.length, pixels, { kind, size })
      // Made first: a browser that cannot encode this size says so before the stage is touched.
      const photos = onTop.card && (await photosOfCards(root.gl.domElement, stageInFilm(plan, root.size).scale, over.signal))
      const hoverOnStage = hoverLaid(take, hovers, photos && { arrow: onTop.pointer })
      const layers = layersLaid(take)
      const marked = onTop.pointer || onTop.label || onTop.card ? picturesDrawnOver(take, root.gl.domElement, plan, root.size, onTop, photos, hoverOnStage.mapBeat) : null
      const canvas = marked?.canvas ?? root.gl.domElement
      const sink = kind === 'gif' ? await video.createGifSink(canvas, asClip(plan)) : await video.createVideoSink(canvas, asClip(plan), kind)
      let session: CaptureSession | null = null
      let replay: Replay | null = null
      /**
       * The capture ends, then the loan; the flag of a capture is off as before the film (the capture found it
       * set by the loan, and sets it so again as it ends), and no later capture shows the tools of the canvas,
       * a hover, a card, a selection or a layer in hand of this film.
       */
      const back = (): void => {
        session?.end()
        replay?.end()
        const ui = useUI.getState()
        if (ui.exporting) ui.setExporting(false)
        if (ui.filmShowsTools || ui.filmShowsHover || ui.filmSelection || ui.filmLayerId) useUI.setState({ filmShowsTools: false, filmShowsHover: false, filmSelection: null, filmLayerId: null })
        hoverOnStage.back()
        layers?.back()
      }
      try {
        over.signal.throwIfAborted()
        // Asked here, after every wait: the film begins on the drawing that stands on the stage now.
        if (!onItsDrawing(take)) throw new Error(SAVES_ON_ITS_DRAWING)
        // The player hears from here. Whatever ends the loan ends the film, and the stage is whole in the same turn.
        unhear()
        const loan = play(take, { stepped: true, ended: () => (stop(), back()) })
        if (!loan) throw new Error(STAGE_IS_HELD)
        replay = loan
        // Before the first picture that the stage draws: a GIF learns the colours of the tools and of a hover with the rest.
        if (canvasTools || hovers) useUI.setState({ filmShowsTools: canvasTools, filmShowsHover: hovers })
        try {
          const stage = await capture.beginCapture({ width: plan.width, height: plan.height })
          session = stage
          over.signal.throwIfAborted()
          if (stage.width !== plan.width || stage.height !== plan.height) {
            throw new Error(`The graphics card cannot draw a picture of ${plan.width} × ${plan.height} pixels.`)
          }
          /** What the picture before showed; null before the first. */
          let last: Shown | null = null
          /** The small model of the picture before, by the millisecond at which it came. */
          let lastModel: number | null = null
          /** Whether this film still waits for pictures: no longer once one did not come in its time. */
          let patient = true
          /** The corner beside a shape that the camera of the stage gives now (../scene/handles/crowding.ts); none on a stage with no camera. */
          const cornerNow = (): string => (bridge.root?.camera ? standCorner() : '')
          /** The corner that the camera gave after the last drawing of the picture before, and before the first picture as the stage stands. */
          let lastCorner = cornerNow()
          /**
           * What stands beside a laid shape stands at the corner that the camera gives. The handles learn a new
           * corner in a frame and stand at it once React has drawn again, so where the camera of this picture gives
           * another corner than that of the picture before, in a picture of the 3D view that lays a shape as
           * selected, the page takes a turn and the stage is drawn once more. No time of the flow passes.
           */
          const besideStands = async (selected: Selection | null): Promise<void> => {
            const corner = cornerNow()
            const passed = corner !== lastCorner
            lastCorner = corner
            if (!passed || !selected?.nodeIds.length || useUI.getState().viewMode !== '3d') return
            await video.breathe()
            over.signal.throwIfAborted()
            stage.render(0)
          }
          /**
           * Resolves once no shape of the stage waits for a picture that it will draw: at once where none does,
           * which is nearly always. At each look the stage is drawn, since it answers a shape and gives a picture
           * its turn in a frame, and the page takes a turn, in which the shape is handed what the frame brought.
           * A picture that does not come in its time is waited for no longer, by no later picture of this film.
           */
          const picturesCome = async (): Promise<void> => {
            for (let looks = 0; patient && bridge.root && picturesOnTheirWay(bridge.root.scene); looks++) {
              if (looks === PICTURES_PATIENCE.looks) {
                patient = false
                return
              }
              await new Promise((resolve) => setTimeout(resolve, PICTURES_PATIENCE.step))
              over.signal.throwIfAborted()
              stage.render(PICTURES_PATIENCE.passes)
              await video.breathe()
              over.signal.throwIfAborted()
            }
          }
          /**
           * The stage shows the take at `ms` and is drawn, and `seconds` of the data flow pass with the picture;
           * with `anew` the flow starts at the press again first. No task is awaited after the last drawing: the
           * canvas keeps its picture only until the task ends, and whoever asked takes the picture in the same task.
           */
          const draw = async (ms: number, seconds: number, anew = false): Promise<void> => {
            const moment = stateAt(take, ms)
            loan.at(ms, anew)
            layers?.at(ms)
            // The film lays its own field: what the person points at and the loop that they picked are never written here.
            const hover = hovers || canvasTools ? hoverOnStage.at(ms) : null
            const selected = canvasTools && take.selection ? selectedAt(take, ms) : null
            const layer = canvasTools ? layerAt(take, ms) : null
            const card = useUI.getState().filmCard
            const shown: Shown = { state: moment.state, look: moment.look, selected, hover, card, layer }
            const came = cameWith(shown, last)
            last = shown
            if (selected && useUI.getState().filmSelection !== selected) useUI.setState({ filmSelection: selected })
            if (useUI.getState().filmLayerId !== layer) useUI.setState({ filmLayerId: layer })
            // React commits what the state brought, and the page takes a press or a key.
            await video.breathe()
            over.signal.throwIfAborted()
            const model = filmModelLaid()?.came ?? null
            if (model !== lastModel) await filmModelMade()
            lastModel = model
            over.signal.throwIfAborted()
            // The one step of the data flow for this picture; the pictures below that wait for names step nothing.
            stage.render(seconds)
            if (!came) return besideStands(selected)
            // A state or a way of looking came with this picture: the camera follows a way of looking a frame
            // later, and the pictures and the names of the shapes that came are there before the picture is kept.
            loan.at(ms)
            await picturesCome()
            const deadline = performance.now() + NAMES_PATIENCE
            while (bridge.root && capture.textBeingLaidOut(bridge.root.scene) && performance.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 30))
              over.signal.throwIfAborted()
              stage.render(0)
            }
            over.signal.throwIfAborted()
            stage.render(0)
            await besideStands(selected)
            if (!photos) return
            // The card says what the state that came says. Without one the photographer forgets the last. The page takes turns in it, so the stage is drawn once more.
            await photos.look(card)
            over.signal.throwIfAborted()
            if (card) stage.render(0)
          }
          /** The picture that was just drawn follows on none: it is drawn once more with its names as on a view at rest. */
          const drawAsFirst = (): void => {
            namesBegin()
            stage.render(0)
          }
          for (const [moment, ms] of learnsAt(take.length, sink.samples, photos && onTop.card ? onTop.card.came : null).entries()) {
            await draw(ms, 0)
            drawAsFirst()
            marked?.copy(ms, moment === sink.samples - 1)
            sink.learn()
          }
          for (let index = 0; index < plan.frames; index++) {
            const ms = frameMs(plan, index)
            await draw(ms, 1 / plan.fps, index === 0 && sink.samples > 0)
            if (index === 0) drawAsFirst()
            marked?.copy(ms)
            await sink.add(index)
            progress?.(((index + 1) / plan.frames) * 0.96)
          }
        } finally {
          back()
        }
        // Every picture is kept: what ends the loan from here on ends no film.
        const film = await sink.finish()
        progress?.(1)
        return film
      } catch (error) {
        await sink.cancel().catch(() => undefined)
        throw error
      }
    })
  } finally {
    unhear()
    signal?.removeEventListener('abort', stop)
  }
}

/** True of what `filmTake` rejects with where the film was ended before its last picture. */
export function filmWasEnded(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
}

/**
 * Save: the film of `take` is made and handed to the browser as a download named after the drawing, with the
 * ending of its kind. Where
 * `signal` was aborted while the file was finished, after the last picture, nothing is handed over: it rejects
 * as a film that was ended.
 */
export async function saveTakeFilm(take: Take, drawing: string, hears: FilmHears = {}): Promise<void> {
  const film = await filmTake(take, hears)
  hears.signal?.throwIfAborted()
  downloadBlob(film, exportFileName(drawing, hears.kind ?? TAKE_FILM_FIRST.kind))
}
