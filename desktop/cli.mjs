import { sourceError } from './workspace.mjs'
if (sourceError && process.env.FORMA_PROJECT === 'forma') throw Error(sourceError)
await import('./application/cli.mjs')
