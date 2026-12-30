export type DevtoolsProtocolErrorPayload = {
  readonly message: string
  readonly code?: number
  readonly data?: string
}

/**
 * A devtools protocol result object (or a nested remote object). Only the
 * fields this package reads are listed; everything else is `unknown`.
 */
export type DevtoolsRawResult = {
  readonly [key: string]: unknown
  readonly result?: DevtoolsRawResult
  readonly error?: DevtoolsProtocolErrorPayload
  readonly exceptionDetails?: {
    readonly exception: {
      readonly description: string
    }
  }
  readonly type?: string
  readonly subtype?: string
  readonly value?: unknown
}

export type DevtoolsErrorResponse = {
  readonly id?: number
  readonly error: DevtoolsProtocolErrorPayload
}

export type DevtoolsSuccessResponse = {
  readonly id?: number
  readonly result: DevtoolsRawResult
}

export type DevtoolsResponse = DevtoolsErrorResponse | DevtoolsSuccessResponse

export interface DevtoolsRpc {
  invoke(method: string, params?: unknown): Promise<DevtoolsResponse>
}
