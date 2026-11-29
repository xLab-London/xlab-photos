import sharp from 'sharp'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
export const imagePixelLimit = 100_000_000

/** Decode HEVC with the system codec; Sharp's bundled libheif only decodes AV1. */
export async function imageInput(input: Buffer): Promise<Buffer> {
  const metadata = await sharp(input, { limitInputPixels: imagePixelLimit }).metadata()
  if (metadata.format !== 'heif' || metadata.compression !== 'hevc') return input
  const pages = metadata.pages ?? 1, primary = metadata.pagePrimary ?? 0
  if (!Number.isSafeInteger(pages) || pages < 1 || pages > 64 || !Number.isSafeInteger(primary) || primary < 0 || primary >= pages) {
    throw new Error('Invalid HEIC image count or primary page')
  }
  let totalPixels = 0
  for (let page = 0; page < pages; page++) {
    const frame = pages === 1 ? metadata : await sharp(input, { page, limitInputPixels: imagePixelLimit }).metadata()
    if (!frame.width || !frame.height) throw new Error('Invalid HEIC dimensions')
    totalPixels += frame.width * frame.height
    if (totalPixels > imagePixelLimit) throw new Error('Image exceeds the decoded pixel limit')
  }
  const directory = await mkdtemp(join(tmpdir(), 'xlab-heic-'))
  try {
    const source = join(directory, 'input.heic'), decoded = join(directory, 'decoded.png')
    await writeFile(source, input, { mode: 0o600 })
    await exec('heif-dec', ['--quiet', '--codec-threads', '1', '--tile-threads', '1', source, decoded], {
      timeout: 240_000, maxBuffer: 1024 * 1024,
    })
    // libheif numbers multiple top-level images from 1 in the same order used
    // by libvips/Sharp's pagePrimary metadata. Never assume the first is primary.
    return await readFile(pages === 1 ? decoded : join(directory, `decoded-${primary + 1}.png`))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
