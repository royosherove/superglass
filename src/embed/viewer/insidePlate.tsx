import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { onScreen, onScreenChanged } from '../../commands/screen'
import { openShapeNameAfter, trailOf } from '../../model/diagrams'
import { cutTo } from '../../model/line'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { hearTheFrame } from './frameHearing'
import { INSIDE_WORDS } from './insideWords'
import { layersOffered, layersToTick } from './layerTicks'
import { PLATE as LOOK } from './plateLook'
import { usePlay } from './playOfTheBar'
import { controlOfTheScreen, isTheWayOut, OUT_KEY, outKeyShown, SCREEN_KEYS, screenKeyShown } from './readerBarActs'
import { BAR_WIDE, PLAY_WIDE, roomOfTheBar, SECOND_ROW, wordsOfTheBar } from './readerBarShows'
import type { RoomOfTheBar, WordsOfTheBar } from './readerBarShows'
import { viewsOffered } from './viewsOfTheBar'
import { goOut, takeBack, useWayInside } from './wayInside'

/**
 * The plate of a reader who is inside a shape: at the top left of the frame it says where they are, "Inside"
 * and the name of the shape, and its one button brings them out, one level a press (./wayInside.ts). It
 * stands for as long as a diagram inside is open, since it says a state, and is not there at the top diagram.
 * It wears the look of what stands over an embedded diagram (./plateLook.ts): the colours of the browser,
 * light or dark as the reader has set them.
 *
 * While it stands, a key brings the reader out as the button does, and the hint of the button names it: Escape
 * in the small frame (`isTheWayOut`, ./readerBarActs.ts), and Backspace while the frame has the whole screen,
 * where Escape is the browser's way back to the page (`controlOfTheScreen`). At the top diagram neither key is
 * heard at all.
 *
 * Under it is the place of one line: why a press on a shape opened nothing (./wayInside.ts). The place is in
 * the frame from the start and empty, so that a screen reader is told the line politely when it comes, as it
 * is told the card of a shape. The line goes at the next press, touch or key in the frame, and by itself after `LINE_STANDS`.
 */

/** How long the line of a press that opened nothing stands where nothing more is pressed, in milliseconds. */
export const LINE_STANDS = 6000

/** Where the reader is: the word, and the name of the shape whose diagram is open. Undefined at the top diagram. */
function insideWhat(doc: ArchDocument): string | undefined {
  const shape = openShapeNameAfter(doc, INSIDE_WORDS.inside)
  return shape === undefined ? undefined : `${INSIDE_WORDS.inside} ${shape}`
}

/**
 * Where the reader is, in as many letters as the name of a diagram may have at the most: what the plate holds
 * as text, as the tip of the pointer and for speech. It shows fewer (`NAME`).
 */
function heldByThePlate(inside: string | undefined): string | undefined {
  return inside === undefined || inside.length <= LIMITS.name ? inside : `${cutTo(inside, LIMITS.name - 1)}…`
}

/**
 * The top left of the frame: the plate, and under it the line. No press meets the place itself. It stands
 * beside the bar of the reader where the bar leaves it room, and under the bar in a narrower frame
 * (`roomOfTheBar`, ./readerBarShows.ts): under both rows of a bar that has folded.
 */
const placeBeside = ({ half, under }: RoomOfTheBar, folds?: number): CSSProperties => ({
  position: 'absolute',
  // The place measures in the letters of the plate: twenty of them are 280 px.
  font: LOOK.font,
  // Under a bar that has folded onto a second row in a frame narrower than `folds`: lower by that row.
  top: folds === undefined ? `clamp(8px, (${under}px - 100vw) * 99, 56px)` : `calc(clamp(8px, (${under}px - 100vw) * 99, 56px) + clamp(0px, (${folds}px - 100vw) * 99, ${SECOND_ROW}px))`,
  left: '8px',
  // Beside the bar: what the bar leaves on its left. Under the bar: the frame less 8 px on each side. 20em at the most either way.
  maxWidth: `min(20em, max(50% - ${half}px, min(clamp(0px, (${under}px - 100vw) * 99, 1000px), 100% - 16px)))`,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: '4px',
  pointerEvents: 'none',
})
/** The place beside the bar as it is in the small frame, and beside the bar of the whole screen, which may fold: with "Find" alone, and with its word "Layers", its word "Views" or both. */
const PLACE: Record<WordsOfTheBar, CSSProperties> = {
  plain: placeBeside(roomOfTheBar(false)),
  withFind: placeBeside(roomOfTheBar(false, false, true), BAR_WIDE.withFind),
  withLayers: placeBeside(roomOfTheBar(true), BAR_WIDE.withLayers),
  withViews: placeBeside(roomOfTheBar(false, true), BAR_WIDE.withViews),
  withBoth: placeBeside(roomOfTheBar(true, true), BAR_WIDE.withBoth),
}
/** The same beside a bar that has Play, which may fold in the small frame too: its controls are narrower there, so it folds in a frame narrower than the bar without Play. */
const PLACE_WITH_PLAY: Record<WordsOfTheBar, CSSProperties> = {
  plain: placeBeside(roomOfTheBar(false, false, false, true), BAR_WIDE.plain),
  withFind: placeBeside(roomOfTheBar(false, false, true, true), BAR_WIDE.withFind + PLAY_WIDE),
  withLayers: placeBeside(roomOfTheBar(true, false, true, true), BAR_WIDE.withLayers + PLAY_WIDE),
  withViews: placeBeside(roomOfTheBar(false, true, true, true), BAR_WIDE.withViews + PLAY_WIDE),
  withBoth: placeBeside(roomOfTheBar(true, true, true, true), BAR_WIDE.withBoth + PLAY_WIDE),
}
const PLATE: CSSProperties = { ...LOOK, boxSizing: 'border-box', maxWidth: '100%', pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 2px 2px 10px' }
/** A name is one line, cut where the plate has no more room for it. */
const NAME: CSSProperties = { flex: '0 1 auto', minWidth: 0, padding: '4px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
const BUTTON: CSSProperties = { flex: 'none', height: '34px', margin: 0, padding: '0 12px', border: '1px solid GrayText', borderRadius: '6px', font: 'inherit', color: 'ButtonText', background: 'ButtonFace', cursor: 'pointer' }

/** A line of a few words, on as many lines of the place as it needs. */
const LINE: CSSProperties = { ...LOOK, boxSizing: 'border-box', maxWidth: '100%', padding: '8px 10px', lineHeight: 1.3 }

/** Goes out one level where the key that came down is the way out; the press then goes no further. */
function outByTheKey(pressed: KeyboardEvent): void {
  if (!isTheWayOut(pressed) && controlOfTheScreen(pressed) !== 'out') return
  pressed.preventDefault()
  void goOut()
}

export function InsidePlate(): ReactElement {
  const inside = useDoc((s) => heldByThePlate(insideWhat(s.doc)))
  const stands = inside !== undefined
  /** How many diagrams deep the reader is: a page around the frame may ask it here, as for its Back button. */
  const deep = useDoc((s) => trailOf(s.doc).length)
  const play = usePlay()
  const unopened = useWayInside((way) => way.unopened)
  const hasScreen = useSyncExternalStore(onScreenChanged, onScreen, () => false)
  const barHas = useDoc((s) => wordsOfTheBar(layersOffered(hasScreen, layersToTick(s.doc.layers)), viewsOffered(hasScreen, s.doc.views), hasScreen))
  useLayoutEffect(() => (stands ? hearTheFrame(window, { key: outByTheKey }) : undefined), [stands])
  useEffect(() => {
    if (!unopened) return
    const heard = hearTheFrame(window, { press: takeBack, touch: takeBack, key: takeBack })
    const stood = setTimeout(takeBack, LINE_STANDS)
    return () => {
      heard()
      clearTimeout(stood)
    }
  }, [unopened])
  return (
    <div style={(play.offered ? PLACE_WITH_PLAY : PLACE)[barHas]}>
      {stands && (
        <div role="group" aria-label={inside} data-inside={deep} style={PLATE}>
          <span title={inside} style={NAME}>
            {inside}
          </span>
          <button type="button" style={BUTTON} title={`${INSIDE_WORDS.out} (${hasScreen ? screenKeyShown('out') : outKeyShown()})`} aria-keyshortcuts={hasScreen ? SCREEN_KEYS.out : OUT_KEY} onClick={() => void goOut()}>
            {INSIDE_WORDS.out}
          </button>
        </div>
      )}
      <div aria-live="polite" data-unopened={unopened ? '' : undefined} style={unopened && LINE}>
        {unopened?.line}
      </div>
    </div>
  )
}
