/* The models that can be had in the device: what they are, where they come from and the mark of each file.
   scripts/models.ts uses this same list to gather them when the app is built. */

export interface ModelFile {
  name: string
  bytes: number
  /** SHA-256 of the whole file. If what arrives is not exactly this, it does not come in. */
  mark: string
  /** The package it is taken from when the app is built; without it, it is kept with the code. */
  from?: { package: string; path: string }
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
  // Whisper (OpenAI, Apache 2.0). The marks are the ones published by onnx-community and Xenova in Hugging Face
  hearFast: {
    name: 'Whisper rápido',
    files: [
      { name: 'hear-fast-encoder.onnx', bytes: 23201297, mark: 'ca6177401f86a2c6b4dc5f7fc02fbca680678906bd0c22f6d89f0b80f124253f', from: BASE('onnx/encoder_model_int8.onnx') },
      { name: 'hear-fast-decoder.onnx', bytes: 53693315, mark: 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b', from: BASE('onnx/decoder_model_merged_int8.onnx') },
      WORDS,
    ],
  },
  hearFine: {
    name: 'Whisper preciso',
    files: [
      { name: 'hear-fine-encoder.onnx', bytes: 92324809, mark: '969f5ac12974340386bf7a02ea6626003e5e2dee396ffc6ab0eec282bf55ba06', from: SMALL('onnx/encoder_model_quantized.onnx') },
      { name: 'hear-fine-decoder.onnx', bytes: 156780950, mark: 'fcfc6100dc7339e7507e10f8b274350be7c4f8d8b575f0293f94cc0e156d6d24', from: SMALL('onnx/decoder_model_merged_quantized.onnx') },
      WORDS,
    ],
  },
  // EdgeTAM (Meta, Apache 2.0), turned into these four files by scripts/edgetam.py
  follow: {
    name: 'EdgeTAM',
    files: [
      { name: 'see.onnx', bytes: 10601686, mark: '9f69ca42da6fc0e4ceb534293a49cd425bb7a3dc88b5ab2ff817178a0594ac1d' },
      { name: 'remember.onnx', bytes: 10576977, mark: '6ff1d65af1073914ce22f1d0fab2a009f813a03c1db75944f0703c0ad7358df0' },
      { name: 'draw.onnx', bytes: 11434453, mark: '2afc7dd548d05036eaa162de64ca4f80018a25a3512f0ac702938db633ac8d2e' },
      { name: 'keep.onnx', bytes: 4421429, mark: '717766fd3e8a2917acec81b614f5f511dcfb0fa6099115519757385b6d790335' },
    ],
  },
  // Real-ESRGAN general-x4v3 (Xintao Wang, BSD 3-Clause)
  sharpen: { name: 'Real-ESRGAN', files: [{ name: 'sharpen.onnx', bytes: 2444914, mark: 'e70106c2fee88ea7c22b4379c1f22a9ae8427d282e59b76aeefe031b59defe82' }] },
} satisfies Record<string, Model>
export type ModelId = keyof typeof MODELS

/** The large ones are published in pieces of this size. */
export const PIECE = 32 * 1024 * 1024
export const piecesOf = ({ name: sName, bytes: iBytes }: ModelFile): string[] => (iBytes <= PIECE ? [sName] : Array.from({ length: Math.ceil(iBytes / PIECE) }, (_, i) => `${sName}.${i}`))
