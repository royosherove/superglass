import { X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { chordFromEvent, commandsForChord } from '../../commands/registry'
import { isAppChord } from './appChord'
import { IconButton } from './Button'
import { isImeKey } from './chord'
import { cx } from './cx'
import { dialogsChanged, focusInto, focusToRestore, restoreFocus, tabbables, trapTab } from './focus'
import { contain, inLayer, sealed, useLayer } from './layer'
import { LayerScope } from './LayerScope'
import { Portal } from './Portal'

export interface DialogProps {
  open: boolean
  /** Called for Esc, the close button and a press on the scrim: set `open` to false. */
  onClose: () => void
  title: ReactNode
  /** One or two sentences under the title. */
  description?: ReactNode
  /** Usually the buttons, right-aligned: `<><Button>Cancel</Button><Button variant="primary">Export</Button></>`. */
  footer?: ReactNode
  /** Width in px (or any CSS length). Default 440. The dialog never exceeds the viewport. */
  width?: number | string
  className?: string
  children?: ReactNode
}

/** True when `el` has more content than fits and scrolls it vertically. */
function scrolls(el: Element): boolean {
  if (el.scrollHeight <= el.clientHeight + 1) return false
  const overflow = getComputedStyle(el).overflowY
  return overflow === 'auto' || overflow === 'scroll'
}

/**
 * Scrolls the dialog's content by a page for Page Up / Page Down: the scrolling element around whatever has
 * focus, else the first one in the dialog. False when the key is not ours (modifiers held, a text area has the
 * caret) or nothing scrolls.
 */
function scrollByPage(dialog: HTMLElement, e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false
  const target = e.target instanceof HTMLElement ? e.target : null
  if (target && (target.matches('textarea') || target.isContentEditable)) return false
  let scroller: Element | null = null
  for (let el: Element | null = target; el && dialog.contains(el) && !scroller; el = el.parentElement) {
    if (scrolls(el)) scroller = el
  }
  scroller ??= [...dialog.querySelectorAll('*')].find((el) => !el.matches('textarea') && scrolls(el)) ?? null
  if (!scroller) return false
  const page = Math.max(40, scroller.clientHeight * 0.85)
  scroller.scrollBy({ top: e.key === 'PageDown' ? page : -page })
  return true
}

/** Paths of the open dialogs, topmost last. Only the topmost one handles the keyboard. */
const openDialogs: string[] = []

/**
 * A modal dialog. While it is open: focus stays inside (Tab cycles), Esc closes it, and the only global
 * hotkeys that still fire are commands registered with `allowInDialogs`. When it closes, focus goes back to
 * whatever had it before.
 *
 * Opening focus: an element marked `data-autofocus` (or with `autoFocus`), else the first control in the body,
 * else the primary button in the footer.
 */
export function Dialog(props: DialogProps) {
  return props.open ? <OpenDialog {...props} /> : null
}

function OpenDialog({ onClose, title, description, footer, width = 440, className, children }: DialogProps) {
  const layer = useLayer(true)
  const id = useId()
  const surface = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const foot = useRef<HTMLElement>(null)
  // Read during the first render: by the time effects run, an `autoFocus` child may already have focus.
  // Null when the pointer opened the dialog: the keyboard then goes back to the stage, not to the clicked button.
  const [focusedBefore] = useState(focusToRestore)
  const latestClose = useRef(onClose)
  useEffect(() => {
    latestClose.current = onClose
  })

  useLayoutEffect(() => {
    const el = surface.current
    if (el && !el.contains(document.activeElement)) {
      const target =
        el.querySelector<HTMLElement>('[data-autofocus]') ??
        (body.current ? tabbables(body.current)[0] : undefined) ??
        foot.current?.querySelector<HTMLElement>('.k-btn--primary:not(:disabled)') ??
        (foot.current ? tabbables(foot.current)[0] : undefined) ??
        el
      target.focus({ preventScroll: true })
    }
    openDialogs.push(layer.path)
    return () => {
      const i = openDialogs.lastIndexOf(layer.path)
      if (i >= 0) openDialogs.splice(i, 1)
      restoreFocus(focusedBefore)
    }
  }, [layer.path, focusedBefore])

  // Said once the dialog stands on the page, before the next paint, and once it has left it: a layout clean-up
  // runs while the dialog's own element is still there, and `dialogStands` reads the page.
  useLayoutEffect(dialogsChanged, [])
  useEffect(() => dialogsChanged, [])

  // On `document`: after React's handlers (a Select or popover inside the dialog has already consumed its own
  // Esc / Tab by then) and before the app's hotkey listener on `window`.
  useEffect(() => {
    const isTop = () => openDialogs[openDialogs.length - 1] === layer.path
    const onKeyDown = (e: KeyboardEvent) => {
      const el = surface.current
      if (!el || !isTop()) return
      if (isImeKey(e)) {
        // An input method is composing a word in one of the dialog's fields: Esc takes a candidate back, Tab and
        // Page Up / Down walk through them. Such a key is not the dialog's, and not one of the app's hotkeys.
        e.stopPropagation()
        return
      }
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return
        e.preventDefault()
        e.stopPropagation()
        latestClose.current()
      } else if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.stopPropagation()
        trapTab(e, el)
      } else if ((e.key === 'PageDown' || e.key === 'PageUp') && !e.defaultPrevented && scrollByPage(el, e)) {
        // Wherever focus is in the dialog (the filter field of a long sheet), Page Up / Down scroll its content.
        e.preventDefault()
        e.stopPropagation()
      } else {
        // Modal: a key only reaches the app's hotkeys when a command bound to it opted in with `allowInDialogs`.
        const chord = chordFromEvent(e)
        if (chord && commandsForChord(chord).some((command) => command.allowInDialogs)) return
        e.stopPropagation()
        // The chord is still the app's (⌘S, ⌘D…): cancel it, or the browser acts on it instead.
        if (isAppChord(e)) e.preventDefault()
      }
    }
    const onFocusIn = (e: FocusEvent) => {
      const el = surface.current
      if (el && isTop() && !inLayer(e.target, layer.path)) focusInto(el)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [layer.path])

  const titleId = `${id}-title`
  const descriptionId = `${id}-description`
  const style = { '--k-dialog-w': typeof width === 'number' ? `${width}px` : width } as CSSProperties

  return (
    <Portal>
      <div
        className="k-scrim"
        data-k-layer={layer.path}
        {...sealed}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) onClose()
          contain(e)
        }}
      >
        <div
          ref={surface}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
          tabIndex={-1}
          className={cx('k-dialog', className)}
          style={style}
        >
          <LayerScope layer={layer}>
            <header className="k-dialog__head">
              <h2 id={titleId} className="k-dialog__title">
                {title}
              </h2>
              <IconButton icon={<X />} label="Close" shortcut="Escape" size="sm" tooltipSide="bottom" onClick={onClose} />
            </header>
            {description && (
              <p id={descriptionId} className="k-dialog__desc">
                {description}
              </p>
            )}
            <div ref={body} className="k-dialog__body">
              {children}
            </div>
            {footer && (
              <footer ref={foot} className="k-dialog__foot">
                {footer}
              </footer>
            )}
          </LayerScope>
        </div>
      </div>
    </Portal>
  )
}
