import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import * as video from '../lib/jobs/video-input'

const { writeVideoPoster } = video

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

// Loopback-only canary standing in for an internal service; no external host is contacted.
async function withCanary(run: (origin: string, hits: string[]) => Promise<void>) {
  const hits: string[] = []
  const server = createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`)
    res.statusCode = 404
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

const dashManifest = (url: string) =>
  `<?xml version="1.0"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT1S" minBufferTime="PT1S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011"><Period><AdaptationSet mimeType="video/mp4"><Representation id="1" bandwidth="1" width="2" height="2" codecs="avc1.42c01e"><BaseURL>${url}</BaseURL><SegmentBase indexRange="0-1"/></Representation></AdaptationSet></Period></MPD>`

test('ffmpeg input is confined to the mov demuxer and local files', () => {
  assert.deepEqual(video.confinedInput, ['-protocol_whitelist', 'file', '-f', 'mov'])
})

test('a DASH manifest uploaded as a video never makes the worker open a URL', { skip: !hasFfmpeg }, async () => {
  await withCanary(async (origin, hits) => {
    const directory = await mkdtemp(join(tmpdir(), 'xlab-ssrf-'))
    try {
      const input = join(directory, 'input')
      await writeFile(input, dashManifest(`${origin}/internal-metadata`))
      await assert.rejects(writeVideoPoster(input, join(directory, 'poster.jpg'), 960))
      await new Promise((resolve) => setTimeout(resolve, 200))
      assert.deepEqual(hits, [])
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})

test('a genuine mp4 still produces a poster', { skip: !hasFfmpeg }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'xlab-ssrf-'))
  try {
    const input = join(directory, 'input')
    const poster = join(directory, 'poster.jpg')
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=1:duration=1', '-pix_fmt', 'yuv420p', '-f', 'mp4', input])
    await writeVideoPoster(input, poster, 960)
    assert.ok((await stat(poster)).size > 0)
    assert.equal((await readFile(poster)).subarray(0, 2).toString('hex'), 'ffd8')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
