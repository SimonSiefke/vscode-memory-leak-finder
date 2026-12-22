import type { Scenario } from '../../src/types.ts'
import { task, until } from './shared/ui.ts'

export const packages = {
  '@tanstack/query-core': '5.108.9',
  '@tanstack/query-persist-client-core': '5.108.9',
  '@tanstack/query-sync-storage-persister': '5.108.9',
}
let core: any
let persist: any
let storage: any
let shared: any

export const load = async (importPackage: (name: string) => Promise<any>) => {
  core = await importPackage('@tanstack/query-core')
  persist = await importPackage('@tanstack/query-persist-client-core')
  storage = await importPackage('@tanstack/query-sync-storage-persister')
  shared = createClient()
}

const createClient = () => {
  const client = new core.QueryClient({
    defaultOptions: { queries: { gcTime: 1, retryDelay: 1 }, mutations: { gcTime: 1, retryDelay: 1 } },
  })
  client.mount()
  return client
}

let ids = 0
// The function makes retained results visible in the measurement.
const result = () => ({ id: ids, read: () => {} })
const pending = (signal: AbortSignal) =>
  new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))

const collected = (client: any) =>
  until(() => client.getQueryCache().getAll().length === 0 && client.getMutationCache().getAll().length === 0)
const settle = async (start: () => unknown) => {
  try {
    await start()
  } catch {}
}

type Run = (client: any, queryKey: unknown[]) => Promise<unknown>

const observe = (client: any, options: object, Observer = core.QueryObserver) => {
  const observer = new Observer(client, options)
  const unsubscribe = observer.subscribe(() => {})
  return { observer, unsubscribe }
}

const waitFor = (observer: any, status: string) => until(() => observer.getCurrentResult().status === status)
const waitForFetch = (observer: any, fetchStatus: string) => until(() => observer.getCurrentResult().fetchStatus === fetchStatus)

const infinite = (queryKey: unknown[]) => ({
  queryKey,
  queryFn: async ({ pageParam }: any) => ({ page: pageParam, ...result() }),
  initialPageParam: 0,
  getNextPageParam: (page: any) => page.page + 1,
  getPreviousPageParam: (page: any) => page.page - 1,
  maxPages: 3,
})

async function* chunks(signal?: AbortSignal) {
  for (let i = 0; i < 3; i++) {
    await task()
    if (signal?.aborted) return
    yield result()
  }
}

const runs: Record<string, Run> = {
  'fetch-success': (client, queryKey) => client.fetchQuery({ queryKey, queryFn: async () => result() }),
  'fetch-error': (client, queryKey) =>
    settle(() =>
      client.fetchQuery({
        queryKey,
        queryFn: async () => {
          throw new Error('failed')
        },
      }),
    ),
  'fetch-retry': (client, queryKey) => {
    let attempts = 0
    return client.fetchQuery({
      queryKey,
      retry: 3,
      queryFn: async () => {
        if (attempts++ < 2) throw new Error('retry')
        return result()
      },
    })
  },
  'fetch-deduplicated': (client, queryKey) => {
    const options = {
      queryKey,
      queryFn: async () => {
        await task()
        return result()
      },
    }
    return Promise.all([client.fetchQuery(options), client.fetchQuery(options), client.prefetchQuery(options)])
  },
  'fetch-cancel': async (client, queryKey) => {
    const promise = settle(() => client.fetchQuery({ queryKey, queryFn: ({ signal }: any) => pending(signal) }))
    await client.cancelQueries({ queryKey })
    await promise
  },
  'fetch-cancel-ignores-signal': async (client, queryKey) => {
    const promise = settle(() => client.fetchQuery({ queryKey, queryFn: () => new Promise(() => {}) }))
    await client.cancelQueries({ queryKey })
    await promise
  },
  'fetch-cancel-during-retry-delay': async (client, queryKey) => {
    let failed = false
    const promise = settle(() =>
      client.fetchQuery({
        queryKey,
        retry: 5,
        // The timer isn't cleared, so the query is released when the delay is over.
        retryDelay: 50,
        queryFn: async () => {
          failed = true
          throw new Error('retry')
        },
      }),
    )
    await until(() => failed)
    await task()
    await client.cancelQueries({ queryKey })
    await promise
  },
  'remove-while-fetching': async (client, queryKey) => {
    void settle(() => client.fetchQuery({ queryKey, queryFn: ({ signal }: any) => pending(signal) }))
    client.removeQueries({ queryKey })
    await task()
  },
  'set-query-data': async (client, queryKey) => {
    client.setQueryData(queryKey, result())
    client.setQueryData(queryKey, () => result())
  },
  'observer-success': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, { queryKey, queryFn: async () => result(), select: (data: any) => ({ ...data }) })
    await waitFor(observer, 'success')
    unsubscribe()
  },
  'observer-destroy': async (client, queryKey) => {
    const { observer } = observe(client, { queryKey, queryFn: async () => result() })
    await waitFor(observer, 'success')
    observer.destroy()
  },
  'observer-unsubscribe-while-fetching': async (client, queryKey) => {
    const { unsubscribe } = observe(client, { queryKey, queryFn: ({ signal }: any) => pending(signal) })
    await task()
    unsubscribe()
  },
  'observer-unsubscribe-while-retrying': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, {
      queryKey,
      retry: 2,
      queryFn: async () => {
        throw new Error('retry')
      },
    })
    await until(() => observer.getCurrentResult().failureCount > 0)
    unsubscribe()
  },
  'observer-error-refetch': async (client, queryKey) => {
    let failed = false
    const { observer, unsubscribe } = observe(client, {
      queryKey,
      retry: false,
      queryFn: async () => {
        if (failed) return result()
        failed = true
        throw new Error('failed')
      },
    })
    await waitFor(observer, 'error')
    await observer.refetch()
    unsubscribe()
  },
  'observer-refetch-interval': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, {
      queryKey,
      queryFn: async () => result(),
      refetchInterval: 2,
      refetchIntervalInBackground: true,
    })
    await waitFor(observer, 'success')
    const first = observer.getCurrentResult().data
    await until(() => observer.getCurrentResult().data !== first)
    unsubscribe()
  },
  'observer-long-stale-time': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, { queryKey, queryFn: async () => result(), staleTime: 1_000_000 })
    await waitFor(observer, 'success')
    unsubscribe()
  },
  'observer-key-change': async (client, queryKey) => {
    const options = (page: number) => ({
      queryKey: [...queryKey, page],
      queryFn: async () => result(),
      placeholderData: core.keepPreviousData,
    })
    const { observer, unsubscribe } = observe(client, options(0))
    for (let page = 1; page < 4; page++) {
      observer.setOptions(options(page))
      await until(() => observer.getCurrentResult().isSuccess && !observer.getCurrentResult().isPlaceholderData)
    }
    unsubscribe()
  },
  'observers-unsubscribe-first-in-first-out': async (client, queryKey) => {
    const observers = [1, 2, 3].map(() => observe(client, { queryKey, queryFn: async () => result() }))
    await waitFor(observers[0].observer, 'success')
    for (const { unsubscribe } of observers) unsubscribe()
  },
  'observers-unsubscribe-last-in-first-out': async (client, queryKey) => {
    const observers = [1, 2, 3].map(() => observe(client, { queryKey, queryFn: async () => result() }))
    await waitFor(observers[0].observer, 'success')
    for (const { unsubscribe } of observers.toReversed()) unsubscribe()
  },
  'observer-disabled': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, { queryKey, enabled: false, queryFn: async () => result() })
    observer.setOptions({ queryKey, queryFn: core.skipToken })
    await task()
    unsubscribe()
  },
  'observer-optimistic-never-subscribed': async (client, queryKey) => {
    const options = client.defaultQueryOptions({ queryKey, queryFn: async () => result() })
    const observer = new core.QueryObserver(client, options)
    observer.getOptimisticResult(options)
    await observer.fetchOptimistic(options)
  },
  'observer-throws-in-select': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, {
      queryKey,
      queryFn: async () => result(),
      select: () => {
        throw new Error('select')
      },
    })
    await waitFor(observer, 'error')
    unsubscribe()
  },
  'queries-observer': async (client, queryKey) => {
    const options = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ queryKey: [...queryKey, index], queryFn: async () => result() }))
    const observer = new core.QueriesObserver(client, options(3), { combine: (results: any[]) => results.map((value) => value.data) })
    const unsubscribe = observer.subscribe(() => {})
    await until(() => observer.getCurrentResult().every((value: any) => value.isSuccess))
    observer.setQueries(options(1))
    observer.setQueries(options(4))
    await until(() => observer.getCurrentResult().every((value: any) => value.isSuccess))
    unsubscribe()
  },
  'infinite-query': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, infinite(queryKey), core.InfiniteQueryObserver)
    await waitFor(observer, 'success')
    for (let i = 0; i < 4; i++) await observer.fetchNextPage()
    await observer.fetchPreviousPage()
    await observer.refetch()
    unsubscribe()
  },
  'infinite-query-unsubscribe-while-fetching-page': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(
      client,
      { ...infinite(queryKey), queryFn: ({ pageParam, signal }: any) => (pageParam ? pending(signal) : { page: 0, ...result() }) },
      core.InfiniteQueryObserver,
    )
    await waitFor(observer, 'success')
    void observer.fetchNextPage()
    await task()
    unsubscribe()
  },
  'infinite-query-cancel-refetch': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, infinite(queryKey), core.InfiniteQueryObserver)
    await waitFor(observer, 'success')
    void observer.fetchNextPage()
    await observer.fetchNextPage({ cancelRefetch: true })
    unsubscribe()
  },
  'streamed-query': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, {
      queryKey,
      queryFn: core.experimental_streamedQuery({ streamFn: ({ signal }: any) => chunks(signal) }),
    })
    await waitForFetch(observer, 'idle')
    for (const refetchMode of ['reset', 'append', 'replace']) {
      observer.setOptions({ queryKey, queryFn: core.experimental_streamedQuery({ refetchMode, streamFn: () => chunks() }) })
      await observer.refetch()
    }
    unsubscribe()
  },
  'streamed-query-unsubscribe-midway': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, {
      queryKey,
      queryFn: core.experimental_streamedQuery({ streamFn: ({ signal }: any) => chunks(signal) }),
    })
    await until(() => observer.getCurrentResult().data?.length)
    unsubscribe()
  },
  invalidate: async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, { queryKey, queryFn: async () => result() })
    await waitFor(observer, 'success')
    await client.invalidateQueries({ queryKey })
    await client.resetQueries({ queryKey })
    unsubscribe()
  },
  'client-is-fetching-subscription': async (client, queryKey) => {
    const unsubscribe = [client.getQueryCache().subscribe(() => {}), client.getMutationCache().subscribe(() => {})]
    await client.fetchQuery({ queryKey, queryFn: async () => result() })
    for (const stop of unsubscribe) stop()
  },
  'offline-paused-cancel': async (client, queryKey) => {
    core.onlineManager.setOnline(false)
    const promise = settle(() => client.fetchQuery({ queryKey, queryFn: async () => result() }))
    await task()
    await client.cancelQueries({ queryKey })
    await promise
    core.onlineManager.setOnline(true)
  },
  'offline-paused-resume': async (client, queryKey) => {
    core.onlineManager.setOnline(false)
    const { observer, unsubscribe } = observe(client, { queryKey, queryFn: async () => result() })
    await waitForFetch(observer, 'paused')
    core.onlineManager.setOnline(true)
    await waitFor(observer, 'success')
    unsubscribe()
  },
  'offline-paused-unsubscribe': async (client, queryKey) => {
    core.onlineManager.setOnline(false)
    const { observer, unsubscribe } = observe(client, { queryKey, queryFn: async () => result() })
    await waitForFetch(observer, 'paused')
    unsubscribe()
    await task()
    core.onlineManager.setOnline(true)
  },
  'focus-refetch': async (client, queryKey) => {
    const { observer, unsubscribe } = observe(client, { queryKey, queryFn: async () => result(), refetchOnWindowFocus: 'always' })
    await waitFor(observer, 'success')
    core.focusManager.setFocused(false)
    core.focusManager.setFocused(true)
    await waitForFetch(observer, 'idle')
    core.focusManager.setFocused(undefined)
    unsubscribe()
  },
  'mutation-success': (client) =>
    client
      .getMutationCache()
      .build(client, { mutationFn: async () => result(), onMutate: () => result(), onSettled: () => {} })
      .execute(1),
  'mutation-observer': async (client, queryKey) => {
    const observer = new core.MutationObserver(client, { mutationKey: queryKey, mutationFn: async () => result() })
    const unsubscribe = observer.subscribe(() => {})
    await observer.mutate(1, { onSuccess: () => {} })
    await observer.mutate(2)
    observer.reset()
    unsubscribe()
  },
  'mutation-error-retry': async (client) => {
    const { observer, unsubscribe } = observe(
      client,
      {
        retry: 2,
        mutationFn: async () => {
          throw new Error('failed')
        },
      },
      core.MutationObserver,
    )
    await settle(() => observer.mutate(1))
    unsubscribe()
  },
  'mutation-unsubscribe-while-pending': async (client) => {
    const finish: Array<() => void> = []
    const observer = new core.MutationObserver(client, { mutationFn: () => new Promise<void>((resolve) => finish.push(resolve)) })
    const unsubscribe = observer.subscribe(() => {})
    const promise = observer.mutate(1)
    await until(() => finish.length)
    unsubscribe()
    finish[0]()
    await promise
  },
  'mutation-scope': async (client) => {
    const options = { scope: { id: `scope-${ids}` }, mutationFn: async () => result() }
    const observers = [1, 2, 3].map(() => observe(client, options, core.MutationObserver))
    await Promise.all(observers.map(({ observer }) => observer.mutate(1)))
    for (const { unsubscribe } of observers) unsubscribe()
  },
  'mutation-offline-resume': async (client) => {
    core.onlineManager.setOnline(false)
    const observer = new core.MutationObserver(client, { mutationFn: async () => result() })
    const unsubscribe = observer.subscribe(() => {})
    const promise = observer.mutate(1)
    await until(() => observer.getCurrentResult().isPaused)
    core.onlineManager.setOnline(true)
    await promise
    unsubscribe()
  },
  'dehydrate-hydrate': async (client, queryKey) => {
    await client.fetchQuery({ queryKey, gcTime: 1000, queryFn: async () => result() })
    const state = core.dehydrate(client)
    client.removeQueries({ queryKey })
    core.hydrate(client, state)
    client.removeQueries({ queryKey })
  },
  'dehydrate-pending': async (client, queryKey) => {
    const promise = client.fetchQuery({
      queryKey,
      gcTime: 1000,
      queryFn: async () => {
        await task()
        return result()
      },
    })
    const state = core.dehydrate(client, { shouldDehydrateQuery: () => true })
    const other = createClient()
    core.hydrate(other, state)
    await promise
    await until(() => other.getQueryData(queryKey))
    client.removeQueries({ queryKey })
    other.unmount()
    other.clear()
  },
  'persist-subscribe': async (client, queryKey) => {
    const persister = storage.createSyncStoragePersister({ storage: sessionStorage, throttleTime: 1 })
    const [unsubscribe, restored] = persist.persistQueryClient({ queryClient: client, persister })
    await restored
    await client.fetchQuery({ queryKey, queryFn: async () => ({ id: 1 }) })
    await until(() => sessionStorage.length)
    unsubscribe()
    await collected(client)
    persister.removeClient()
    await until(() => !sessionStorage.length)
  },
  'per-query-persister': async (client, queryKey) => {
    const { persisterFn } = persist.experimental_createQueryPersister({ storage: sessionStorage })
    const options = { queryKey, queryFn: async () => ({ id: 1 }), persister: persisterFn }
    await client.fetchQuery(options)
    await until(() => sessionStorage.length)
    client.removeQueries({ queryKey })
    await client.fetchQuery(options)
    await collected(client)
    await task()
    sessionStorage.clear()
  },
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, run] of Object.entries(runs)) {
  scenarios[`long-lived-client-${name}`] = {
    run: async () => {
      await run(shared, ['key', ids++])
      await collected(shared)
    },
  }
  scenarios[`client-per-cycle-${name}`] = {
    run: async () => {
      const client = createClient()
      await run(client, ['key', ids++])
      client.unmount()
      client.clear()
    },
  }
}
scenarios['client-per-cycle-clear-with-default-gc-time'] = {
  run: async () => {
    const client = new core.QueryClient()
    client.mount()
    await client.fetchQuery({ queryKey: ['key'], queryFn: async () => result() })
    await new core.MutationObserver(client, { mutationFn: async () => result() }).mutate(1)
    client.unmount()
    client.clear()
  },
}
scenarios['long-lived-client-same-key-refetch'] = {
  run: () => shared.fetchQuery({ queryKey: ['same'], gcTime: 100, staleTime: 0, queryFn: async () => result() }),
}

// These have their own long-lived client, because the others wait until the caches are empty.
let mutationClient: any
const mutations: Record<string, (client: any) => Promise<unknown>> = {
  // The mutation started before the last listener left. This is the control for the next ones.
  'mutate-before-unsubscribe': async (client) => {
    const { observer, unsubscribe } = observe(client, { mutationFn: async () => result() }, core.MutationObserver)
    const promise = observer.mutate(1)
    unsubscribe()
    await promise
  },
  'mutate-after-unsubscribe': async (client) => {
    const { observer, unsubscribe } = observe(client, { mutationFn: async () => result() }, core.MutationObserver)
    unsubscribe()
    await observer.mutate(1)
  },
  'mutate-without-subscribing': (client) => new core.MutationObserver(client, { mutationFn: async () => result() }).mutate(1),
}
for (const [name, run] of Object.entries(mutations)) {
  scenarios[`long-lived-client-${name}`] = {
    run: async () => {
      mutationClient ??= createClient()
      await run(mutationClient)
    },
  }
}
