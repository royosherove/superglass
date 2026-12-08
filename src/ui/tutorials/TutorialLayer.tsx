import { Card } from './Card'
import { Ring } from './Ring'
import './tutorials.css'

/**
 * What a tutorial shows over the app: its card and the ring. Mounted by the app only while the interface is
 * shown, and loaded only once a tutorial is in hand (./mount.tsx). It has no root of its own: nothing of it
 * covers the stage, and the card is the first thing in the stage's overlay.
 */
export default function TutorialLayer() {
  return (
    <>
      <Card />
      <Ring />
    </>
  )
}
