import { describe, expect, it } from 'vitest'
import { runEndSaid } from './runEnd'
import type { FormatEnd } from './runEnd'

const exported = (name: string): FormatEnd => ({ name, became: 'exported', filename: `Plan.${name.toLowerCase()}` })
const failed = (name: string, reason = `The ${name} export did not finish. Try again.`): FormatEnd => ({ name, became: 'failed', reason })
const stopped = (name: string): FormatEnd => ({ name, became: 'stopped' })

describe('what is said at the end of an export', () => {
  it('says one format as it always was: the name of its file, its reason alone, "Export cancelled"', () => {
    expect(runEndSaid([exported('PNG')])).toEqual({ exported: 'Exported “Plan.png”', failure: null, cancelled: null })
    expect(runEndSaid([failed('PDF', 'No room.')])).toEqual({ exported: null, failure: 'No room.', cancelled: null })
    expect(runEndSaid([stopped('GIF')])).toEqual({ exported: null, failure: null, cancelled: 'Export cancelled' })
  })

  it('says several that were all made in one message: how many, and every format in the order made', () => {
    expect(runEndSaid([exported('PNG'), exported('PDF'), exported('GLB')])).toEqual({ exported: 'Exported 3 files: PNG, PDF and GLB', failure: null, cancelled: null })
    expect(runEndSaid([exported('SVG'), exported('PNG')]).exported).toBe('Exported 2 files: SVG and PNG')
  })

  it('says each failure with its format and its reason, then which formats were exported, and no message of success', () => {
    expect(runEndSaid([exported('PNG'), failed('PDF'), exported('GLB')])).toEqual({
      exported: null,
      failure: 'PDF was not exported: The PDF export did not finish. Try again. Exported: PNG and GLB.',
      cancelled: null,
    })
    expect(runEndSaid([failed('PDF', 'No room.'), exported('PNG'), failed('GLB', 'Too large.')]).failure).toBe('PDF was not exported: No room. GLB was not exported: Too large. Exported: PNG.')
  })

  it('says that no file was exported where every format failed', () => {
    expect(runEndSaid([failed('PDF', 'No room.'), failed('GLB', 'Too large.')]).failure).toBe('PDF was not exported: No room. GLB was not exported: Too large. No file was exported.')
  })

  it('closes a reason that ends without a full stop before the sentence after it', () => {
    expect(runEndSaid([failed('PDF', 'No room'), exported('PNG')]).failure).toBe('PDF was not exported: No room. Exported: PNG.')
  })

  it('says after Cancel which formats were exported before it, and "Export cancelled" alone where none was', () => {
    expect(runEndSaid([exported('PNG'), exported('SVG'), stopped('GIF')])).toEqual({ exported: null, failure: null, cancelled: 'Export cancelled. Exported before that: PNG and SVG.' })
    expect(runEndSaid([stopped('PNG'), stopped('GIF')])).toEqual({ exported: null, failure: null, cancelled: 'Export cancelled' })
  })

  it('says what was exported once where a format failed and the run was then stopped', () => {
    expect(runEndSaid([exported('PNG'), failed('PDF', 'No room.'), stopped('GIF')])).toEqual({
      exported: null,
      failure: 'PDF was not exported: No room. Exported: PNG.',
      cancelled: 'Export cancelled',
    })
  })
})
