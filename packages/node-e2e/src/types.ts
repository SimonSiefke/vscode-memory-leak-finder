export interface Scenario {
  /** Runtime support check. Return a reason to skip the scenario on this Node.js binary. */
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
}
