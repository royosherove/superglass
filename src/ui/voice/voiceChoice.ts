import { createStore } from 'zustand/vanilla'
import { browserKey, readItem, removeItem, saveText } from '../../store/browserMemory'

/**
 * Which voice of this computer a person chose to read the agent's answers: what tells that voice from another,
 * kept in this browser and nowhere else; null while the browser's own default reads, and then nothing is kept.
 * What is kept is only ever compared with the voices that the browser lists: it is never drawn and never said.
 */
const KEY = browserKey('voice.chosen')

export const voiceChoice = createStore<{ key: string | null }>()(() => ({ key: readItem(KEY) }))

export function chooseVoice(key: string | null): void {
  voiceChoice.setState({ key })
  // In a browser that keeps nothing the choice holds for this visit of the page.
  if (key === null) removeItem(KEY)
  else saveText(KEY, key)
}
