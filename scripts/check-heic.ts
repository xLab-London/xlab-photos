// A generated fixture keeps real photographs out of the release and test history.
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { imageInput } from '../lib/jobs/image-input'

const directory = await mkdtemp(join(tmpdir(), 'xlab-codec-test-'))
try {
  const png = join(directory, 'fixture.png'), heic = join(directory, 'fixture.heic')
  await sharp({ create: { width: 64, height: 48, channels: 3, background: '#1e8870' } }).png().toFile(png)
  await promisify(execFile)('heif-enc', ['-q', '60', '-o', heic, png], { timeout: 30_000 })
  const original = await readFile(heic), before = Buffer.from(original)
  const decoded = await imageInput(original)
  const jpeg = await sharp(decoded).rotate().resize(32, 32, { fit: 'inside' }).jpeg().toBuffer()
  const webp = await sharp(decoded).rotate().webp().toBuffer()
  assert.equal((await sharp(jpeg).metadata()).width, 32)
  assert.equal((await sharp(jpeg).metadata()).height, 24)
  assert.equal((await sharp(webp).metadata()).format, 'webp')
  assert.deepEqual(original, before)
  assert.deepEqual(await readFile(heic), before)
  console.log('Synthetic HEIC: JPEG preview and WebP derivative passed; original preserved')
} finally {
  await rm(directory, { recursive: true, force: true })
}
