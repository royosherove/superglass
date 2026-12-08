/**
 * Forms of the `data:` address of one SVG picture, each with what a browser did with it and what the app says of
 * it (../imageText.ts). `drawn`: the whole Chromium 159 drew the picture of an image element under this address,
 * by the middle pixel of a green picture on an empty page. `told`: the app tells the address as an SVG picture's.
 * Every form that is drawn is told. A form that is told and not drawn is told wider than that browser reads it,
 * and says why.
 */

/** An address of a picture's text, by the text as base64 and as it is written out with percent signs. */
type Make = (base64: string, written: string) => string

export interface AddressForm {
  make: Make
  drawn: boolean
  told: boolean
}

const drawn = (make: Make): AddressForm => ({ make, drawn: true, told: true })
const none = (make: Make): AddressForm => ({ make, drawn: false, told: false })
const wider = (make: Make): AddressForm => ({ make, drawn: false, told: true })

/** What follows the scheme's name in the plain form. */
const tail = (base64: string): string => `:image/svg+xml;base64,${base64}`

/** The word "base64" with a mark at one of its seven places: before it, between two of its letters, behind it. */
const wordWith = (mark: string, at: number): string => `${'base64'.slice(0, at)}${mark}${'base64'.slice(at)}`

/** A tab, a line feed and a return at each place of the word "base64", before the picture's text written out. */
const BROKEN_WORDS: readonly AddressForm[] = ['\t', '\n', '\r'].flatMap((mark) =>
  [0, 1, 2, 3, 4, 5, 6].map((at) => drawn((_, w) => `data:image/svg+xml;${wordWith(mark, at)},${w}`)),
)

export const ADDRESS_FORMS: readonly AddressForm[] = [
  // The forms that a reader for safety handed to the browser first.
  drawn((b) => `data:image/svg+xml;base64,${b}`),
  none((b) => `data:image/svg+xml x;base64,${b}`),
  none((b) => `data:image/svg+xml(x;base64,${b}`),
  none((b) => `data:image/svg+xml (x);base64,${b}`),
  none((_, w) => `data:image/svg+xml x,${w}`),
  none((b) => `data:image/svg+xml%20;base64,${b}`),
  none((b) => `data:image/svg%2Bxml;base64,${b}`),
  drawn((b) => `data:IMAGE/SVG+XML;base64,${b}`),
  drawn((b) => `data: image/svg+xml;base64,${b}`),
  drawn((b) => `data:image/svg+xml ;base64,${b}`),
  // A tab or a line break in the type: the rule for addresses takes it out, and Chromium 159 reads the type with it.
  wider((b) => `data:image/svg+xml\t;base64,${b}`),
  wider((b) => `data:image/svg+xml\n;base64,${b}`),
  wider((b) => `data:image/svg\n+xml;base64,${b}`),
  none((b) => `data:image/svg +xml;base64,${b}`),
  drawn((b) => `data:image/svg+xml;charset=utf-8;base64,${b}`),
  drawn((_, w) => `data:image/svg+xml;x,${w}`),
  none((b) => `data:image/png;base64,${b}`),
  none((b) => `data:;base64,${b}`),
  none((b) => `data:image/svg+xml+x;base64,${b}`),
  drawn((b) => `data:image/svg+xml;;base64,${b}`),
  drawn((b) => `DATA:image/svg+xml;base64,${b}`),
  drawn((b) => `  data:image/svg+xml;base64,${b}`),
  none((b) => `data:image/svg+xml\u000b;base64,${b}`),
  none((b) => `data:image/svg+xml\u00a0;base64,${b}`),
  none((b) => `data:image/svg+xml\u0000;base64,${b}`),
  none((b) => `data:image/svg+xml\\;base64,${b}`),
  none((b) => `data:image/svg+xml/x;base64,${b}`),
  none((b) => `data:image/svg+xml";base64,${b}`),
  none((b) => `data:text/xml;base64,${b}`),
  drawn((b) => `data:image/svg+xml;base64 ,${b}`),
  drawn((b) => `data:image/svg+xml;BASE64,${b}`),
  drawn((b) => `da\tta:image/svg+xml;base64,${b}`),
  // The type is an SVG picture's and the body is none.
  wider((b) => `data:image/svg+xml,x;base64,${b}`),

  // A tab or a line break among the letters of the scheme and before its colon: a browser takes it out.
  drawn((b) => `d\nata${tail(b)}`),
  drawn((b) => `dat\ra${tail(b)}`),
  drawn((b) => `data\t${tail(b)}`),
  drawn((b) => `DA\tTA${tail(b)}`),
  drawn((b) => `d\ta\nt\ra\t${tail(b)}`),
  drawn((_, w) => `da\tta:image/svg+xml,${w}`),
  drawn((_, w) => `da\tta:image/svg+xml;utf8,${w}`),
  none((b) => `da\tta:image/png;base64,${b}`),
  // Anything else among the letters makes another scheme.
  none((b) => `da ta${tail(b)}`),
  none((b) => `da\u000bta${tail(b)}`),
  none((b) => `da\u0000ta${tail(b)}`),
  none((b) => `da\u00adta${tail(b)}`),
  none((b) => `da%09ta${tail(b)}`),

  // A blank or a control character before the address: a browser takes it off.
  drawn((b) => ` data${tail(b)}`),
  drawn((b) => `\tdata${tail(b)}`),
  drawn((b) => `\ndata${tail(b)}`),
  drawn((b) => `\r\ndata${tail(b)}`),
  drawn((b) => `\u0001data${tail(b)}`),
  drawn((b) => `\u0000data${tail(b)}`),
  drawn((b) => `\u001fdata${tail(b)}`),
  drawn((b) => ` \u0001 data${tail(b)}`),
  drawn((b) => `\u000bdata${tail(b)}`),
  drawn((b) => `\u000cdata${tail(b)}`),
  drawn((b) => `\u0001da\tta${tail(b)}`),
  drawn((_, w) => `\u0001data:image/svg+xml,${w}`),
  none((b) => `\u007fdata${tail(b)}`),
  none((b) => `\u0085data${tail(b)}`),
  // A blank that is no blank of an address to a browser: told since before a browser's rule was read here.
  wider((b) => `\u00a0data${tail(b)}`),
  wider((b) => `\ufeffdata${tail(b)}`),
  wider((b) => `\u2028data${tail(b)}`),

  // A blank or a control character behind the address: a browser takes it off, and reads the base64 before it.
  drawn((b) => `data${tail(b)}\u0001`),
  drawn((b) => `data${tail(b)}\u0000`),
  drawn((b) => `data${tail(b)} \t\n`),
  drawn((b) => `data${tail(b)}\u001f\u0001 `),
  drawn((_, w) => `data:image/svg+xml,${w}\u0001`),
  // What a browser leaves behind the body makes it no base64: the address is an SVG picture's and holds none.
  wider((b) => `data${tail(b)}\u007f`),
  wider((b) => `data${tail(b)}\u00a0`),

  // A tab in the head behind the scheme: the rule for addresses takes it out, and Chromium 159 reads the type with it.
  wider((b) => `data:\timage/svg+xml;base64,${b}`),
  wider((b) => `data:im\tage/svg+xml;base64,${b}`),
  wider((b) => `data:image/svg+xml;ba\tse64,${b}`),
  wider((b) => `data:image/svg+xml;base64\t,${b}`),

  // A tab, a line break or a blank inside the base64: a browser reads past it. A control character there makes it no base64.
  drawn((b) => `data:image/svg+xml;base64,${b.slice(0, 20)}\t${b.slice(20)}`),
  drawn((b) => `data:image/svg+xml;base64,${b.slice(0, 20)}\n${b.slice(20)}`),
  drawn((b) => `data:image/svg+xml;base64,${b.slice(0, 20)} ${b.slice(20)}`),
  wider((b) => `data:image/svg+xml;base64,${b.slice(0, 20)}\u0001${b.slice(20)}`),

  // A tab or a line break in the word "base64" or beside it: the rule for addresses takes it out, and Chromium 159 reads the word
  // with it, as another word, and the body as it is written out.
  ...BROKEN_WORDS,
  drawn((_, w) => `data:image/svg+xml;b\ta\ns\re64,${w}`),
  drawn((_, w) => `data:image/svg+xml;BA\tSE64,${w}`),
  wider((b) => `data:image/svg+xml;base\n64,${b}`),
  wider((b) => `data:image/svg+xml;\rbase64,${b}`),
  // Blanks around the word and capital letters in it leave it the word, whatever words stand before it.
  drawn((b) => `data:image/svg+xml; base64,${b}`),
  drawn((b) => `data:image/svg+xml;  base64  ,${b}`),
  drawn((b) => `data:image/svg+xml;Base64,${b}`),
  drawn((b) => `data:image/svg+xml;base64;base64,${b}`),
  drawn((b) => `data:image/svg+xml;x=y;base64,${b}`),
  // Anything else in it makes it another word, and so does a word or a semicolon behind it: the body is read as it is written out.
  drawn((_, w) => `data:image/svg+xml;base64;charset=utf-8,${w}`),
  drawn((_, w) => `data:image/svg+xml;base64;,${w}`),
  drawn((_, w) => `data:image/svg+xml;,${w}`),
  drawn((_, w) => `data:image/svg+xml;ba se64,${w}`),
  drawn((_, w) => `data:image/svg+xml;b%61se64,${w}`),
  drawn((_, w) => `data:image/svg+xml;base64%20,${w}`),
  drawn((_, w) => `data:image/svg+xml;base64\u000c,${w}`),
  drawn((_, w) => `data:image/svg+xml;base64\u00a0,${w}`),
  drawn((_, w) => `data:image/svg+xml;base64x,${w}`),
  drawn((_, w) => `data:image/svg+xml;ba\tse64;x,${w}`),
  // A body that is not written as the word says: the address is an SVG picture's and holds none.
  wider((_, w) => `data:image/svg+xml;base64,${w}`),
  wider((b) => `data:image/svg+xml;base64;x,${b}`),
  wider((b) => `data:image/svg+xml;base64;,${b}`),
  wider((b) => `data:image/svg+xml;b%61se64,${b}`),

  // The forms that a reader for safety handed to the PDF's converter (the same Chromium, the same pixel).
  // More words in the head than one, a word without its "=", and capital letters: a browser reads past them.
  drawn((b) => `data:image/svg+xml;a=b;c=d;base64,${b}`),
  drawn((b) => `data:image/svg+xml;a=b;c=d;e=f;base64,${b}`),
  drawn((b) => `data:image/svg+xml;charset;base64,${b}`),
  drawn((b) => `data:image/svg+xml;utf8;base64,${b}`),
  drawn((b) => `data:image/svg+xml;=utf-8;base64,${b}`),
  drawn((b) => `data:image/svg+xml;x=y;base64;base64,${b}`),
  drawn((b) => `data:Image/svg+xml;base64,${b}`),
  drawn((b) => `data:image/svg+XML;base64,${b}`),
  drawn((b) => `data:image/svg+xml;charset=utf-8;BASE64,${b}`),
  // A form feed or a line tab in the word or beside it makes it another word, and the body is base64: Chromium draws nothing of it.
  wider((b) => `data:image/svg+xml;base\u000c64,${b}`),
  wider((b) => `data:image/svg+xml;base64\u000c,${b}`),
  wider((b) => `data:image/svg+xml;\u000bbase64,${b}`),
  wider((b) => `data:image/svg+xml;base\u000b64,${b}`),
  // A blank in the base64 that is no blank of an address to a browser makes it no base64.
  wider((b) => `data:image/svg+xml;base64,\u00a0${b}`),
  wider((b) => `data:image/svg+xml;base64,\ufeff${b}`),
  wider((b) => `data:image/svg+xml;base64,${b.slice(0, 20)}\u00a0${b.slice(20)}`),
  wider((b) => `data:image/svg+xml;base64,${b.slice(0, 20)}\u2028${b.slice(20)}`),
  wider((b) => `data:image/svg+xml;base64,${b.slice(0, 20)}\u000b${b.slice(20)}`),
  // A control character among the letters of the type makes it another type.
  none((b) => `data:image/sv\u0001g+xml;base64,${b}`),
  // A "#" before the first comma ends the address for a browser: what is left has no comma, and nothing is drawn.
  none((b) => `data:image/svg+xml;a=#;base64,${b}`),
  none((_, w) => `data:image/svg+xml;a=#,${w}`),
]

/** The address of a picture's text in one form. The text is written in ASCII. */
export function addressIn(form: AddressForm, text: string): string {
  return form.make(btoa(text), encodeURIComponent(text))
}

/** A unit as a case's name shows it: itself where it is a letter or a mark that prints, else its number. */
function shownUnit(unit: string): string {
  return unit >= ' ' && unit <= '~' ? unit : `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`
}

/**
 * A form as a case's name shows it: the address of a short text up to its comma, the units of its body that are
 * no letters of base64 or of a text written out, and its last units.
 */
export function shownForm(form: AddressForm): string {
  const address = addressIn(form, '<svg/>')
  const comma = address.indexOf(',')
  const body = address.slice(comma + 1)
  const odd = [...body].filter((unit) => unit <= ' ' || unit > '~').map(shownUnit)
  return `${[...address.slice(0, comma + 1)].map(shownUnit).join('')}${body.length} units${odd.length > 0 ? ` with ${odd.join(' ')}` : ''}`
}
