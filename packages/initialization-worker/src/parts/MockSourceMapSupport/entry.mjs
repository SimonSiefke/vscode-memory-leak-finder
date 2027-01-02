// Runs inside utility processes of the tested application, see MonkeyPatchElectronUtilityProcessScript.ts
import { pathToFileURL } from 'node:url'
import './mockSourceMapSupport.cjs'

const originalEntry = process.env.VMLF_ORIGINAL_ENTRY || ''
delete process.env.VMLF_ORIGINAL_ENTRY
process.argv[1] = originalEntry

await import(pathToFileURL(originalEntry).href)
