import { useEffect } from 'react'
import { useStore } from 'zustand'
import { sendWay } from './sendWay'
import type { ComposerHands } from './store'
import { useVoice, voice } from './voice'
import { useOffered } from './where'
import { LISTENING_HINT } from './words'

/**
 * The Composer's part in talking. It hands its own `send`, and whether and why not Enter would send, to the
 * store that judges what is heard (a spoken message goes through that `send` and nothing else), and answers
 * what stands beside the buttons in place of the Composer's own hint while the microphone is on; null where
 * the Composer's own stands (it names "send it" first where only those words send). `here` is false for a box
 * the microphone is not for.
 */
export function useTalking(hands: ComposerHands, here: boolean): string | null {
  const talking = useOffered() && here
  const on = useVoice((s) => s.mic === 'on')
  const way = useStore(sendWay, (s) => s.way)
  // Laid anew at every drawing: `send` and `canSend` are the ones of the box as it stands.
  useEffect(() => {
    if (!talking) return
    voice.composer(hands)
    return () => voice.composer(null)
  })
  return talking && on ? LISTENING_HINT[way] : null
}
