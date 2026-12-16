/**
 * What the block of an empty chat wears, whoever draws it. The block scrolls in itself where it has no room, and
 * a browser makes a box that scrolls a stop of Tab by itself. Tab pressed on such a box is a key of the drawing,
 * not the browser's (the box is no control), so the keyboard never left it. The block is no stop: what it holds
 * that can be pressed is reached as always.
 */
export const START_BLOCK = { className: 'agent__start', tabIndex: -1 } as const
