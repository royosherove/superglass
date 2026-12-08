import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { ariaKeyShortcut } from './chord'
import { cx } from './cx'
import { control } from './focus'
import { Icon } from './Icon'
import { Kbd } from './Kbd'
import type { Side } from './placement'
import { Tooltip } from './Tooltip'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** default: outlined. primary: the one main action of a view. ghost: no outline until hovered. danger: destructive. */
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  /** Leading icon. */
  icon?: ReactNode
  /** Registry chord shown as key caps after the label: 'Mod+E'. The button does not bind the key itself. */
  shortcut?: string
  ref?: Ref<HTMLButtonElement>
}

/** A text button. Children are the label. */
export function Button({
  variant = 'default',
  size = 'md',
  icon,
  shortcut,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx('k-btn', `k-btn--${variant}`, size === 'sm' && 'k-btn--sm', className)}
      aria-keyshortcuts={shortcut ? ariaKeyShortcut(shortcut) : undefined}
      {...control}
      {...rest}
    >
      {icon && <Icon>{icon}</Icon>}
      {children !== undefined && children !== null && <span className="k-btn__label">{children}</span>}
      {shortcut && <Kbd chord={shortcut} className="k-btn__kbd" />}
    </button>
  )
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  icon: ReactNode
  /** Names the button: it is the accessible name and the tooltip text. */
  label: string
  /** What the tooltip shows in place of the label; the label stays the accessible name. */
  help?: ReactNode
  /** Pressed / selected state (current tool, a toggle that is on). Omit for a plain action button. */
  active?: boolean
  /** Registry chord shown in the tooltip: 'V', 'Mod+D'. */
  shortcut?: string
  /** sm 24px, md 28px, lg 36px (the tool rail). */
  size?: 'sm' | 'md' | 'lg'
  tooltipSide?: Side
  ref?: Ref<HTMLButtonElement>
}

/** A square, icon-only button. Its label shows in a tooltip, together with the shortcut. */
export function IconButton({
  icon,
  label,
  help,
  active,
  shortcut,
  size = 'md',
  tooltipSide,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip content={help ?? label} shortcut={help === undefined ? shortcut : undefined} side={tooltipSide}>
      <button
        type={type}
        className={cx('k-iconbtn', size !== 'md' && `k-iconbtn--${size}`, active && 'is-active', className)}
        aria-label={label}
        aria-pressed={active}
        aria-keyshortcuts={shortcut ? ariaKeyShortcut(shortcut) : undefined}
        {...control}
        {...rest}
      >
        <Icon>{icon}</Icon>
      </button>
    </Tooltip>
  )
}
