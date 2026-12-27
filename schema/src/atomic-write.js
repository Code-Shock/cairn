import { randomUUID } from 'node:crypto'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/**
 * Write content to `path` atomically by writing to a temp file in the same
 * directory and then renaming it. The rename is atomic on POSIX filesystems,
 * which means a reader that opens `path` either sees the previous content or
 * the new content — never a partial write.
 *
 * Per CLAUDE.md day-one rule #8: never partial writes to .graphs/.
 *
 * @param {string} path  Absolute or relative target path.
 * @param {string} content
 * @param {object} [opts]
 * @param {BufferEncoding} [opts.encoding='utf-8']
 */
export async function writeAtomic(path, content, opts = {}) {
  const encoding = opts.encoding ?? 'utf-8'
  const dir = dirname(path)
  await mkdir(dir, { recursive: true })
  const tmpName = `.${randomUUID()}.tmp`
  const tmpPath = join(dir, tmpName)
  try {
    await writeFile(tmpPath, content, { encoding })
    await rename(tmpPath, path)
  } catch (err) {
    // Best-effort cleanup of the temp file on failure.
    try {
      await unlink(tmpPath)
    } catch {
      // ignore — primary error matters more
    }
    throw err
  }
}
