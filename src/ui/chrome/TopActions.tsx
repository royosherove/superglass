import { BotMessageSquare, CircleQuestionMark, Download, GraduationCap, Moon, Pause, Play, Sun } from 'lucide-react'
import { useRun } from '../../factory'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { useSim } from '../../sim/simStore'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { cardTakesDoors } from '../agent/actions'
import { cx } from '../kit'
import { CommandButton, CommandIconButton } from './CommandButton'

/**
 * A lit button is turned off by one press. `agent.chat` goes back to the layers and properties only when the
 * cursor is in the chat, which is right for its key (J on the stage puts the cursor in a chat that is already
 * open) and not enough for a button that shows on and off: after a click on the stage, a press would only
 * move the cursor, and the button would stay lit. So when the chat was open and the command left it open, the
 * button finishes the job. (Nothing to do when the command went back by itself.) Not at the card that stands in
 * the message box's place: there the command took the chat's door, which saves the drawing and brings the box.
 */
export function leaveChatIfStillOpen(): void {
  const ui = useUI.getState()
  if (ui.sidePanel === 'agent' && !cardTakesDoors()) ui.setSidePanel('design')
}

/** What the Play button runs, which goes by the interface (docs/design/ai-factory-core.md, 1.5). */
const PLAY_COMMAND = { factory: 'run.toggle', basic: 'flow.toggle' } as const

/**
 * What the Play button says it plays: its tooltip (`label`) and its accessible name (`name`). One button and
 * one key (Space) in both interfaces; the words say which of the two it is.
 *
 * In Basic the data flow, as it always did. In AI factory the scenario in hand, as a run on the stage, in the
 * very words of the playback bar's own Play button, which is on the same screen and runs the same command:
 * "the story" while the playhead goes by steps (Build, Story), "the run" while it goes in time (Simulate,
 * Observe).
 */
function playWords(appMode: AppMode, motion: 'beats' | 'time', playing: boolean): { label: string; name: string } {
  const verb = playing ? 'Pause' : 'Play'
  if (appMode === 'basic') return { label: `${verb} the data flow`, name: `${verb} data flow` }
  const words = `${verb} ${motion === 'beats' ? 'the story' : 'the run'}`
  return { label: words, name: words }
}

/**
 * The actions at the right of the top bar: the chat with an agent, play or pause (the story or the run, or in
 * Basic the data flow), export, theme, help. The text buttons wrap their words in `chrome-top__word`, which the top bar
 * hides when it runs short of room, leaving the icon; that is why each also carries an explicit accessible name.
 */
export function TopActions() {
  const appMode = useUI((s) => s.appMode)
  const flowing = useSim((s) => s.playing)
  const running = useRun((s) => s.playing)
  const loopsAlone = useLoopsAlone((s) => s.playing)
  const motion = useRun((s) => s.motion)
  const playing = appMode === 'factory' ? running || loopsAlone : flowing
  const said = playWords(appMode, motion, playing)
  const theme = useUI((s) => s.theme)
  const chatting = useUI((s) => s.sidePanel === 'agent')

  return (
    <>
      {/*
        The way into building with an agent (section 4.16), and back: lit while the chat is open. It runs the
        command; the side panel is the chat. The command goes back to the layers and properties when the cursor
        is already in the chat, so pressing the button must not be what takes the cursor out of it.
      */}
      <CommandButton
        command="agent.chat"
        label="Chat with an agent that builds and changes the diagram"
        aria-label="Agent chat"
        icon={<BotMessageSquare />}
        className="chrome-top__action chrome-agent"
        tooltipSide="bottom"
        pressed={chatting}
        keepFocus
        afterRun={chatting ? leaveChatIfStillOpen : undefined}
      >
        <span className="chrome-top__word">Agent</span>
      </CommandButton>
      <CommandButton
        command={PLAY_COMMAND[appMode]}
        label={said.label}
        aria-label={said.name}
        icon={playing ? <Pause /> : <Play />}
        className={cx('chrome-top__action chrome-flow', playing && 'is-playing')}
        tooltipSide="bottom"
      >
        {/* Both words share one cell, so the button is as wide as the longer one and nothing shifts on toggle. */}
        <span className="chrome-top__word chrome-swap">
          <span aria-hidden={playing} data-current={playing ? undefined : ''}>
            Play
          </span>
          <span aria-hidden={!playing} data-current={playing ? '' : undefined}>
            Pause
          </span>
        </span>
      </CommandButton>
      <CommandButton
        command="file.export"
        label="Export"
        aria-label="Export"
        icon={<Download />}
        variant="primary"
        className="chrome-top__action"
        tooltipSide="bottom"
      >
        <span className="chrome-top__word">Export</span>
      </CommandButton>
      <CommandIconButton
        command="view.theme"
        icon={theme === 'dark' ? <Moon /> : <Sun />}
        label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}
        tooltipSide="bottom"
      />
      <CommandIconButton command="help.tutorials" icon={<GraduationCap />} label="Tutorials" tooltipSide="bottom" />
      {/* The question mark is both "help" and the key that opens it. */}
      <CommandIconButton
        command="help.shortcuts"
        icon={<CircleQuestionMark />}
        label="Keyboard shortcuts"
        tooltipSide="bottom"
      />
    </>
  )
}
