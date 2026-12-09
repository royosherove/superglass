// Probes headless Chromium capabilities needed by the e2e harness (WebGL2, WebCodecs).
import { chromium } from '@playwright/test'
import http from 'node:http'

const server = http.createServer((_, res) => {
  res.setHeader('content-type', 'text/html')
  res.end('<!doctype html><title>probe</title><canvas id=c></canvas>')
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${server.address().port}/`

const variants = {
  'default-headless': { args: [] },
  'angle-metal': { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] },
  // The backends of a Linux machine with a graphics card: where one of them names the card as its renderer, set
  // SUPERGLASS_ANGLE to it (gl-egl, vulkan) and the browser tests and the harness draw on the card.
  'angle-gl-egl': { args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] },
  'angle-vulkan': { args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] },
  'swiftshader': { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  'chrome-channel': { channel: 'chrome', args: [] },
}
for (const [name, opts] of Object.entries(variants)) {
  try {
    const browser = await chromium.launch({ headless: true, ...opts })
    const page = await browser.newPage()
    await page.goto(url)
    const info = await page.evaluate(async () => {
      const c = document.getElementById('c')
      const gl = c.getContext('webgl2')
      const out = { webgl2: !!gl }
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        out.renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
        out.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE)
        out.maxRb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
      }
      out.videoEncoder = typeof VideoEncoder !== 'undefined'
      if (out.videoEncoder) {
        const cfgs = {
          avc: { codec: 'avc1.640028', width: 1280, height: 720, bitrate: 4e6, framerate: 30 },
          vp9: { codec: 'vp09.00.10.08', width: 1280, height: 720, bitrate: 4e6, framerate: 30 },
          vp8: { codec: 'vp8', width: 1280, height: 720, bitrate: 4e6, framerate: 30 },
          av1: { codec: 'av01.0.04M.08', width: 1280, height: 720, bitrate: 4e6, framerate: 30 },
        }
        out.codecs = {}
        for (const [k, cfg] of Object.entries(cfgs)) {
          try { out.codecs[k] = (await VideoEncoder.isConfigSupported(cfg)).supported } catch (e) { out.codecs[k] = 'err:' + e.message }
        }
      }
      out.mediaRecorder = typeof MediaRecorder !== 'undefined'
        ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4;codecs=avc1'].filter((t) => MediaRecorder.isTypeSupported(t))
        : null
      return out
    })
    console.log(name, JSON.stringify(info))
    await browser.close()
  } catch (e) {
    console.log(name, 'FAILED', String(e).split('\n')[0])
  }
}
server.close()
