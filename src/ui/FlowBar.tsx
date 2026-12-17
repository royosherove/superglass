import { Pause, Play, Radio, Square, Zap } from 'lucide-react'
import { Fragment, useEffect, useReducer } from 'react'
import { getCommand, isEnabled, liveChord, onCommandsChanged, runCommand } from '../commands/registry'
import { liveNow } from '../sim/bar/feedText'
import { LiveFeedPanel } from '../sim/bar/LiveFeedPanel'
import { flowReadout, formatSpeed } from '../sim/bar/readout'
import { useFeedNow } from '../sim/bar/useFeedNow'
import { FLOW_SPEEDS, setFlowSpeed, stepFlowSpeed, useSim } from '../sim/simStore'
import { useDoc } from '../store/docStore'
import { IconButton, MenuButton, Popover, Toolbar, ToolbarGroup } from './kit'
import type { MenuItem } from './kit'
import { FlowMarks } from './workMark/FlowMarks'
import '../sim/bar/flowBar.css'

/**
 * The data-flow transport, floating at the bottom centre of the stage: play / pause, stop, send a burst,
 * speed, and the live feed. Quiet while nothing flows; once something has, a one-line readout appears above it.
 *
 * Every button goes through its `flow.*` command, so the bar, the hotkeys, the menus and the palette cannot
 * drift apart. Should a command not be registered, the button drives the simulation directly instead.
 */
export function FlowBar() {
  const playing = useSim((s) => s.playing)
  const stats = useSim((s) => s.stats)
  const feedOpen = useSim((s) => s.liveFeedOpen)
  const { feed, now } = useFeedNow()
  const speed = useDoc((s) => s.doc.settings.sim.speed)
  useCommandsRegistered()

  const sim = useSim.getState()
  const readout = flowReadout(playing, stats)
  const canStop = playing || readout !== null
  const live = liveNow(feed, now)

  return (
    <div className="flowbar">
      {/* Which colour is from which shape: where shapes are marked, and while data flows where it starts at several (ui/workMark). */}
      <FlowMarks flowing={canStop} />
      {readout && (
        // Not a live region: it changes four times a second, which no one wants read out.
        // `data-stage-bar` tells the selection toolbar, which keeps off whatever floats on the stage, that this does.
        <div className="flowbar__readout" data-testid="flow-readout" data-stage-bar="">
          <Phrases text={readout} />
        </div>
      )}
      <Toolbar className="flowbar__bar" aria-label="Data flow" data-testid="flow-bar">
        <ToolbarGroup aria-label="Playback">
          <IconButton
            icon={playing ? <Pause /> : <Play />}
            label={playing ? 'Pause data flow' : 'Play data flow'}
            shortcut={chordOf('flow.toggle')}
            active={playing}
            onClick={() => run('flow.toggle', sim.toggle)}
          />
          <IconButton
            icon={<Square />}
            label={titleOf('flow.stop', 'Stop and reset data flow')}
            shortcut={chordOf('flow.stop')}
            disabled={!canStop}
            onClick={() => run('flow.stop', sim.stop)}
          />
          <IconButton
            icon={<Zap />}
            label={titleOf('flow.burst', 'Send a burst of packets')}
            shortcut={chordOf('flow.burst')}
            onClick={() => run('flow.burst', () => sim.burst())}
          />
        </ToolbarGroup>
        <ToolbarGroup aria-label="Speed">
          <MenuButton label={formatSpeed(speed)} className="flowbar__speed" items={() => speedItems(speed)} />
        </ToolbarGroup>
        <ToolbarGroup>
          <Popover
            side="top"
            align="center"
            label="Live events"
            className="flowfeed"
            open={feedOpen}
            onOpenChange={sim.setLiveFeedOpen}
            trigger={<IconButton icon={<Radio />} label={live.label} active={feedOpen || live.state === 'arriving' || live.state === 'listening'} />}
          >
            <LiveFeedPanel popover />
          </Popover>
        </ToolbarGroup>
      </Toolbar>
    </div>
  )
}

/**
 * The readout with each of its phrases ("12 moving", "0.0 per second") kept whole, so that on a stage too narrow
 * for all of it in one line it breaks after a comma and nowhere else. The text itself is unchanged.
 */
function Phrases({ text }: { text: string }) {
  // A comma inside a number ("1,613 delivered") has no space after it, so it does not end a phrase.
  const phrases = text.split(', ')
  return phrases.map((phrase, i) => (
    <Fragment key={i}>
      <span className="flowbar__phrase">{phrase}</span>
      {i < phrases.length - 1 && ', '}
    </Fragment>
  ))
}

/** Runs a command; when it is not registered (or is disabled), does the plain thing instead. */
function run(commandId: string, otherwise: () => void): void {
  if (!runCommand(commandId)) otherwise()
}

function chordOf(commandId: string): string | undefined {
  return liveChord(commandId)
}

/** A button is called what its command is called: one name in the bar, the menus, the palette and the cheat sheet. */
function titleOf(commandId: string, otherwise: string): string {
  return getCommand(commandId)?.title ?? otherwise
}

/** The speed menu: every speed on offer, then the two stepping commands, which is where their keys are shown. */
function speedItems(speed: number): MenuItem[] {
  const step = (commandId: string, label: string, direction: 1 | -1): MenuItem => {
    const command = getCommand(commandId)
    const atEnd = direction > 0 ? speed >= FLOW_SPEEDS[FLOW_SPEEDS.length - 1] : speed <= FLOW_SPEEDS[0]
    return {
      id: commandId,
      label,
      shortcut: liveChord(commandId),
      disabled: command ? !isEnabled(command) : atEnd,
      onSelect: () => run(commandId, () => stepFlowSpeed(direction)),
    }
  }
  return [
    ...FLOW_SPEEDS.map(
      (s): MenuItem => ({
        id: `speed-${s}`,
        label: formatSpeed(s),
        checked: Math.abs(s - speed) < 1e-9,
        onSelect: () => setFlowSpeed(s),
      }),
    ),
    { type: 'separator' },
    step('flow.slower', 'Slower', -1),
    step('flow.faster', 'Faster', 1),
  ]
}

/** Re-renders when commands are registered or replaced, so tooltips show the keys that really work. */
function useCommandsRegistered(): void {
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  useEffect(() => onCommandsChanged(refresh), [])
}
