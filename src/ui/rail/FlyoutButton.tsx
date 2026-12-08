import { useEffect, useId, useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'
import { cx, Flyout, IconButton } from '../kit'
import { Portal } from '../kit/Portal'
import { followPress, releaseCapture } from './carry'
import { releaseFocus } from './railOps'

export interface FlyoutButtonProps {
  /** What the flyout holds ("Agents"): its accessible name. */
  title: string
  /** The button's name and tooltip: what it is and what a click does. */
  label: string
  /** What a pointer at rest and the keyboard's focus are shown in place of the label: a small card. */
  help?: ReactNode
  /** What the button is described by to a screen reader, whether or not the card is up. */
  about?: string
  /** The picture of what a click arms. */
  picture: ReactNode
  /** Registry chord of the hotkey that arms the same thing. */
  shortcut?: string
  /** True while the place tool is armed with something from this button's flyout. */
  armed: boolean
  /** Arms what the picture shows. `keep`: Shift was held on the click, so it stays armed drop after drop. */
  onArm: (keep: boolean) => void
  /** The flyout's content. `close()` also puts the keyboard back where it was before the flyout opened. */
  children: (api: { close: () => void }) => ReactNode
  className?: string
  /** Value of `data-rail` on the button, for scripts and styles. */
  name: string
  /** The family the button stands for (`data-family`), when it is one. */
  group?: string
  /** Id of what the picture shows and a click arms (`data-shows`). */
  shows?: string
}

/** How long a press has to rest on the button before the flyout opens by itself. */
const HOLD_MS = 420

/** Side of the square at the button's bottom right corner that opens the flyout: where the corner mark is. */
const CORNER = 14

function inCorner(e: PointerEvent<HTMLElement>): boolean {
  const box = e.currentTarget.getBoundingClientRect()
  return e.clientX >= box.right - CORNER && e.clientY >= box.bottom - CORNER
}

/**
 * A rail button that stands for a whole group of shapes, the way tool groups work in drawing programs.
 *
 * - A click on the picture arms what it shows; pressing and dragging it off the button carries that shape
 *   to the stage, where letting go drops it.
 * - The rest of the group is in a flyout beside the button. It opens from the mark in the button's corner,
 *   from a press that is held, from a right-click (a long press of a finger) and, with the keyboard, from
 *   the Right arrow. Esc closes it: the keyboard goes back to the button when the keyboard opened the flyout,
 *   and to the stage when the pointer did (the kit's rule for every floating panel).
 * - Armed from the keyboard (Enter or Space), the keyboard goes to the stage: Enter then drops the shape in
 *   the middle of the view and Esc puts it away.
 */
export function FlyoutButton({
  title,
  label,
  help,
  about,
  picture,
  shortcut,
  armed,
  onArm,
  children,
  className,
  name,
  group,
  shows,
}: FlyoutButtonProps) {
  const aboutId = useId()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const holdTimer = useRef(0)
  /**
   * What the press in progress is: on the picture, on the corner mark, or a press that was held until the
   * flyout opened (its release is then not a click on the picture). Null between presses.
   */
  const press = useRef<'picture' | 'corner' | 'held' | null>(null)

  const stopTimer = () => {
    window.clearTimeout(holdTimer.current)
    holdTimer.current = 0
  }
  /** Stops following the press in progress, if any (see `follow`). */
  const unfollow = useRef<(() => void) | null>(null)
  const arm = useRef(onArm)
  useEffect(() => {
    arm.current = onArm
  })
  useEffect(
    () => () => {
      stopTimer()
      unfollow.current?.()
    },
    [],
  )

  /**
   * Follows a press on the picture until it ends: once the pointer is carried off the button with the press
   * still on, the shape goes along, to be dropped where the press ends on the stage. A finger counts as
   * leaving only when it goes out sideways (up and down it may be scrolling the list of families), and a
   * drag the browser then takes for a scroll after all leaves nothing armed: see `followPress` in carry.ts.
   */
  const follow = (e: PointerEvent<HTMLElement>) => {
    unfollow.current = followPress(
      e,
      () => {
        stopTimer()
        if (press.current !== 'picture') return false
        press.current = null
        setOpen(false)
        // Carried off the button: it is dropped once, where the press ends.
        arm.current(false)
        return true
      },
      {
        // With the capture let go, a press that wanders ends on whatever it is over by then, where the
        // button's own handlers do not hear of it: a finger scrolling the families must not open a flyout.
        ended: (how) => {
          stopTimer()
          if (how === 'cancel') press.current = null
        },
      },
    )
  }

  return (
    <>
      <IconButton
        ref={button}
        size="lg"
        className={cx('rail__group', className)}
        icon={picture}
        label={label}
        help={help}
        shortcut={shortcut}
        active={armed || open}
        tooltipSide="right"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={about ? aboutId : undefined}
        data-rail={name}
        data-family={group}
        data-shows={shows}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          // Touch and pen presses capture the pointer for the pressed element. Let go, so that the stage sees
          // a drag off the button arrive and end (and the kit lets Esc through to cancel it).
          releaseCapture(e)
          stopTimer()
          press.current = inCorner(e) ? 'corner' : 'picture'
          if (press.current !== 'picture') return
          follow(e)
          if (!open) {
            holdTimer.current = window.setTimeout(() => {
              holdTimer.current = 0
              press.current = 'held'
              setOpen(true)
            }, HOLD_MS)
          }
        }}
        onPointerUp={stopTimer}
        onPointerCancel={() => {
          stopTimer()
          press.current = null
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          stopTimer()
          // A finger's long press arrives here as well as at the timer: either way its release is not a click.
          if (press.current !== null) press.current = 'held'
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return
          e.preventDefault()
          e.stopPropagation()
          setOpen(true)
        }}
        onClick={(e) => {
          // Enter and Space arrive here without a press: what an earlier press was does not count for them.
          const how = e.detail === 0 ? null : press.current
          press.current = null
          // The release of a press that was held until the flyout opened is not a click on the picture.
          if (how === 'held') return
          // The corner mark opens and closes the flyout.
          if (how === 'corner') {
            setOpen((was) => !was)
            return
          }
          setOpen(false)
          onArm(e.shiftKey)
          // From the keyboard: the next thing happens on the stage, where Enter drops the shape.
          if (e.detail === 0) releaseFocus()
        }}
      />
      {/* At the end of the page and never beside the button: the strip of families reads the button's siblings for its step. */}
      {about && (
        <Portal>
          <span id={aboutId} hidden>
            {about}
          </span>
        </Portal>
      )}
      <Flyout
        open={open}
        onClose={() => setOpen(false)}
        anchor={button}
        label={title}
        className="rail-flyout rail-flyout--tiles"
      >
        {children}
      </Flyout>
    </>
  )
}
