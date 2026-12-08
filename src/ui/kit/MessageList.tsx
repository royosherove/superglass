import { ArrowDown } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { HTMLAttributes, ReactNode, Ref } from 'react'
import { cx } from './cx'
import { control } from './focus'
import { Icon } from './Icon'
import { useMergedRef } from './refs'

export interface MessageListProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** The rows: messages, status lines, whatever the log holds. */
  children?: ReactNode
  /**
   * Change it to jump to the end again and follow new content from there (when the person sends a message, say:
   * pass the number of messages sent).
   */
  pinKey?: string | number
  /** Text of the button that appears once the person has scrolled away from the end. Default 'Jump to latest'. */
  jumpLabel?: string
  /** The scrolling element. */
  ref?: Ref<HTMLDivElement>
}

/** Closer to the end than this counts as "at the end": the list keeps following new content. */
const NEAR_END = 24

/** Scrolls `el` to its end and returns where that is. */
function scrollToEnd(el: HTMLElement): number {
  el.scrollTop = el.scrollHeight
  return el.scrollTop
}

/**
 * A scrolling log that follows its end: while content arrives it stays scrolled to the bottom, unless the person
 * has scrolled up to read; then it stays where they are and offers a button back to the latest. It can be focused
 * with Tab and scrolled from the keyboard. `className` lands on the outer box (give it a height, or let it flex);
 * every other attribute lands on the scrolling element.
 */
export function MessageList({
  children,
  pinKey,
  jumpLabel = 'Jump to latest',
  className,
  onScroll,
  onKeyDown,
  ref,
  ...rest
}: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const jump = useRef<HTMLButtonElement>(null)
  const scrollerRef = useMergedRef(scroller, ref)
  /** True while the list follows its end. A ref: it changes on every scroll event and must not re-render. */
  const following = useRef(true)
  /** The list's place at its last scroll event, or when it last went to the end. Moving up from it is scrolling away. */
  const lastTop = useRef(0)
  const [away, setAway] = useState(false)

  const toEnd = () => {
    const el = scroller.current
    if (!el) return
    following.current = true
    lastTop.current = scrollToEnd(el)
    // The button goes away now. Pressed from the keyboard, it hands the keyboard to the list, so the next Tab
    // carries on from here; left on a button that is gone, the keyboard would fall back to the stage. (After a
    // click the button holds no keyboard focus to pass on.)
    const button = jump.current
    if (button && button === document.activeElement && button.matches(':focus-visible')) el.focus({ preventScroll: true })
    setAway(false)
  }

  // Follow the end whenever the content grows or the box changes size (the message box below it got taller).
  useLayoutEffect(() => {
    const el = scroller.current
    const inner = content.current
    if (!el || !inner || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (following.current) lastTop.current = scrollToEnd(el)
    })
    observer.observe(inner)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // On mount and whenever `pinKey` changes: back to the end.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    following.current = true
    lastTop.current = scrollToEnd(el)
    setAway(false)
  }, [pinKey])

  return (
    <div className={cx('k-msglist', className)}>
      <div
        ref={scrollerRef}
        role="region"
        tabIndex={0}
        className="k-msglist__scroll"
        {...control}
        {...rest}
        onScroll={(e) => {
          const el = e.currentTarget
          const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_END
          // Only moving up is the person scrolling away. A scroll event (the list's own, from following its
          // content) can also arrive after the box around the list has shrunk or the content has grown again:
          // the list is then short of its end though nobody scrolled, and it goes on following.
          if (atEnd) following.current = true
          else if (el.scrollTop < lastTop.current) following.current = false
          lastTop.current = el.scrollTop
          if (following.current && !atEnd) lastTop.current = scrollToEnd(el)
          setAway(!following.current)
          onScroll?.(e)
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e)
          if (e.defaultPrevented || e.target !== e.currentTarget) return
          if (e.metaKey || e.ctrlKey || e.altKey) return
          // The keys that scroll a focused list are the list's, not the stage's.
          if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) e.stopPropagation()
        }}
      >
        <div ref={content} className="k-msglist__content">
          {children}
        </div>
      </div>
      {away && (
        <button ref={jump} type="button" className="k-msglist__jump" {...control} onClick={toEnd}>
          <Icon>
            <ArrowDown />
          </Icon>
          <span>{jumpLabel}</span>
        </button>
      )}
    </div>
  )
}
