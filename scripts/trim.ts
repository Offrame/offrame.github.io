/* Takes out of an ONNX model the results that nobody is going to use. While they are in its list, the engine keeps
   them all in memory until the end: in the precise Whisper they are more than a gigabyte.

   An ONNX file is a Protocol Buffers message: inside the model, the field 7 is the graph, and in it each field 12 is a result. */

const GRAPH = 7
const RESULT = 12
const NAME = 1

function number(oData: Uint8Array, iAt: number): { value: number; next: number } {
  let iValue = 0
  for (let i = 0; ; i++) {
    const iByte = oData[iAt + i]
    iValue += (iByte & 127) * 2 ** (7 * i)
    if (iByte < 128) return { value: iValue, next: iAt + i + 1 }
  }
}
function bytesOf(iValue: number): number[] {
  const aOut: number[] = []
  for (; iValue > 127; iValue = Math.floor(iValue / 128)) aOut.push((iValue % 128) | 128)
  return [...aOut, iValue]
}
/** Each field: what it is, where it begins, and where what it holds begins and ends. */
function* fields(oData: Uint8Array): Generator<{ id: number; from: number; inside: number; to: number }> {
  for (let iAt = 0; iAt < oData.length; ) {
    const { value: iKey, next: iNext } = number(oData, iAt)
    const iKind = iKey % 8
    let iInside = iNext
    let iTo: number
    if (iKind === 0) iTo = number(oData, iNext).next
    else if (iKind === 1) iTo = iNext + 8
    else if (iKind === 5) iTo = iNext + 4
    else {
      const oLong = number(oData, iNext)
      iInside = oLong.next
      iTo = iInside + oLong.value
    }
    yield { id: (iKey - iKind) / 8, from: iAt, inside: iInside, to: iTo }
    iAt = iTo
  }
}
const join = (aPieces: Uint8Array[]): Uint8Array => new Uint8Array(Buffer.concat(aPieces))

export function trim(oModel: Uint8Array, sNamed: string): Uint8Array {
  const isUnused = (oResult: Uint8Array): boolean => [...fields(oResult)].some(({ id, inside: iInside, to: iTo }) => id === NAME && new TextDecoder().decode(oResult.subarray(iInside, iTo)).startsWith(sNamed))
  return join(
    [...fields(oModel)].map(({ id, from: iFrom, inside: iInside, to: iTo }) => {
      if (id !== GRAPH) return oModel.subarray(iFrom, iTo)
      const oGraph = oModel.subarray(iInside, iTo)
      const oLeft = join([...fields(oGraph)].filter((oField) => oField.id !== RESULT || !isUnused(oGraph.subarray(oField.inside, oField.to))).map((oField) => oGraph.subarray(oField.from, oField.to)))
      return join([Uint8Array.from([GRAPH * 8 + 2, ...bytesOf(oLeft.length)]), oLeft])
    }),
  )
}
