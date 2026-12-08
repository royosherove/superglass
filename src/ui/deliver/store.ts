import { create } from 'zustand'
import { SECTIONS } from '../../api/document'
import type { SectionId } from '../../api/document'

/** The sections left out of the design document in this session (the dialog's tick boxes). Not the file's to keep. */
interface DeliverState {
  off: readonly SectionId[]
  setWanted: (id: SectionId, wanted: boolean) => void
}

export const useDeliver = create<DeliverState>((set) => ({
  off: [],
  setWanted: (id, wanted) => set((state) => ({ off: wanted ? state.off.filter((one) => one !== id) : [...state.off.filter((one) => one !== id), id] })),
}))

/** The sections that are written, in the document's order. */
export const wantedSections = (off: readonly SectionId[]): SectionId[] => SECTIONS.map((section) => section.id).filter((id) => !off.includes(id))
