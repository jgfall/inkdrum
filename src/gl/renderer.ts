import { VERT, FRAG } from './shader'
import { inkById, paperHex } from '../inks'
import { MAX_LAYERS, type StudioState } from '../types'

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const v = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
}

const DEG = Math.PI / 180

export class RisoRenderer {
  private gl: WebGL2RenderingContext
  private prog: WebGLProgram
  private tex: WebGLTexture | null = null
  imgW = 0
  imgH = 0
  canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false })
    if (!gl) throw new Error('WebGL2 not supported')
    this.gl = gl

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s) ?? 'shader compile failed')
      }
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) ?? 'link failed')
    }
    this.prog = prog

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  }

  setImage(source: TexImageSource & { width: number; height: number }) {
    const gl = this.gl
    if (this.tex) gl.deleteTexture(this.tex)
    this.tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.tex)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    this.imgW = source.width
    this.imgH = source.height
  }

  render(state: StudioState, outW: number, outH: number) {
    const gl = this.gl
    if (!this.tex) return
    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW
      this.canvas.height = outH
    }
    gl.viewport(0, 0, outW, outH)
    gl.useProgram(this.prog)
    const u = (n: string) => gl.getUniformLocation(this.prog, n)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.tex)
    gl.uniform1i(u('u_img'), 0)
    gl.uniform2f(u('u_imgRes'), this.imgW, this.imgH)

    const layers = state.layers.filter((l) => l.enabled).slice(0, MAX_LAYERS)
    gl.uniform1i(u('u_count'), layers.length)
    gl.uniform3fv(u('u_paper'), hexToRgb(paperHex(state)))
    gl.uniform1f(u('u_paperTex'), state.paperTex)
    gl.uniform1f(u('u_bleed'), state.bleed)
    gl.uniform1f(u('u_roller'), state.roller)
    gl.uniform1f(u('u_grain'), state.grain)
    gl.uniform1f(u('u_bright'), state.bright)
    gl.uniform1f(u('u_contrast'), state.contrast)
    gl.uniform1f(u('u_sat'), state.sat)

    const inks: number[] = []
    const density: number[] = []
    const lcon: number[] = []
    const sep: number[] = []
    const tex: number[] = []
    const scale: number[] = []
    const angle: number[] = []
    const off: number[] = []
    const rot: number[] = []
    const seed: number[] = []
    for (let i = 0; i < MAX_LAYERS; i++) {
      const l = layers[i]
      if (l) {
        inks.push(...hexToRgb(inkById(l.inkId).hex))
        density.push(l.density)
        lcon.push(l.contrast)
        sep.push(l.sep)
        tex.push(l.tex)
        scale.push(l.scale)
        angle.push(l.angle * DEG)
        off.push(l.offX, -l.offY) // y flipped: uv space is bottom-up
        rot.push(l.rot * DEG)
        seed.push(l.seed)
      } else {
        inks.push(0, 0, 0)
        density.push(0); lcon.push(1); sep.push(0); tex.push(0)
        scale.push(4); angle.push(0); off.push(0, 0); rot.push(0); seed.push(0)
      }
    }
    gl.uniform3fv(u('u_ink[0]'), inks)
    gl.uniform1fv(u('u_density[0]'), density)
    gl.uniform1fv(u('u_lcon[0]'), lcon)
    gl.uniform1iv(u('u_sep[0]'), sep)
    gl.uniform1iv(u('u_tex[0]'), tex)
    gl.uniform1fv(u('u_scale[0]'), scale)
    gl.uniform1fv(u('u_angle[0]'), angle)
    gl.uniform2fv(u('u_off[0]'), off)
    gl.uniform1fv(u('u_rot[0]'), rot)
    gl.uniform1fv(u('u_seed[0]'), seed)

    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}
