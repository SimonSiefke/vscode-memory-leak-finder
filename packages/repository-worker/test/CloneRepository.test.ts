import { expect, test, jest } from '@jest/globals'
import { MockRpc } from '@lvce-editor/rpc'
import type { Rpc } from '@lvce-editor/rpc'
import { cloneRepository } from '../src/parts/CloneRepository/CloneRepository.ts'
import * as FileSystemWorker from '../src/parts/FileSystemWorker/FileSystemWorker.ts'

test.skip('cloneRepository executes git clone command', async () => {
  const repoUrl = 'https://github.com/microsoft/vscode.git'
  const repoPath = '/test/repo'

  const mockInvoke = jest.fn<Rpc['invoke']>()
  mockInvoke.mockResolvedValue({ exitCode: 0, stderr: '', stdout: '' })

  const mockRpc = MockRpc.create({
    commandMap: {},
    invoke: mockInvoke,
  })
  FileSystemWorker.set(mockRpc)

  await cloneRepository(repoUrl, repoPath, '')

  expect(mockInvoke).toHaveBeenCalled()
})

test.skip('cloneRepository throws VError when git clone fails', async () => {
  const repoUrl = 'https://github.com/nonexistent/repo.git'
  const repoPath = '/test/repo'

  const mockInvoke = jest.fn<Rpc['invoke']>()
  mockInvoke.mockImplementation(async () => {
    throw new Error('Repository not found')
  })

  const mockRpc = MockRpc.create({
    commandMap: {},
    invoke: mockInvoke,
  })
  FileSystemWorker.set(mockRpc)

  await expect(cloneRepository(repoUrl, repoPath, '')).rejects.toThrow(`Failed to clone repository from '${repoUrl}' to '${repoPath}'`)
  expect(mockInvoke).toHaveBeenCalled()
})

test.skip('cloneRepository handles different repository URLs', async () => {
  const repoUrl = 'git@github.com:microsoft/vscode.git'
  const repoPath = '/test/repo'

  const mockInvoke = jest.fn<Rpc['invoke']>()
  mockInvoke.mockResolvedValue({ exitCode: 0, stderr: '', stdout: '' })

  const mockRpc = MockRpc.create({
    commandMap: {},
    invoke: mockInvoke,
  })
  FileSystemWorker.set(mockRpc)

  await cloneRepository(repoUrl, repoPath, '')

  expect(mockInvoke).toHaveBeenCalled()
})

test.skip('cloneRepository handles different local paths', async () => {
  const repoUrl = 'https://github.com/microsoft/vscode.git'
  const repoPath = '/custom/path/to/repo'

  const mockInvoke = jest.fn<Rpc['invoke']>()
  mockInvoke.mockResolvedValue({ exitCode: 0, stderr: '', stdout: '' })

  const mockRpc = MockRpc.create({
    commandMap: {},
    invoke: mockInvoke,
  })
  FileSystemWorker.set(mockRpc)

  await cloneRepository(repoUrl, repoPath, '')

  expect(mockInvoke).toHaveBeenCalled()
})
