import { create } from 'zustand'
import type { AgentClient } from '../../../remote/agent'

/**
 * Whether the server is keeping chats right now, for the chat itself to say. The dialog "Chat history" says it
 * above its list; a person who never opens the dialog would go on asking with no word that what is said is in
 * no file. `problem`: the server's own sentence while any chat is not written, null while all are.
 */
export const useKeptNow = create<{ problem: string | null }>()(() => ({ problem: null }))

/**
 * Asks the server whether chats are being kept. Where it gives no answer, what was known stands: that the
 * server is gone, or has no chat, is the chat's own to say.
 */
export async function lookWhetherKept(api: Pick<AgentClient, 'chats'>): Promise<void> {
  try {
    const list = await api.chats()
    useKeptNow.setState({ problem: list?.problem ?? null })
  } catch {
    // Nobody answered: the chat's look for its server says so.
  }
}
