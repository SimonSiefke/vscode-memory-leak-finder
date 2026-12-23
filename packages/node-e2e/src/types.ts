export type Runtime = 'node' | 'bun'

export interface Scenario {
  /** Runtime support check. Return a reason to skip the scenario on this Node.js or Bun binary. */
  skip?(): string | undefined | Promise<string | undefined>
  setup?(): void | Promise<void>
  run(): unknown
  teardown?(): void | Promise<void>
}

export interface GrowingFunction {
  readonly name: string
  readonly count: number
  readonly delta: number
  readonly sourceLocation?: string
  readonly originalLocation?: string
}

/** A scenario file exports either a single scenario or a `scenarios` record with many of them. */
export type Scenarios = Readonly<Record<string, Scenario>>

export interface ScenarioRef {
  readonly name: string
  readonly path: string
  readonly key?: string
  /** Runtimes that support the scenario. */
  readonly runtimes: readonly Runtime[]
  /** npm packages to install before the scenario runs, with their versions. */
  readonly packages?: Readonly<Record<string, string>>
  /** Runs in a page of headless Chrome instead of Node.js. */
  readonly browser?: boolean
  /** Browser only: import paths used with importPackage. Defaults to the package names. */
  readonly imports?: readonly string[]
}

/** Bytes per cycle that were still in use after garbage collection. */
export interface MemoryGrowth {
  readonly name: string
  readonly cycles: number
  readonly heap: number
  readonly external: number
  readonly rss: number
}
