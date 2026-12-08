/**
 * The time the sheets' own short moves go by (the pulse of a sheet, the step back of the other layers): the
 * wall's, not the frames', so that each takes its time however slowly frames come. In milliseconds.
 */
export function wallClock(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}
