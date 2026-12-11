import { readFileSync } from 'fs';

/**
 * Read an image's pixel dimensions from its header, without decoding it, so
 * build-time markup can carry `width`/`height` (the browser then reserves the
 * space before a lazy image arrives) and social cards can state their size.
 * Supports JPEG, PNG and WebP (lossy, lossless and extended).
 * @param {string} filePath - Absolute path to the image
 * @returns {{width: number, height: number}|null} null when unknown or unreadable
 */
export function readImageSize(filePath) {
  let buffer;
  try {
    buffer = readFileSync(filePath);
  } catch {
    return null;
  }

  try {
    if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
      return readJpegSize(buffer);
    }
    if (buffer.length >= 24 && buffer.toString('ascii', 1, 4) === 'PNG') {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }
    if (
      buffer.length >= 30 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    ) {
      return readWebpSize(buffer);
    }
  } catch {
    // A truncated or unusual file: fall through and report "unknown".
  }
  return null;
}

/**
 * JPEG: walk the markers to the start-of-frame segment.
 * @param {Buffer} buffer
 */
function readJpegSize(buffer) {
  let offset = 2;
  while (offset + 9 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    const marker = buffer[offset + 1];
    // SOF0–SOF15, skipping DHT (0xC4), JPG (0xC8) and DAC (0xCC)
    const isStartOfFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

    if (isStartOfFrame) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }

    offset += 2 + buffer.readUInt16BE(offset + 2);
  }
  return null;
}

/**
 * WebP: the first chunk says which bitstream follows and where its size lives.
 * @param {Buffer} buffer
 */
function readWebpSize(buffer) {
  const chunk = buffer.toString('ascii', 12, 16);

  if (chunk === 'VP8 ') {
    // Lossy: 3-byte frame tag, 3-byte start code, then 14-bit width/height
    return {
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff,
    };
  }

  if (chunk === 'VP8L') {
    // Lossless: signature byte, then width-1 and height-1 packed in 14 bits each
    const bits = buffer.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }

  if (chunk === 'VP8X') {
    // Extended: 24-bit canvas width-1 and height-1
    return {
      width: buffer.readUIntLE(24, 3) + 1,
      height: buffer.readUIntLE(27, 3) + 1,
    };
  }

  return null;
}
