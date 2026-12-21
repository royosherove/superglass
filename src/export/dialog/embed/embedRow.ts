import { create } from 'zustand'
import { FIELDS_AT_REST } from './embedFields'
import type { EmbedFields } from './embedFields'

/**
 * Whether the row Embed in HTML of the Export window is in hand, and what the two fields of its panel hold.
 * Neither is kept in this browser, and neither is a setting of an export. The row is let go when a format is
 * taken in hand; the fields keep what they hold for as long as the window is open, and the window puts both to
 * rest when it closes. Whoever wants the window to open on the row takes it before opening the window.
 */
interface EmbedRow {
  inHand: boolean
  fields: EmbedFields
  take: () => void
  letGo: () => void
  fill: (fields: Partial<EmbedFields>) => void
  rest: () => void
}

export const useEmbedRow = create<EmbedRow>((set) => ({
  inHand: false,
  fields: FIELDS_AT_REST,
  take: () => set({ inHand: true }),
  letGo: () => set({ inHand: false }),
  fill: (fields) => set((s) => ({ fields: { ...s.fields, ...fields } })),
  rest: () => set({ inHand: false, fields: FIELDS_AT_REST }),
}))
