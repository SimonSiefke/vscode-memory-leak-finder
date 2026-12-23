export const runtimes = ['node', 'bun']

export const run = async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array(100))
  await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, encrypted)
  await crypto.subtle.exportKey('jwk', key)
  await crypto.subtle.digest('SHA-256', new Uint8Array(100))
}
