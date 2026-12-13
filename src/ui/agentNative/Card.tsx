import { NAME } from '../../name.mjs'
import { showAgentChat } from '../agent/actions'
import { Button } from '../kit'
import { FirstRunCard } from '../tutorials/Offer'

/**
 * The card of a first load that says what the app is for an agent: an agent drives it by the command line, by
 * the MCP server and by a skill. It stands where the offer of tutorials stands, by the offer's own frame, and
 * like it never takes the keyboard. Whether it is due is decided once for each page load, outside this
 * component (../tutorials/mount.tsx, by `agentCardDue`).
 */

const TITLE = `${NAME.display} is agent native`

const LINES: readonly string[] = [
  `Command line: your agent runs ${NAME.command} commands.`,
  `MCP server: your agent gets the ${NAME.display} tools.`,
  'Skill: it teaches your agent when and how to use them.',
]

export interface AgentNativeProps {
  /** The card stands over the first-run example. */
  firstRun: boolean
  /** The card is on the page: the browser remembers that it was shown. */
  onAppear: () => void
  /** The card goes for good. */
  onGone: () => void
}

export default function AgentNative({ firstRun, onAppear, onGone }: AgentNativeProps) {
  /** One more door of the chat: the Agent tab, where connecting an agent of one's own stands first. */
  const connect = (): void => {
    onGone()
    showAgentChat()
  }
  const text = LINES.map((line) => (
    <span key={line} className="tutorial-offer__line">
      {line}
    </span>
  ))
  return (
    <FirstRunCard firstRun={firstRun} title={TITLE} text={text} onAppear={onAppear} mark={{ 'data-agent-native': '' }}>
      <Button size="sm" variant="primary" data-agent-native-button="connect" onClick={connect}>
        Connect your agent
      </Button>
      <Button size="sm" data-agent-native-button="close" onClick={onGone}>
        Close
      </Button>
    </FirstRunCard>
  )
}
