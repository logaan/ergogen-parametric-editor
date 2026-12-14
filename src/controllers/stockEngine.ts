import engine from 'ergogen'

const parts = import.meta.glob('../../vendor/ceoloide/*.js', {
  eager: true,
  import: 'default',
})
for (const [path, part] of Object.entries(parts)) {
  engine.inject('footprint', path.slice(path.indexOf('ceoloide/'), -3), part)
}

export default engine
