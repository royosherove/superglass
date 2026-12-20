import { TOKEN_FORM, TOKEN_META } from './loaderStates.ts'

/** What the build lays into the viewer: the text of the stage's one script, the hash of that text as a policy names it, and the version of the app that it was built from. */
export interface StageLaid {
  script: string
  hash: string
  version: string
}

/**
 * The hash of the picture room's script (src/art/room/page.ts), as a policy names it. The stage lays the room
 * as a frame inside its own, and a frame inside lives under the policy of the frame around it.
 * ./framePage.test.ts holds this to the room's own policy.
 */
export const ROOM_HASH = 'sha256-fyj4kYomYVR0DbA6X2HHXMz9SSFsVdU06lCsAMvT3zQ='

/** What the frame is called, for whoever hears a page read out: the title of the frame's element and of its page. */
export const FRAME_TITLE = 'Diagram'

const SHA_256 = /^sha256-[A-Za-z0-9+/]{43}=$/

/** What ends a script element before its text has ended, or makes the parser read the rest of it another way. */
const ENDS_ITS_ELEMENT = /<\/script|<!--/i

/**
 * What a parser changes as it reads a page: a carriage return becomes a line feed and a NUL another character.
 * The script that runs would then not be the text that was hashed.
 */
const CHANGED_BY_A_PARSER = /[\r\0]/

/**
 * The policy that the frame's page gives itself: its one script and the room's by their hashes, a picture as a
 * data address, and nothing else. It asks no host, starts no worker and runs no text as code.
 */
export const framePolicy = (hash: string): string => `default-src 'none'; script-src '${hash}' '${ROOM_HASH}'; img-src data:; base-uri 'none'; form-action 'none'`

/**
 * The page of the frame that draws a diagram, as a frame is handed it: the policy, the token of this one
 * frame, then the stage as its one script. The token stands outside the script, so the hash of the script is
 * the same in every frame. The page is made of what the build laid and of nothing that a diagram holds. It
 * throws where the text of the stage could not stand in a script element whole or would be changed by the
 * parser of the frame, where the hash is not one, or where the token is not in the form of one.
 */
export function framePage(stage: StageLaid, token: string): string {
  if (!SHA_256.test(stage.hash)) throw new Error('The hash of the stage is not a SHA-256 hash as a policy names one.')
  if (ENDS_ITS_ELEMENT.test(stage.script)) throw new Error('The text of the stage holds a mark that would end its script element.')
  if (CHANGED_BY_A_PARSER.test(stage.script)) throw new Error('The text of the stage holds a carriage return or a NUL, which a parser would change.')
  if (!TOKEN_FORM.test(token)) throw new Error('The token of a frame is 32 small hexadecimal letters.')
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${framePolicy(stage.hash)}"><meta name="${TOKEN_META}" content="${token}"><title>${FRAME_TITLE}</title><script>${stage.script}</script>`
}
