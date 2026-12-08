import { FlaskConical, Milestone, Repeat2 } from 'lucide-react'
import type { CSSProperties, ReactElement } from 'react'
import { toast } from '../../../commands/context'
import { useRun } from '../../../factory'
import { IconButton } from '../../kit'
import { runOr, useShellCommand } from '../useShellCommand'
import { KEEP_TITLE } from './bottleneckWords'
import { TRY_TITLE } from './commands'
import { cannotKeep, goToWorst, keep, NO_WORST_MOMENT, nothingInHand, tryInHand, useSession } from './session'

/**
 * The Bottleneck view's three buttons at the right end of the playback bar, after Present, once a run is on the
 * stage (ai-factory-toc.md, T3.6): "Go to the worst moment", "Try the one that is picked" and "Keep it and begin
 * again". Each runs what its command runs (`bottleneck.worst`, `bottleneck.try`, `bottleneck.keep`) and shows
 * that command's chord; while a command is not in the registry the button does the same thing through the
 * view's session, so the bar and the keys cannot drift apart.
 *
 * A button that cannot do its thing now is greyed and says why in its tooltip; pressed, it says the same in a
 * toast and does nothing else. It is not disabled for the browser, so the arrow keys of the bar still stop on it
 * and its reason is in reach of the keyboard too.
 */

const GREYED: CSSProperties = { opacity: 0.45, cursor: 'default', background: 'none' }

/** A reason as a sentence, for a toast. */
const sentence = (why: string): string => (/[.!?…]$/.test(why) ? why : `${why}.`)

function BarButton({ id, label, icon, why, otherwise }: { id: string; label: string; icon: ReactElement; why: string | undefined; otherwise: () => void }) {
  const command = useShellCommand(id)
  // The command's own reason where it gives one; else the session's.
  const reason = command.registered && !command.enabled ? (command.unavailable ?? why) : why
  const greyed = reason !== undefined
  return (
    <IconButton
      icon={icon}
      label={greyed ? `${label}. ${sentence(reason)}` : label}
      shortcut={command.chord}
      aria-disabled={greyed ? true : undefined}
      style={greyed ? GREYED : undefined}
      data-command={id}
      onClick={() => {
        if (greyed) toast(sentence(reason))
        else runOr(id, otherwise)
      }}
    />
  )
}

export function Extras() {
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const known = useRun((s) => s.constraint !== null && s.part === 'load' && s.status === 'ready')
  // What is in hand and what can be kept follow the run, the scenario and the view's own store.
  useSession()
  if (run === null || status === 'none') return null

  return (
    <>
      <BarButton id="bottleneck.worst" label="Go to the worst moment" icon={<Milestone />} why={known ? undefined : NO_WORST_MOMENT} otherwise={() => void goToWorst()} />
      <BarButton id="bottleneck.try" label={TRY_TITLE} icon={<FlaskConical />} why={nothingInHand()} otherwise={() => void tryInHand()} />
      <BarButton id="bottleneck.keep" label={KEEP_TITLE} icon={<Repeat2 />} why={cannotKeep()} otherwise={() => void keep()} />
    </>
  )
}
