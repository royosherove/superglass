/** The heading of the list of layers that are hidden here: what a person reads over the rows, and what a screen reader hears the list called. */
export const HEADING = 'Layers hidden here'

/** What a press on a row does, with the layer's name whole: the row's name for a screen reader, and its tip. */
export const bringBackSays = (name: string): string => `Bring back the layer ${name}`

/** The same in two words, where the layer's name stands beside it: the row of a layer's menu, and the first button of its row in the list of layers of the simple interface. */
export const BRING_BACK = 'Bring back'

/** What the row of a layer's menu says that hides that layer in this window alone. */
export const HIDE_HERE = 'Hide here'

/** What a press on the one button does, which stands while layers are raised and none is hidden here: for one raised layer, and for more. */
export const PUT_IT_BACK = 'Put it back'
export const PUT_THEM_BACK = 'Put them back'

/** What a press on that button does, by how many layers are raised. The button says it after what is raised. */
export const putBackSays = (raised: number): string => (raised === 1 ? PUT_IT_BACK : PUT_THEM_BACK)
