/* Changes what an ONNX model hands over, without touching a single one of its numbers.

   `trim` takes out the results that nobody is going to use: while they are in its list, the engine keeps them all in
   memory until the end, and in the precise Whisper they are more than a gigabyte. `expose` does the opposite, with what
   Whisper looks at while it writes each word, which is what says when that word was said.

   An ONNX file is a Protocol Buffers message. These are the numbers of its fields that matter here. */

const MODEL_GRAPH = 7
const GRAPH_NODE = 1
const GRAPH_RESULT = 12
const RESULT_NAME = 1
const RESULT_TYPE = 2
const NODE_RESULT = 2
const NODE_KIND = 4
const NODE_ATTRIBUTE = 5
const ATTRIBUTE_GRAPH = 6

interface Field {
  id: number
  from: number
  inside: number
  to: number
}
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
function* fields(oData: Uint8Array): Generator<Field> {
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
/** A field that holds other things. */
const wrap = (iField: number, oData: Uint8Array): Uint8Array => join([Uint8Array.from([...bytesOf(iField * 8 + 2), ...bytesOf(oData.length)]), oData])
const word = (sWord: string): Uint8Array => new TextEncoder().encode(sWord)
const read = (oData: Uint8Array, iField: number): string[] => [...fields(oData)].filter(({ id }) => id === iField).map(({ inside: iInside, to: iTo }) => new TextDecoder().decode(oData.subarray(iInside, iTo)))
/** Goes over the fields of one kind and puts others in their place, or none. */
const swap = (oData: Uint8Array, iField: number, make: (oInside: Uint8Array) => Uint8Array | null): Uint8Array =>
  join(
    [...fields(oData)].flatMap(({ id, from: iFrom, inside: iInside, to: iTo }) => {
      if (id !== iField) return [oData.subarray(iFrom, iTo)]
      const oMade = make(oData.subarray(iInside, iTo))
      return oMade ? [wrap(iField, oMade)] : []
    }),
  )

export const trim = (oModel: Uint8Array, sNamed: string): Uint8Array => swap(oModel, MODEL_GRAPH, (oGraph) => swap(oGraph, GRAPH_RESULT, (oResult) => (read(oResult, RESULT_NAME)[0].startsWith(sNamed) ? null : oResult)))

/** A result with a name, which is a list of numbers of the usual size. */
const result = (sName: string): Uint8Array => wrap(GRAPH_RESULT, join([wrap(RESULT_NAME, word(sName)), wrap(RESULT_TYPE, wrap(1, Uint8Array.from([8, 1])))]))
/** The decoder of Whisper has two ways inside, for the first word and for the rest. In both, each layer looks at the sound under the same name. */
export const expose = (oModel: Uint8Array, aLayers: number[]): Uint8Array =>
  swap(oModel, MODEL_GRAPH, (oGraph) => {
    const oOpened = swap(oGraph, GRAPH_NODE, (oNode) => {
      if (read(oNode, NODE_KIND)[0] !== 'If') return oNode
      const oWays = swap(oNode, NODE_ATTRIBUTE, (oAttribute) => swap(oAttribute, ATTRIBUTE_GRAPH, (oWay) => join([oWay, ...aLayers.map((iLayer) => result(`/model/decoder/layers.${iLayer}/encoder_attn/Softmax_output_0`))])))
      return join([oWays, ...aLayers.map((iLayer) => wrap(NODE_RESULT, word(`looked.${iLayer}`)))])
    })
    return join([oOpened, ...aLayers.map((iLayer) => result(`looked.${iLayer}`))])
  })
