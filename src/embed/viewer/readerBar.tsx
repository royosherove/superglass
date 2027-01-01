import { Expand, Play, Shrink, Square } from 'lucide-react'
import { useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, ReactNode, Ref, SyntheticEvent } from 'react'
import { onScreen, onScreenChanged, screenCouldBeGiven } from '../../commands/screen'
import { standsBeforeARoom } from '../../scene/stage/freeNow'
import { useUI } from '../../store/uiStore'
import { hearTheFrame } from './frameHearing'
import { beAGoodGuest } from './guestManners'
import { useLayerTicks } from './layerTicks'
import { useNameFinder } from './nameFinder'
import { PLATE } from './plateLook'
import { usePlay } from './playOfTheBar'
import { BAR_ACTS, controlOfKey, controlOfTheScreen, fromTheKeyboard, keyShown, SCREEN_KEYS, screenKeyShown, turnScreen } from './readerBarActs'
import { BAR_WIDE, barStands, hearing, NOTHING_HEARD, PLAY_WIDE, TOUCH_STANDS } from './readerBarShows'
import { BAR_NAME, BAR_WORDS, FIND_WORDS, LAYER_WORDS, SCREEN_WORDS, STOP_PLAYING, VIEW_WORDS } from './readerBarWords'
import type { BarControl } from './readerBarWords'
import { useViewsOfTheBar } from './viewsOfTheBar'

/**
 * What stands over the stage of an embedded diagram for its reader: a bar that turns the view between 2D and
 * 3D, fits the drawing and zooms it, plays it where it has something to play (./playOfTheBar.ts), and whose last control shows the diagram on the whole screen and brings
 * the reader back, where the browser could give the whole screen to this frame. While the frame has the whole
 * screen the bar is longer by the words that the drawing has something for, each with a list under it:
 * "Layers" (./layerTicks.tsx) and "Views" (./viewsOfTheBar.tsx), and by "Find" with its field (./nameFinder.tsx). The bar is drawn only while the pointer is over the frame, while one of its controls has
 * the keyboard, while its list is open, and for a while after a touch (./readerBarShows.ts); the touch that brings it
 * presses none of its controls. The keyboard reaches it at any time, and its keys are heard while the frame has
 * the keyboard (./readerBarActs.ts): on the whole screen "Layers" and "Views" each have a key that does what a
 * press on the word does, and leaves the keyboard on the word; the key of "Find" opens its field with the
 * keyboard in it, or brings the keyboard back into the open field, and never closes it.
 *
 * It keeps the manners of a guest for as long as it stands (./guestManners.ts), and it stands beside the stage:
 * where the stage throws, the bar, its keys and the manners go with it.
 */

/** The top of the frame, from side to side: the bar in its middle. No press meets the place itself. */
const PLACE: CSSProperties = { position: 'absolute', top: '8px', left: 0, right: 0, display: 'flex', justifyContent: 'center', padding: '0 12px', pointerEvents: 'none' }

/** The air beside a bar that stands on end, in px. */
const BESIDE_THE_BAR = 24

/** The plate of the bar, with its controls in a row. */
const BAR: CSSProperties = { display: 'flex', alignItems: 'center', gap: '2px', padding: '2px', ...PLATE }
/** The bar of the whole screen, and a bar with Play, folds onto a second row in a frame narrower than itself (`SECOND_ROW`, ./readerBarShows.ts), and its place keeps no room at the sides. */
const FOLDS: CSSProperties = { flexWrap: 'wrap', justifyContent: 'center' }
const TO_THE_SIDES: CSSProperties = { padding: 0 }
const STANDS: CSSProperties = { opacity: 1, pointerEvents: 'auto' }
/** Not drawn, and no press meets it; the keyboard still finds its controls, and then it stands. */
const AWAY: CSSProperties = { opacity: 0, pointerEvents: 'none' }

const CONTROL: CSSProperties = { appearance: 'none', minWidth: '40px', height: '34px', margin: 0, padding: '0 8px', border: 0, borderRadius: '6px', font: 'inherit', color: 'inherit', background: 'transparent', cursor: 'pointer' }
/** A control of a bar with Play in a frame narrower than that bar is a little narrower, so that the bar takes no more of a small frame than it does without Play. */
const IN_A_NARROW_FRAME: CSSProperties = { minWidth: `clamp(34px, (100vw - ${BAR_WIDE.plain + PLAY_WIDE - 1}px) * 99, 40px)` }
const IN_USE: CSSProperties = { color: 'HighlightText', background: 'Highlight' }
const SIGN: CSSProperties = { fontSize: '18px' }
const RULE: CSSProperties = { alignSelf: 'stretch', width: '1px', margin: '4px 2px', background: 'GrayText' }
const PICTURE: CSSProperties = { display: 'block', width: '18px', height: '18px', margin: '0 auto' }
/** A word of the bar with its list, which hangs under it. */
const WITH_A_LIST: CSSProperties = { position: 'relative', display: 'flex' }

/** A control as the bar draws it. One without keys is reached by Tab and Enter, and its hint names none. */
interface Drawn {
  name: string
  shows: ReactNode
  does: string
  keys?: { said: string; shown: string }
  inUse?: boolean
  /** Whether the name of the control says its state by itself, so that a screen reader is told of no press beside it. */
  namesItsState?: boolean
  /** Whether the list of the control is open, for a control that has one. */
  open?: boolean
  sign?: boolean
  /** Where the control is held, for whoever gives it the keyboard. */
  held?: Ref<HTMLButtonElement>
  run: () => void
}

/** Runs the act of a key of the bar. */
function runTheKey(pressed: KeyboardEvent): void {
  const control = controlOfKey(pressed)
  if (!control) return
  pressed.preventDefault()
  BAR_ACTS[control].run()
}

/** The key of a word of the whole screen, as its hint says it and as the keyboard at hand shows it. */
const screenKeys = (word: 'layers' | 'views' | 'find'): NonNullable<Drawn['keys']> => ({ said: SCREEN_KEYS[word], shown: screenKeyShown(word) })

/** A word of the bar that has a list under it. */
interface WithAList {
  turn: () => void
  close: () => void
}

/** The press on a word: its list opens or closes, and the lists of the other words close, so that one list is open at the most. */
const oneList =
  (pressed: WithAList, ...others: WithAList[]) =>
  (): void => {
    others.forEach((other) => other.close())
    pressed.turn()
  }

/** `stays`: the bar never goes away (`BarHeard`, ./readerBarShows.ts). */
export function ReaderBar({ stays = false }: { stays?: boolean }) {
  const in3d = useUI((ui) => ui.viewMode === '3d')
  const play = usePlay()
  const [heard, hear] = useReducer(hearing, { ...NOTHING_HEARD, stays })
  /** The press of the touch that brought the bar goes no further than the bar: the touch is heard on its way down, so the bar stands before a browser makes the press. */
  const letGo = (press: SyntheticEvent): void => {
    if (!heard.brought) return
    press.stopPropagation()
    hear('press let go')
  }
  useLayoutEffect(() => beAGoodGuest(window), [])
  useLayoutEffect(() => hearTheFrame(window, { over: () => hear('pointer over'), away: () => hear('pointer away'), touch: () => hear('touch'), key: runTheKey }), [])
  useEffect(() => {
    if (heard.touches === 0) return
    const rested = setTimeout(() => hear('touch rested'), TOUCH_STANDS)
    return () => clearTimeout(rested)
  }, [heard.touches])

  /** Asked once, before the bar is first drawn. A press that the browser refuses all the same ends the offer for the life of the frame. */
  const [screenOffered, offerScreen] = useState(screenCouldBeGiven)
  const hasScreen = useSyncExternalStore(onScreenChanged, onScreen, () => false)
  const bar = useRef<HTMLDivElement | null>(null)
  /** The words of the whole screen and the field of Find go with the screen, and a control that goes with the keyboard in it tells nobody: once the screen is left, the bar asks whether a control of its own still has the keyboard. Play goes the same way where Stop leaves nothing to play. */
  useEffect(() => {
    if ((!hasScreen || !play.offered) && !bar.current?.contains(document.activeElement)) hear('focus gone')
  }, [hasScreen, play.offered])
  /** A bar that never goes away takes its room from the drawing: each fit frames below it, whatever the frame's width folds it to. */
  useLayoutEffect(() => {
    if (!stays) return
    const tell = (): void => {
      const at = bar.current?.getBoundingClientRect()
      if (!at) return standsBeforeARoom(null)
      // A page may stand the bar on end at a side of a low frame: it then takes that side whole, as a card does, with a little air for the names of shapes, which no fit counts.
      const onEnd = at.height > at.width
      standsBeforeARoom({ x: onEnd ? at.x - BESIDE_THE_BAR : at.x, y: onEnd ? 0 : at.y, width: at.width + (onEnd ? BESIDE_THE_BAR : 0), height: onEnd ? window.innerHeight : at.height })
    }
    tell()
    window.addEventListener('resize', tell)
    // The bar is another size where the page hides a control of it or makes them larger.
    const sizes = typeof ResizeObserver === 'function' && bar.current ? new ResizeObserver(tell) : undefined
    if (bar.current) sizes?.observe(bar.current)
    return () => {
      sizes?.disconnect()
      window.removeEventListener('resize', tell)
      standsBeforeARoom(null)
    }
  }, [stays, play.offered])
  const pressScreen = (): void => void turnScreen().then((turned) => turned || offerScreen(false))
  const layers = useLayerTicks(hasScreen)
  const views = useViewsOfTheBar(hasScreen)
  const finder = useNameFinder(hasScreen, views.keep)
  const listed = layers.list !== null || views.list !== null || finder.list !== null
  const pressLayers = oneList(layers, views, finder)
  const pressViews = oneList(views, layers, finder)
  /** The key of "Find": the lists of the other words close, and the field opens or gets the keyboard back. */
  const reachFind = oneList({ ...finder, turn: finder.reach }, layers, views)
  /** The words "Layers" and "Views": each gets the keyboard after its key. The field of "Find" takes it by itself. */
  const layersWord = useRef<HTMLButtonElement | null>(null)
  const viewsWord = useRef<HTMLButtonElement | null>(null)
  // Heard anew at each drawing of the bar, so that a key meets the words as they are at its press. A key whose word the bar has not is left as it came.
  useLayoutEffect(() =>
    hearTheFrame(window, {
      key: (pressed) => {
        const asked = controlOfTheScreen(pressed)
        if (asked === undefined || asked === 'out') return
        if (!{ layers, views, find: finder }[asked].offered) return
        // Taken from the browser, which would else type the slash into the field that the key has just opened.
        pressed.preventDefault()
        if (asked === 'find') return reachFind()
        const [press, held] = asked === 'layers' ? [pressLayers, layersWord] : [pressViews, viewsWord]
        press()
        held.current?.focus()
      },
    }),
  )
  useEffect(() => hear(listed ? 'list opened' : 'list closed'), [listed])

  const drawn = ({ name, shows, does, keys, inUse, namesItsState, open, sign, held, run }: Drawn) => (
    <button
      ref={held}
      type="button"
      data-control={name}
      aria-label={does}
      aria-pressed={namesItsState ? undefined : inUse}
      aria-expanded={open}
      aria-keyshortcuts={keys?.said}
      title={keys ? `${does} (${keys.shown})` : does}
      style={{ ...CONTROL, ...(play.offered ? IN_A_NARROW_FRAME : undefined), ...(inUse || open ? IN_USE : undefined), ...(sign ? SIGN : undefined) }}
      onClick={run}
    >
      {shows}
    </button>
  )
  const control = (name: BarControl, more?: Partial<Pick<Drawn, 'shows' | 'does' | 'inUse' | 'namesItsState' | 'sign'>>) =>
    drawn({ name, ...BAR_WORDS[name], keys: { said: BAR_ACTS[name].keys.join(' '), shown: keyShown(name) }, run: BAR_ACTS[name].run, ...more })
  const folds = finder.offered || play.offered
  return (
    <div style={folds ? { ...PLACE, ...TO_THE_SIDES } : PLACE}>
      <div ref={bar} role="toolbar" aria-label={BAR_NAME} data-stays={stays || undefined} style={{ ...BAR, ...(folds ? FOLDS : undefined), ...(barStands(heard) ? STANDS : AWAY) }} onClickCapture={letGo} onFocus={(focus) => hear(fromTheKeyboard(focus.target) ? 'focus by the keyboard' : 'focus gone')} onBlur={() => hear('focus gone')}>
        {control('flat', { inUse: !in3d })}
        {control('space', { inUse: in3d })}
        <span style={RULE} />
        {control('fit')}
        <span style={RULE} />
        {control('zoomOut', { sign: true })}
        {control('zoomIn', { sign: true })}
        {layers.offered && <span style={RULE} />}
        {layers.offered && (
          <span style={WITH_A_LIST}>
            {drawn({ name: 'layers', ...LAYER_WORDS, keys: screenKeys('layers'), open: layers.list !== null, held: layersWord, run: pressLayers })}
            {layers.list}
          </span>
        )}
        {views.offered && <span style={RULE} />}
        {views.offered && (
          <span style={WITH_A_LIST}>
            {drawn({ name: 'views', ...VIEW_WORDS, keys: screenKeys('views'), open: views.list !== null, held: viewsWord, run: pressViews })}
            {views.list}
            {views.said}
          </span>
        )}
        {finder.offered && <span style={RULE} />}
        {finder.offered && (
          <span style={WITH_A_LIST}>
            {drawn({ name: 'find', ...FIND_WORDS, keys: screenKeys('find'), open: finder.list !== null, held: finder.word, run: oneList(finder, layers, views) })}
            {finder.list}
          </span>
        )}
        {(play.offered || screenOffered) && <span style={RULE} />}
        {play.offered && control('play', { shows: play.playing ? <Square fill="currentColor" style={PICTURE} /> : <Play fill="currentColor" style={PICTURE} />, ...(play.playing ? { does: STOP_PLAYING } : undefined), inUse: play.playing, namesItsState: true })}
        {screenOffered &&
          drawn({ name: 'screen', shows: hasScreen ? <Shrink style={PICTURE} /> : <Expand style={PICTURE} />, does: hasScreen ? SCREEN_WORDS.leave : SCREEN_WORDS.ask, inUse: hasScreen, run: pressScreen })}
      </div>
    </div>
  )
}
