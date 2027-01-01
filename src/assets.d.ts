declare module '*.html' {
  const markup: string;
  export default markup;
}

declare module '*.css' {
  const styles: string;
  export default styles;
}

declare const PANDOC_WASM_NAME: string;
declare const PANDOC_WASM_BYTES: number;
