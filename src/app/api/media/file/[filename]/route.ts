import { NextRequest, NextResponse } from 'next/server'
import { createReadStream, statSync } from 'fs'
import { resolve, sep } from 'path'
import type { Readable as NodeReadable } from 'stream'

export const dynamic = 'force-dynamic'

const MEDIA_DIR = resolve(process.cwd(), 'public/media')

function toWebStream(stream: NodeReadable): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      let closed = false
      const finish = () => {
        if (closed) return
        closed = true
        controller.close()
      }

      stream.on('data', (chunk: Buffer | Uint8Array | string) => {
        if (closed) return
        try {
          controller.enqueue(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
        } catch {
          closed = true
          stream.destroy()
        }
      })
      stream.once('end', finish)
      stream.once('error', (error) => {
        if (closed) return
        closed = true
        controller.error(error)
      })
    },
    cancel() {
      stream.destroy()
    },
  })
}

const MIME: Record<string, string> = {
  webp: 'image/webp', avif: 'image/avif', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', mp4: 'video/mp4',
  webm: 'video/webm', mov: 'video/quicktime',
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params
  const safeName = decodeURIComponent(filename)
  const filePath = resolve(MEDIA_DIR, safeName)
  if (filePath !== MEDIA_DIR && !filePath.startsWith(`${MEDIA_DIR}${sep}`)) {
    return new NextResponse(null, { status: 404 })
  }
  const ext = safeName.split('.').pop()?.toLowerCase() ?? ''

  try {
    const stat = statSync(filePath)
    const stream = createReadStream(filePath)
    return new NextResponse(toWebStream(stream), {
      headers: {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'Content-Length': String(stat.size),
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch {
    return new NextResponse(null, { status: 404 })
  }
}
