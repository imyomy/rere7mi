import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MANIFEST_URL } from '../src/lib/upstream'
import type { RawManifestResponse } from '../src/lib/upstream'
import { buildArchiveIndex, encodeCompactArchive } from '../src/server/manifest'

const outDir = process.env.OUT_DIR || '.manifest-out'
const prevEtag = process.env.PREV_ETAG?.trim() || ''

const headers: Record<string, string> = { Accept: 'application/json' }
if (prevEtag) headers['If-None-Match'] = prevEtag

const response = await fetch(MANIFEST_URL, { headers })

if (response.status === 304) {
  console.log('Upstream unchanged (304), skipping write.')
  process.exit(0)
}

if (!response.ok) {
  throw new Error(`Failed to fetch upstream manifest: HTTP ${response.status}`)
}

const rawText = await response.text()
const raw = JSON.parse(rawText) as RawManifestResponse
const index = buildArchiveIndex(raw)
const compact = encodeCompactArchive(index)
const compactJson = JSON.stringify(compact)
const etag = response.headers.get('etag') ?? ''

const meta = {
  v: 1,
  etag,
  generated_at: raw.generated_at,
  total_sessions: index.overview.totalSessions,
  total_files: index.overview.totalFiles,
  bytes: Buffer.byteLength(compactJson),
}

await mkdir(outDir, { recursive: true })
await writeFile(join(outDir, 'archive.json'), compactJson, 'utf8')
await writeFile(join(outDir, 'archive.meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8')

console.log(
  `Built archive.json: ${Buffer.byteLength(rawText)} B -> ${meta.bytes} B ` +
    `(${meta.total_sessions} sessions, ${meta.total_files} files, etag=${etag || 'none'})`,
)
