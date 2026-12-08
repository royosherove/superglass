import { ChatRoot } from '../AgentPanel'
import { Composer } from '../Composer'

/** The composer of the chat about the diagram "checkout" in the panel's root, as the panel shows a chat that can be written to. */
export function ComposerInPanel({ working }: { working: boolean }) {
  return (
    <ChatRoot state="chat">
      <Composer diagram="checkout" working={working} blocked={null} />
    </ChatRoot>
  )
}
