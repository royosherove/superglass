import { useEffect } from 'react'
import { useUI } from '../../../store/uiStore'
import { fetchedBody, TypingAhead } from '../../kit'
import { closeChatHistory } from './open'

const { Body, fetchBody } = fetchedBody(() => import('./ChatHistoryBody'))

/**
 * The dialog of the chat history. Mounted only while it is open, so every opening starts afresh, and its body is
 * a chunk of its own: nothing of it is in the first download but this.
 */
export function ChatHistoryDialog() {
  const open = useUI((s) => s.dialog === 'chats')
  // The body is fetched as soon as the app stands: two of its doors, the Agent menu and the list of commands,
  // are there from the start, and a person who knows the way presses ↓ and Enter straight after the key that
  // asks for the dialog. Those are keys of the body's list, which nothing keeps while a chunk is on its way.
  useEffect(() => fetchBody(), [])
  return open ? <TypingAhead onClose={closeChatHistory}>{() => <Body />}</TypingAhead> : null
}
