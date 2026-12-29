import { hoverLaid } from '../../export/hoverLaid'
import type { MapBeat } from '../../export/mapDots'
import { BEAT_MS } from '../../hoverFlow/pace'
import type { Take } from '../../record/take'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * What the pointer did, shown while a take is looked at: the highlight, the card and the dots that its video
 * shows at the same moment, laid by the one function that lays them for the video (../../export/hoverLaid.ts).
 * Three things differ from a video. The card is seen on the page itself, where it takes no pointer and no key.
 * The dots in its small map are those of the page, held at the moment of the take (../neighbours/flow.css). And
 * a person who asks for less motion sees arrowheads that stand still.
 *
 * A moment that shows what the one before showed lays nothing. The drawing and its data flow count beside the
 * time: a moment that is pulled to can be asked for here before the stage holds its drawing.
 */
export interface HoverInLook {
  /** Lays what the take held `ms` after its press. Where that fails all is taken back, and no more is laid. */
  at: (ms: number) => void
  /** Takes back all that was laid: the page is as before the look. */
  back: () => void
}

/** The small map in the card that the look shows. */
const SEEN_MAP = '.whatis[data-filmed="seen"] .neighbours'

/** `arrow`: the arrow of the pointer is drawn, and the card keeps off it. */
export function hoverInLook(take: Take, { arrow, lessMotion }: { arrow: boolean; lessMotion: boolean }): HoverInLook {
  const laid = hoverLaid(take, true, { arrow }, { lessMotion })
  /** What was last laid: the moment, and the drawing and the flow that the stage held. */
  let last: readonly unknown[] = []
  /** The map that wears the dots. */
  let worn: HTMLElement | null = null
  let failed = false
  useUI.setState({ filmShowsHover: true })

  function takeOff(): void {
    worn?.removeAttribute('data-flow')
    worn?.removeAttribute('data-flow-by')
    worn?.style.removeProperty('--flow-at')
    worn = null
  }

  /** What the map wears is written where it changes. */
  function wear(map: HTMLElement, beat: MapBeat): void {
    const flow = beat === 'still' ? 'still' : 'travel'
    if (map.dataset.flow !== flow) Object.assign(map.dataset, { flow, flowBy: 'recording' })
    if (beat === 'still') return
    const at = `${Math.round((beat.phase + (beat.back ? 1 : 0)) * BEAT_MS)}ms`
    if (map.style.getPropertyValue('--flow-at') !== at) map.style.setProperty('--flow-at', at)
  }

  function lay(ms: number): void {
    const now = [ms, useDoc.getState().doc, useSim.getState().playing]
    if (now.some((one, at) => one !== last[at])) laid.at(ms)
    last = now
    // The map comes to the page after its card is laid, so it is looked for at every moment.
    const map = useUI.getState().filmCard && document.querySelector<HTMLElement>(SEEN_MAP)
    const beat = map ? laid.mapBeat(ms) : null
    if (map !== worn || beat === null) takeOff()
    if (!map || beat === null) return
    worn = map
    wear(map, beat)
  }

  function back(): void {
    takeOff()
    laid.back()
    useUI.setState({ filmShowsHover: false })
  }

  return {
    at(ms) {
      if (failed) return
      try {
        lay(ms)
      } catch (error) {
        failed = true
        console.error('The hover of a recording could not be shown', error)
        back()
      }
    },
    back,
  }
}
