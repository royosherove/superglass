import { hoverRunsBy } from '../hoverFlow/clock'
import { isLargeDrawing } from '../hoverFlow/large'
import { BEAT_MS, phaseAt } from '../hoverFlow/pace'
import { shapeIn } from '../model/neighbours'
import type { ID } from '../model/types'
import { countAt } from '../record/take'
import type { Take } from '../record/take'
import { hoverAt } from '../record/takeHover'
import { useSim } from '../sim/simStore'
import type { Hover } from '../store/canvasToolsHidden'
import { endFilmModels, layFilmModel } from '../scene/miniature/filmModelLaid'
import type { FilmCardLaid } from '../store/filmCardLaid'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { pageFlow } from '../ui/neighbours/flowPlace'
import { hasMap } from '../ui/neighbours/hasMap'
import { ARROW_ROOM, cardAt } from './filmCard'
import type { FilmCard } from './filmCard'
import { modelAt } from './filmModel'
import type { MapBeat } from './mapDots'

/**
 * What the pointer did, laid on the stage for one millisecond of a take: the entry of the hover, which the marks
 * of the canvas read (../store/canvasToolsHidden.ts), and the dots that run along the connectors of the shape
 * whose card stands. The dots are the live ones (../scene/hoverFlow/HoverFlow.tsx) under the clock of the take:
 * they run from the millisecond at which the card came, as beside a person, so a millisecond of a take has its
 * dots at one place however often and at whatever pace it is drawn, on the stage and in the small map of the card
 * alike (`mapBeat`). They run for as long as the card stands. They move also where the computer that
 * draws asks for less motion: the video is for others. While the data flow plays there are none, and on a large
 * drawing arrowheads stand in their place, as at work.
 *
 * THE CARD ITSELF IS LAID WHERE IT IS ASKED FOR: the item, how it stood, where the pointer rested and the theme of
 * the take (../store/filmCardLaid.ts). The card of the app then stands on the page for it, unseen, and asks nothing
 * of the person at the page. The neighbour that the hand pointed at in the small map of the card is a part of the
 * card: its tile is lit (../ui/neighbours/NeighbourMap.tsx) and the marker stands over it on the stage
 * (../scene/hereMarker/bearing.ts). A take that notes no card names none.
 *
 * THE SMALL 3D MODEL over a shape with a diagram inside is laid with the dots (./filmModel.ts says which stands, the
 * stage draws it: ../scene/miniature/FilmMiniature.tsx). While it is in hand no card stands, as at work.
 *
 * Whoever lays has the stage on loan with the drawing and the flow of that millisecond on it. What was laid is
 * taken back whole: no entry, no card, no dots, no model, and the clock of the page. A card that a person then has up tells the
 * place of the page anew what holds for them (../ui/neighbours/useHoverFlow.ts).
 */
export interface HoverLaid {
  /** Lays what the take held `ms` after the press and answers the entry; null for a take that holds no hover and no card. */
  at: (ms: number) => Hover | null
  /** How the dots in the small map of the card stand at `ms`, which is laid: at the beat of those on the stage; null where none run. */
  mapBeat: (ms: number) => MapBeat | null
  /** Takes back what was laid; nothing where nothing is. */
  back: () => void
}

/** The shape whose dots run while this card stands, and since when; null where it is no card of a shape with connectors to show. */
function dotsOf(card: FilmCard | null): { shape: ID; since: number } | null {
  if (!card || !('node' in card.item) || !hasMap(useDoc.getState().doc, card.item.node)) return null
  return { shape: card.item.node, since: card.came }
}

/** The neighbour that the hand pointed at in this card at `ms`, and whether it has pointed at one since the card came. A shape that the drawing of the moment does not have is none. */
function pointedAtIn(take: Take, card: FilmCard, ms: number): Pick<FilmCardLaid, 'neighbour' | 'viewMayBeOut'> {
  const track = take.card ?? []
  const since = track.slice(countAt(track, card.came - 1), countAt(track, ms))
  const neighbour = since.at(-1)?.is?.neighbour ?? null
  return {
    neighbour: neighbour !== null && shapeIn(useDoc.getState().doc.nodes, neighbour) ? neighbour : null,
    viewMayBeOut: since.some(({ is }) => is !== null && is.neighbour !== null),
  }
}

/**
 * Lays the hover of `take`, with the dots where `dots` says so: a film that shows the tools of the canvas alone
 * needs the entry and no dots. With `cards` the card is laid too, and `cards.arrow` says whether the arrow of the
 * pointer is drawn, which the card then keeps off. `onPage`: a person looks at the take on the page itself, where the
 * card is seen, and `onPage.lessMotion` says whether they ask for less motion: arrowheads stand still for them.
 */
export function hoverLaid(take: Take, dots: boolean, cards: { arrow: boolean } | null = null, onPage: { lessMotion: boolean } | null = null): HoverLaid {
  let laid = false
  /** Since when the dots that are told run; null while none are. */
  let runSince: number | null = null

  /** The card at this moment as the page is told it: one card is one object for as long as it stands and the hand points at the same neighbour in it. */
  function layCard(card: FilmCard | null, ms: number): void {
    const laid = useUI.getState().filmCard
    const pointed = card && pointedAtIn(take, card, ms)
    if (card?.came === laid?.came && pointed?.neighbour === laid?.neighbour && pointed?.viewMayBeOut === laid?.viewMayBeOut) return
    const next: FilmCardLaid | null = card && pointed && {
      item: card.item,
      came: card.came,
      stands: card.stands,
      pointer: { x: card.at.x, y: card.at.y },
      ...pointed,
      arrow: cards?.arrow ? ARROW_ROOM : null,
      theme: take.head?.theme ?? useUI.getState().theme,
      seen: onPage !== null,
    }
    useUI.setState({ filmCard: next })
  }

  function tellDots(ms: number, card: FilmCard | null): void {
    hoverRunsBy(ms)
    pageFlow.tellLessMotion(onPage?.lessMotion ?? false)
    pageFlow.tellLarge(isLargeDrawing(useDoc.getState().doc))
    pageFlow.tellPlaying(useSim.getState().playing)
    const run = dotsOf(card)
    // The place keeps the moment of a shape that it is told twice: another card of the same shape begins anew.
    if (run?.since !== runSince) pageFlow.tellShown(null)
    runSince = run?.since ?? null
    if (!run) return
    hoverRunsBy(run.since)
    pageFlow.tellShown({ shape: run.shape })
    hoverRunsBy(ms)
  }

  return {
    at(ms) {
      if (!take.hover && !take.card) return null
      laid = true
      const entry = hoverAt(take, ms)
      if (useUI.getState().filmHover !== entry) useUI.setState({ filmHover: entry })
      const model = dots ? modelAt(take, ms) : null
      layFilmModel(model)
      const card = (dots || cards) && !model?.inHand ? cardAt(take, ms) : null
      if (cards) layCard(card, ms)
      if (dots) tellDots(ms, card)
      return entry
    },
    mapBeat(ms) {
      const flowing = laid && dots ? pageFlow.flowingNow() : null
      if (!flowing) return null
      return flowing.travel ? { phase: phaseAt(ms, flowing.since), back: Math.floor((ms - flowing.since) / BEAT_MS) % 2 === 1 } : 'still'
    },
    back() {
      if (!laid) return
      laid = false
      runSince = null
      if (dots) {
        pageFlow.tellShown(null)
        hoverRunsBy(null)
      }
      endFilmModels()
      useUI.setState({ filmHover: null, filmCard: null })
    },
  }
}
