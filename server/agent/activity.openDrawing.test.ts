import { describe, expect, it } from 'vitest'
import { describeFailure, describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of set_view that names another diagram of the workspace: that the
 * diagram was asked for, with its id between quotation marks. What became of it is not known at the call: the
 * line of a call that failed says so with the tool's reason.
 */

const told = (drawing: unknown, more: Record<string, unknown> = {}) => describeToolCall('mcp__superglass__set_view', { id: 'line', drawing, ...more })
/** A text made from code points: a row never holds a mark that is not seen. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)
/** A mark that a terminal obeys, that turns a line or that no person sees, and a half of a mark that stands alone. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u

describe('the line of the chat for a diagram that the agent asks for', () => {
  it('says that the diagram was asked for, by its id between quotation marks, and is of the view', () => {
    expect(told('checkout')).toEqual({ line: 'Asked for the diagram "checkout"', kind: 'view' })
  })

  it('is the whole line of that call, whatever else the call holds', () => {
    expect(told('checkout', { mode: '3d', frame: 'all' }).line).toBe('Asked for the diagram "checkout"')
  })

  it('cuts an id of 120 letters to 40, inside the quotation marks', () => {
    const line = told('x'.repeat(120)).line
    expect(line).toBe(`Asked for the diagram "${'x'.repeat(39)}…"`)
    expect(line.length).toBeLessThanOrEqual('Opened the diagram inside '.length + 40)
  })

  it('writes out a line break and a mark that turns the direction of writing: the line stays one line of letters', () => {
    const line = told(`check${mark(0x0a)}out${mark(0x202e)}${mark(0x1b)}[2J`).line
    expect(line.startsWith('Asked for the diagram "')).toBe(true)
    expect(UNSEEN.test(line)).toBe(false)
    expect(line).toContain('\\u202e')
  })

  it('says of a call that failed that it did not work, with what was asked and the reason of the tool', () => {
    expect(describeFailure(told('checkout', { mode: '3d' }), '"drawing" goes alone.').line).toBe('This did not work: asked for the diagram "checkout" ("drawing" goes alone.)')
  })

  it.each([undefined, null, '', '   ', 7, ['checkout']])('leaves the line of the view as it was where "drawing" is %j', (drawing) => {
    expect(told(drawing, { mode: '3d' }).line).toBe('Switched to the 3D view')
  })
})
