import { current } from './ai.mjs'
import { home, sourceError } from './workspace.mjs'
if (process.argv.length === 3 && process.argv[2] === 'current') {
  console.log(JSON.stringify(current(home)))
} else if (sourceError && process.env.FORMA_PROJECT === 'forma') throw Error(sourceError)
else await import('./application/cli.mjs')
