import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { imagePixelLimit } from './image-input'

const exec = promisify(execFile)
// Decoder options: libavcodec refuses to allocate a frame above max_pixels, and
// a single thread stops frame threading from holding several frames at once.
const boundedDecoder = ['-threads', '1', '-max_pixels', String(imagePixelLimit)]
// Uploads are only accepted as mp4/mov, so force the ISO-BMFF demuxer instead of
// letting ffmpeg probe attacker-controlled bytes (DASH/HLS manifests make it
// open URLs), and keep input I/O on local files as defence in depth.
export const confinedInput = ['-protocol_whitelist', 'file', '-f', 'mov']

/** Reject a video whose frame dimensions exceed the still-image pixel budget. */
export async function assertVideoFrameWithinLimit(input: string): Promise<void> {
  const { stdout } = await exec(
    'ffprobe',
    ['-v', 'error', ...boundedDecoder, ...confinedInput, '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'json', input],
    { timeout: 60_000, maxBuffer: 1024 * 1024 },
  )
  const streams: Array<{ width?: unknown; height?: unknown }> = JSON.parse(stdout).streams ?? []
  if (!streams.length) throw new Error('Video has no video stream')
  for (const { width, height } of streams) {
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || (width as number) < 1 || (height as number) < 1) {
      throw new Error('Invalid video dimensions')
    }
    if ((width as number) * (height as number) > imagePixelLimit) throw new Error('Video exceeds the decoded pixel limit')
  }
}

/** Write a JPEG poster of the first frame that fits inside a size x size box. */
export async function writeVideoPoster(input: string, poster: string, size: number): Promise<void> {
  await assertVideoFrameWithinLimit(input)
  await exec(
    'ffmpeg',
    [
      '-nostdin', '-y', '-v', 'error',
      ...boundedDecoder,
      ...confinedInput,
      '-i', input,
      '-an', '-sn', '-dn',
      '-frames:v', '1',
      '-vf', `scale=${size}:${size}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
      poster,
    ],
    { timeout: 240_000, maxBuffer: 1024 * 1024 },
  )
}
