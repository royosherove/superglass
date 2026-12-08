/**
 * The rules of thumb of the verdict and of the findings, in one object (docs/design/ai-factory-spec.md, 10.5 and
 * 10.10). Simulate's verdict and things to try read the same numbers as the findings about a run, so "busy"
 * means one thing on a screen. Pure.
 *
 * As 10.5 prints it, and two lines more: `mostFails`, for the row added to the verdict, and
 * `behindOpen`, the second way a stream falls behind. Then the eight of ai-factory-toc.md, T9.5:
 * what the reader of what work waits for and the stage's signs read (`standsStill`, `ties`, `signs`), the rule of
 * the bottleneck and its findings (`hasRoom`, `aboutOneSize`, `keepsPlace`), and the playbook (`hasRoom`,
 * `allThrough`, `catchesLittle`).
 */
export const THRESHOLDS = {
  differs: 0.01,        // two numbers differ when they are further apart than this share
  mostFails: 0.5,       // a stream "mostly fails" when over this share of what started ended failed
  behindShare: 0.1,     // a stream falls behind when what is open at the end is over this share of what started…
  behindMin: 5,         // …and over this many…
  behindGrowth: 1.5,    // …and either at least this many times what was inside at the middle of the run…
  behindOpen: 0.5,      // …or over this share of what started is still open at the end
  busy: 0.85,           // "with little to spare", "one more at once"
  lineShare: 0.1,       // waiting at one shape is worth a sentence from this share of all lead time
  heldMachine: 3600,    // a machine held through an ask is worth a sentence from this long
  roundShare: 0.1,      // rework is worth a sentence from this share of the work
  // What work waits for, and the bottleneck (ai-factory-toc.md, T9.5).
  standsStill: 60,      // a wait is worth telling from this many seconds of the run
  ties: 5,              // the ties drawn at once: the bottleneck's and those of the shapes that hold most work up
  signs: 24,            // the "waits" signs on screen: beyond these the farthest from the camera go
  hasRoom: 1 / 3,       // a shape with a limit "has room" when it is busy under this share of the time
  allThrough: 0.9,      // "all the work goes through it" from this share of what a router sends
  aboutOneSize: 2 / 3,  // a second wait is named beside the first from this share of its size
  catchesLittle: 0.05,  // a check "catches little" when what it caught is under this share of what it finished
  keepsPlace: 0.5,      // a busy shape "keeps its place" when for this share of its busy time its ask stood still
} as const
