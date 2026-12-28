import { datagrams } from '../scenarios/datagrams.ts'
import { directories } from '../scenarios/directories.ts'
import { files } from '../scenarios/files.ts'
import { http } from '../scenarios/http.ts'
import { processes } from '../scenarios/processes.ts'
import { streams } from '../scenarios/sockets.ts'
import { watches } from '../scenarios/watch.ts'

const groups = {
  file: files,
  directory: directories,
  watch: watches,
  process: processes,
  tcp: streams('tcp'),
  unix: streams('unix'),
  udp4: datagrams('udp4'),
  udp6: datagrams('udp6'),
  http,
}

export const scenarios = new Map<string, () => Promise<void>>()
for (const [group, entries] of Object.entries(groups)) {
  for (const [name, run] of Object.entries(entries)) scenarios.set(`${group}/${name}`, run)
}

export const measures = new Map([
  ['none', ''],
  ['linux-allocinfo', 'LinuxAllocinfo'],
  ['linux-kmemleak', 'LinuxKmemleak'],
  ['linux-slab-memory', 'LinuxSlabMemory'],
  ['linux-cgroup-memory', 'LinuxCgroupMemory'],
])
