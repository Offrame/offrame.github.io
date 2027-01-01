/* When each word is said. While it writes, Whisper looks at the moment of the sound in which each word is: following
   what it looks at, from the first word to the last one, gives the instant of all of them. */

/** Whisper sees fifty pictures a second of the sound. */
export const LOOKS = 50
/** A strange look among others that agree does not count. */
const AROUND = 3

/** For each word, one after another, the picture in which it begins. `aRows` has, for each word, what each of its `iHeads` looks at. */
export function follow(aRows: Float32Array[], iHeads: number, iFrames: number): number[] {
  const iWords = aRows.length
  const aMap = new Float32Array(iWords * iFrames)
  const aNear = new Float32Array(2 * AROUND + 1)
  const aOne = new Float32Array(iWords * iFrames)
  for (let iHead = 0; iHead < iHeads; iHead++) {
    for (let y = 0; y < iWords; y++)
      for (let x = 0; x < iFrames; x++) {
        for (let i = -AROUND; i <= AROUND; i++) aNear[i + AROUND] = aRows[y][iHead * iFrames + Math.max(0, Math.min(iFrames - 1, x + i))]
        aOne[y * iFrames + x] = aNear.sort()[AROUND]
      }
    for (let x = 0; x < iFrames; x++) {
      let fAll = 0
      for (let y = 0; y < iWords; y++) fAll += aOne[y * iFrames + x] ** 2
      const fShare = fAll ? 1 / Math.sqrt(fAll) / iHeads : 0
      for (let y = 0; y < iWords; y++) aMap[y * iFrames + x] += aOne[y * iFrames + x] * fShare
    }
  }
  // The best way from the first word at the beginning to the last one at the end, without ever going back
  const aCost = new Float32Array((iWords + 1) * (iFrames + 1)).fill(Infinity)
  const aFrom = new Uint8Array((iWords + 1) * (iFrames + 1))
  const iWide = iFrames + 1
  aCost[0] = 0
  for (let x = 1; x <= iFrames; x++)
    for (let y = 1; y <= iWords; y++) {
      const [fBoth, fWord, fTime] = [aCost[(y - 1) * iWide + x - 1], aCost[(y - 1) * iWide + x], aCost[y * iWide + x - 1]]
      const iWay = fBoth < fWord && fBoth < fTime ? 0 : fWord < fBoth && fWord < fTime ? 1 : 2
      aCost[y * iWide + x] = [fBoth, fWord, fTime][iWay] - aMap[(y - 1) * iFrames + x - 1]
      aFrom[y * iWide + x] = iWay
    }
  const aBegins = new Array<number>(iWords).fill(0)
  for (let y = iWords, x = iFrames; y > 0 && x > 0; ) {
    aBegins[y - 1] = x - 1
    const iWay = aFrom[y * iWide + x]
    if (iWay !== 2) y--
    if (iWay !== 1) x--
  }
  return aBegins
}

/** How loud it is in each of those pictures, in decibels. */
export function loudness(aSound: Float32Array, iFrom: number, iTo: number): Float32Array {
  const iLong = 16000 / LOOKS
  return Float32Array.from({ length: Math.ceil((iTo - iFrom) / iLong) }, (_, x) => {
    let fSum = 1e-10
    for (let i = iFrom + x * iLong; i < Math.min(iTo, iFrom + (x + 1) * iLong); i++) fSum += aSound[i] ** 2
    return 10 * Math.log10(fSum / iLong)
  })
}
/** From how loud on someone is talking. With so much noise that it cannot be told, nothing. */
export function voiceFrom(aLoud: Float32Array): number | null {
  const aSorted = Float32Array.from(aLoud).sort()
  const [fQuiet, fLoud] = [0.1, 0.95].map((fPart) => aSorted[Math.floor((aSorted.length - 1) * fPart)])
  return fLoud - fQuiet < 15 ? null : fQuiet + (fLoud - fQuiet) * 0.4
}
/** How long a word can take, said slowly. */
const longestOf = (iLetters: number): number => Math.min(1.4, 0.35 + 0.09 * iLetters)
/** The silence that there is before a word and after it is not part of it. Where the noise does not let it be told, no
    word lasts forever: the first one of a sentence is at the end of the time that it is given, and the others at the beginning. */
export function tighten(fFrom: number, fTo: number, aLoud: Float32Array, fVoice: number | null, iLetters = 10, bFirst = false): [number, number] {
  const fLongest = longestOf(iLetters)
  const cap = ([fBegins, fEnds]: [number, number]): [number, number] => (fEnds - fBegins <= fLongest ? [fBegins, fEnds] : bFirst ? [fEnds - fLongest, fEnds] : [fBegins, fBegins + fLongest])
  if (fVoice === null) return cap([fFrom, fTo])
  let [a, b] = [Math.round(fFrom * LOOKS), Math.round(fTo * LOOKS)]
  const LEAST = 4
  while (b - a > LEAST && aLoud[a] < fVoice) a++
  while (b - a > LEAST && (aLoud[b - 1] ?? -Infinity) < fVoice) b--
  return cap([a / LOOKS, b / LOOKS])
}
