import { ChevronDown } from 'lucide-react'
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'
import { FieldContext } from './fieldContext'
import { control, restoreFocus } from './focus'
import { Icon } from './Icon'

export interface SectionProps {
  title: string
  /**
   * The heading level of the title. Default 3: a section inside a panel that has a title of its own (an `h2`).
   * Pass 2 when the section is the panel (its title is the panel's title), so the page's headings stay in order.
   */
  level?: 2 | 3 | 4
  /** Controls on the right of the header, usually small icon buttons. */
  actions?: ReactNode
  /** Lets the header fold the section away. */
  collapsible?: boolean
  /** Collapsible sections only. Default true. Read once, and only while `open` is left out. */
  defaultOpen?: boolean
  /**
   * Collapsible sections only. Folds and unfolds the section from outside: when given, the section shows what
   * this says and no longer folds by itself, so a press on its header only calls `onOpenChange`.
   * Leave it undefined and the section keeps its own state, starting from `defaultOpen`.
   */
  open?: boolean
  /** Collapsible sections only. Called once for each press on the header, with the state that press asks for. */
  onOpenChange?: (open: boolean) => void
  className?: string
  children?: ReactNode
}

/** A titled block of a side panel. Sections stack with a hairline between them. */
export function Section({
  title,
  level = 3,
  actions,
  collapsible = false,
  defaultOpen = true,
  open: controlled,
  onOpenChange,
  className,
  children,
}: SectionProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultOpen)
  const isControlled = controlled !== undefined
  const open = controlled ?? uncontrolled
  const folded = collapsible && !open
  const toggle = useRef<HTMLButtonElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const id = useId()
  const titleId = `${id}-title`
  const bodyId = `${id}-body`
  const Heading = `h${level}` as const

  // Folded from outside while the keyboard was in a control of the body: that control is hidden now, and focus
  // would fall back to the page. The header takes it instead, so a field hands over what was typed (it commits
  // on leaving) and Enter unfolds the section again. Keyboard focus that is anywhere else stays where it is.
  // A section that keeps its own state is left alone: it only ever folds at a press on its own header.
  useLayoutEffect(() => {
    if (isControlled && folded && body.current?.contains(document.activeElement)) restoreFocus(toggle.current)
  }, [isControlled, folded])

  return (
    <section className={cx('k-section', className)} aria-labelledby={titleId}>
      <header className="k-section__head">
        <Heading id={titleId} className="k-section__title">
          {collapsible ? (
            <button
              ref={toggle}
              type="button"
              className="k-section__toggle"
              aria-expanded={open}
              aria-controls={bodyId}
              {...control}
              onClick={() => {
                if (!isControlled) setUncontrolled(!open)
                onOpenChange?.(!open)
              }}
            >
              <span className="k-section__name">{title}</span>
              <Icon className="k-section__chevron">
                <ChevronDown />
              </Icon>
            </button>
          ) : (
            title
          )}
        </Heading>
        {actions && <div className="k-section__actions">{actions}</div>}
      </header>
      {/* Kept mounted while folded, so the controls inside keep their state. */}
      <div ref={body} id={bodyId} className="k-section__body" hidden={folded}>
        {children}
      </div>
    </section>
  )
}

export interface FieldProps {
  label: ReactNode
  /** A short explanation under the control. */
  hint?: ReactNode
  /** Put the label above the control instead of beside it (text areas, wide controls). */
  stack?: boolean
  className?: string
  /** The control(s). Kit controls inside are named by `label` automatically. */
  children?: ReactNode
}

/** One row of a form: label on the left (40%), control on the right. */
export function Field({ label, hint, stack = false, className, children }: FieldProps) {
  const id = useId()
  const hasHint = hint !== undefined && hint !== null && hint !== false
  const info = useMemo(
    () => ({ labelId: `${id}-label`, hintId: hasHint ? `${id}-hint` : undefined }),
    [id, hasHint],
  )
  return (
    <div className={cx('k-field', stack && 'k-field--stack', className)}>
      <span id={info.labelId} className="k-field__label">
        {label}
      </span>
      <div className="k-field__control">
        <FieldContext value={info}>{children}</FieldContext>
      </div>
      {hasHint && (
        <p id={info.hintId} className="k-field__hint">
          {hint}
        </p>
      )}
    </div>
  )
}

export interface RowProps extends HTMLAttributes<HTMLDivElement> {
  /** Space between children as a spacing-token step: 1 = 4px, 2 = 8px (default), 3 = 12px, 4 = 16px. 0 = none. */
  gap?: 0 | 1 | 2 | 3 | 4
  /** Cross-axis alignment. Default 'center'. */
  align?: 'start' | 'center' | 'end' | 'baseline' | 'stretch'
  /** Main-axis distribution. Default 'start'. */
  justify?: 'start' | 'center' | 'end' | 'between'
  wrap?: boolean
}

/** A horizontal group of controls with even gaps. */
export function Row({ gap = 2, align = 'center', justify = 'start', wrap = false, className, style, ...rest }: RowProps) {
  return (
    <div
      className={cx('k-row', wrap && 'k-row--wrap', className)}
      style={
        {
          '--k-gap': gap === 0 ? '0px' : `var(--sp-${gap})`,
          alignItems: align === 'start' || align === 'end' ? `flex-${align}` : align,
          justifyContent: justify === 'between' ? 'space-between' : justify === 'center' ? 'center' : `flex-${justify}`,
          ...style,
        } as CSSProperties
      }
      {...rest}
    />
  )
}

export interface DividerProps {
  /** A vertical rule between things in a row, instead of a horizontal one between things in a column. */
  vertical?: boolean
  className?: string
}

/** A hairline. */
export function Divider({ vertical = false, className }: DividerProps) {
  return (
    <div
      role="separator"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      className={cx('k-divider', vertical && 'k-divider--vertical', className)}
    />
  )
}

export interface EmptyStateProps {
  /** What is missing, plainly: "No saved views yet". */
  title: string
  /** What to do about it, in a sentence. */
  hint?: ReactNode
  /** One button that does it. */
  action?: ReactNode
  icon?: ReactNode
  className?: string
}

/** Fills a list or panel that has nothing in it yet, and points at the next step. */
export function EmptyState({ title, hint, action, icon, className }: EmptyStateProps) {
  return (
    <div className={cx('k-empty', className)}>
      {icon && <Icon className="k-empty__icon">{icon}</Icon>}
      <p className="k-empty__title">{title}</p>
      {hint && <p className="k-empty__hint">{hint}</p>}
      {action && <div className="k-empty__action">{action}</div>}
    </div>
  )
}

export interface ProgressProps {
  /** 0..1. Leave undefined (or null) while the amount of work is unknown: the bar then just shows activity. */
  value?: number | null
  /** What is in progress: "Rendering video". The percentage is shown beside it. */
  label?: ReactNode
  className?: string
}

/** A progress bar. */
export function Progress({ value, label, className }: ProgressProps) {
  const id = useId()
  const known = typeof value === 'number' && Number.isFinite(value)
  const percent = known ? Math.round(Math.max(0, Math.min(1, value)) * 100) : 0
  return (
    <div className={cx('k-progress', !known && 'is-indeterminate', className)}>
      {label && (
        <div className="k-progress__head">
          <span id={id} className="k-progress__label">
            {label}
          </span>
          {known && <span className="k-progress__value">{percent}%</span>}
        </div>
      )}
      <div
        className="k-progress__track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? percent : undefined}
        aria-labelledby={label ? id : undefined}
      >
        <div className="k-progress__fill" style={known ? { width: `${percent}%` } : undefined} />
      </div>
    </div>
  )
}

export interface SpinnerProps {
  /** What is happening, for screen readers. Default 'Loading'. */
  label?: string
  size?: 'sm' | 'md'
  className?: string
}

/** A small activity indicator for waits of unknown length. */
export function Spinner({ label = 'Loading', size = 'md', className }: SpinnerProps) {
  return <span role="status" aria-label={label} className={cx('k-spinner', size === 'sm' && 'k-spinner--sm', className)} />
}

export interface StatusLineProps {
  /** Shows the spinner: something is happening right now. */
  busy?: boolean
  /** A small icon in front of the text when not busy (a tick, a warning sign). */
  icon?: ReactNode
  /** muted (default): a note in passing. ok: it worked. danger: it failed. */
  tone?: 'muted' | 'ok' | 'danger'
  /** One small control at the end of the line: "Show details", "Try again". */
  action?: ReactNode
  className?: string
  /** What is happening, in a few plain words: "Adding 3 shapes". */
  children?: ReactNode
}

/**
 * A quiet line that says what is going on, with a spinner while it is. Screen readers hear the text when it
 * changes (it is a polite status), so keep it short and change it only when there is news.
 */
export function StatusLine({ busy = false, icon, tone = 'muted', action, className, children }: StatusLineProps) {
  return (
    <div className={cx('k-status', tone !== 'muted' && `k-status--${tone}`, className)}>
      {busy ? (
        <span className="k-spinner k-spinner--sm k-status__mark" aria-hidden="true" />
      ) : icon ? (
        <Icon className="k-status__mark">{icon}</Icon>
      ) : null}
      <span role="status" className="k-status__text">
        {children}
      </span>
      {action && <span className="k-status__action">{action}</span>}
    </div>
  )
}
