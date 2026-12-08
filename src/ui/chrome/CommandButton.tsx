import type { ReactNode } from 'react'
import { runCommand } from '../../commands/registry'
import { Button, IconButton, Tooltip } from '../kit'
import type { ButtonProps, IconButtonProps } from '../kit'
import { useCommand } from './useCommand'

/**
 * Kit buttons wired to a command id. The button never does the work itself: it runs the command, shows the
 * command's shortcut in its tooltip and greys out while the command is unavailable (or not registered yet).
 */

export interface CommandIconButtonProps {
  command: string
  icon: ReactNode
  /** What the button does, in the chrome's own words: its tooltip and accessible name. */
  label: string
  /**
   * Makes it an on / off button that lights up while the command reports itself checked.
   * Pass a boolean to say what the chrome can see for itself; it is used when the command does not report.
   */
  toggle?: boolean
  /**
   * Makes it an on / off button whose state the chrome decides, whatever the command reports. For a button
   * that is worded the other way round from its command ("Perspective" for a command that turns it off).
   */
  pressed?: boolean
  size?: IconButtonProps['size']
  tooltipSide?: IconButtonProps['tooltipSide']
  className?: string
}

export function CommandIconButton({
  command,
  icon,
  label,
  toggle,
  pressed,
  size,
  tooltipSide,
  className,
}: CommandIconButtonProps) {
  const state = useCommand(command)
  return (
    <IconButton
      icon={icon}
      label={label}
      shortcut={state.chord}
      active={pressed ?? (toggle === undefined ? undefined : (state.checked ?? toggle))}
      disabled={!state.enabled}
      size={size}
      tooltipSide={tooltipSide}
      className={className}
      data-command={command}
      onClick={() => runCommand(command)}
    />
  )
}

export interface CommandButtonProps {
  command: string
  /** Tooltip text: what pressing it does. */
  label: string
  /** The visible text. */
  children: ReactNode
  icon?: ReactNode
  variant?: ButtonProps['variant']
  size?: ButtonProps['size']
  tooltipSide?: IconButtonProps['tooltipSide']
  className?: string
  /** Accessible name, when the visible text alone would not say enough ("100%"). */
  'aria-label'?: string
  /** Makes it an on / off button and says which it is now (the chrome decides: it is what the button shows). */
  pressed?: boolean
  /**
   * Pressing it with the pointer leaves the keyboard where it is. For a command that looks at where the cursor
   * is to decide what to do ("Chat with an agent" goes back when the cursor is already in the chat).
   */
  keepFocus?: boolean
  /**
   * Runs right after the command, on a press of this button only (never for the command's key). For an on /
   * off button whose command does not turn it off in every situation.
   */
  afterRun?: () => void
}

export function CommandButton({
  command,
  label,
  children,
  icon,
  variant,
  size,
  tooltipSide,
  className,
  'aria-label': ariaLabel,
  pressed,
  keepFocus,
  afterRun,
}: CommandButtonProps) {
  const state = useCommand(command)
  return (
    <Tooltip content={label} shortcut={state.chord} side={tooltipSide}>
      <Button
        icon={icon}
        variant={variant}
        size={size}
        className={className}
        aria-label={ariaLabel}
        aria-pressed={pressed}
        data-command={command}
        disabled={!state.enabled}
        onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
        onClick={() => {
          runCommand(command)
          afterRun?.()
        }}
      >
        {children}
      </Button>
    </Tooltip>
  )
}
