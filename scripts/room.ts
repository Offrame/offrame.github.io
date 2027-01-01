/* Builds the rooms where the artificial intelligence lives, one for each engine, as pages inside a text.

   The security policy of the app carries the mark (SHA-256) of the code of each one: if a single letter of it
   changes, the browser does not run it. And the policy of the room itself leaves it with no way out. */

import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { build, type Plugin } from 'vite'

const ENGINES = { processor: 'onnxruntime-web/wasm', graphics: 'onnxruntime-web/jspi' } as const
type Engine = keyof typeof ENGINES
const NAME = 'virtual:room/'

async function bundle(sEngine: Engine): Promise<string> {
  const oMade = await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    define: { 'import.meta.url': 'self.location.href', GRAPHICS: String(sEngine === 'graphics') },
    resolve: { alias: { '#engine': ENGINES[sEngine] } },
    build: { write: false, target: 'es2022', modulePreload: false, rollupOptions: { input: resolve('src/box/room.ts'), output: { format: 'iife' } } },
  })
  if (Array.isArray(oMade) || !('output' in oMade)) throw new Error('The room has not been built')
  // The engine itself is handed over when the room is opened, with its mark checked
  const aFiles = oMade.output.filter(({ fileName: sFile }) => !sFile.endsWith('.wasm'))
  if (aFiles.length !== 1 || aFiles[0].type !== 'chunk') throw new Error(`The room has to be a single file: ${aFiles.map(({ fileName: sFile }) => sFile)}`)
  return aFiles[0].code
}
async function makeRoom(sEngine: Engine): Promise<{ page: string; mark: string }> {
  // Nothing in the code can look like the end of it
  const sCode = (await bundle(sEngine)).replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')
  const sMark = `sha256-${createHash('sha256').update(sCode).digest('base64')}`
  return { page: `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src '${sMark}' 'wasm-unsafe-eval'; worker-src blob:"><script>${sCode}</script>`, mark: sMark }
}

export function rooms(): Plugin {
  const mMade: Partial<Record<Engine, ReturnType<typeof makeRoom>>> = {}
  const room = (sEngine: Engine): ReturnType<typeof makeRoom> => (mMade[sEngine] ??= makeRoom(sEngine))
  return {
    name: 'rooms',
    resolveId: (sId) => (sId.startsWith(NAME) ? `\0${sId}` : undefined),
    load: async (sId) => (sId.startsWith(`\0${NAME}`) ? `export default ${JSON.stringify((await room(sId.slice(NAME.length + 1) as Engine)).page)}` : undefined),
    transformIndexHtml: {
      order: 'pre',
      handler: async (sPage) => {
        const aMarks = await Promise.all((Object.keys(ENGINES) as Engine[]).map(async (sEngine) => `'${(await room(sEngine)).mark}'`))
        return sPage.replace('%ROOMS%', aMarks.join(' '))
      },
    },
  }
}
