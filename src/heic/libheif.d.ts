declare module 'libheif-js/libheif-wasm/libheif.js' {
  interface Filled {
    data: Uint8ClampedArray
    width: number
    height: number
  }
  interface HeifImage {
    get_width(): number
    get_height(): number
    display(oInto: Filled, done: (oDone: Filled | null) => void): void
  }
  export default function libheif(oOptions: { wasmBinary: ArrayBuffer }): { HeifDecoder: new () => { decode(oBytes: ArrayBuffer): HeifImage[] } }
}
