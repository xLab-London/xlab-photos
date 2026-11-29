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
  if ((metadata.pages ?? 1) > 1) throw new Error('Multi-image HEIC files are not supported')
  if (!metadata.width || !metadata.height || metadata.width * metadata.height > imagePixelLimit) {
    throw new Error('Image exceeds the pixel limit')
  }
  const directory = await mkdtemp(join(tmpdir(), 'xlab-heic-'))
  try {
    const source = join(directory, 'input.heic'), decoded = join(directory, 'decoded.png')
    await writeFile(source, input, { mode: 0o600 })
    await exec('heif-dec', ['--quiet', '--codec-threads', '1', '--tile-threads', '1', source, decoded], {
      timeout: 240_000, maxBuffer: 1024 * 1024,
    })
    return await readFile(decoded)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
