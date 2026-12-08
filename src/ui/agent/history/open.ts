import { useUI } from '../../../store/uiStore'

/**
 * Opens the chat history: the one thing its doors run (the header's button, the row of the chat's menu, the
 * command, the row of the Agent menu). It asks nothing of the chat: the dialog says where things stand.
 */
export function openChatHistory(): void {
  useUI.getState().openDialog('chats')
}

/** Closes it: Esc, the dialog's own button, and a chat that was gone on with. */
export function closeChatHistory(): void {
  useUI.getState().openDialog(null)
}
