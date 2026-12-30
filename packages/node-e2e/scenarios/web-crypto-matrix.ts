import crypto from 'node:crypto'
import { cert } from '../src/certificate.ts'
import { callback, expectError, ignoreError } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['node-cipher-stream']

export const scenarios: Record<string, Scenario> = {}
const c = crypto as any
const { subtle } = crypto.webcrypto as any
const data = Buffer.from('hello')

// Every key type through every format it supports: generated once, then exported and imported again.
const algorithms: Record<string, [algorithm: any, usages: string[], formats: string[]]> = {
  'aes-gcm': [{ name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt'], ['raw', 'jwk']],
  'aes-ctr': [{ name: 'AES-CTR', length: 256 }, ['encrypt', 'decrypt'], ['raw', 'jwk']],
  'aes-ocb': [{ name: 'AES-OCB', length: 256 }, ['encrypt', 'decrypt'], ['raw-secret', 'jwk']],
  'chacha20-poly1305': [{ name: 'ChaCha20-Poly1305' }, ['encrypt', 'decrypt'], ['raw-secret', 'jwk']],
  hmac: [{ name: 'HMAC', hash: 'SHA-256' }, ['sign', 'verify'], ['raw', 'jwk']],
  kmac128: [{ name: 'KMAC128' }, ['sign', 'verify'], ['raw-secret', 'jwk']],
  ecdsa: [{ name: 'ECDSA', namedCurve: 'P-256' }, ['sign', 'verify'], ['spki', 'pkcs8', 'jwk', 'raw']],
  ecdh: [{ name: 'ECDH', namedCurve: 'P-256' }, ['deriveBits', 'deriveKey'], ['spki', 'pkcs8', 'jwk', 'raw']],
  ed25519: [{ name: 'Ed25519' }, ['sign', 'verify'], ['spki', 'pkcs8', 'jwk', 'raw']],
  x25519: [{ name: 'X25519' }, ['deriveBits', 'deriveKey'], ['spki', 'pkcs8', 'jwk', 'raw']],
  'rsa-pss': [rsa('RSA-PSS'), ['sign', 'verify'], ['spki', 'pkcs8', 'jwk']],
  'rsa-pkcs1': [rsa('RSASSA-PKCS1-v1_5'), ['sign', 'verify'], ['spki', 'pkcs8', 'jwk']],
  'ml-dsa-44': [{ name: 'ML-DSA-44' }, ['sign', 'verify'], ['spki', 'pkcs8', 'jwk', 'raw-public', 'raw-seed']],
  'ml-kem-768': [
    { name: 'ML-KEM-768' },
    ['encapsulateBits', 'decapsulateBits', 'encapsulateKey', 'decapsulateKey'],
    ['spki', 'pkcs8', 'raw-public', 'raw-seed'],
  ],
}
function rsa(name: string) {
  return { name, modulusLength: 1024, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
}
const parameters: Record<string, any> = {
  'AES-GCM': { iv: new Uint8Array(12), additionalData: data },
  'AES-CTR': { counter: new Uint8Array(16), length: 64 },
  'AES-OCB': { iv: new Uint8Array(12) },
  'ChaCha20-Poly1305': { iv: new Uint8Array(12) },
  KMAC128: { outputLength: 128, length: 128 },
  ECDSA: { hash: 'SHA-256' },
  'RSA-PSS': { saltLength: 32 },
}
const isPrivate = (format: string) => format === 'pkcs8' || format === 'raw-seed'

for (const [name, [algorithm, usages, formats]] of Object.entries(algorithms)) {
  let key: any
  const skip = async () => {
    try {
      key ??= await subtle.generateKey(algorithm, true, usages)
      return undefined
    } catch {
      return `${algorithm.name} is not available`
    }
  }
  const add = (suffix: string, run: () => unknown) => (scenarios[`${name}-${suffix}`] = { skip, run })
  const select = (format: string) => (key.publicKey ? (isPrivate(format) ? key.privateKey : key.publicKey) : key)
  for (const format of formats) {
    add(`export-import-${format}`, async () => {
      const source = select(format)
      await subtle.importKey(format, await subtle.exportKey(format, source), algorithm, true, source.usages)
    })
  }
  // Every length is a valid HMAC key.
  if (name !== 'hmac')
    add('import-invalid', () => expectError(() => subtle.importKey(formats[0], new Uint8Array(3), algorithm, true, usages)))
  add('clone', () => structuredClone(key.publicKey ?? key))
  add('to-key-object', () => crypto.KeyObject.from(key.publicKey ?? key).equals(crypto.KeyObject.from(key.publicKey ?? key)))
  const use = { name: algorithm.name, ...parameters[algorithm.name] }
  if (usages.includes('sign')) {
    add('sign-verify', async () => subtle.verify(use, key.publicKey ?? key, await subtle.sign(use, key.privateKey ?? key, data), data))
    add('verify-invalid', () => ignoreError(() => subtle.verify(use, key.publicKey ?? key, new Uint8Array(10), data)))
  }
  if (usages.includes('encrypt')) {
    add('encrypt-decrypt', async () => subtle.decrypt(use, key, await subtle.encrypt(use, key, data)))
    add('decrypt-invalid', () => ignoreError(() => subtle.decrypt(use, key, new Uint8Array(40))))
  }
  if (usages.includes('deriveKey')) {
    add('derive-key', () =>
      subtle.deriveKey({ name: algorithm.name, public: key.publicKey }, key.privateKey, { name: 'AES-GCM', length: 256 }, true, [
        'encrypt',
      ]),
    )
  }
  if (usages.includes('encapsulateBits')) {
    add('encapsulate-bits', async () => {
      const { ciphertext } = await subtle.encapsulateBits(use, key.publicKey)
      await subtle.decapsulateBits(use, key.privateKey, ciphertext)
    })
    add('encapsulate-key', async () => {
      const shared = { name: 'HMAC', hash: 'SHA-256' }
      const { ciphertext } = await subtle.encapsulateKey(use, key.publicKey, shared, true, ['sign'])
      await subtle.decapsulateKey(use, key.privateKey, ciphertext, shared, true, ['sign'])
    })
  }
}
const secret = (name: string) => subtle.importKey('raw', data, name, false, ['deriveBits', 'deriveKey'])
const derivations: Record<string, any> = {
  hkdf: { name: 'HKDF', hash: 'SHA-256', salt: data, info: data },
  pbkdf2: { name: 'PBKDF2', hash: 'SHA-256', salt: data, iterations: 10 },
}
for (const [name, algorithm] of Object.entries(derivations)) {
  scenarios[`${name}-derive-bits`] = { run: async () => subtle.deriveBits(algorithm, await secret(algorithm.name), 256) }
  scenarios[`${name}-derive-key`] = {
    run: async () => subtle.deriveKey(algorithm, await secret(algorithm.name), { name: 'AES-GCM', length: 256 }, true, ['encrypt']),
  }
}
scenarios['wrap-unwrap'] = {
  async run() {
    const wrapping = await subtle.generateKey({ name: 'AES-KW', length: 256 }, true, ['wrapKey', 'unwrapKey'])
    const key = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
    const wrapped = await subtle.wrapKey('raw', key, wrapping, 'AES-KW')
    await subtle.unwrapKey('raw', wrapped, wrapping, 'AES-KW', 'AES-GCM', true, ['encrypt'])
  },
}
for (const hash of ['cSHAKE128', 'SHA3-256']) {
  scenarios[`digest-${hash}`] = { run: () => ignoreError(() => subtle.digest({ name: hash, outputLength: 256, length: 256 }, data)) }
}

const certificate = new crypto.X509Certificate(cert) as any
const secure = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 })
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
const node: Record<string, () => unknown> = {
  'x509-properties': () => {
    const value = new crypto.X509Certificate(cert) as any
    for (const name of Object.getOwnPropertyNames(crypto.X509Certificate.prototype)) if (name !== 'constructor') value[name]
  },
  'x509-checks': () => [
    certificate.checkHost('localhost'),
    certificate.checkEmail('a@example.test'),
    certificate.checkIP('127.0.0.1'),
    certificate.checkIssued(certificate),
    certificate.toString(),
  ],
  'x509-clone': () => structuredClone(certificate),
  'spkac-invalid': () => [
    crypto.Certificate.verifySpkac(data),
    crypto.Certificate.exportPublicKey(data),
    crypto.Certificate.exportChallenge(data),
  ],
  'mac-hmac': () => c.createMac && ignoreError(() => c.createMac('hmac', data, { digest: 'sha256' }).update(data).final()),
  'mac-unfinished': () => c.createMac && ignoreError(() => c.createMac('cmac', Buffer.alloc(16), { cipher: 'aes-128-cbc' }).update(data)),
  'diffie-hellman': () => {
    const a = crypto.createDiffieHellman(Buffer.from(crypto.getDiffieHellman('modp5').getPrime()))
    const b = crypto.createDiffieHellman(a.getPrime(), a.getGenerator())
    a.generateKeys()
    b.generateKeys()
    a.computeSecret(b.getPublicKey())
  },
  'diffie-hellman-async': () => callback((done) => c.diffieHellman(ec, done)),
  'ecdh-secret': () => {
    const a = crypto.createECDH('prime256v1')
    const b = crypto.createECDH('prime256v1')
    a.computeSecret(b.generateKeys() && (a.generateKeys(), b.getPublicKey()))
  },
  'ecdh-invalid': () => {
    const value = crypto.createECDH('prime256v1')
    value.generateKeys()
    return expectError(() => value.computeSecret(Buffer.from('invalid')))
  },
  'prime-sync': () => crypto.checkPrimeSync(crypto.generatePrimeSync(64)),
  'prime-safe-bigint': () => crypto.generatePrimeSync(32, { safe: true, bigint: true }),
  'argon2-sync': () =>
    c.argon2Sync?.('argon2id', { message: 'a', nonce: Buffer.alloc(16), parallelism: 1, tagLength: 32, memory: 64, passes: 1 }),
  'uuid-v7': () => c.randomUUIDv7?.(),
  'key-encrypted-pem': () => {
    const pem = secure.privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: 'a' })
    crypto.createPrivateKey({ key: pem, passphrase: 'a' })
  },
  'key-wrong-passphrase': () => {
    const pem = secure.privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: 'a' })
    return expectError(() => crypto.createPrivateKey({ key: pem, passphrase: 'b' }))
  },
  'key-jwk': () => crypto.createPrivateKey({ key: ec.privateKey.export({ format: 'jwk' }) as any, format: 'jwk' }),
  'key-jwk-invalid': () =>
    expectError(() => crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x: 'a', y: 'a', d: 'a' }, format: 'jwk' })),
  'key-details': () => [secure.publicKey.asymmetricKeyDetails, ec.publicKey.asymmetricKeyDetails, ec.publicKey.equals(ec.publicKey)],
  'key-clone': () => structuredClone(ec.publicKey),
  'rsa-private-encrypt': () => crypto.publicDecrypt(secure.publicKey, crypto.privateEncrypt(secure.privateKey, data)),
  'rsa-oaep-label': () =>
    crypto.privateDecrypt(
      { key: secure.privateKey, oaepHash: 'sha256', oaepLabel: data },
      crypto.publicEncrypt({ key: secure.publicKey, oaepHash: 'sha256', oaepLabel: data }, data),
    ),
  'rsa-decrypt-invalid': () => expectError(() => crypto.privateDecrypt(secure.privateKey, Buffer.alloc(3))),
  'sign-unfinished': () => crypto.createSign('sha256').update(data),
  'sign-invalid-key': () => expectError(() => crypto.createSign('sha256').update(data).sign('invalid')),
  'sign-stream': () => {
    const sign = crypto.createSign('sha256')
    sign.end(data)
    return new Promise((resolve) => sign.on('finish', () => resolve(sign.sign(ec.privateKey))))
  },
  'cipher-stream': async () => {
    const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.alloc(32), Buffer.alloc(16))
    cipher.end(data)
    await cipher.toArray()
  },
  'cipher-aad-wrong-tag': () => {
    const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.alloc(32), Buffer.alloc(12), { authTagLength: 16 })
    decipher.setAAD(data).setAuthTag(Buffer.alloc(16))
    decipher.update(data)
    return expectError(() => decipher.final())
  },
  'cipher-invalid': () => expectError(() => crypto.createCipheriv('aes-256-cbc', Buffer.alloc(3), Buffer.alloc(16))),
  'hash-invalid': () => expectError(() => crypto.createHash('invalid')),
  'hash-pipe-destroy': () => crypto.createHash('sha256').destroy(),
  'pkcs12-invalid': () => c.parsePKCS12 && ignoreError(() => c.parsePKCS12(data, 'a')),
}
for (const [name, run] of Object.entries(node)) scenarios[`node-${name}`] = { run }
