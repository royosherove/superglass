import './nameChip.css'

/**
 * A name that a stranger wrote (a pack's, a folder's) where it stands in a sentence of the app. To the eye it is a
 * chip: a box with a ground and a border, which no letter can draw, on one line, cut inside the box where the name
 * is longer than the line. To a listener and in the text of the line it stands between two curly quotation marks,
 * which are kept beside the chip and not drawn. `name` is handed in as words for a place between such marks
 * (`insideCurlyMarks` of src/model/line.ts). The chip takes no press and no keyboard, and nothing of the name
 * becomes an attribute.
 */
export function NameChip({ name }: { name: string }) {
  return (
    <>
      <span className="k-namechip-mark">“</span>
      <span className="k-namechip">{name}</span>
      <span className="k-namechip-mark">”</span>
    </>
  )
}
