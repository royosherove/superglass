/**
 * What the viewer holds for a function of a part of the app that its build leaves out. A still drawing never
 * calls it. Where one is called after all, the caller is told so in a sentence, there and then: a part that
 * was cut too deep stops loudly and never shows a drawing with less on it. The console is told the sentence
 * first, because a caller may catch what is thrown and go on: a call is never silent.
 */
export const stillCannot =
  (does: string) =>
  (): never => {
    const sentence = `The viewer shows a still drawing: it cannot ${does}.`
    console.error(sentence)
    throw new Error(sentence)
  }
