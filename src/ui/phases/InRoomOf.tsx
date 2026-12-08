import './phases.css'

/**
 * A SENTENCE THAT STANDS IN FOR ANOTHER FOR A MOMENT ("Working out…" for a number), drawn in the room of the one
 * it stands in for: as many lines high, at any width and text size, so that nothing under it steps twice. The
 * sentence that stood is no text of the page and is read to nobody (./phases.css draws it unseen). With nothing
 * that stood: the sentence alone.
 */
export function InRoomOf({ stood, children }: { stood: string | undefined; children: string }) {
  if (stood === undefined) return children
  return (
    <span className="ph-in-room" data-stood={stood}>
      <span>{children}</span>
    </span>
  )
}
