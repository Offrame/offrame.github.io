/* Gathers the models that are not kept with the code, and leaves them where the app is going to publish them.

       node scripts/models.ts

   Each one has to be exactly the one in the list, or nothing is published. */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MODELS, PIECE, piecesOf, type ModelFile } from '../src/ai/models.ts'
import { expose, trim } from './trim.ts'

const FOLDER = join(import.meta.dirname, '../public/ai')
const markOf = (oData: Uint8Array): string => createHash('sha256').update(oData).digest('hex')
const aFiles = [...new Map(Object.values(MODELS).flatMap(({ files }) => files as ModelFile[]).map((oFile) => [oFile.name, oFile])).values()]
const isHere = (oFile: ModelFile): boolean => {
  const aPaths = piecesOf(oFile).map((sName) => join(FOLDER, sName))
  return aPaths.every(existsSync) && markOf(Buffer.concat(aPaths.map((sPath) => readFileSync(sPath)))) === oFile.mark
}

mkdirSync(FOLDER, { recursive: true })
const aMissing = aFiles.filter((oFile) => !isHere(oFile))
for (const { name: sName } of aMissing.filter(({ from: oFrom }) => !oFrom)) throw new Error(`${sName} is kept with the code, and it is not the one in the list`)
for (const sPackage of new Set(aMissing.map(({ from: oFrom }) => oFrom!.package))) {
  const aWanted = aMissing.filter(({ from: oFrom }) => oFrom!.package === sPackage)
  const sWork = mkdtempSync(join(tmpdir(), 'models-'))
  const sParcel = join(sWork, 'package.tgz')
  execFileSync('curl', ['--silent', '--show-error', '--fail', '--location', '--retry', '4', '--output', sParcel, sPackage], { stdio: 'inherit' })
  // Only what is wanted is taken out, and nothing of it is run
  execFileSync('tar', ['-xzf', sParcel, '-C', sWork, ...aWanted.map(({ from: oFrom }) => oFrom!.path)])
  for (const oFile of aWanted) {
    const oWhole = readFileSync(join(sWork, oFile.from!.path))
    const { change: oChange } = oFile
    if (oChange && markOf(oWhole) !== oChange.mark) throw new Error(`${oFile.name} does not come as it should: ${markOf(oWhole)}`)
    const oData = oChange?.without ? trim(oWhole, oChange.without) : oChange?.looking ? expose(oWhole, oChange.looking) : oWhole
    if (oData.length !== oFile.bytes || markOf(oData) !== oFile.mark) throw new Error(`${oFile.name} is not the one in the list: ${oData.length} bytes, ${markOf(oData)}`)
    piecesOf(oFile).forEach((sName, i, aNames) => writeFileSync(join(FOLDER, sName), aNames.length === 1 ? oData : oData.subarray(i * PIECE, (i + 1) * PIECE)))
    console.log(`${oFile.name}: ${(oData.length / 1e6).toFixed(1)} MB`)
  }
  rmSync(sWork, { recursive: true })
}
console.log(`The ${aFiles.length} files are the ones in the list`)
