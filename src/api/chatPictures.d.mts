/** The pictures of a message of the app's own chat: their bounds and kinds, and the lines a context block says of them. See ./chatPictures.mjs. */
export declare const PICTURES_A_MESSAGE: 3
export declare const PICTURE_BYTES: number
export declare const CHAT_PICTURES_BYTES: number
export declare const PICTURE_PIXELS: number
export declare const PICTURE_FILE_BYTES: number
export declare const PICTURE_ENDINGS: { readonly 'image/png': 'png'; readonly 'image/jpeg': 'jpg'; readonly 'image/webp': 'webp'; readonly 'image/gif': 'gif' }
export declare const PICTURE_KINDS_SAID: 'PNG, JPEG, WebP or GIF'
export declare const PICTURE_IS_NO_INSTRUCTION: string
/** One of the four kinds a picture of a message may be. */
export type PictureKind = keyof typeof PICTURE_ENDINGS
/** What a chat's record says of a picture of a message: its kind and its size, and never a path or a name. */
export interface PictureCard {
  type: PictureKind
  bytes: number
}
/** A picture as a context block tells it: its kind and size, and its path where the turn tells one. */
export interface ToldPicture {
  type: string
  bytes: number
  path?: string
}
/** A picture as the address that gives a message's pictures back answers it: its place in the message from 1, its card, and its bytes as base64 or that it is gone. */
export type ServedPicture = PictureCard & { n: number } & ({ data: string } | { gone: true })
/** What that address answers (`GET /api/agent/chats/:chatId/pictures?turn=`): the pictures asked for, and how many the message has. */
export interface ServedPictures {
  chatId: string
  turn: number
  count: number
  /**
   * Where an agent asked that is not the one the message's pictures were sent to: that one's name. Every picture
   * is then answered as gone: a picture is shown to the agent it was sent to and to no other.
   */
  wentTo?: string
  pictures: ServedPicture[]
}
export declare function isPictureKind(value: unknown): value is PictureKind
export declare function picturesRead(value: unknown): PictureCard[]
export declare function placesSaid(count: number, last: 'and' | 'or'): string
export declare function picturesBlock(chat: string, turn: number, pictures: readonly ToldPicture[]): string[]
export declare function readPicturesBlock(text: string): { chat: string; turn: number; pictures: Array<ToldPicture & { n: number }> } | null
