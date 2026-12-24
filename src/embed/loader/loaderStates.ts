import { BLOCK_ATTRIBUTE } from '../block/blockForm.ts'

/**
 * What a block says of itself in a page, and what its frame may say to it. The loader in the page and the
 * script in the frame both read their words here. A file of the browser tests reads it too, so it imports
 * nothing but the form of the block.
 */

/**
 * Why a text is no block, in the words of the block's reader (../block/readBlock.ts). The script of a frame
 * says what the reader says, so a word that the reader gains and this list lacks stops the type check there.
 */
type Refusal = 'too long' | 'no JSON' | 'no diagram'

/**
 * Why a diagram is not shown: the text is no block, in the reader's word; or its diagram was made by a newer
 * version than the viewer reads; or the browser makes no graphics for the stage. Each has one sentence for
 * the person who reads the page (./viewerSentences.ts).
 */
export type Unshown = Refusal | 'newer' | 'no graphics'

/**
 * The state of a block, one word on its element: the block is taken and has no frame yet, because it is far
 * from the part of the page that is seen or other frames are loading; a frame is laid and has not said a
 * picture yet; the diagram is shown; the diagram is not shown, by the word that says why; or the frame could
 * not be laid, or said nothing or something else than its token, which is what a page whose own policy
 * refuses the frame's script looks like.
 */
export type BlockState = 'waiting' | 'loading' | 'shown' | 'refused' | Unshown

/** What a frame may say over its port after its token: that its script runs, that its first picture is drawn, or why it draws none. */
export type FrameWord = 'here' | 'first picture' | Unshown

/** The state that each word of a frame brings. */
const BRINGS: Readonly<Record<FrameWord, BlockState>> = {
  here: 'loading',
  'first picture': 'shown',
  'too long': 'too long',
  'no JSON': 'no JSON',
  'no diagram': 'no diagram',
  newer: 'newer',
  'no graphics': 'no graphics',
}

/** The state that a word of a frame brings; none for anything that is not one of the frame's words. */
export const stateSaid = (word: unknown): BlockState | undefined => (typeof word === 'string' && Object.hasOwn(BRINGS, word) ? BRINGS[word as FrameWord] : undefined)

/**
 * What a frame says over its port, after its token, when the browser has taken the graphics of its stage away.
 * It is no state of the block: the frame goes, and its block waits to be laid anew.
 */
export const GRAPHICS_LOST = 'graphics lost'

/**
 * What a frame says over its port, after its token, when its diagram has passed the validator and its stage is
 * mounted. It is no state of the block, which says loading until the first picture: the frame's turn among
 * those that load is free, so a frame that is out of sight, where a browser draws nothing, holds no other up.
 */
export const STAGE_MOUNTED = 'stage mounted'

/**
 * What a frame of a block that asks to play by itself says over its port, after its token and before its first
 * picture, where its diagram has something to play. It is no state of the block: the page may say so in words
 * of its own beside the diagram.
 */
export const HAS_PLAY = 'has play'

/**
 * What a frame of a block that asks to play by itself says over its port when its reader has pressed Stop, and
 * when they have pressed Play. The page keeps the last of the two: a frame that is laid anew, as after its
 * graphics were taken away, is told `READER_STOPPED` before its text and then starts nothing by itself.
 */
export const READER_STOPPED = 'stopped by the reader'
export const READER_PLAYED = 'played by the reader'

/** What a frame may say over its port after its token that is no state of its block. */
export type FrameNote = typeof GRAPHICS_LOST | typeof STAGE_MOUNTED | typeof HAS_PLAY | typeof READER_STOPPED | typeof READER_PLAYED

/** The word under which the page hands the frame its one port, and nothing with it. */
export const PORT_WORD = 'port'

/** The name of the meta element, in the page of a frame, whose content is the token of that frame. */
export const TOKEN_META = 'frame-token'

/** A token: 128 bits as 32 small hexadecimal letters. */
export const TOKEN_FORM = /^[0-9a-f]{32}$/

/**
 * The first word of a frame over its port: the token that its own page holds. The page that laid the frame
 * sends the text of the block over the port once it has heard this word with the token that it laid, and to
 * no document that says anything else first.
 */
export const tokenSaid = (token: string): string => `token:${token}`

/** The attribute of a block's element that says its state. */
export const STATE_ATTRIBUTE = `${BLOCK_ATTRIBUTE.written}-state`

/** The attribute of a block's element that says which version of the viewer took it. */
export const VIEWER_ATTRIBUTE = `${BLOCK_ATTRIBUTE.written}-viewer`

/** The attribute of a block's element that says that its diagram, which was asked to play by itself, has something to play. */
export const PLAYS_ATTRIBUTE = `${BLOCK_ATTRIBUTE.written}-plays`

/** The attribute that marks a frame as the loader's own. */
export const FRAME_ATTRIBUTE = `${BLOCK_ATTRIBUTE.written}-frame`

/** The attribute that marks the place that a block keeps for its frame as the loader's own. */
export const PLACE_ATTRIBUTE = `${BLOCK_ATTRIBUTE.written}-place`

/** The attribute that marks the box that holds one line under the place of a block that is a cell as the loader's own. */
export const LINE_ATTRIBUTE = `${BLOCK_ATTRIBUTE.written}-line`

/** The attribute that marks the empty box at the foot of a block, under the place that the block keeps, as the loader's own. */
export const FOOT_ATTRIBUTE = `${BLOCK_ATTRIBUTE.written}-foot`

/** The attribute that marks a sentence in a block as the loader's own. */
export const SAID_ATTRIBUTE = `${BLOCK_ATTRIBUTE.written}-said`
