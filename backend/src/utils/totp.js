const crypto = require('crypto');

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
  let bits = 0, value = 0, out = '';
  for (let i = 0; i < buffer.length; i += 1) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text) {
  const clean = String(text || '').replace(/=+$/, '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32.indexOf(clean[i]);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function hotp(secret, counter) {
  const key = base32Decode(secret);
  const buf = Buffer.alloc(8);
  let c = BigInt(counter);
  for (let i = 7; i >= 0; i -= 1) { buf[i] = Number(c & 0xffn); c >>= 8n; }
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24)
    | (hmac[offset + 1] << 16)
    | (hmac[offset + 2] << 8)
    | hmac[offset + 3];
  return String(code % 1000000).padStart(6, '0');
}

function verificarCodigo(secret, code, ventana = 1) {
  if (!secret || !code) return false;
  const counter = Math.floor(Date.now() / 30000);
  const limpio = String(code).replace(/\s/g, '');
  if (!/^\d{6}$/.test(limpio)) return false;
  for (let i = -ventana; i <= ventana; i += 1) {
    if (hotp(secret, counter + i) === limpio) return true;
  }
  return false;
}

function generarSecreto() {
  return base32Encode(crypto.randomBytes(20));
}

function generarCodigos(n = 8) {
  const codigos = [];
  for (let i = 0; i < n; i += 1) {
    codigos.push(crypto.randomBytes(4).toString('hex').toUpperCase());
  }
  return codigos;
}

function hashCodigo(codigo) {
  return crypto.createHash('sha256').update(String(codigo)).digest('hex');
}

function verificarRecuperacion(hashes, codigo) {
  const h = hashCodigo(String(codigo).trim().toUpperCase());
  return (hashes || []).includes(h);
}

module.exports = {
  base32Encode, base32Decode, generarSecreto, generarCodigos, hashCodigo,
  verificarCodigo, verificarRecuperacion, otpauthUrl: (secret, usuario) =>
    `otpauth://totp/KAJA:${encodeURIComponent(usuario)}?secret=${secret}&issuer=KAJA&algorithm=SHA1&digits=6&period=30`
};
