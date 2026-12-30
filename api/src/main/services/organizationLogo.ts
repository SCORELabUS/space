import zlib from 'node:zlib';

const size = 128;
const stride = size * 4;
const bytes = size * stride;

// Accept only fixed-size pixels. No supplied file headers, metadata or external URLs survive.
export function validLogoPixels(value: unknown) {
  return value === null || (typeof value === 'string' && value.length === 4 * Math.ceil(bytes / 3)
    && Buffer.from(value, 'base64').length === bytes
    && Buffer.from(value, 'base64').toString('base64') === value);
}

function chunk(type: string, data: Buffer) {
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length);
  result.write(type, 4, 'ascii');
  data.copy(result, 8);
  result.writeUInt32BE(zlib.crc32(result.subarray(4, -4)), result.length - 4);
  return result;
}

export function organizationLogo(value: string | null) {
  if (!validLogoPixels(value)) throw new Error('INVALID DATA: Invalid logo pixels.');
  if (value === null) return null;
  const pixels = Buffer.from(value, 'base64');
  // One zero filter byte per scanline. PNG color type 6 is RGBA.
  const rows = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    pixels.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return 'data:image/png;base64,' + png.toString('base64');
}
