import { print, type Config } from '../models/design'

export function download(name: string, config: Config) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([print(config)], { type: 'application/yaml' }),
  )
  link.download = name + '.yaml'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
