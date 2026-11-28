import { NextResponse } from 'next/server'
import { verifyLocal, safeStoragePath } from '@/lib/storage/provider'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, stat, link, unlink } from 'node:fs/promises'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
export const runtime = 'nodejs'
export async function GET(request: Request) {
  try {
    const claims = verifyLocal(new URL(request.url).searchParams.get('token') ?? '', 'GET')
    const target = safeStoragePath(claims.key), file = await stat(target)
    if (!file.isFile()) return new NextResponse(null, { status: 404 })
    const headers: Record<string, string> = { 'Content-Length': String(file.size), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' }
    headers['Content-Type'] = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.mp4': 'video/mp4', '.mov': 'video/quicktime' } as Record<string, string>)[path.extname(target).toLowerCase()] ?? 'application/octet-stream'
    if (claims.download) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(typeof claims.download === 'string' ? claims.download : 'download')}`
    const range = request.headers.get('range')
    if (!range) return new NextResponse(Readable.toWeb(createReadStream(target)) as ReadableStream, { headers })
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (!match || (!match[1] && !match[2])) return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${file.size}` } })
    const start = match[1] ? Number(match[1]) : Math.max(0, file.size - Number(match[2]))
    const end = match[1] && match[2] ? Math.min(file.size - 1, Number(match[2])) : file.size - 1
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= file.size) return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${file.size}` } })
    headers['Content-Length'] = String(end - start + 1); headers['Content-Range'] = `bytes ${start}-${end}/${file.size}`
    return new NextResponse(Readable.toWeb(createReadStream(target, { start, end })) as ReadableStream, { status: 206, headers })
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return NextResponse.json({ error: missing ? 'File not found' : 'Invalid link' }, { status: missing ? 404 : 403 })
  }
}
export async function PUT(request: Request) {
  let temporary: string | undefined
  try {
    const claims = verifyLocal(new URL(request.url).searchParams.get('token') ?? '', 'PUT')
    if (!Number.isSafeInteger(claims.size) || claims.size! <= 0 || !request.body) return new NextResponse(null, { status: 400 })
    const target = safeStoragePath(claims.key)
    await mkdir(path.dirname(target), { recursive: true }); temporary = `${target}.${randomUUID()}.tmp`
    let received = 0
    const limit = new Transform({ transform(chunk, _encoding, callback) { received += chunk.length; callback(received > claims.size! ? new Error('Upload exceeds reservation') : null, chunk) } })
    await pipeline(Readable.fromWeb(request.body as any), limit, createWriteStream(temporary, { flags: 'wx' }))
    if (received !== claims.size) throw new Error('Upload size mismatch')
    // Atomic exclusive commit: a replayed link can never replace an original.
    await link(temporary, target)
    return new NextResponse(null, { status: 201 })
  } catch (error) {
    return NextResponse.json({ error: 'Upload rejected' }, { status: (error as NodeJS.ErrnoException).code === 'EEXIST' ? 409 : 400 })
  } finally { if (temporary) await unlink(temporary).catch(() => undefined) }
}
