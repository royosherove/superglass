import type { ReactNode } from 'react'
import { cx } from './cx'

/**
 * The slot every kit component puts an icon in. It normalises whatever is passed (a lucide icon, an inline SVG)
 * to the kit's icon size (16px) and stroke (1.75), so callers write `icon={<Download />}` with no props.
 */
export function Icon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx('k-icon', className)} aria-hidden="true">
      {children}
    </span>
  )
}
