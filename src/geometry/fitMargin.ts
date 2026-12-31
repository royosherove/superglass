/**
 * The part of a frame left free on each side of a diagram that is fitted to it. ONE number for the export that
 * frames a picture (`fitFrame` of src/export/capture.ts) and for the check that reckons how large a picture
 * draws a diagram's names (`smallNames` of src/api/check.ts).
 */
export const FIT_MARGIN = 0.07

/**
 * A fitted frame is made by zooming the picture, which for a lens means a longer or a wider one from the same
 * spot. Longer is harmless; much wider than this, from a camera that is close in, bends the diagram like a
 * fish-eye. Below this zoom the camera is moved back to frame the diagram first.
 */
export const WIDEST_LENS_ZOOM = 0.7
