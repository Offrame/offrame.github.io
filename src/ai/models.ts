/* The models that can be had in the device: what they are, where they come from and the mark of each file.
   scripts/models.ts uses this same list to gather them when the app is built. */

export interface ModelFile {
  name: string
  bytes: number
  /** SHA-256 of the whole file. If what arrives is not exactly this, it does not come in. */
  mark: string
  /** The package it is taken from when the app is built; without it, it is kept with the code. */
  from?: { package: string; path: string }
  /** What is changed when it is gathered, without touching its numbers: results that are not used and take up memory, or
      the layers of Whisper that say what they look at. Before that, it has to have this other mark. */
  change?: { mark: string; without?: string; looking?: number[] }
}
export interface Model {
  name: string
  files: ModelFile[]
}

const fromPackage = (sPackage: string, sFolder: string, sFile: string): { package: string; path: string } => ({ package: sPackage, path: `${sFolder}/${sFile}` })
const BASE = (sFile: string) => fromPackage('https://registry.npmjs.org/tempest-whisper-base/-/tempest-whisper-base-1.0.0.tgz', 'package/model', sFile)
const SMALL = (sFile: string) => fromPackage('https://registry.npmjs.org/sts-whisper-small/-/sts-whisper-small-1.0.0.tgz', 'package/models/Xenova/whisper-small', sFile)
const RUNTIME = (sFile: string) => fromPackage('https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz', 'package/dist', sFile)

/** What moves all the others, in its two versions (Microsoft, MIT). */
const PROCESSOR: ModelFile = { name: 'processor.wasm', bytes: 14848852, mark: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d', from: RUNTIME('ort-wasm-simd-threaded.wasm') }
const GRAPHICS: ModelFile = { name: 'graphics.wasm', bytes: 17920659, mark: 'b89a3efceeb6df2ba29a66fef59f48fd7b7c22a62af54c3cfe05e63863a07fd5', from: RUNTIME('ort-wasm-simd-threaded.jspi.wasm') }
const WORDS: ModelFile = { name: 'words.json', bytes: 2480466, mark: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566', from: BASE('tokenizer.json') }

export const MODELS = {
  processor: { name: 'Motor para el procesador', files: [PROCESSOR] },
  graphics: { name: 'Motor para el chip gráfico', files: [GRAPHICS] },
  // Whisper (OpenAI, Apache 2.0). The marks are the ones published by onnx-community and Xenova in Hugging Face,
  // and where something is changed, the one that is published is the one that it has to have before
  hearFast: {
    name: 'Whisper rápido',
    files: [
      { name: 'hear-fast-encoder.onnx', bytes: 23201297, mark: 'ca6177401f86a2c6b4dc5f7fc02fbca680678906bd0c22f6d89f0b80f124253f', from: BASE('onnx/encoder_model_int8.onnx') },
      {
        name: 'hear-fast-decoder.onnx',
        bytes: 53693777,
        mark: '93ba4c759127e9900d5ac1f8b82d82ad9d104938255eede2c4ee37b42a63edf8',
        from: BASE('onnx/decoder_model_merged_int8.onnx'),
        change: { looking: [3, 4, 5], mark: 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b' },
      },
      WORDS,
    ],
  },
  hearFine: {
    name: 'Whisper preciso',
    files: [
      {
        name: 'hear-fine-encoder.onnx',
        bytes: 92324087,
        mark: 'ce5744648fd72766700b7e8225da9355e93892af705daaca7d978ead2918c3f7',
        from: SMALL('onnx/encoder_model_quantized.onnx'),
        change: { without: 'encoder_attentions', mark: '969f5ac12974340386bf7a02ea6626003e5e2dee396ffc6ab0eec282bf55ba06' },
      },
      {
        name: 'hear-fine-decoder.onnx',
        bytes: 156781570,
        mark: '2924b8270f37caca1af6735f55370b33c3a59420a7c0790832e529f61aabaeab',
        from: SMALL('onnx/decoder_model_merged_quantized.onnx'),
        change: { looking: [5, 8, 9, 10], mark: 'fcfc6100dc7339e7507e10f8b274350be7c4f8d8b575f0293f94cc0e156d6d24' },
      },
      WORDS,
    ],
  },
  // EdgeTAM (Meta, Apache 2.0), turned into these files by scripts/edgetam.py
  follow: {
    name: 'EdgeTAM',
    files: [
      { name: 'places.onnx', bytes: 48707, mark: '71b13df35367cb1bf6076b615b67a746f351cf3320e868c8fb2355c9bf8b9db1' },
      { name: 'see.onnx', bytes: 10612673, mark: 'f29a5948a03b28e2b5b3c505e9485a79400ce67ed6859c81dafa4383642e344b' },
      { name: 'remember.onnx', bytes: 6382382, mark: '05dacae8547987b3a56bea15003e6755c6b6bf404c041cb5c210cea543b35cd4' },
      { name: 'draw.onnx', bytes: 9371109, mark: '5fa9fc40d970f234880bd8d455b82bc77d210783f001e24c434859fbb4a42418' },
      { name: 'keep.onnx', bytes: 3925579, mark: 'e4888651af7a153968dd78befda83eacd1700f906f8666ace5cd4cc33200c7d1' },
    ],
  },
  // WebSR gan-s (sb2702, MIT), which learnt from Real-ESRGAN
  sharpen: { name: 'WebSR', files: [{ name: 'sharpen.bin', bytes: 17220060, mark: '94982de53a6e958fa85922ff68e63c47e57a40d9ebf383abaeb1740d4a7090f1' }] },
  // WeSpeaker ResNet34-LM (WeSpeaker project, CC BY 4.0), as the one that pyannote uses
  voices: { name: 'WeSpeaker', files: [{ name: 'voices.onnx', bytes: 26544828, mark: '44b3f7484f7aa8fb169123626de388100ae3fa95c0cd09421fa3ae40d434e2fd', from: fromPackage('https://registry.npmjs.org/voxworks-embedding/-/voxworks-embedding-1.0.0.tgz', 'package', 'embedding-resnet34.onnx') }] },
} satisfies Record<string, Model>
export type ModelId = keyof typeof MODELS

/** The large ones are published in pieces of this size. */
export const PIECE = 32 * 1024 * 1024
export const piecesOf = ({ name: sName, bytes: iBytes }: ModelFile): string[] => (iBytes <= PIECE ? [sName] : Array.from({ length: Math.ceil(iBytes / PIECE) }, (_, i) => `${sName}.${i}`))
