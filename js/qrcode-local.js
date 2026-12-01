// Zero-dependency QR Code SVG generator (ISO/IEC 18004, Byte Mode, ECC Level L, Versions 1–14).
// 100% offline & Manifest V3 CSP compliant (no remote CDN script required).

// GF(256) log/exp tables for Reed-Solomon (primitive polynomial 0x11d)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(ecLen);
  for (const b of data) {
    const factor = b ^ res[0];
    res.copyWithin(0, 1);
    res[ecLen - 1] = 0;
    for (let i = 0; i < ecLen; i++) {
      res[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return res;
}

// Level L block specs: [version, totalDataCodewords, ecPerBlock, numBlocksGroup1, dataPerBlockG1, numBlocksGroup2, dataPerBlockG2]
const VERSIONS_L = [
  null,
  [1, 19, 7, 1, 19, 0, 0],
  [2, 34, 10, 1, 34, 0, 0],
  [3, 55, 15, 1, 55, 0, 0],
  [4, 80, 20, 1, 80, 0, 0],
  [5, 108, 26, 1, 108, 0, 0],
  [6, 136, 18, 2, 68, 0, 0],
  [7, 156, 20, 2, 78, 0, 0],
  [8, 194, 24, 2, 97, 0, 0],
  [9, 232, 30, 2, 116, 0, 0],
  [10, 274, 18, 2, 68, 2, 69],
  [11, 324, 20, 4, 81, 0, 0],
  [12, 370, 24, 2, 92, 2, 93],
  [13, 428, 26, 4, 107, 0, 0],
  [14, 461, 30, 3, 115, 1, 116],
];

const ALIGN_POS = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
];

// Precomputed 15-bit format info for ECC Level L (01) and masks 0..7
const FORMAT_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];
// Precomputed 18-bit version info for versions 7..14
const VERSION_INFO = {
  7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3,
  11: 0x0bbf6, 12: 0x0c762, 13: 0x0d847, 14: 0x0e60d,
};

function encodeBytes(bytes) {
  let ver = 0;
  for (let v = 1; v < VERSIONS_L.length; v++) {
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + bytes.length * 8;
    if (Math.ceil(neededBits / 8) <= VERSIONS_L[v][1]) { ver = v; break; }
  }
  if (!ver) throw new Error('QR ডাটা অনেক বড় (সর্বোচ্চ ৪৫০ বাইট)');

  const [, totalData, ecPerBlock, g1Count, g1Len, g2Count, g2Len] = VERSIONS_L[ver];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalData * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (bits.length < maxBits) { pushBits(padBytes[pi++ & 1], 8); }

  const data = new Uint8Array(totalData);
  for (let i = 0; i < totalData; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    data[i] = b;
  }

  // Split into RS blocks & interleave
  const blocks = [];
  const ecs = [];
  let offset = 0;
  for (let i = 0; i < g1Count; i++) {
    const blk = data.slice(offset, offset + g1Len);
    offset += g1Len;
    blocks.push(blk);
    ecs.push(rsRemainder(blk, ecPerBlock));
  }
  for (let i = 0; i < g2Count; i++) {
    const blk = data.slice(offset, offset + g2Len);
    offset += g2Len;
    blocks.push(blk);
    ecs.push(rsRemainder(blk, ecPerBlock));
  }

  const finalBytes = [];
  const maxBlkLen = Math.max(g1Len, g2Len);
  for (let i = 0; i < maxBlkLen; i++) {
    for (const blk of blocks) if (i < blk.length) finalBytes.push(blk[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecs) finalBytes.push(ec[i]);
  }
  return { ver, codewords: finalBytes };
}

function buildMatrix(ver, codewords) {
  const size = ver * 4 + 17;
  const mod = Array.from({ length: size }, () => new Uint8Array(size));
  const func = Array.from({ length: size }, () => new Uint8Array(size));
  const setFunc = (r, c, v) => {
    if (r >= 0 && r < size && c >= 0 && c < size) { mod[r][c] = v ? 1 : 0; func[r][c] = 1; }
  };

  // Finder patterns + separators
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const dark = (r >= 0 && r <= 6 && c >= 0 && c <= 6) &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFunc(r0 + r, c0 + c, dark);
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const pos = ALIGN_POS[ver];
  for (const r0 of pos) {
    for (const c0 of pos) {
      if ((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === size - 7) || (r0 === size - 7 && c0 === 6)) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          setFunc(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i < 9; i++) { setFunc(8, i, 0); setFunc(i, 8, 0); }
  for (let i = 0; i < 8; i++) { setFunc(8, size - 1 - i, 0); setFunc(size - 1 - i, 8, 0); }
  setFunc(size - 8, 8, 1);

  // Version info for ver >= 7
  if (ver >= 7) {
    const vi = VERSION_INFO[ver];
    for (let i = 0; i < 18; i++) {
      const bit = (vi >>> i) & 1;
      const a = Math.floor(i / 3), b = size - 11 + (i % 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Place data bits in zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!func[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          // Apply mask 0: (r + c) % 2 === 0
          mod[r][c] = bit ^ (((r + c) & 1) === 0 ? 1 : 0);
        }
      }
    }
  }

  // Write format info for ECC L, mask 0
  const fmt = FORMAT_L[0];
  for (let i = 0; i <= 5; i++) mod[8][i] = (fmt >>> (14 - i)) & 1;
  mod[8][7] = (fmt >>> 8) & 1;
  mod[8][8] = (fmt >>> 7) & 1;
  mod[7][8] = (fmt >>> 6) & 1;
  for (let i = 9; i < 15; i++) mod[14 - i][8] = (fmt >>> (14 - i)) & 1;

  for (let i = 0; i < 8; i++) mod[size - 1 - i][8] = (fmt >>> (14 - i)) & 1;
  for (let i = 8; i < 15; i++) mod[8][size - 15 + i] = (fmt >>> (14 - i)) & 1;

  return { size, mod };
}

export function generateQrSvg(text, quiet = 4) {
  const bytes = new TextEncoder().encode(String(text));
  const { ver, codewords } = encodeBytes(bytes);
  const { size, mod } = buildMatrix(ver, codewords);
  const total = size + quiet * 2;
  let paths = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (mod[r][c]) paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths}" fill="#000000"/></svg>`;
}
