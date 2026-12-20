import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand/vanilla'
import { isPictureKind } from '../../api/chatPictures.mjs'
import { brokenByBytes } from '../../art/imageText'
import { HEAD_BYTES } from '../../art/photoSize'
import { MOST_PIXELS } from '../../commands/images'
import type { PixelSize } from '../../commands/images'
import { typeOfBytes } from '../../files/kinds'
import { pictureSize } from '../../files/pictureSize'
import { agentApi } from '../../remote/agent'
import type { AgentPictures } from '../../remote/agent'
import { agent } from './agent'
import type { Chat } from './chat'

/**
 * The pictures of messages whose bytes this page does not hold (a chat that came back after a reload; every
 * message but the chat's last): asked of the server once for a message and shown from `blob:` addresses of the
 * page's own. A picture's `src` is never an address of a server.
 *
 * What the server kept is whatever a program sent it, and its own look reads only what a picture's head says. So a
 * picture's first bytes are asked before the browser is handed it (`brokenByBytes`: one that says more px than this
 * page draws, and a JPEG that says no size, gets no address), a picture is shown only after the browser, having
 * loaded it off the page, has said its size, and the pictures of
 * one message together are held to the one bound of px this page draws (the door's own: src/commands/images.ts):
 * a row of squares of 48 px never costs the tab more than one picture at that bound does.
 */

/** The size a picture says of itself once the browser has loaded it; null for one the browser does not load. */
export type SizeOf = (address: string) => Promise<PixelSize | null>

/** Asked of a picture of the page that is laid nowhere: the browser reads as much as tells the size, and draws nothing for it. */
const sizeOffPage: SizeOf = (address) =>
  new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => resolve(null)
    image.src = address
  })

/** The px of a size; none for a picture that says no size. */
const pxOf = (size: PixelSize | null): number => (size === null ? 0 : size.width * size.height)

/** How many messages' pictures are held at once: asking for one more lets go of the one asked for longest ago. */
export const MOST_MESSAGES = 20

/** In a message's row: a picture that is here and that this page does not show: it is too large for it, or the browser cannot read it. */
export const NOT_SHOWN: unique symbol = Symbol('a picture that is here and is not shown')

/** A message's pictures by their places: the address of each; null for one that is gone; `NOT_SHOWN` for one that is here and is not shown. */
export type ShownPictures = ReadonlyArray<string | null | typeof NOT_SHOWN>

/** One picture before it has its place in the row: under an address of the page's, with the px it counts for there. */
type Looked = { address: string; px: number } | null | typeof NOT_SHOWN

export interface KeptPictures {
  /** What is held, by `messageKey`. A message that is not there was not answered for yet, or was let go. */
  store: StoreApi<{ shown: Readonly<Record<string, ShownPictures>> }>
  /** Asks for a message's pictures, once: one that is held, or on its way, becomes the one asked for last. */
  show: (chatId: string, turn: string) => void
  /** Lets go of every picture of a chat. */
  dropChat: (chatId: string) => void
}

export const messageKey = (chatId: string, turn: string): string => `${chatId}\n${turn}`

export function createKeptPictures(api: AgentPictures, addresses: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'> = URL, sizeOf: SizeOf = sizeOffPage): KeptPictures {
  const store = createStore<{ shown: Readonly<Record<string, ShownPictures>> }>(() => ({ shown: {} }))
  /** The messages asked for, the one asked for longest ago first. */
  const asked: string[] = []

  /**
   * A picture's bytes under an address of the page's, told by their first bytes as the server tells them, with the
   * larger px of two words: what the browser says of it once it has loaded it off the page, and what its own head
   * says, by which the server took it (a picture that states a density is said smaller by the browser than it is
   * read); null for one that is gone; `NOT_SHOWN` for one that is none of the four kinds, for one whose first bytes
   * break a bound, which gets no address, and for one that the browser does not load.
   */
  const lookedAt = async (bytes: Uint8Array | null): Promise<Looked> => {
    if (bytes === null) return null
    const type = typeOfBytes(bytes)
    if (!isPictureKind(type) || brokenByBytes(bytes.subarray(0, HEAD_BYTES)) !== null) return NOT_SHOWN
    const address = addresses.createObjectURL(new Blob([new Uint8Array(bytes)], { type }))
    const size = await sizeOf(address)
    if (size !== null) return { address, px: Math.max(pxOf(size), pxOf(pictureSize(bytes))) }
    addresses.revokeObjectURL(address)
    return NOT_SHOWN
  }

  /**
   * A message's row: by their places, a picture is shown while its px and those of the pictures shown before it
   * are within the one bound together; the address of one that is not shown is given back.
   */
  const rowOf = (looked: Looked[]): ShownPictures => {
    let px = 0
    return looked.map((one) => {
      if (one === null || one === NOT_SHOWN) return one
      if (px + one.px <= MOST_PIXELS) {
        px += one.px
        return one.address
      }
      addresses.revokeObjectURL(one.address)
      return NOT_SHOWN
    })
  }

  const giveBack = (shown: ShownPictures): void => {
    for (const address of shown) if (typeof address === 'string') addresses.revokeObjectURL(address)
  }

  /** Gives back to the browser the addresses that stand for a message's pictures. */
  const revoke = (key: string): void => giveBack(store.getState().shown[key] ?? [])

  const letGo = (key: string): void => {
    asked.splice(asked.indexOf(key), 1)
    revoke(key)
    store.setState((s) => ({ shown: Object.fromEntries(Object.entries(s.shown).filter(([held]) => held !== key)) }))
  }

  return {
    store,
    show(chatId, turn) {
      const key = messageKey(chatId, turn)
      const at = asked.indexOf(key)
      if (at >= 0) {
        asked.push(...asked.splice(at, 1))
        return
      }
      asked.push(key)
      while (asked.length > MOST_MESSAGES) letGo(asked[0])
      void api.pictures(chatId, turn).then(async (kept) => {
        // Let go while the server answered: nothing is held for it, and it is asked again when its message is drawn again.
        if (!asked.includes(key)) return
        if (kept === null) return letGo(key)
        const shown = rowOf(await Promise.all(kept.map((picture) => lookedAt(picture.bytes))))
        // Let go while the pictures said their sizes: what was made for it goes with it.
        if (!asked.includes(key)) return giveBack(shown)
        // A message that was let go and asked for again while its first answer was on its way is answered twice: what the first answer made goes.
        revoke(key)
        store.setState((s) => ({ shown: { ...s.shown, [key]: shown } }))
      })
    },
    dropChat(chatId) {
      for (const key of asked.filter((one) => one.startsWith(`${chatId}\n`))) letGo(key)
    },
  }
}

/** The app's keeper of shown pictures, on the app's own client. */
export const keptPictures = createKeptPictures(agentApi)

/** True where a turn of a chat that had the server's name for it has none now: the server knows the chat no more, or counts its turns from the start again. */
function lostNames(before: Chat, now: Chat): boolean {
  return before.turns !== now.turns && before.turns.some((turn, at) => turn.id !== null && now.turns[at]?.key === turn.key && now.turns[at].id === null)
}

// A chat that is dropped (a new chat in its place, another taken up from the history) lets all of its pictures go.
// So does one that stays where its turns lost their names: the server gives those names out again, and a picture
// held under one would be shown with the later message that is given it.
agent.store.subscribe((state, before) => {
  if (state.chats === before.chats) return
  const now = new Map(Object.values(state.chats).map((chat) => [chat.chatId, chat]))
  for (const chat of Object.values(before.chats)) {
    const stays = now.get(chat.chatId)
    if (stays === undefined || lostNames(chat, stays)) keptPictures.dropChat(chat.chatId)
  }
})
