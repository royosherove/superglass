/**
 * A DECIMAL NUMBER READ FROM A FILE'S BYTES, one byte at a time. Nothing is held but a few numbers, so a number
 * may lie across the edge of two slices of a file, and no text is ever made of what a stranger wrote.
 *
 * It takes what a program writes for a coordinate: a sign, digits with or without a point, an exponent (`-12.5`,
 * `+.5`, `1.`, `1e5`, `2.5E-3`). A word such as `NaN` or `Infinity` is no number, and neither is anything longer
 * than 32 characters.
 *
 * The digits are gathered in 64 bits and the answer is rounded to 32, which is what a corner of a model is. What
 * the gathering loses past the sixteenth digit is far smaller than what that rounding takes away.
 */
import { small } from './bytes'

/** The characters of a number at the most. */
export const NUMBER_LETTERS = 32

const NOUGHT = 0x30
const NINE = 0x39
const PLUS = 0x2b
const MINUS = 0x2d
const POINT = 0x2e
const EXPONENT = 0x65

/** Where the next character falls: the first four are of the number's digits, the last three of its exponent. */
const START = 0
const SIGNED = 1
const WHOLE = 2
const FRACTION = 3
const POWER = 4
const POWER_SIGNED = 5
const POWER_DIGITS = 6

/** The powers of ten that 64 bits hold exactly: a number of up to fifteen digits times or over one of them is rounded once. */
const EXACT_POWERS = [1, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19, 1e20, 1e21, 1e22]

const tenTo = (power: number): number => (power < EXACT_POWERS.length ? EXACT_POWERS[power] : 10 ** power)

export class Decimal {
  private stage = START
  private letters = 0
  private negative = false
  /** The digits taken, as one whole number, and whether there is any. */
  private digits = 0
  private any = false
  /** How many of the digits stand after the point. */
  private fraction = 0
  private powerNegative = false
  private power = 0

  /** Forgets the number before: the next character is a number's first. */
  begin(): void {
    this.stage = START
    this.letters = 0
    this.negative = false
    this.digits = 0
    this.any = false
    this.fraction = 0
    this.powerNegative = false
    this.power = 0
  }

  /** Takes the number's next character; false where it cannot be one, or the number is longer than a number may be. */
  take(byte: number): boolean {
    if (++this.letters > NUMBER_LETTERS) return false
    if (byte >= NOUGHT && byte <= NINE) return this.digit(byte - NOUGHT)
    if (byte === PLUS || byte === MINUS) return this.sign(byte === MINUS)
    if (byte === POINT) return this.to(FRACTION, this.stage <= WHOLE)
    return small(byte) === EXPONENT && this.to(POWER, this.any && (this.stage === WHOLE || this.stage === FRACTION))
  }

  /** The number taken, rounded to 32 bits; not a number where the characters taken are not yet one. */
  value(): number {
    if (!this.any || this.stage === SIGNED || this.stage === POWER || this.stage === POWER_SIGNED) return Number.NaN
    const power = (this.powerNegative ? -this.power : this.power) - this.fraction
    // Nought stays nought whatever its exponent: nought times a power too large to hold would be no number.
    const sized = this.digits === 0 ? 0 : power < 0 ? this.digits / tenTo(-power) : this.digits * tenTo(power)
    return Math.fround(this.negative ? -sized : sized)
  }

  private to(stage: number, may: boolean): boolean {
    if (may) this.stage = stage
    return may
  }

  private digit(digit: number): boolean {
    if (this.stage >= POWER) {
      this.power = 10 * this.power + digit
      this.stage = POWER_DIGITS
      return true
    }
    this.digits = 10 * this.digits + digit
    this.any = true
    if (this.stage === FRACTION) this.fraction++
    else this.stage = WHOLE
    return true
  }

  private sign(negative: boolean): boolean {
    if (this.stage === START) {
      this.negative = negative
      return this.to(SIGNED, true)
    }
    if (this.stage !== POWER) return false
    this.powerNegative = negative
    return this.to(POWER_SIGNED, true)
  }
}
