/**
 * Keys and tokens that begin with a fixed head, for a line that is to be read aloud by a speech service: the
 * forms that the check of a file (../../fromFile/secrets.ts) does not name. A help and no promise.
 *
 * The line is a stranger's. No pattern here can be made to read a long line again from each of its letters:
 * every count in one is bound.
 */
const FORMS: readonly RegExp[] = [
  // A live key of a payment service.
  /\b[sr]k_live_[0-9A-Za-z]{20}/,
  // A key of Google.
  /\bAIza[0-9A-Za-z_-]{35}/,
  // A signed web token: three parts, the first two of which begin as an object does.
  /\beyJ[A-Za-z0-9_-]{10,512}\.eyJ[A-Za-z0-9_-]{10,512}\.[A-Za-z0-9_-]{10}/,
  // Tokens of npm, of GitLab and of Hugging Face.
  /\bnpm_[A-Za-z0-9]{36}/,
  /\bglpat-[A-Za-z0-9_-]{20}/,
  /\bhf_[A-Za-z0-9]{30}/,
  // A key of SendGrid, in two parts, and of Twilio.
  /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}/,
  /\bSK[0-9a-fA-F]{32}/,
  // The key in a storage address of Azure.
  /AccountKey=[A-Za-z0-9+/]{86}==/,
  // The address of a Slack hook, with its three parts.
  /hooks\.slack\.com\/services\/[A-Za-z0-9]{6,32}\/[A-Za-z0-9]{6,32}\/[A-Za-z0-9]{16}/,
  // A password handed to sshpass by its letter, apart or joined; a word that points elsewhere ("$PASS") is none.
  /\bsshpass[ \t]{1,8}-p[ \t]{0,8}["']?[^\s"'$<][^\s]{3}/,
  // An access key id under its other heads.
  /\b(?:A3T[A-Z0-9]|AGPA|AIDA|AROA|AIPA|ANPA|ANVA)[A-Z0-9]{16}\b/,
  // A key of Cartesia: the head that the pages of the service write, with sixteen signs of a key behind it. The
  // head counts at the beginning of a word and behind an underscore, which Markdown writes around italics.
  /(?<![A-Za-z0-9])sk_car_[A-Za-z0-9_-]{16}/,
  // A key of Bedrock, under either head.
  /\bABSK[A-Za-z0-9+/]{109}/,
  /\bbedrock-api-key-[A-Za-z0-9+/=_-]{20}/,
]

/** How many forms a line is asked for. */
export const FORMS_ASKED = FORMS.length

/** Whether a line holds a key or a token of a form with a fixed head. `walked` counts the signs that the patterns are handed. */
export function holdsKnownForm(line: string, walked: { signs: number } = { signs: 0 }): boolean {
  walked.signs += line.length * FORMS.length
  return FORMS.some((form) => form.test(line))
}
