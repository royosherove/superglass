import { useContext, useLayoutEffect, useRef } from 'react'
import type { HTMLAttributes, Ref } from 'react'
import { RailFrame, STAGE_TOP, stageTop } from './railFrame'

export interface FlyoutSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  /**
   * Keep the flyout in one place (the top of the stage) whatever is in it: for a list that is filtered
   * and switched between groups. The popover is positioned from its size, so a list that got shorter
   * would otherwise be placed afresh on every keystroke and the search field would jump from under the cursor.
   */
  anchored?: boolean
  /** The visible panel. */
  ref?: Ref<HTMLDivElement>
}

/**
 * The visible panel of a rail flyout. The kit's popover around it is styled as an invisible frame (see
 * rail.css): when `anchored` the frame is always as tall as the stage, so the popover never moves, while
 * this surface inside it is as tall as its content.
 *
 * The frame is told where the stage starts (the rail's own top edge), so the panel is never taller than the
 * stage and never lies over what the shell puts above it: the top bar, and the strip under it in AI factory.
 */
export function FlyoutSurface({ anchored = false, children, ref, ...rest }: FlyoutSurfaceProps) {
  const frame = useRef<HTMLDivElement>(null)
  const rail = useContext(RailFrame)

  /*
   * Written straight to the element, before anything measures the panel: the flyout that freezes its own
   * height and the kit that places the popover both read its size in this same pass, after this effect.
   */
  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    const top = stageTop(rail?.current)
    if (top === null) el.style.removeProperty(STAGE_TOP)
    else if (el.style.getPropertyValue(STAGE_TOP) !== top) el.style.setProperty(STAGE_TOP, top)
  })

  return (
    <div ref={frame} className={anchored ? 'rail-flyout__frame is-anchored' : 'rail-flyout__frame'}>
      <div
        ref={ref}
        className="rail-flyout__body"
        // A press inside the flyout must not pull focus away from whatever owns the keyboard there (the
        // search field, the list): otherwise the next key typed would go to the stage's hotkeys.
        onMouseDown={(e) => {
          if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
        }}
        {...rest}
      >
        {children}
      </div>
    </div>
  )
}
