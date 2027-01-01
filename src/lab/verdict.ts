/* What counts as enough. Kept apart from the measuring so that the numbers can be argued about. */

export type Verdict = 'good' | 'tight' | 'bad'
export const VERDICT_TEXT: Record<Verdict, string> = { good: 'Va bien', tight: 'Va justo', bad: 'No llega' }

export type Facts = Record<string, string | number | boolean>

const judge = (fValue: number, fGood: number, fTight: number): Verdict => (fValue <= fGood ? 'good' : fValue <= fTight ? 'tight' : 'bad')
export const worst = (...aVerdicts: Verdict[]): Verdict => (aVerdicts.includes('bad') ? 'bad' : aVerdicts.includes('tight') ? 'tight' : 'good')

/** Milliseconds per frame while a control moves: 16 is perfectly smooth, over 33 it is seen to drag. */
export const smooth = (fFrame: number): Verdict => judge(fFrame, 16, 33)
export const photoVerdict = (fFrame: number, fExport: number): Verdict => worst(smooth(fFrame), judge(fExport, 6, 15))
export const layersVerdict = (fFrame: number, fExport: number): Verdict => worst(smooth(fFrame), judge(fExport, 25, 60))
/** Seconds of work for each second of video. */
export const videoVerdict = (fFactor: number): Verdict => judge(fFactor, 1.5, 4)
export const collageVerdict = (iRate: number, fFactor: number): Verdict => worst(iRate >= 30 ? 'good' : iRate >= 20 ? 'tight' : 'bad', judge(fFactor, 2, 6))
