import { ScanEye, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { LOOK_ORDER } from '../../../factory/observe'
import { AwsBar } from '../../aws/bar/AwsBar'
import { cx, IconButton, MenuButton } from '../../kit'
import type { MenuItem } from '../../kit'
import { runOr, shellCommand, useShellCommand } from '../useShellCommand'
import { nextLook, setLook, stepProblem } from './actions'
import { HIGHLIGHT_NEXT, highlighting, lookName } from './lookWords'
import { useObserve } from './store'
import './observe.css'

/**
 * The Observe view's three buttons at the right end of the playback bar: Previous problem, Next problem and
 * Highlight. The specification's 11.10 leaves them out; they stay because they work, in line
 * with its 2.6 and 11.8: the two arrows run `observe.problem.previous` and `observe.problem.next` and show the
 * chord each has (Shift+Y for the next; the previous has none). Highlight is the one place a look is chosen with
 * the pointer: it opens a menu of the looks by their names (./lookWords.ts), the one in use ticked, and
 * its icon is in the accent colour while a look is on. It shows no chord: a look has none. A fourth button, AWS,
 * is the live map's own (../../aws/bar/AwsBar.tsx): live events from an AWS account, and the recorded request.
 */
export function ObserveExtras() {
  const look = useObserve((s) => s.look)
  return (
    <>
      <ExtraButton
        command="observe.problem.previous"
        icon={<ProblemIcon next={false} />}
        label="Previous problem"
        otherwise={() => stepProblem(-1)}
      />
      <ExtraButton command="observe.problem.next" icon={<ProblemIcon next />} label="Next problem" otherwise={() => stepProblem(1)} />
      <MenuButton
        label={highlighting(lookName(look).toLowerCase())}
        icon={<ScanEye />}
        align="end"
        className={cx('observe-extras__look', look !== 'all' && 'observe-extras__look--on')}
        items={lookItems}
      />
      <AwsBar />
    </>
  )
}

/** A button of the playback bar: it runs its command, shows the command's chord and greys out while the command is off. */
function ExtraButton({ command, icon, label, otherwise }: { command: string; icon: ReactNode; label: string; otherwise: () => void }) {
  const state = useShellCommand(command)
  return (
    <IconButton
      icon={icon}
      label={label}
      shortcut={state.chord}
      disabled={!state.enabled}
      data-command={command}
      onClick={() => runOr(command, otherwise)}
    />
  )
}

/** The warning triangle with a chevron beside it: to the left for the previous problem, to the right for the next. */
function ProblemIcon({ next }: { next: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <TriangleAlert x={next ? 0 : 6} y={5} width={18} height={18} strokeWidth={2.3} />
      <path d={next ? 'm19 2 4 4-4 4' : 'm5 2-4 4 4 4'} />
    </svg>
  )
}

/** The menu of Highlight: every look, the one in use ticked; then the command that goes to the next one, and round again. */
function lookItems(): MenuItem[] {
  const { look } = useObserve.getState()
  const next = shellCommand('observe.look.next')
  return [
    ...LOOK_ORDER.map(
      (id): MenuItem => ({
        id,
        label: lookName(id),
        checked: id === look,
        onSelect: () => runOr(`observe.look.${id}`, () => setLook(id)),
      }),
    ),
    { type: 'separator' },
    {
      id: 'next',
      label: HIGHLIGHT_NEXT,
      disabled: !next.enabled,
      onSelect: () => runOr('observe.look.next', () => nextLook()),
    },
  ]
}
