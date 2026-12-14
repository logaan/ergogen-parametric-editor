import { rotate3, scale3, type Projection } from '../models/caseCamera'
import type { CaseMesh } from '../models/caseSolid'
import type { Triplet } from '../models/shapes'

export type CaseDraw = Readonly<{
  projection: Projection
  mesh?: CaseMesh
  edit?: Readonly<{
    mesh: CaseMesh
    pivot: Triplet
    shift: Triplet
    rotate: Triplet
  }>
}>

const vertex = `
attribute vec3 position;
attribute vec3 normal;
uniform vec3 right;
uniform vec3 up;
uniform vec3 depth;
uniform vec3 center;
uniform mat3 rotation;
uniform vec3 pivot;
uniform vec3 shift;
varying vec3 surface;

void main() {
  vec3 vertex = rotation * (position - pivot) + pivot + shift - center;
  gl_Position = vec4(dot(right, vertex), dot(up, vertex), dot(depth, vertex), 1.0);
  surface = rotation * normal;
}
`

const fragment = `
precision mediump float;
uniform vec3 tint;
uniform vec3 front;
varying vec3 surface;

void main() {
  vec3 direction = normalize(surface);
  vec3 light = normalize(front * 0.4 + vec3(-0.25, 0.15, 1.0));
  float diffuse = max(dot(direction, light), 0.0);
  float facing = max(dot(direction, front), 0.0);
  vec3 color = tint * (0.6 + diffuse * 0.35 + facing * 0.15);
  gl_FragColor = vec4(color, 1.0);
}
`

function compile(gl: WebGLRenderingContext, kind: number, source: string) {
  const shader = gl.createShader(kind)
  if (!shader) return
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return shader
}

const uniforms = ['right', 'up', 'depth', 'center', 'rotation', 'pivot', 'shift', 'tint', 'front'] as const

function setup(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true })
  if (!gl) return
  const program = gl.createProgram()
  const vs = compile(gl, gl.VERTEX_SHADER, vertex)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment)
  if (!program || !vs || !fs) return
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return
  }
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  gl.clearColor(0, 0, 0, 0)
  const attributes = {
    position: gl.getAttribLocation(program, 'position'),
    normal: gl.getAttribLocation(program, 'normal'),
  }
  const locations = Object.fromEntries(uniforms.map((name) => [name, gl.getUniformLocation(program, name)]))
  return { gl, program, attributes, locations }
}

const zero: Triplet = [0, 0, 0]
const identity = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])

function rotationMatrix(rotation: Triplet) {
  return new Float32Array([
    ...rotate3([1, 0, 0], rotation),
    ...rotate3([0, 1, 0], rotation),
    ...rotate3([0, 0, 1], rotation),
  ])
}

export function createCaseRenderer() {
  let canvas: HTMLCanvasElement | null = null
  let context: ReturnType<typeof setup>
  const buffers = new Map<CaseMesh, WebGLBuffer>()

  function release() {
    if (!context) return
    const { gl, program } = context
    for (const buffer of buffers.values()) gl.deleteBuffer(buffer)
    buffers.clear()
    gl.deleteProgram(program)
    context = undefined
  }

  function attach(next: HTMLCanvasElement | null) {
    release()
    canvas = next
    if (!next) return
    context = setup(next)
    next.dataset.webgl = context ? 'ready' : 'unavailable'
  }

  function drawMesh(mesh: CaseMesh, context: NonNullable<ReturnType<typeof setup>>) {
    const { gl, attributes } = context
    let buffer = buffers.get(mesh)
    if (!buffer) {
      buffer = gl.createBuffer()
      if (!buffer) return
      buffers.set(mesh, buffer)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW)
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    }
    gl.enableVertexAttribArray(attributes.position)
    gl.enableVertexAttribArray(attributes.normal)
    gl.vertexAttribPointer(attributes.position, 3, gl.FLOAT, false, 24, 0)
    gl.vertexAttribPointer(attributes.normal, 3, gl.FLOAT, false, 24, 12)
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices.length / 6)
  }

  function pruneBuffers(gl: WebGLRenderingContext, drawing?: CaseDraw) {
    for (const [stored, buffer] of buffers) {
      if (stored === drawing?.mesh || stored === drawing?.edit?.mesh) continue
      gl.deleteBuffer(buffer)
      buffers.delete(stored)
    }
  }

  function render(drawing?: CaseDraw) {
    if (!context || !canvas) return
    const { gl, locations } = context
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const mesh = drawing?.mesh
    const edit = drawing?.edit
    pruneBuffers(gl, drawing)
    if (!drawing) return
    const { projection } = drawing
    gl.uniform3fv(locations.right, scale3(projection.right, projection.scale))
    gl.uniform3fv(locations.up, scale3(projection.up, projection.scale))
    gl.uniform3fv(locations.depth, scale3(projection.depth, -1 / (projection.frame.radius * 16)))
    gl.uniform3fv(locations.center, projection.frame.center)
    gl.uniform3fv(locations.front, projection.depth)
    if (mesh) {
      gl.uniformMatrix3fv(locations.rotation, false, identity)
      gl.uniform3fv(locations.pivot, zero)
      gl.uniform3fv(locations.shift, zero)
      gl.uniform3fv(locations.tint, edit ? [0.7, 0.76, 0.75] : [0.42, 0.64, 0.62])
      drawMesh(mesh, context)
    }
    if (edit) {
      gl.uniformMatrix3fv(locations.rotation, false, rotationMatrix(edit.rotate))
      gl.uniform3fv(locations.pivot, edit.pivot)
      gl.uniform3fv(locations.shift, edit.shift)
      gl.uniform3fv(locations.tint, [0.94, 0.62, 0.33])
      drawMesh(edit.mesh, context)
    }
  }

  return { attach, render }
}
