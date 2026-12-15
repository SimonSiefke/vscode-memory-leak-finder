import { test, expect, jest } from '@jest/globals'
import { MockRpc } from '@lvce-editor/rpc'
import type { Rpc } from '@lvce-editor/rpc'
import { checkoutCommit } from '../src/parts/CheckoutCommit/CheckoutCommit.ts'
import * as FileSystemWorker from '../src/parts/FileSystemWorker/FileSystemWorker.ts'

test('checkoutCommit executes git checkout command', async () => {
  const repoPath = '/test/repo'
  const repoUrl = 'https://github.com/microsoft/vscode.git'
  const commit = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0'

  const mockInvoke = jest.fn<Rpc['invoke']>()
  mockInvoke
    .mockResolvedValueOnce({ exitCode: 0, stderr: '', stdout: 'old-commit' })
    .mockResolvedValue({ exitCode: 0, stderr: '', stdout: '' })

  const mockRpc = MockRpc.create({
    commandMap: {},
    invoke: mockInvoke,
  })
  FileSystemWorker.set(mockRpc)

  await checkoutCommit(repoPath, repoUrl, commit)

  expect(mockInvoke).toHaveBeenCalled()
})

test('checkoutCommit handles different commit formats', async () => {
  const repoPath = '/test/repo'
  const repoUrl = 'https://github.com/microsoft/vscode.git'
  const commit = 'main'

  const mockInvoke = jest.fn<Rpc['invoke']>()
  mockInvoke
    .mockResolvedValueOnce({ exitCode: 0, stderr: '', stdout: 'old-commit' })
    .mockResolvedValue({ exitCode: 0, stderr: '', stdout: '' })

  const mockRpc = MockRpc.create({
    commandMap: {},
    invoke: mockInvoke,
  })
  FileSystemWorker.set(mockRpc)

  await checkoutCommit(repoPath, repoUrl, commit)

  expect(mockInvoke).toHaveBeenCalled()
})

test('checkoutCommit handles short commit hash', async () => {
  const repoPath = '/test/repo'
  const repoUrl = 'https://github.com/microsoft/vscode.git'
  const commit = 'a1b2c3d'

  const mockInvoke = jest.fn<Rpc['invoke']>()
  mockInvoke
    .mockResolvedValueOnce({ exitCode: 0, stderr: '', stdout: 'old-commit' })
    .mockResolvedValue({ exitCode: 0, stderr: '', stdout: '' })

  const mockRpc = MockRpc.create({
    commandMap: {},
    invoke: mockInvoke,
  })
  FileSystemWorker.set(mockRpc)

  await checkoutCommit(repoPath, repoUrl, commit)

  expect(mockInvoke).toHaveBeenCalled()
})

test('checkoutCommit skips fetch when the requested commit is already checked out', async () => {
  const repoPath = '/test/repo'
  const repoUrl = 'https://github.com/microsoft/vscode.git'
  const commit = 'a1b2c3d'

  const mockInvoke = jest.fn<Rpc['invoke']>()
  mockInvoke.mockResolvedValue({ exitCode: 0, stderr: '', stdout: `${commit}\n` })

  const mockRpc = MockRpc.create({
    commandMap: {},
    invoke: mockInvoke,
  })
  FileSystemWorker.set(mockRpc)

  await checkoutCommit(repoPath, repoUrl, commit)

  expect(mockInvoke.mock.calls).toHaveLength(1)
})
