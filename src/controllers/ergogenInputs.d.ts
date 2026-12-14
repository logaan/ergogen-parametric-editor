declare module 'ergogen/src/kle.js' {
  export function convert(rows: unknown[], log: (message: string) => void): object
}

declare module 'ergogen/src/io.js' {
  export function fake_require(name: string): (module: string) => unknown
}

declare module 'ergogen/src/svg.js' {
  export function extract(source: string, name: string): string[]
  export function outline(paths: string[]): unknown
}

declare module 'virtual:ergogen-sandbox' {
  const script: string
  export default script
}
