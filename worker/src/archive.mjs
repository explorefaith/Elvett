import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import yauzl from 'yauzl';
import { BuildError, LIMITS } from './constants.mjs';

const JUNK_PREFIXES = ['__MACOSX/'];
const JUNK_FILES = new Set(['.DS_Store', 'Thumbs.db']);

function isJunk(name) {
  if (JUNK_PREFIXES.some((prefix) => name.startsWith(prefix))) return true;
  const base = name.split('/').pop() ?? '';
  return JUNK_FILES.has(base);
}

/**
 * Reject absolute paths, drive letters, traversal segments, backslashes and
 * control characters before a zip entry can touch the filesystem.
 */
export function sanitizeArchivePath(rawName) {
  if (typeof rawName !== 'string' || !rawName) return null;
  if (rawName.includes('\0') || rawName.includes('\\')) return null;
  let name = rawName;
  while (name.startsWith('./')) name = name.slice(2);
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) return null;
  const parts = name.split('/').filter((part) => part.length > 0);
  if (!parts.length) return null;
  if (parts.some((part) => part === '..' || part === '.')) return null;
  if (parts.length > LIMITS.MAX_PATH_DEPTH) return null;
  if (parts.some((part) => part.includes(':'))) return null;
  return `${parts.join('/')}${rawName.endsWith('/') ? '/' : ''}`;
}

function isSymlinkEntry(entry) {
  const unixMode = (entry.externalFileAttributes >>> 16) & 0o170000;
  return unixMode === 0o120000;
}

function declaredLimits(entryCount, entries) {
  if (entryCount > LIMITS.MAX_PROJECT_FILES) {
    throw new BuildError(
      `The archive has ${entryCount} files. The limit is ${LIMITS.MAX_PROJECT_FILES}.`,
      { stage: 'extracting' },
    );
  }
  let total = 0;
  for (const entry of entries) {
    if (entry.isDirectory) continue;
    if (entry.uncompressedSize > LIMITS.MAX_SINGLE_FILE_BYTES) {
      throw new BuildError(
        `${entry.name} is too large (${(entry.uncompressedSize / 1048576).toFixed(1)} MB). Single files are limited to ${LIMITS.MAX_SINGLE_FILE_BYTES / 1048576} MB.`,
        { stage: 'extracting' },
      );
    }
    total += entry.uncompressedSize;
    if (total > LIMITS.MAX_PROJECT_UNCOMPRESSED_BYTES) {
      throw new BuildError(
        'The archive expands beyond the allowed size limit (zip bomb protection).',
        { stage: 'extracting' },
      );
    }
    if (
      entry.uncompressedSize > 1024 * 1024 &&
      entry.compressedSize > 0 &&
      entry.uncompressedSize / entry.compressedSize > LIMITS.MAX_COMPRESSION_RATIO
    ) {
      throw new BuildError(
        `${entry.name} has an unsafe compression ratio. Repackage the project without extreme compression.`,
        { stage: 'extracting' },
      );
    }
  }
  return total;
}

function openZip(zipPath) {
  return new Promise((resolve, reject) => {
    yauzl.open(
      zipPath,
      { lazyEntries: true, decodeStrings: true, validateEntrySizes: true, autoClose: false },
      (error, zip) => {
        if (error || !zip) {
          reject(new BuildError('The uploaded file is not a readable ZIP archive.', { stage: 'extracting' }));
          return;
        }
        resolve(zip);
      },
    );
  });
}

function readEntries(zip) {
  return new Promise((resolve, reject) => {
    const entries = [];
    zip.on('entry', (entry) => {
      try {
        if ((entry.generalPurposeBitFlag & 0x1) !== 0) {
          throw new BuildError('Encrypted ZIP archives are not supported. Remove the password and upload again.', {
            stage: 'extracting',
          });
        }
        if (isSymlinkEntry(entry)) {
          throw new BuildError(`The archive contains a symbolic link (${entry.fileName}), which is not allowed.`, {
            stage: 'extracting',
          });
        }
        const name = sanitizeArchivePath(entry.fileName);
        if (!name) {
          throw new BuildError(`The archive contains an unsafe path (${entry.fileName}).`, { stage: 'extracting' });
        }
        const isDirectory = entry.fileName.endsWith('/');
        entries.push({
          name,
          isDirectory,
          uncompressedSize: entry.uncompressedSize,
          compressedSize: entry.compressedSize,
          junk: isJunk(entry.fileName),
        });
        zip.readEntry();
      } catch (error) {
        reject(error);
      }
    });
    zip.on('end', () => resolve(entries));
    zip.on('error', () => reject(new BuildError('The ZIP archive is damaged or incomplete.', { stage: 'extracting' })));
    zip.readEntry();
  });
}

export function detectRootPrefix(entries) {
  const files = entries.filter((entry) => !entry.isDirectory && !entry.junk);
  if (!files.length) return '';
  const firstSegments = new Set(files.map((entry) => entry.name.split('/')[0]));
  if (firstSegments.size !== 1) return '';
  const prefix = [...firstSegments][0];
  if (!files.every((entry) => entry.name.startsWith(`${prefix}/`))) return '';
  // Only strip the wrapper folder if nothing lives at the archive root.
  if (entries.some((entry) => !entry.isDirectory && !entry.junk && !entry.name.startsWith(`${prefix}/`))) {
    return '';
  }
  return `${prefix}/`;
}

export async function inspectArchive(zipPath) {
  const zip = await openZip(zipPath);
  try {
    const entries = await readEntries(zip);
    if (entries.length > LIMITS.MAX_PROJECT_FILES) {
      throw new BuildError(
        `The archive has ${entries.length} entries. The limit is ${LIMITS.MAX_PROJECT_FILES}.`,
        { stage: 'extracting' },
      );
    }
    const totalBytes = declaredLimits(entries.length, entries);
    const rootPrefix = detectRootPrefix(entries);
    const files = entries
      .filter((entry) => !entry.isDirectory && !entry.junk)
      .map((entry) => ({
        path: rootPrefix ? entry.name.slice(rootPrefix.length) : entry.name,
        size: entry.uncompressedSize,
      }))
      .filter((entry) => entry.path.length > 0);
    return { entries, rootPrefix, files, totalBytes };
  } finally {
    zip.close();
  }
}

export async function extractArchive(zipPath, destination, { rootPrefix = '', onProgress } = {}) {
  await mkdir(destination, { recursive: true, mode: 0o700 });
  const zip = await openZip(zipPath);
  const resolvedRoot = path.resolve(destination);
  let processed = 0;
  let writtenBytes = 0;

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      try {
        zip.close();
      } catch {
        // ignore close errors
      }
      reject(error);
    };

    zip.on('error', () => fail(new BuildError('The ZIP archive is damaged or incomplete.', { stage: 'extracting' })));

    zip.on('entry', (entry) => {
      (async () => {
        const rawName = entry.fileName;
        if ((entry.generalPurposeBitFlag & 0x1) !== 0) {
          throw new BuildError('Encrypted ZIP archives are not supported.', { stage: 'extracting' });
        }
        if (isSymlinkEntry(entry)) {
          throw new BuildError('Symbolic links are not allowed in uploaded archives.', { stage: 'extracting' });
        }
        const safeName = sanitizeArchivePath(rawName);
        if (!safeName) throw new BuildError('The archive contains an unsafe path.', { stage: 'extracting' });
        if (isJunk(rawName)) {
          zip.readEntry();
          return;
        }
        const isDirectory = rawName.endsWith('/');
        if (rootPrefix && rawName !== rootPrefix && !rawName.startsWith(rootPrefix)) {
          // Files outside the wrapper folder are ignored only if they are junk;
          // otherwise the root detection would not have chosen a prefix.
          zip.readEntry();
          return;
        }
        const relative = rootPrefix && rawName.startsWith(rootPrefix) ? rawName.slice(rootPrefix.length) : rawName;
        if (!relative || relative === '/') {
          zip.readEntry();
          return;
        }
        const cleaned = sanitizeArchivePath(relative);
        if (!cleaned) throw new BuildError('The archive contains an unsafe path.', { stage: 'extracting' });
        const target = path.resolve(resolvedRoot, cleaned.replace(/\/$/, ''));
        if (target !== resolvedRoot && !target.startsWith(`${resolvedRoot}${path.sep}`)) {
          throw new BuildError('The archive tried to write outside the workspace.', { stage: 'extracting' });
        }

        if (isDirectory) {
          await mkdir(target, { recursive: true, mode: 0o700 });
          zip.readEntry();
          return;
        }

        await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
        const readStream = await new Promise((res, rej) => {
          zip.openReadStream(entry, (error, stream) => (error || !stream ? rej(error) : res(stream)));
        });
        let actualBytes = 0;
        const counter = new Transform({
          transform(chunk, _encoding, callback) {
            actualBytes += chunk.length;
            if (actualBytes > LIMITS.MAX_SINGLE_FILE_BYTES) {
              callback(new BuildError(`${entry.fileName} exceeds the single-file size limit.`, { stage: 'extracting' }));
              return;
            }
            writtenBytes += chunk.length;
            if (writtenBytes > LIMITS.MAX_PROJECT_UNCOMPRESSED_BYTES) {
              callback(new BuildError('The archive expands beyond the allowed size limit.', { stage: 'extracting' }));
              return;
            }
            callback(null, chunk);
          },
        });
        await pipeline(readStream, counter, createWriteStream(target, { mode: 0o600 }));
        processed += 1;
        if (onProgress) onProgress({ processed, writtenBytes, current: cleaned });
        zip.readEntry();
      })().catch(fail);
    });

    zip.on('end', () => {
      if (settled) return;
      settled = true;
      zip.close();
      resolve({ filesWritten: processed, bytesWritten: writtenBytes });
    });

    zip.readEntry();
  });
}

export async function cleanupDirectory(directory) {
  if (!directory) return;
  await rm(directory, { recursive: true, force: true }).catch(() => undefined);
}
