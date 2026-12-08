import { create } from 'zustand'
import { ROADMAP_NUMBERS } from '../../api/roadmapText'
import type { RoadmapNumber } from '../../api/roadmapText'
import { browserKey, savedChoice, saveText } from '../../store/browserMemory'

/** Which of the three numbers stands beside the bar and on the plate: the window's choice, kept by the browser. At first the first of the three: done a day. */
const KEY = browserKey('phaseNumber')

interface Choice {
  which: RoadmapNumber
  choose: (which: RoadmapNumber) => void
}

export const useRoadmapChoice = create<Choice>((set) => ({
  which: savedChoice(
    KEY,
    ROADMAP_NUMBERS.map((one) => one.id),
    ROADMAP_NUMBERS[0].id,
  ),
  choose: (which) => {
    saveText(KEY, which)
    set({ which })
  },
}))
