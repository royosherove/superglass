/**
 * The flags for the browser that draws the app served on this address, to stand behind every other flag; or the
 * sentence of why none is made, where the address names no host that can be read: see ./drawingBrowserFlags.mjs.
 */
export declare function drawingBrowserFlags(appAddress: string): { flags: string[] } | { refused: string }
