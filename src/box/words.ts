/* From the numbers that Whisper says to what was said. */

/** A few numbers are not words, and say what is coming. They are the same in all the sizes of the model. */
export const END = 50257
export const START = 50258
const LANGUAGES = ['en', 'zh', 'de', 'es', 'ru', 'ko', 'fr', 'ja', 'pt', 'tr', 'pl', 'ca', 'nl', 'ar', 'sv', 'it', 'id', 'hi', 'fi', 'vi', 'he', 'uk', 'el', 'ms', 'cs', 'ro', 'da', 'hu', 'ta', 'no', 'th', 'ur', 'hr', 'bg', 'lt', 'la', 'mi', 'ml', 'cy', 'sk', 'te', 'fa', 'lv', 'bn', 'sr', 'az', 'sl', 'kn', 'et', 'mk', 'br', 'eu', 'is', 'hy', 'ne', 'mn', 'bs', 'kk', 'sq', 'sw', 'gl', 'mr', 'pa', 'si', 'km', 'sn', 'yo', 'so', 'af', 'oc', 'ka', 'be', 'tg', 'sd', 'gu', 'am', 'yi', 'lo', 'uz', 'fo', 'ht', 'ps', 'tk', 'nn', 'mt', 'sa', 'lb', 'my', 'bo', 'tl', 'mg', 'as', 'tt', 'haw', 'ln', 'ha', 'ba', 'jw', 'su']
export const FIRST_LANGUAGE = START + 1
export const LAST_LANGUAGE = START + LANGUAGES.length
export const languageOf = (iSaid: number): string => LANGUAGES[iSaid - FIRST_LANGUAGE]
export const sayLanguage = (sLanguage: string): number => FIRST_LANGUAGE + LANGUAGES.indexOf(sLanguage)
export const WRITE_DOWN = 50359
export const NOTHING_SAID = 50362
/** From here on they are instants, every two hundredths of a second. */
export const NO_TIMES = 50363
export const ZERO = 50364

const isWord = (iSaid: number): boolean => iSaid < END

/** The bytes are written with letters that can be seen: this undoes it. */
function makeBytes(): Map<string, number> {
  const mBytes = new Map<string, number>()
  let iHidden = 256
  for (let i = 0; i < 256; i++) mBytes.set(String.fromCodePoint((i >= 33 && i <= 126) || (i >= 161 && i <= 172) || i >= 174 ? i : iHidden++), i)
  return mBytes
}
export class Words {
  private aWords: string[] = []
  private mBytes = makeBytes()
  constructor(oFile: Uint8Array) {
    const { model: oModel } = JSON.parse(new TextDecoder().decode(oFile)) as { model: { vocab: Record<string, number> } }
    for (const [sWord, iSaid] of Object.entries(oModel.vocab)) this.aWords[iSaid] = sWord
  }
  /** Whether it is the first part of a word. */
  begins = (iSaid: number): boolean => this.aWords[iSaid]?.startsWith('Ġ') ?? false
  /** Whether it is only a sign, such as a comma. */
  isMute = (iSaid: number): boolean => /^[^\p{L}\p{N}]+$/u.test(this.write([iSaid]))
  write(aSaid: number[]): string {
    const aBytes = aSaid.filter(isWord).flatMap((iSaid) => [...(this.aWords[iSaid] ?? '')].map((sLetter) => this.mBytes.get(sLetter) ?? 32))
    return new TextDecoder().decode(Uint8Array.from(aBytes))
  }
}

/** What cannot be said at the beginning, and what is never said: notes, signs and orders. */
export const NEVER_FIRST = [220, END]
export const NEVER = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893, 902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273, 9061, 9383, 10428, 10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161, 26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254]

/** The next thing that is said: the most likely one that makes sense where it goes or, with some freedom, one of
    the likely ones. It changes the odds that it is given. */
export function choose(aOdds: Float32Array, aSaid: number[], fFreedom = 0): number {
  for (const i of NEVER) aOdds[i] = -Infinity
  for (let i = START; i <= NO_TIMES; i++) aOdds[i] = -Infinity
  const iLast = aSaid.at(-1)
  const isTime = (iSaid: number | undefined): boolean => iSaid !== undefined && iSaid >= ZERO
  if (iLast === undefined) {
    for (const i of NEVER_FIRST) aOdds[i] = -Infinity
    // It begins by saying when, and within the first second
    aOdds.fill(-Infinity, 0, ZERO)
    aOdds.fill(-Infinity, ZERO + 51)
  } else {
    // The instants go in pairs: one when a sentence ends and another when the next one begins
    if (isTime(iLast)) {
      if (aSaid.length < 2 || isTime(aSaid.at(-2))) aOdds.fill(-Infinity, ZERO)
      else aOdds.fill(-Infinity, 0, END)
    }
    const iLatest = aSaid.findLast(isTime)
    // And they never go back: a sentence that has just begun cannot end at the same instant either
    if (iLatest !== undefined) aOdds.fill(-Infinity, ZERO, isTime(iLast) && !isTime(aSaid.at(-2)) ? iLatest : iLatest + 1)
  }
  let iBest = 0
  let iTime = ZERO
  for (let i = 1; i < ZERO; i++) if (aOdds[i] > aOdds[iBest]) iBest = i
  for (let i = ZERO; i < aOdds.length; i++) if (aOdds[i] > aOdds[iTime]) iTime = i
  // When all the instants together are more likely than any word, it is the moment of saying one
  let fTimes = 0
  for (let i = ZERO; i < aOdds.length; i++) fTimes += Math.exp(aOdds[i] - aOdds[iBest])
  if (aOdds[iBest] === -Infinity || fTimes > 1) return iTime
  if (!fFreedom) return iBest
  const weigh = (i: number): number => Math.exp((aOdds[i] - aOdds[iBest]) / fFreedom)
  let fAll = 0
  for (let i = 0; i < ZERO; i++) fAll += weigh(i)
  let fLeft = Math.random() * fAll
  for (let i = 0; i < ZERO; i++) if ((fLeft -= weigh(i)) <= 0) return i
  return iBest
}

/** Where it begins to say again what it has just said, if it says almost nothing else. People repeat themselves, but not so much. */
export function repeatsFrom(aSaid: number[]): number | null {
  const aTold = new Map<string, number>()
  let iAgain = 0
  let iFirst: number | null = null
  let iAll = 0
  const aWhere = aSaid.flatMap((iSaid, i) => (isWord(iSaid) ? [i] : []))
  for (let i = 2; i < aWhere.length; i++) {
    const sThree = [i - 2, i - 1, i].map((j) => aSaid[aWhere[j]]).join()
    const iTimes = (aTold.get(sThree) ?? 0) + 1
    aTold.set(sThree, iTimes)
    iAll++
    if (iTimes < 3) continue
    iAgain++
    iFirst ??= aWhere[i - 2]
  }
  return iAll > 20 && iAgain / iAll > 0.25 ? iFirst : null
}
/** Whether the end of what has been said is the same thing over and over, and if so where it begins to be too much: the first time stays. */
export function stuckFrom(aSaid: number[]): number | null {
  const aWhere = aSaid.flatMap((iSaid, i) => (isWord(iSaid) ? [i] : []))
  for (let iLong = 1; iLong <= 12; iLong++) {
    let iFirst = aWhere.length - 1
    while (iFirst >= iLong && aSaid[aWhere[iFirst]] === aSaid[aWhere[iFirst - iLong]]) iFirst--
    if (aWhere.length - 1 - iFirst >= iLong * (iLong < 3 ? 7 : 4)) return aWhere[iFirst + 1]
  }
  return null
}
