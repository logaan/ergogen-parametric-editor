declare module 'ergogen/src/prepare.js' {
  type Source = Record<string, unknown>
  export const unnest: (config: object) => Source
  export const inherit: (config: Source) => Source
  export const parameterize: (config: Source) => Source
  export const concat: (config: Source) => Source
}

declare module 'ergogen/src/units.js' {
  export const parse: (config: object) => Record<string, number>
}
