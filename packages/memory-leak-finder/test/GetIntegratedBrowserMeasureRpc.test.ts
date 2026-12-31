import { expect, test } from '@jest/globals'
import { getIntegratedBrowserMeasureRpc } from '../src/parts/GetIntegratedBrowserMeasureRpc/GetIntegratedBrowserMeasureRpc.ts'

test('getIntegratedBrowserMeasureRpc - selects new http page target', async () => {
  const calls: readonly unknown[] = []
  const mutableCalls = calls as unknown[]
  const rpc = {
    callbacks: {},
    connectionClosed: () => false,
    listeners: {},
    onceListeners: {},
    dispose() {},
    invoke(method: string, params: unknown) {
      mutableCalls.push([method, params])
      if (method === 'Target.getTargets') {
        return {
          result: {
            targetInfos: [
              {
                targetId: 'existing-target',
                title: 'Workbench',
                type: 'page',
                url: 'vscode-file://workbench',
              },
              {
                targetId: 'react-target',
                title: 'React Vite Fixture',
                type: 'page',
                url: 'http://127.0.0.1:3000/',
              },
            ],
          },
        }
      }
      if (method === 'Target.attachToTarget') {
        return {
          result: {
            sessionId: 'react-session',
          },
        }
      }
      if (method === 'Target.setDiscoverTargets') {
        return {
          result: {},
        }
      }
      throw new Error(`unexpected method ${method}`)
    },
    invokeWithSession(sessionId: string, method: string, params: unknown) {
      mutableCalls.push([sessionId, method, params])
      if (sessionId === 'react-session' && method === 'Target.setAutoAttach') {
        return {
          result: {},
        }
      }
      throw new Error(`unexpected session method ${method}`)
    },
    off() {},
    on() {},
    once() {
      return Promise.resolve({})
    },
  }

  const sessionRpc = await getIntegratedBrowserMeasureRpc(rpc, ['existing-target'])

  expect(sessionRpc.sessionId).toBe('react-session')
  expect(mutableCalls).toEqual([
    ['Target.getTargets', undefined],
    [
      'Target.attachToTarget',
      {
        flatten: true,
        targetId: 'react-target',
      },
    ],
    ['Target.setDiscoverTargets', { discover: true }],
    [
      'react-session',
      'Target.setAutoAttach',
      {
        autoAttach: true,
        flatten: true,
        waitForDebuggerOnStart: false,
      },
    ],
  ])
})

test('getIntegratedBrowserMeasureRpc - errors when no new http page exists', async () => {
  const rpc = {
    callbacks: {},
    connectionClosed: () => false,
    listeners: {},
    onceListeners: {},
    dispose() {},
    invoke(method: string) {
      if (method === 'Target.getTargets') {
        return {
          result: {
            targetInfos: [
              {
                targetId: 'existing-target',
                title: 'Existing',
                type: 'page',
                url: 'http://127.0.0.1:3000/',
              },
            ],
          },
        }
      }
      throw new Error(`unexpected method ${method}`)
    },
    invokeWithSession() {
      throw new Error('unexpected session method')
    },
    off() {},
    on() {},
    once() {
      return Promise.resolve({})
    },
  }

  await expect(getIntegratedBrowserMeasureRpc(rpc, ['existing-target'])).rejects.toThrow(
    'Failed to find new integrated browser HTTP(S) page target',
  )
})

test('getIntegratedBrowserMeasureRpc - selects the notebook output webview when there is no http page', async () => {
  const attached: string[] = []
  const rpc = {
    callbacks: {},
    connectionClosed: () => false,
    listeners: {},
    onceListeners: {},
    dispose() {},
    invoke(method: string, params: any) {
      if (method === 'Target.getTargets') {
        return {
          result: {
            targetInfos: [
              { targetId: 'workbench', type: 'page', url: 'vscode-file://workbench' },
              { targetId: 'webview', type: 'iframe', url: 'vscode-webview://a/index.html?id=1&purpose=webviewView' },
              { targetId: 'notebook', type: 'iframe', url: 'vscode-webview://b/index.html?id=2&purpose=notebookRenderer' },
            ],
          },
        }
      }
      if (method === 'Target.attachToTarget') {
        attached.push(params.targetId)
        return { result: { sessionId: 'notebook-session' } }
      }
      return { result: {} }
    },
    invokeWithSession() {
      return { result: {} }
    },
    off() {},
    on() {},
    once() {
      return Promise.resolve({})
    },
  }

  const sessionRpc = await getIntegratedBrowserMeasureRpc(rpc, ['workbench'])

  expect(sessionRpc.sessionId).toBe('notebook-session')
  expect(attached).toEqual(['notebook'])
})

test('getIntegratedBrowserMeasureRpc - selects an extension webview when there is no http page and no notebook', async () => {
  const attached: string[] = []
  const rpc = {
    callbacks: {},
    connectionClosed: () => false,
    listeners: {},
    onceListeners: {},
    dispose() {},
    invoke(method: string, params: any) {
      if (method === 'Target.getTargets') {
        return {
          result: {
            targetInfos: [
              { targetId: 'workbench', type: 'page', url: 'vscode-file://workbench' },
              { targetId: 'webview', type: 'iframe', url: 'vscode-webview://a/index.html?id=1&extensionId=&purpose=webviewView' },
              {
                targetId: 'preview',
                type: 'iframe',
                url: 'vscode-webview://b/index.html?id=2&extensionId=vscode.media-preview&purpose=customEditor',
              },
            ],
          },
        }
      }
      if (method === 'Target.attachToTarget') {
        attached.push(params.targetId)
        return { result: { sessionId: 'preview-session' } }
      }
      return { result: {} }
    },
    invokeWithSession() {
      return { result: {} }
    },
    off() {},
    on() {},
    once() {
      return Promise.resolve({})
    },
  }

  const sessionRpc = await getIntegratedBrowserMeasureRpc(rpc, ['workbench'])

  expect(sessionRpc.sessionId).toBe('preview-session')
  expect(attached).toEqual(['preview'])
})
