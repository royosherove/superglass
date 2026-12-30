import type { AgentState } from '../agent/store'

/** What waits in a message box and is kept nowhere else: a load of the page would lose it. */
type InTheBoxes = Pick<AgentState, 'drafts' | 'pictures' | 'readingPictures' | 'files' | 'waitingFiles'>

/** Whether a message of some chat is begun and not sent: its words, or a picture or a file without a word. */
export function messageWaits({ drafts, pictures, readingPictures, files, waitingFiles }: InTheBoxes): boolean {
  return (
    Object.values(drafts).some((draft) => draft.trim() !== '') ||
    Object.values(readingPictures).some((reading) => reading > 0) ||
    [pictures, files, waitingFiles].some((boxes) => Object.values(boxes).some((waiting) => waiting.length > 0))
  )
}
