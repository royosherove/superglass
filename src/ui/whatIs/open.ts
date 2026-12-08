import { create } from 'zustand'
import type { Corner } from './place'
import type { WhatIsAt, WhatIsItem } from './when'

/**
 * The card that is OPEN (./OpenCard.tsx): the card of one shape or connector, opened by the command "What is
 * this shape?" (./commands.ts) or by "More" on the pointer's card, which holds the keyboard until it is closed.
 * One at a time; null while none is open. Every opening is an object of its own, so that the card that is
 * opened again for the same item stands where that item is now. `by`: the hand that opened it, which says
 * where the keyboard starts in it. `corner`: the top left corner, on the page, of the card this one takes the
 * place of (a press on a neighbour in a card goes on where that card stood: src/ui/neighbours/hop.ts); null for
 * a card that stands at its item.
 */
export const useOpenCard = create<{ item: WhatIsItem | null; by: WhatIsAt['by']; corner: Corner | null }>(() => ({ item: null, by: 'keys', corner: null }))

export const openCard = (item: WhatIsItem, by: WhatIsAt['by'], corner?: Corner): void => useOpenCard.setState({ item: { ...item }, by, corner: corner ?? null })

export const closeCard = (): void => useOpenCard.setState({ item: null })
