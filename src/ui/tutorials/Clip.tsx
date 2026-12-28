import { EyeOff } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, RefObject } from 'react'
import { onCommandsChanged, singleKeysEnabled } from '../../commands/registry'
import { useUI } from '../../store/uiStore'
import { inCard, toCard } from '../../tutorials/cardOnPage'
import { clipAddress, hasClips } from '../../tutorials/clipFiles'
import { clipDigests } from '../../tutorials/clips'
import { CLIPS_SWITCH, showClips, useClipsShown } from '../../tutorials/clipsShown'
import type { Phase } from '../../tutorials/store'
import type { Tutorial } from '../../tutorials/types'
import { wordsAsText } from '../../tutorials/words'
import { IconButton } from '../kit'
import { filmBeside } from './filmBeside'
import { useReducedMotion } from './useReducedMotion'
import './clip.css'

/**
 * A task's clip in the tutorial's card: beside the task's words a small film shows the task being done in the
 * real app, again and again for as long as the task waits, with no sound. It is ONE element of the card, the
 * card's last before what is said to a screen reader, so the keyboard walks the card's foot first.
 *
 * Where clips are not shown it draws NOTHING, and the card is the card without clips: in a tutorial that has not
 * been filmed, at a task whose film is not in the build (what it shows has changed since it was made, or a pack
 * that colours a shape of the practice drawing is not there), in a browser that cannot play the file, while
 * single-key shortcuts are off (the film would show a key that then does nothing), once the tutorial was left or
 * has ended, when the person switched the clips off, and when they asked their machine for less motion. In a card
 * too narrow for it the element stays (the card is measured as it is drawn) and its sheet gives it no room: then
 * nothing of it is told, fetched or played, until the film is asked for. While the pointer rests on the card above
 * its buttons, or the keyboard is in the card, the sheet shows the film beside the card at the file's own size,
 * and it is fetched and played for as long.
 *
 * The clip is fetched when its task is shown and never before, and it is told what to show by the card as the
 * card draws it: the card holds its state still under a press, and a clip read from the store would change
 * under the pressed button.
 */

/** The digest of each task's clip, in a tutorial that has been filmed. */
function digestsOf(tutorial: Tutorial): Map<string, string> | null {
  return hasClips(tutorial.id) ? clipDigests(tutorial) : null
}

/**
 * The digests as they are at this moment: made again when a key changes (the registry changed, or single-key
 * shortcuts were switched), as the card's words are. A film shows the key it was made with.
 */
function useDigestsNow(tutorial: Tutorial): Map<string, string> | null {
  const [digests, setDigests] = useState(() => digestsOf(tutorial))
  useEffect(() => onCommandsChanged(() => setDigests(digestsOf(tutorial))), [tutorial])
  return digests
}

/** Whether this browser plays a clip's file, which is VP9 in WebM. */
function playsClips(): boolean {
  return typeof document !== 'undefined' && document.createElement('video').canPlayType('video/webm; codecs="vp9"') !== ''
}

/**
 * Whether the clip has room in the card. Its sheet alone says when it has none (./clip.css: in a narrow card the
 * group is not displayed), so the page is asked for the group's box, and says again whenever that box changes.
 */
function useRoom(group: RefObject<HTMLElement | null>): boolean {
  const [room, setRoom] = useState(false)
  useEffect(() => {
    const el = group.current
    if (!el) return
    const watch = new ResizeObserver((boxes) => setRoom(boxes.some((box) => box.contentRect.width > 0)))
    watch.observe(el)
    return () => watch.disconnect()
  }, [group])
  return room
}

/**
 * Where the film opens in a card with no room for the clip, in pixels from the clip's own corner; null in a card
 * that has room for it, and while the film is not shown. The clip's column is nothing in such a card, and its
 * sheet shows the group beside the card when the film is asked for: once the group has its box (`room`), it is
 * told where the stage holds it whole (./filmBeside.ts).
 */
function useOpensBeside(group: RefObject<HTMLElement | null>, room: boolean): { left: number; top: number } | null {
  const [opens, setOpens] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = group.current
    const clip = el?.parentElement
    const card = clip?.parentElement
    const stage = card?.parentElement
    if (!room || !el || !clip || !card || !stage || !inCard(clip) || clip.clientWidth > 0) return
    const [on, of, from] = [stage.getBoundingClientRect(), card.getBoundingClientRect(), clip.getBoundingClientRect()]
    const at = filmBeside({ left: of.left - on.left, top: of.top - on.top, right: of.right - on.left, bottom: of.bottom - on.top }, on, { width: el.offsetWidth, height: el.offsetHeight })
    setOpens({ left: Math.round(at.left + on.left - from.left), top: Math.round(at.top + on.top - from.top) })
    return () => setOpens(null)
  }, [group, room])
  return opens
}

/**
 * Whether a click of the clip's button is a press of it. A button that is not shown takes no press (./clip.css),
 * and on a screen that has fingers and a pointer that hovers a finger's tap would get past that: the tap puts
 * the pointer over the clip, which shows the button, before its click is aimed. So a pointer's click counts only
 * where the pointer went down on the button itself; the keyboard's (a click that no pointer made) always counts.
 */
function useOwnPress() {
  const onButton = useRef(false)
  return {
    /** A pointer went down somewhere in the clip, heard first: not on the button, unless the button says so next. */
    downInClip: (): void => {
      onButton.current = false
    },
    downOnButton: (): void => {
      onButton.current = true
    },
    counts: (click: ReactMouseEvent): boolean => click.detail === 0 || onButton.current,
  }
}

/**
 * A held key presses again and again, and Enter presses a button at each. Once the keyboard has hidden the clips
 * it stands on another button of the card: what the keyboard repeats is heard by nothing, until a key is let go
 * or a fresh one goes down, so that the person's one press does one thing.
 */
function hearNoRepeats(): void {
  const over = new AbortController()
  const hear = (event: KeyboardEvent): void => {
    if (event.type === 'keyup' || !event.repeat) {
      over.abort()
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  for (const kind of ['keydown', 'keyup'] as const) window.addEventListener(kind, hear, { capture: true, signal: over.signal })
}

/**
 * A press of the clip's own button hides the clips, and the button goes with them. Where the keyboard pressed it
 * (a click that no pointer made), the keyboard is first put where the key of "Tutorials" puts it, on the card's
 * first button that can be pressed: else it would fall out of the card to the top of the window. A pointer's
 * press leaves the keyboard with the drawing, where the task's keys are heard.
 */
function hideClips(press: ReactMouseEvent<HTMLButtonElement>): void {
  if (press.detail === 0) {
    press.currentTarget.blur()
    toCard()
    hearNoRepeats()
  }
  showClips(false)
  useUI.getState().toast(`Clips are hidden. To bring them back, open Tutorials at the top and switch on “${CLIPS_SWITCH}”.`)
}

interface ClipProps {
  /** The tutorial in hand. The card gives each tutorial a clip of its own (a key): the digests are made for one. */
  tutorial: Tutorial
  /** The task the card shows, by its place. */
  index: number
  phase: Phase
  /** "Do it for me" is at work: the film stands still meanwhile. */
  doing: boolean
}

export function Clip({ tutorial, index, phase, doing }: ClipProps) {
  const shown = useClipsShown()
  const lessMotion = useReducedMotion()
  const theme = useUI((s) => s.theme)
  const [plays] = useState(playsClips)
  const task = tutorial.tasks[index]
  const digests = useDigestsNow(tutorial)
  const digest = (task && digests?.get(task.id)) ?? null

  const inHand = phase === 'task' || phase === 'opening'
  if (!task || digest === null || !inHand || !plays || !shown || lessMotion || !singleKeysEnabled()) return null
  const address = clipAddress(tutorial.id, task.id, digest, theme)
  if (address === null) return null
  return (
    <Film
      key={`${task.id} ${theme} ${digest}`}
      address={address}
      name={`Shown: ${wordsAsText(task.say)}`}
      still={doing || phase === 'opening'}
    />
  )
}

interface FilmProps {
  address: string
  /** The picture's name for a screen reader. */
  name: string
  /** The film does not move: the drawing is being put back, or the task is being done for the person. */
  still: boolean
}

/**
 * Lets a video go: stopped, and emptied of its film. A video that is taken off the page goes on playing, and at
 * its next loop it would ask for a blob that is no longer there (the browser then says "Failed to load resource"
 * on the console): whoever lets a film's blob go empties its video first.
 */
function empty(el: HTMLVideoElement): void {
  el.pause()
  el.removeAttribute('src')
  el.load()
}

/** One task's film: the box at its final size from the first paint, before the film has come. */
function Film({ address, name, still }: FilmProps) {
  const group = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  /** The video that was last drawn with a film: kept past the moment React forgets it, for the way out. */
  const drawn = useRef<HTMLVideoElement | null>(null)
  const room = useRoom(group)
  const opens = useOpensBeside(group, room)
  const press = useOwnPress()
  const [film, setFilm] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  // One fetch, handed to the video as a blob of the film's own type: the server need not know the kind of file.
  // The film is held only while the clip has room, and a film that failed is not asked for a second time.
  useEffect(() => {
    if (!room || failed) return
    const givenUp = new AbortController()
    let blob: string | null = null
    fetch(address, { signal: givenUp.signal })
      .then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error(String(answer.status)))))
      .then((bytes) => {
        blob = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }))
        setFilm(blob)
      })
      // A fetch that was given up is no failure: its task is no longer shown, or its room is gone.
      .catch(() => !givenUp.signal.aborted && setFailed(true))
    return () => {
      givenUp.abort()
      // The video first, then its blob (see `empty`).
      if (drawn.current !== null) empty(drawn.current)
      drawn.current = null
      if (blob !== null) URL.revokeObjectURL(blob)
      setFilm(null)
    }
  }, [address, room, failed])

  // Every play is caught: a refused one is no error of the page. One that a pause cut short is no failure either.
  useEffect(() => {
    const el = video.current
    if (!el) return
    drawn.current = el
    if (still) el.pause()
    else void Promise.resolve(el.play()).catch((error: unknown) => (error as { name?: string } | null)?.name !== 'AbortError' && setFailed(true))
  }, [still, film])

  return (
    <div className="tutorial-clip" data-tutorial-clip="" onPointerDownCapture={press.downInClip}>
      {/* The group is what a screen reader is told, and what the sheet takes away in a card with no room for it. */}
      <div ref={group} className="tutorial-clip__group" role="group" aria-label="A clip of this task" data-opens={opens ? '' : undefined} style={opens ?? undefined}>
        {/* The picture is named for a screen reader and holds nothing that is told: its button is its sibling. */}
        <div className="tutorial-clip__picture" role="img" aria-label={name}>
          {film !== null && !failed && <video ref={video} className="tutorial-clip__film" src={film} muted loop playsInline autoPlay aria-hidden="true" onError={() => setFailed(true)} />}
        </div>
        {failed && <p className="tutorial-clip__failed">The clip did not load.</p>}
        <IconButton className="tutorial-clip__hide" size="sm" icon={<EyeOff />} label="Hide the clips" onPointerDown={press.downOnButton} onClick={(click) => press.counts(click) && hideClips(click)} />
      </div>
    </div>
  )
}
