import { createStore } from 'zustand/vanilla'
import { browserKey, savedSwitch, saveSwitch } from '../../store/browserMemory'

/**
 * Whether the agent's answers are read aloud: the person's choice, off as the app opens, kept in this browser
 * and nowhere else.
 */
const KEY = browserKey('voice.aloud')

export const aloudWay = createStore<{ on: boolean }>()(() => ({ on: savedSwitch(KEY, false) }))

export function setAloud(on: boolean): void {
  aloudWay.setState({ on })
  // In a browser that keeps nothing the choice holds for this visit of the page.
  saveSwitch(KEY, on)
}
