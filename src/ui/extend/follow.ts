import { useSyncExternalStore } from 'react'
import { onNews } from '../../extend/client'
import { kinds, onKindsChanged } from '../../extend/kinds'
import type { KindRow } from '../../extend/kinds'
import { knownById, onKnownChanged, takenOut } from '../../extend/known'
import { list } from '../../extend/listing'
import type { Listed } from '../../extend/listing'
import type { News } from '../../extend/shelf'
import { isToBeTaken, onTakingChanged } from '../../extend/taking'
import { endLook, lookChanged, lookEnded } from './look'
import { askAgain, say } from './open'

/**
 * What the dialog and the card read, and the three things the page does on news: a change to an OFFER brings its
 * card back, also where "Not now" was answered; a look follows its offer (./look.ts); what an agent did to
 * something that was ADDED is said once with "Put it back". Loaded with the tab's side of the shelf, before
 * anything can be news. The list holds the new state when the news comes.
 */

onNews((news) => {
  if (news.what === 'offered') askAgain(news.id)
  followWithTheLook(news)
  sayWhatAnAgentDid(news)
})

/**
 * A look shows one state of an offer. A changed offer is shown in the look the person is in, and ends any other;
 * an offer that was taken out ends its look. One that was added is its taker's from then on, look and all, where
 * the app takes it in; where it does not (it is switched off), what the look put on the stage goes.
 */
function followWithTheLook(news: News): void {
  if (news.what === 'offered') lookChanged(news.id)
  else if (news.what === 'removed') endLook(news.id)
  else if (news.what === 'accepted' || news.what === 'back' || news.what === 'newer') {
    const now = knownById(news.id)?.extension
    if (now && isToBeTaken(now)) lookEnded(news.id)
    else endLook(news.id)
  }
}

/**
 * What an agent did to something the person had added takes effect at once: it is said once, with the way back.
 * Of an offer that an agent changes, switches or withdraws nothing is said: it was never added.
 */
function sayWhatAnAgentDid(news: News): void {
  if (news.by !== 'agent') return
  if (news.what === 'removed') {
    const was = takenOut().find((one) => one.id === news.id)
    if (was?.accepted) say({ id: news.id, name: was.name, what: 'removed' })
  } else if (news.what === 'changed' || news.what === 'back' || news.what === 'newer' || news.what === 'on' || news.what === 'off') {
    const now = knownById(news.id)?.extension
    // A step forward leaves what it replaced behind, as a change does: "Put it back" takes both back the same way.
    if (now?.accepted) say({ id: news.id, name: now.name, what: news.what === 'newer' ? 'changed' : news.what })
  }
}

let version = 0
let rows: Listed[] = list()
let rowsAt = 0
const listeners = new Set<() => void>()

function bump(): void {
  version += 1
  for (const listener of [...listeners]) listener()
}

onKnownChanged(bump)
onTakingChanged(bump)

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function snapshot(): Listed[] {
  if (rowsAt !== version) {
    rows = list()
    rowsAt = version
  }
  return rows
}

/** Everything the app knows of, drawn again when the list or what is taken in changes. */
export function useListed(): Listed[] {
  return useSyncExternalStore(subscribe, snapshot)
}

let kindRows: readonly KindRow[] = kinds()
onKindsChanged(() => {
  kindRows = kinds()
})

/** The registered kinds, drawn again when one comes or goes. */
export function useKinds(): readonly KindRow[] {
  return useSyncExternalStore(onKindsChanged, () => kindRows)
}
