# Linux kernel memory scenarios

Run 100 ordinary Linux workloads with Node.js 24 or newer. Each scenario runs in a separate process and temporary directory. Scenarios run one at a time. They use local files, loopback networking, Unix sockets and standard Linux utilities (`/bin/sh`, `cat`, `true` and `wc`).

```sh
npm run e2e:linux-kernel -- --list
npm run e2e:linux-kernel
npm run e2e:linux-kernel -- --only '^watch/' --measure linux-allocinfo
npm run e2e:linux-kernel -- --only '^file/read-whole$' --measure linux-kmemleak
```

By default the runner verifies behavior and checks for growth in open files, sockets, pipes and other handles. Select a memory measure explicitly. A missing prerequisite fails the run and stops subsequent scenarios. For example, an unreadable kernel report will never count as zero growth.

| Prefix           | Count | Coverage                                                                             |
| ---------------- | ----: | ------------------------------------------------------------------------------------ |
| `file/`          |    24 | Reads, writes, streams, metadata, syncing and open files after replacement or unlink |
| `directory/`     |    16 | Iteration, directory moves, links, recursive copies and filesystem stats             |
| `watch/`         |    10 | File and directory notifications, recursive watching and subscription cancellation   |
| `process/`       |    10 | Child exit, pipes, inherited descriptors, worker messages and buffer transfers       |
| `tcp/`, `unix/`  |    20 | The same ten stream workloads over loopback TCP and Unix sockets                     |
| `udp4/`, `udp6/` |    10 | Five datagram workloads over each loopback address family                            |
| `http/`          |    10 | Request and response bodies, trailers, socket reuse and concurrent requests          |

The UDP6 cases need IPv6 loopback. Use `--only` to select the groups available on a given host. All network servers listen locally.

## Measurements

- `linux-allocinfo` ranks changes by kernel source location. It needs `CONFIG_MEM_ALLOC_PROFILING`, `vm.mem_profiling=1` and readable `/proc/allocinfo`.
- `linux-kmemleak` compares reports of unreferenced objects. It needs a kernel with kmemleak enabled and read/write access to `/sys/kernel/debug/kmemleak`. It requests four scans per scenario and adds about ten seconds of waiting, plus the time spent scanning. Run this in a quiet test VM.
- `linux-slab-memory` compares system-wide slab caches using `/proc/slabinfo`.
- `linux-cgroup-memory` samples the cgroup named by `LINUX_CGROUP_PATH`. Its growth flag covers all charged memory, including the Node.js heap and file cache. The console also shows changes in the kernel and unreclaimable slab counters. Those counters overlap.

On a host with a systemd user manager and cgroup v2 memory accounting, run the suite in its own scope from the repository root.

```sh
systemd-run --user --scope --quiet -p MemoryAccounting=yes sh -c '
  export LINUX_CGROUP_PATH="/sys/fs/cgroup$(cut -d : -f3 /proc/self/cgroup)"
  exec node packages/linux-kernel-e2e/src/main.ts --measure linux-cgroup-memory
'
```

## Reading results

Each worker prepares its fixtures, performs two warmup cycles, samples, performs five measured cycles and samples again. It waits 100 ms before each sample. Use `--warmup`, `--runs`, `--settle` and `--timeout` to change those defaults. The default timeout is 120000 ms per scenario. `--only` accepts comma-separated names or regular expressions.

Results are saved under `.vscode-memory-leak-finder-results/linux-kernel/<measure>/` as one JSON file per scenario. Use a fresh `--results-dir` to preserve earlier runs. A workload failure, timeout, descriptor count increase or measurement error makes the command fail. `GROWS` means the selected measure flagged the sample. Add `--check-leaks` to make such flags fail the command too.

Repeat a flagged scenario with a longer settling period and more cycles. Normal caching, deferred cleanup, the measurement process itself and unrelated activity can all influence the counters. A growth flag alone cannot establish a kernel leak.
