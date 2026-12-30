import type { Scenario } from '../../src/types.ts'
import { createReactRoots, find, type Mounted, task, until } from './shared/ui.ts'

export const packages = {
  '@tanstack/react-query': '5.108.9',
  '@tanstack/react-query-persist-client': '5.108.9',
  '@tanstack/query-sync-storage-persister': '5.108.9',
  react: '19.3.1',
  'react-dom': '19.3.1',
}
export const imports = [...Object.keys(packages), 'react-dom/client']

let react: any
let h: any
let q: any
let persist: any
let storage: any
let roots: ReturnType<typeof createReactRoots>
let shared: any

export const load = async (importPackage: (name: string) => Promise<any>) => {
  q = await importPackage('@tanstack/react-query')
  persist = await importPackage('@tanstack/react-query-persist-client')
  storage = await importPackage('@tanstack/query-sync-storage-persister')
  react = await importPackage('react')
  h = react.createElement
  const { flushSync } = await importPackage('react-dom')
  roots = createReactRoots((await importPackage('react-dom/client')).createRoot, flushSync)
  shared = createClient()
}

const createClient = () =>
  new q.QueryClient({ defaultOptions: { queries: { gcTime: 1, retryDelay: 1, retry: false }, mutations: { gcTime: 1, retryDelay: 1 } } })

let ids = 0
const result = () => ({ id: ids, read: () => {} })
const loadResult = async () => {
  await task()
  return result()
}
const never = ({ signal }: any) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
const done = () => until(() => find('[data-done]'))
const show = (value: unknown, ...children: unknown[]) =>
  h('p', { [value ? 'data-done' : 'data-pending']: '', onClick: () => {} }, ...children)

interface Props {
  readonly id: number
  readonly step?: number
}

let latest: any
const components: Record<string, (props: Props) => unknown> = {
  'use-query': ({ id }) => show(q.useQuery({ queryKey: ['a', id], queryFn: loadResult, select: (data: object) => ({ ...data }) }).data),
  'use-query-error': ({ id }) =>
    show(
      q.useQuery({
        queryKey: ['error', id],
        retry: 1,
        queryFn: async () => {
          throw new Error('failed')
        },
      }).isError,
    ),
  'use-query-key-change': ({ id, step }) => {
    const { data, isPlaceholderData } = q.useQuery({ queryKey: ['b', id, step], queryFn: loadResult, placeholderData: q.keepPreviousData })
    return show(data && !isPlaceholderData)
  },
  'use-queries': ({ id, step = 0 }) =>
    show(
      q
        .useQueries({ queries: Array.from({ length: 3 - step }, (_, index) => ({ queryKey: ['c', id, index], queryFn: loadResult })) })
        .every((value: any) => value.data),
    ),
  'use-infinite-query': ({ id }) => {
    latest = q.useInfiniteQuery({
      queryKey: ['d', id],
      queryFn: loadResult,
      initialPageParam: 0,
      getNextPageParam: (_: unknown, pages: unknown[]) => pages.length,
    })
    return show(latest.data)
  },
  'use-mutation': ({ id }) => {
    const { data, mutate } = q.useMutation({ mutationKey: ['e', id], mutationFn: loadResult, onSuccess: () => {} })
    const pending = q.useIsMutating()
    const state = q.useMutationState({ filters: { mutationKey: ['e', id] } })
    react.useEffect(() => mutate(1, { onSettled: () => {} }), [mutate])
    return show(data && !pending && state)
  },
  'use-is-fetching': ({ id }) => {
    const { data } = q.useQuery({ queryKey: ['f', id], queryFn: loadResult })
    const count = q.useIsFetching()
    return show(data && !count)
  },
  'use-prefetch-query': ({ id }) => {
    q.usePrefetchQuery({ queryKey: ['g', id], gcTime: 20, queryFn: loadResult })
    return show(q.useQuery({ queryKey: ['g', id], queryFn: loadResult }).data)
  },
}

const Suspended = ({ id }: Props) => show(q.useSuspenseQuery({ queryKey: ['h', id], gcTime: 1000, queryFn: loadResult }).data)
const SuspendedForever = ({ id }: Props) => show(q.useSuspenseQuery({ queryKey: ['i', id], queryFn: never }).data)
const Failing = ({ id }: Props) => {
  const { refetch } = q.useSuspenseQuery({
    queryKey: ['j', id],
    queryFn: async () => {
      throw new Error('failed')
    },
  })
  return show(refetch)
}

const provider = (client: any, ...children: unknown[]) => h(q.QueryClientProvider, { client }, ...children)

const finish = async (mounted: Mounted, client: any, own: boolean) => {
  mounted.unmount()
  if (own) client.clear()
  else {
    await client.cancelQueries()
    client.removeQueries()
    await until(() => !client.getQueryCache().getAll().length && !client.getMutationCache().getAll().length)
  }
}

export const scenarios: Record<string, Scenario> = {}

const add = (name: string, run: (mounted: Mounted, wrap: (...children: unknown[]) => unknown, client: any) => Promise<unknown>) => {
  scenarios[name] = {
    run: async () => {
      ids++
      const mounted = roots.sharedRoot()
      await run(mounted, (...children) => provider(shared, ...children), shared)
      await finish(mounted, shared, false)
    },
  }
  scenarios[`${name}-own-client-and-root`] = {
    run: async () => {
      ids++
      const mounted = roots.ownRoot()
      const client = createClient()
      await run(mounted, (...children) => provider(client, ...children), client)
      await finish(mounted, client, true)
    },
  }
}

for (const [name, component] of Object.entries(components)) {
  add(name, async ({ render }, wrap) => {
    render(wrap(h(component, { id: ids, step: 0 })))
    await done()
    if (name === 'use-query-key-change' || name === 'use-queries') {
      for (let step = 1; step < 3; step++) {
        render(wrap(h(component, { id: ids, step })))
        await done()
      }
    }
    if (name === 'use-infinite-query') {
      await latest.fetchNextPage()
      void latest.fetchNextPage()
      latest = undefined
    }
  })
}

add('use-query-unmount-while-loading', async ({ render }, wrap) => {
  render(wrap(h(components['use-query'], { id: ids })))
})
add('suspense', async ({ render }, wrap) => {
  render(wrap(h(react.Suspense, { fallback: h('i', { onClick: () => {} }) }, h(Suspended, { id: ids }))))
  await done()
})
add('suspense-unmount-while-loading', async ({ render }, wrap) => {
  render(wrap(h(react.Suspense, { fallback: h('i', { 'data-fallback': '', onClick: () => {} }) }, h(SuspendedForever, { id: ids }))))
  await until(() => find('[data-fallback]'))
})
add('query-shared-by-components', async ({ render }, wrap) => {
  const component = components['use-query']
  render(wrap(...[1, 2, 3].map((key) => h(component, { key, id: ids }))))
  await until(() => document.querySelectorAll('[data-done]').length === 3)
  render(wrap(h(component, { key: 2, id: ids })))
})
add('hydration-boundary', async ({ render }, wrap) => {
  const server = createClient()
  await server.prefetchQuery({ queryKey: ['a', ids], gcTime: 1000, queryFn: loadResult })
  const state = q.dehydrate(server)
  server.clear()
  render(wrap(h(q.HydrationBoundary, { state }, h(components['use-query'], { id: ids }))))
  await done()
})
add('persist-provider', async ({ render }, _, client) => {
  const persister = storage.createSyncStoragePersister({ storage: sessionStorage, throttleTime: 1 })
  const View = () => show(q.useQuery({ queryKey: ['p', ids], queryFn: async () => 1 }).data && !q.useIsRestoring())
  render(h(persist.PersistQueryClientProvider, { client, persistOptions: { persister }, onSuccess: () => {} }, h(View)))
  await done()
  await until(() => sessionStorage.length)
})
add('error-boundary', async ({ render }, wrap) => {
  const ErrorBoundary = createErrorBoundary()
  const view = (key: number) =>
    wrap(
      h(q.QueryErrorResetBoundary, null, ({ reset }: any) =>
        h(ErrorBoundary, { key, reset }, h(react.Suspense, { fallback: h('i') }, h(Failing, { id: ids }))),
      ),
    )
  render(view(1))
  await done()
})

let ErrorBoundary: any
const createErrorBoundary = () =>
  (ErrorBoundary ??= class extends react.Component {
    state = { failed: false }
    static getDerivedStateFromError = () => ({ failed: true })
    render() {
      return this.state.failed ? show(true) : (this as any).props.children
    }
  })

// These have their own long-lived client, because the others wait until the caches are empty.
let mutationClient: any
let mutateLater: (() => Promise<unknown>) | undefined
const SaveOnUnmount = () => {
  const { mutate } = q.useMutation({ mutationFn: async () => result() })
  react.useEffect(() => () => mutate(1), [mutate])
  return h('p', { onClick: () => {} })
}
const SaveLater = () => {
  const { mutateAsync } = q.useMutation({ mutationFn: async () => result() })
  mutateLater = () => mutateAsync(1)
  return h('p', { onClick: () => {} })
}
const mutations: Record<string, () => unknown> = { 'mutate-on-unmount': () => h(SaveOnUnmount), 'mutate-after-unmount': () => h(SaveLater) }
for (const [name, view] of Object.entries(mutations)) {
  scenarios[name] = {
    run: async () => {
      mutationClient ??= createClient()
      const mounted = roots.sharedRoot()
      mounted.render(provider(mutationClient, view()))
      mounted.unmount()
      await mutateLater?.()
      mutateLater = undefined
      await until(() => !mutationClient.isMutating())
    },
  }
}
