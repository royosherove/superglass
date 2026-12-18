/**
 * What is said where bundling is turned on and the drawing is drawn as before: one sentence a cause, by the
 * keys that `whyNoCable` of geometry/routing.ts answers. The command "Bundle curved connectors" says it, and
 * `setSettings` ends its answer with it: both read this file. No sentence names a number or a text of the
 * drawing. (This file imports nothing: the browser cases read it.)
 */
export const NOT_BUNDLED = Object.freeze({
  noneCurved: 'Nothing to bundle: only curved connectors are bundled, and none here is curved.',
  noThree: 'Nothing to bundle: no three curved connectors that look alike join the same two zones or shapes here.',
  layers: 'Not bundled: these connectors join shapes on two layers.',
  bends: 'Not bundled: these connectors keep bend points you placed. Remove them and they can run together.',
  round: 'Not bundled: these connectors bend round a shape. A bundle takes connectors that run in one bow.',
  inside: 'Not bundled: these connectors end at a shape inside another shape.',
  upDown: 'Not bundled: these connectors leave a shape upwards or downwards.',
  short: 'Not bundled: these connectors are too short to run together.',
  spreadZones: 'Not bundled: the shapes these lines join lie further apart along the edge of their zones than the zones stand from each other.',
  spread: 'Not bundled: these lines lie further apart at one end than their two ends stand from each other.',
  nearZones: 'Not bundled: the two zones stand too close together for the lines to draw together and part again.',
  near: 'Not bundled: the two ends of these lines stand too close together for them to draw together and part again.',
  blocked: 'Not bundled: a shape stands where the bundle would run.',
  past: 'Not bundled: this drawing has more curved connectors or zones than bundling looks at.',
})
