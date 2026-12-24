/** The words of "Wireframe in 3D" (./wireframeSwitch.ts): each stands here once, where a browser case reads it too. */

export const WIREFRAME_COMMAND = 'view.wireframe'
export const WIREFRAME_TITLE = 'Wireframe in 3D'
export const WIREFRAME_HINT = 'Shapes turn see-through and show their pen edges, the far ones too'

/** What the switch says once it is turned. */
export const WIREFRAME_SWITCHED = {
  on: 'Shapes drawn by hand are see-through in the 3D view now, until you reload the page.',
  off: 'Shapes are solid in the 3D view again.',
}

/** Why the row is greyed under a set that draws exact lines, with the name of the set that draws them by hand; without it where the page holds no such set. */
export const chooseSet = (set: string | undefined): string => (set ? `Choose the icon set ${set} first` : 'Choose an icon set that is drawn by hand first')
/** Why it is greyed in a drawing that is too heavy for the pen to draw the edges of its shapes in 3D. */
export const TOO_LARGE_FOR_WIRES = 'This drawing is too large for pen edges in 3D'
