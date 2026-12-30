export const packages = {}

const connections: IDBDatabase[] = []
const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('measure-control')
    request.onsuccess = () => {
      connections.push(request.result)
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
  })
const teardown = () => {
  for (const connection of connections) connection.close()
}
export const scenarios = {
  retain: { run: open, teardown },
  release: {
    run: async () => {
      ;(await open()).close()
    },
    teardown,
  },
}
