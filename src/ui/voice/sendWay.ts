import { createStore } from 'zustand/vanilla'
import { browserKey, readItem, writeItem } from '../../store/browserMemory'

/**
 * When a heard message goes: after a breath, by itself ("when I stop talking"), or never by itself ("only when
 * I say “send it”": for a room where a cough or a neighbour may be written down). The person's choice, kept in
 * this browser.
 */
export type SendWay = 'pause' | 'say'

const KEY = browserKey('voice.send')

function kept(): SendWay {
  return readItem(KEY) === 'say' ? 'say' : 'pause'
}

export const sendWay = createStore<{ way: SendWay }>()(() => ({ way: kept() }))

export function setSendWay(way: SendWay): void {
  sendWay.setState({ way })
  // In a browser that keeps nothing the choice holds for this visit of the page.
  writeItem(KEY, way)
}
