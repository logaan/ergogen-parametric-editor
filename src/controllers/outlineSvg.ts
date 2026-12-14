import type { ChangeEvent } from 'react'
import { appendPart } from '../models/objects'
import { outlineLocation } from './outlinePaths'
import type { ToolProps } from './tools'

const inputSelector = 'input[data-import-outline-svg]'

export async function readOutlineSvg(text: string, name: string) {
  const { default: svg } = await import('ergogen/src/svg.js')
  const paths = svg.extract(text, name)
  svg.outline(paths)({}, name, {}, {}, {})
  return paths
}

function stillSelected(input: HTMLInputElement, file: File) {
  return input.isConnected && input.files?.[0] === file
}

export function svgHandlers(props: ToolProps) {
  const { config, tool, setTool, commit } = props
  return {
    openSvgPicker() {
      document.querySelector<HTMLInputElement>(inputSelector)?.click()
    },
    async onImportSvg(event: ChangeEvent<HTMLInputElement>) {
      const input = event.currentTarget
      const file = input.files?.[0]
      if (!file) return
      try {
        const paths = await readOutlineSvg(await file.text(), file.name)
        if (!stillSelected(input, file)) return
        const result = appendPart(config, outlineLocation(props), {
          what: 'svg',
          paths,
        })
        commit(result.config, result.path)
      } catch (error) {
        if (stillSelected(input, file))
          setTool(
            tool.set(
              'error',
              error instanceof Error ? error.message : String(error),
            ),
          )
      } finally {
        if (input.files?.[0] === file) input.value = ''
      }
    },
  }
}
