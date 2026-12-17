'use strict';

// Generates the Tauri bundle icons without any image dependencies.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 512;

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function hexDistance(px, py, size, cx, cy, radius) {
  const dx = Math.abs(px - cx);
  const dy = Math.abs(py - cy);
  return dx * 0.866 + dy * 0.5 + Math.max(0, dy - radius * 0.5) * 0.2;
}

function drawPixel(x, y) {
  const size = SIZE;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.42;
  const nx = (x - cx) / radius;
  const ny = (y - cy) / radius;

  // Hexagon mask.
  const hex = Math.max(Math.abs(ny), Math.abs(nx) * 0.866 + Math.abs(ny) * 0.5);
  if (hex > 1) return [7, 10, 17, 0];

  const t = Math.min(1, Math.max(0, (nx + ny + 1.4) / 2.8));
  const edge = hex > 0.94;
  const inside = hex > 0.86 && hex <= 0.94;

  let r = Math.round(8 + t * 18);
  let g = Math.round(16 + t * 30);
  let b = Math.round(28 + t * 40);

  if (inside) {
    r = 34; g = 211; b = 238;
  }

  // Chevron glyph.
  const glyph = (() => {
    const px = (x - cx) / size;
    const py = (y - cy) / size;
    const ax = px + 0.13;
    const ay = py;
    const leftStroke = Math.abs(ay - ax * 0.62) < 0.045 && ax > -0.1 && ax < 0.14;
    const rightStroke = Math.abs(ay + ax * 0.62) < 0.045 && ax > -0.1 && ax < 0.14;
    const bar = py > -0.028 && py < 0.028 && px > 0.02 && px < 0.22;
    return leftStroke || rightStroke || bar;
  })();

  if (glyph) {
    r = 223; g = 251; b = 255;
  }

  if (edge) {
    r = Math.round(r * 0.5 + 34 * 0.5);
    g = Math.round(g * 0.5 + 211 * 0.5);
    b = Math.round(b * 0.5 + 238 * 0.5);
  }

  return [r, g, b, 255];
}

function makePng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  let offset = 0;
  for (let y = 0; y < size; y += 1) {
    raw[offset] = 0;
    offset += 1;
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = drawPixel(x * (SIZE / size), y * (SIZE / size));
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
      offset += 4;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function makeIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);

  const entries = [];
  let offset = 6 + pngs.length * 16;
  const blobs = [];
  for (const { size, data } of pngs) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    blobs.push(data);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...blobs]);
}

function makeIcns(png512) {
  const body = Buffer.concat([
    Buffer.from('ic08', 'ascii'),
    (() => {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(png512.length + 8, 0);
      return length;
    })(),
    png512
  ]);
  const header = Buffer.alloc(8);
  header.write('icns', 0, 'ascii');
  header.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([header, body]);
}

const outDir = path.join(__dirname, '..', 'src-tauri', 'icons');
fs.mkdirSync(outDir, { recursive: true });

const png512 = makePng(512);
fs.writeFileSync(path.join(outDir, 'icon.png'), png512);
fs.writeFileSync(path.join(outDir, '128x128@2x.png'), makePng(256));
fs.writeFileSync(path.join(outDir, '128x128.png'), makePng(128));
fs.writeFileSync(path.join(outDir, '32x32.png'), makePng(32));
fs.writeFileSync(
  path.join(outDir, 'icon.ico'),
  makeIco([
    { size: 16, data: makePng(16) },
    { size: 32, data: makePng(32) },
    { size: 48, data: makePng(48) },
    { size: 64, data: makePng(64) },
    { size: 128, data: makePng(128) },
    { size: 256, data: makePng(256) }
  ])
);
fs.writeFileSync(path.join(outDir, 'icon.icns'), makeIcns(png512));

console.log('icons written to', outDir);
