declare module 'ergogen/src/prepare.js' {
  export function extend<T extends object>(base: T, override: Partial<T> | undefined): T
}

declare module 'ergogen/src/utils.js' {
  export function template(source: string, metadata: Record<string, unknown>): string
}
