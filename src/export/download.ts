import { showsNothing, withoutUnseen } from '../api/unseen'
import { fileNameParts } from '../model/fileEnds'

/**
 * Turning an exported Blob into a file on the user's disk, and naming that file.
 */

/**
 * Characters that cannot be part of a file name on Windows, macOS or Linux, and the control characters. The
 * invisible ones, a direction override among them, are gone by then (`withoutUnseen`).
 */
// oxlint-disable-next-line no-control-regex -- control characters are part of what a file name must not contain
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/g
/** Names Windows keeps for devices, with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
/** Longest name before the extension, in characters: comfortably inside every file system's limit. */
const MAX_BASE_LENGTH = 80
/** The most bytes of a file's name, as UTF-8, on the file systems the app's files are written to. */
const MAX_NAME_BYTES = 255
/** What follows the drawing's name in the name of its design document. */
const DOCUMENT_ENDING = ' - design document'
/** What stands between a drawing's name and a phase's in the name of a file of the drawing as of that phase. */
const AS_OF = ', as of '

/** A name with nothing in it that a file's name cannot hold, at whatever length: what is not seen is left out, and a mark that no file name takes is a blank. */
function readable(name: string): string {
  const whole = withoutUnseen(name).normalize('NFC')
  // A diagram named after the file it was opened from must not carry that file's extension into another one.
  return (fileNameParts('drawing', whole, 'in any capitals')?.stem ?? whole.replace(/\.json$/i, '')).replace(FORBIDDEN, ' ').replace(/\s+/g, ' ')
}

/**
 * A diagram's name made safe to use as a file name on any system, keeping it readable: spaces, capitals and
 * non-Latin letters survive; path separators and other illegal characters become spaces; invisible characters
 * are left out, so a name in which nothing is seen is the fallback.
 * The rules are the ones the app saves diagrams under, so "Save" and "Export" give a diagram the same name.
 */
export function safeFileName(name: string, fallback = 'Untitled diagram'): string {
  // By code point, so a character outside the basic plane is never cut in half.
  let base = Array.from(readable(name)).slice(0, MAX_BASE_LENGTH).join('')
  // Windows drops trailing dots and spaces; a leading dot hides the file on macOS and Linux.
  base = base.replace(/^[. ]+|[. ]+$/g, '')
  if (showsNothing(base)) return fallback
  if (RESERVED.test(base)) return `${base} diagram`
  // Windows reads everything before the first dot as the device name, so `con.backup` is refused as well.
  if (RESERVED.test(base.split('.')[0].trim())) return `Diagram ${base}`
  return base
}

/** `<safe diagram name>.<extension>`; the extension may be compound, e.g. `superglass.json`. */
export function exportFileName(name: string, extension: string): string {
  return `${safeFileName(name)}.${extension.replace(/^\.+/, '')}`
}

/**
 * `<drawing>, as of <phase>`: what a file of the drawing as of one of its phases is named after, before
 * `exportFileName` makes it the name of a file. One place for the page that saves the file and for the doors
 * that hand it out. Where the two are longer together than that name holds, the drawing's name gives way and the
 * phase stays whole.
 */
export function nameAsOf(drawing: string, phase: string): string {
  const whole = `${drawing}${AS_OF}${phase}`
  const ending = Array.from(readable(`${AS_OF}${phase}`).replace(/[. ]+$/, ''))
  const room = MAX_BASE_LENGTH - ending.length
  if (room < 1 || Array.from(readable(whole)).length <= MAX_BASE_LENGTH) return whole
  return `${Array.from(readable(drawing)).slice(0, room).join('').replace(/[. ]+$/, '')}${ending.join('')}`
}

/**
 * `<drawing> - design document.<extension>`: the name of the design document's file (docs/design-document.md).
 * One place for the page that saves the file and for the doors that hand its text out.
 */
export function documentFileName(drawing: string, extension: 'html' | 'md'): string {
  // Room for the longer extension, so that the two files of one drawing differ by the extension alone.
  const room = MAX_NAME_BYTES - DOCUMENT_ENDING.length - '.html'.length
  return `${cutToBytes(safeFileName(drawing), room)}${DOCUMENT_ENDING}.${extension}`
}

/** A name cut at a whole letter so that it is `bytes` bytes at the most as UTF-8, with no blank and no dot left where it was cut. */
function cutToBytes(name: string, bytes: number): string {
  const encoder = new TextEncoder()
  if (encoder.encode(name).length <= bytes) return name
  let cut = ''
  let used = 0
  for (const letter of name) {
    used += encoder.encode(letter).length
    if (used > bytes) break
    cut += letter
  }
  return cut.replace(/[. ]+$/, '')
}

/** Saves a Blob to the user's downloads folder under the given name. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // The browser reads the URL after the click returns, so it cannot be revoked straight away.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Base64 `data:` URL of a Blob (for embedding a picture in another file). */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'))
    reader.readAsDataURL(blob)
  })
}
