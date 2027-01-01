/** Gives a file to the person: with the menu of the phone, or as a download. Says whether it has been given. */
export async function handOver(oFile: File): Promise<boolean> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [oFile] })) {
    try {
      await navigator.share({ files: [oFile] })
    } catch (oError) {
      // Closing the menu of the phone without choosing anything is not a failure
      if ((oError as Error).name === 'AbortError') return false
      throw oError
    }
    return true
  }
  const sAddress = URL.createObjectURL(oFile)
  Object.assign(document.createElement('a'), { href: sAddress, download: oFile.name }).click()
  setTimeout(() => URL.revokeObjectURL(sAddress), 60_000)
  return true
}
