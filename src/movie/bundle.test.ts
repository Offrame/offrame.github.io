import { expect, test } from 'vitest'
import { Bundle } from './bundle'

const put = (oBundle: Bundle, aBytes: number[], iAt: number): Promise<void> => (oBundle as unknown as { put: (aBytes: Uint8Array, iAt: number) => Promise<void> }).put(new Uint8Array(aBytes), iAt)

test('a file in parts is the same as in one go, also when something is written again', async () => {
  const oBundle = new Bundle()
  await put(oBundle, [1, 2, 3, 4], 0)
  await put(oBundle, [5, 6, 7], 4)
  await put(oBundle, [8, 9], 7)
  // In the first one, between two that are already put away, and over the end
  await put(oBundle, [20], 1)
  await put(oBundle, [60, 70, 80], 5)
  await put(oBundle, [90, 100], 8)
  const oFile = oBundle.file('video/mp4')
  expect([...new Uint8Array(await oFile.arrayBuffer())]).toEqual([1, 20, 3, 4, 5, 60, 70, 80, 90, 100])
  expect(oFile.type).toBe('video/mp4')
  await expect(put(oBundle, [1], 50)).rejects.toThrow('hueco')
})
