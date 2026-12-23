import crypto from 'node:crypto'
import { promisify } from 'node:util'

export const runtimes = ['node', 'bun']

export const run = async () => {
  crypto.createHash('sha256').update('a').digest('hex')
  crypto.createHmac('sha256', 'key').update('a').digest('hex')
  const key = crypto.randomBytes(32)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update('hello'), cipher.final()])
  crypto.createDecipheriv('aes-256-gcm', key, iv).setAuthTag(cipher.getAuthTag()).update(encrypted)
  const pair = await promisify(crypto.generateKeyPair)('ed25519')
  crypto.verify(null, encrypted, pair.publicKey, crypto.sign(null, encrypted, pair.privateKey))
  await promisify(crypto.scrypt)('password', 'salt', 32)
  const ecdh = crypto.createECDH('prime256v1')
  ecdh.generateKeys()
}
