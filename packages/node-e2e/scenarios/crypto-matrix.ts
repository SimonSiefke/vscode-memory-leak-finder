import crypto from 'node:crypto'
import { cert, key as certKey } from '../src/certificate.ts'
import { callback, expectError } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['hash-stream', 'key-ml-kem-768-encapsulate']

export const scenarios: Record<string, Scenario> = {}
const c = crypto as any
const data = Buffer.from('hello')
// Newer versions require an output length for SHAKE.
const createHash = (hash: string) => crypto.createHash(hash, hash === 'shake256' ? { outputLength: 32 } : undefined)

for (const hash of [
  'md5',
  'sha1',
  'sha224',
  'sha256',
  'sha384',
  'sha512',
  'sha512-256',
  'sha3-256',
  'shake256',
  'blake2b512',
  'ripemd160',
]) {
  const skip = () => (crypto.getHashes().some((name) => name.toLowerCase() === hash) ? undefined : `${hash} is not available`)
  scenarios[`hash-${hash}`] = { skip, run: () => createHash(hash).update(data).digest('hex') }
  scenarios[`hash-${hash}-unfinished-copy`] = {
    skip,
    run: () =>
      createHash(hash)
        .update(data)
        .copy(hash === 'shake256' ? { outputLength: 32 } : undefined),
  }
  scenarios[`hash-${hash}-one-shot`] = { skip, run: () => c.hash?.(hash, data, { outputLength: hash === 'shake256' ? 32 : undefined }) }
  if (hash !== 'shake256') scenarios[`hmac-${hash}`] = { skip, run: () => crypto.createHmac(hash, 'key').update(data).digest() }
}
scenarios['hash-stream'] = {
  async run() {
    const hash = crypto.createHash('sha256')
    hash.end('hello')
    await hash.toArray()
  },
}

for (const name of ['aes-128-cbc', 'aes-256-ctr', 'aes-256-gcm', 'aes-256-ccm', 'aes-256-ocb', 'chacha20-poly1305', 'aes256-wrap']) {
  const info = () => crypto.getCipherInfo(name)!
  const skip = () => (crypto.getCipherInfo(name) ? undefined : `${name} is not available`)
  const create = (encrypt = true) => {
    const { ivLength = 0, keyLength } = info()
    const factory = encrypt ? c.createCipheriv : c.createDecipheriv
    return factory(name, Buffer.alloc(keyLength, 1), Buffer.alloc(ivLength, 1), { authTagLength: 16 })
  }
  const input = Buffer.alloc(16)
  scenarios[`cipher-${name}-create`] = { skip, run: () => [create(), create(false)] }
  scenarios[`cipher-${name}-encrypt`] = {
    skip,
    run() {
      const cipher = create()
      cipher.update(input)
      cipher.final()
    },
  }
  scenarios[`cipher-${name}-destroy`] = { skip, run: () => create().destroy() }
}

const keyTypes: Record<string, [type: string, options: object, operation: 'sign' | 'derive' | 'kem' | 'encrypt']> = {
  rsa: ['rsa', { modulusLength: 1024 }, 'encrypt'],
  'rsa-pss': ['rsa-pss', { modulusLength: 1024 }, 'sign'],
  'ec-p256': ['ec', { namedCurve: 'P-256' }, 'sign'],
  'ec-secp256k1': ['ec', { namedCurve: 'secp256k1' }, 'sign'],
  ed25519: ['ed25519', {}, 'sign'],
  ed448: ['ed448', {}, 'sign'],
  x25519: ['x25519', {}, 'derive'],
  x448: ['x448', {}, 'derive'],
  'ml-dsa-44': ['ml-dsa-44', {}, 'sign'],
  'ml-kem-768': ['ml-kem-768', {}, 'kem'],
}
for (const [name, [type, options, operation]] of Object.entries(keyTypes)) {
  let pair: { publicKey: crypto.KeyObject; privateKey: crypto.KeyObject }
  const skip = () => {
    try {
      pair ??= c.generateKeyPairSync(type, options)
      return undefined
    } catch {
      return `${type} keys are not available`
    }
  }
  const add = (suffix: string, run: () => unknown) => (scenarios[`key-${name}-${suffix}`] = { skip, run })
  add('generate-sync', () => c.generateKeyPairSync(type, options))
  add('generate-async', () => callback((done) => c.generateKeyPair(type, options, done)))
  add('generate-pem', () =>
    callback((done) =>
      c.generateKeyPair(
        type,
        { ...options, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } },
        done,
      ),
    ),
  )
  add('export-import', () => {
    const pem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' })
    crypto.createPublicKey(crypto.createPrivateKey(pem)).export({ type: 'spki', format: 'der' })
  })
  if (operation === 'sign' || operation === 'encrypt') {
    const digest = type === 'rsa' || type === 'ec' ? 'sha256' : null
    add('sign-verify-sync', () => crypto.verify(digest, data, pair.publicKey, crypto.sign(digest, data, pair.privateKey) as any))
    add('sign-verify-async', async () => {
      const signature = await callback<Buffer>((done) => crypto.sign(digest, data, pair.privateKey, done))
      await callback((done) => crypto.verify(digest, data, pair.publicKey, signature as any, done))
    })
  }
  if (operation === 'encrypt') {
    add('encrypt-decrypt', () => crypto.privateDecrypt(pair.privateKey, crypto.publicEncrypt(pair.publicKey, data)))
    add('sign-object', () => crypto.createSign('sha256').update(data).sign(pair.privateKey))
    add('verify-object', () => crypto.createVerify('sha256').update(data).verify(pair.publicKey, Buffer.alloc(128)))
  }
  if (operation === 'derive') add('diffie-hellman', () => crypto.diffieHellman(pair))
  if (operation === 'kem') add('encapsulate', () => c.decapsulate(pair.privateKey, c.encapsulate(pair.publicKey).ciphertext))
}

const misc: Record<string, () => unknown> = {
  'scrypt-sync': () => crypto.scryptSync('a', 'b', 32, { N: 1024 }),
  'scrypt-async': () => callback((done) => crypto.scrypt('a', 'b', 32, { N: 1024 }, done)),
  'pbkdf2-sync': () => crypto.pbkdf2Sync('a', 'b', 10, 32, 'sha256'),
  'pbkdf2-async': () => callback((done) => crypto.pbkdf2('a', 'b', 10, 32, 'sha256', done)),
  'hkdf-sync': () => crypto.hkdfSync('sha256', 'a', 'b', 'c', 32),
  'hkdf-async': () => callback((done) => crypto.hkdf('sha256', 'a', 'b', 'c', 32, done)),
  'argon2-async': () =>
    c.argon2 &&
    callback((done) =>
      c.argon2('argon2id', { message: 'a', nonce: Buffer.alloc(16), parallelism: 1, tagLength: 32, memory: 64, passes: 1 }, done),
    ),
  'random-bytes-sync': () => crypto.randomBytes(100),
  'random-bytes-async': () => callback((done) => crypto.randomBytes(100, done)),
  'random-fill': () => callback((done) => crypto.randomFill(new Uint8Array(100), done)),
  'random-int': () => callback((done) => crypto.randomInt(100, done)),
  'random-uuid': () => crypto.randomUUID(),
  'generate-prime': () => callback((done) => crypto.generatePrime(64, done)),
  'check-prime': () => callback((done) => crypto.checkPrime(17n, done)),
  'generate-secret-key': () => callback((done) => crypto.generateKey('hmac', { length: 128 }, done)),
  'secret-key-object': () => crypto.createSecretKey(data).toCryptoKey?.({ name: 'HMAC', hash: 'SHA-256' }, true, ['sign']),
  'diffie-hellman-group': () => crypto.getDiffieHellman('modp14').generateKeys(),
  ecdh: () => crypto.createECDH('prime256v1').generateKeys(),
  'ecdh-convert-key': () => crypto.ECDH.convertKey(crypto.createECDH('prime256v1').generateKeys(), 'prime256v1'),
  'x509-certificate': () => {
    const certificate = new crypto.X509Certificate(cert)
    certificate.verify(certificate.publicKey)
    certificate.checkPrivateKey(crypto.createPrivateKey(certKey))
    certificate.toLegacyObject()
  },
  'invalid-private-key': () => expectError(() => crypto.createPrivateKey('invalid')),
  'invalid-certificate': () => expectError(() => new crypto.X509Certificate('invalid')),
  'timing-safe-equal': () => crypto.timingSafeEqual(data, data),
}
for (const [name, run] of Object.entries(misc)) scenarios[`misc-${name}`] = { run }

const { subtle } = crypto.webcrypto as any
const algorithms: Record<string, [algorithm: any, usages: string[], use: (key: any) => Promise<unknown>]> = {
  'aes-gcm': [
    { name: 'AES-GCM', length: 256 },
    ['encrypt', 'decrypt'],
    (key) => subtle.encrypt({ name: 'AES-GCM', iv: new Uint8Array(12) }, key, data),
  ],
  'aes-cbc': [
    { name: 'AES-CBC', length: 256 },
    ['encrypt', 'decrypt'],
    (key) => subtle.encrypt({ name: 'AES-CBC', iv: new Uint8Array(16) }, key, data),
  ],
  'aes-kw': [{ name: 'AES-KW', length: 256 }, ['wrapKey', 'unwrapKey'], (key) => subtle.exportKey('raw', key)],
  hmac: [{ name: 'HMAC', hash: 'SHA-256' }, ['sign', 'verify'], (key) => subtle.sign('HMAC', key, data)],
  ecdsa: [
    { name: 'ECDSA', namedCurve: 'P-256' },
    ['sign', 'verify'],
    (key) => subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, data),
  ],
  ed25519: [{ name: 'Ed25519' }, ['sign', 'verify'], (key) => subtle.sign('Ed25519', key.privateKey, data)],
  ecdh: [
    { name: 'ECDH', namedCurve: 'P-256' },
    ['deriveBits'],
    (key) => subtle.deriveBits({ name: 'ECDH', public: key.publicKey }, key.privateKey, 256),
  ],
  x25519: [{ name: 'X25519' }, ['deriveBits'], (key) => subtle.deriveBits({ name: 'X25519', public: key.publicKey }, key.privateKey, 256)],
  'rsa-oaep': [
    { name: 'RSA-OAEP', modulusLength: 1024, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    ['encrypt', 'decrypt'],
    (key) => subtle.encrypt('RSA-OAEP', key.publicKey, data),
  ],
}
for (const [name, [algorithm, usages, use]] of Object.entries(algorithms)) {
  scenarios[`web-${name}-generate`] = { run: () => subtle.generateKey(algorithm, true, usages) }
  scenarios[`web-${name}-use`] = { run: async () => use(await subtle.generateKey(algorithm, true, usages)) }
  scenarios[`web-${name}-jwk`] = {
    async run() {
      const key = await subtle.generateKey(algorithm, true, usages)
      await subtle.exportKey('jwk', key.publicKey ?? key)
    },
  }
}
for (const hash of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) scenarios[`web-digest-${hash}`] = { run: () => subtle.digest(hash, data) }
