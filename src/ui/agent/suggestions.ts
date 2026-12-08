import { useMemo } from 'react'
import { addressesBroken } from '../../api/webStands'
import { useUI } from '../../store/uiStore'
import type { AppMode } from '../../store/uiStore'
import { useFactoryViewParts } from '../factory/slots'
import { agent } from './agent'
import { focusAgentChat } from './actions'

/**
 * What the Agent tab offers to ask (docs/design/ai-factory-spec.md, 12.4 and 5.7). In the AI factory interface
 * the open view says what (`FactoryViewParts.suggestions`), and the tab shows it under its message box, with a
 * conversation under way as well as with none. In Basic, and for a view that has said nothing, there is the
 * empty chat's own list (`SUGGESTIONS` in words.ts) and nothing under the box.
 */

/** A view offers five at most (5.7). */
export const MOST_SUGGESTIONS = 5

const NONE: readonly string[] = Object.freeze([])

/** What to offer under the box: the open view's suggestions in AI factory, each once, five at most; none in Basic. */
export function viewSuggestions(appMode: AppMode, registered: readonly string[] | undefined): readonly string[] {
  if (appMode !== 'factory' || !registered) return NONE
  const said = registered.filter((text, at) => typeof text === 'string' && text.trim() !== '' && registered.indexOf(text) === at)
  return said.length === 0 ? NONE : said.slice(0, MOST_SUGGESTIONS)
}

/** The same for a component: it follows the interface, the open view and what that view registers. */
export function useViewSuggestions(): readonly string[] {
  const appMode = useUI((s) => s.appMode)
  const registered = useFactoryViewParts(useUI((s) => s.factoryView)).suggestions
  return useMemo(() => viewSuggestions(appMode, registered), [appMode, registered])
}

/**
 * What the box holds after a suggestion is pressed while it holds `draft`: the suggestion alone in an empty
 * box; else what the person wrote and the suggestion after it, a space between the two. Pressed a second time
 * it is not written a second time.
 */
export function withSuggestion(draft: string, text: string): string {
  if (draft.trim() === '') return text
  if (draft.endsWith(text)) return draft
  return /\s$/.test(draft) ? draft + text : `${draft} ${text}`
}

/**
 * Puts something to ask in the message box, with the cursor after it, and sends nothing: the person reads it,
 * finishes it ("Draw a factory for: ") or changes it, and sends it themselves. With `keep`, what the box holds
 * stays and the text goes after it: the row under the box is there while a person writes, and a press must not
 * throw away what they wrote. Without it the text takes the box, as the empty chat's own list always did.
 * The text is the app's own and may quote a shape's name: an address in it goes into the box broken
 * (`addressesBroken`), so that no name in a drawing gives the agent a site. What the person wrote stays as it is.
 * The chat is told which words are the app's: sent as they stand, they are named so with the message. They go
 * in with one kind of line break, as a text box holds its text: else the box would change them at the person's
 * next key, and they would pass for the person's own.
 */
export function putInMessageBox(text: string, options: { keep?: boolean } = {}): void {
  const written = addressesBroken(text).replace(/\r\n?/g, '\n')
  const next = options.keep ? withSuggestion(agent.currentDraft(), written) : written
  agent.setDraft(next, written)
  focusAgentChat()
  // Once the box holds the text: the cursor goes after it, where the person carries on.
  window.setTimeout(() => {
    const box = document.querySelector<HTMLTextAreaElement>('[data-agent-panel] [data-agent-message]')
    if (box && box === document.activeElement && box.value === next) box.setSelectionRange(next.length, next.length)
  }, 0)
}
