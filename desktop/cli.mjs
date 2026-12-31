import { current } from './ai.mjs'
import { home, sourceError, designError } from './workspace.mjs'
if (process.argv.length === 3 && process.argv[2] === 'current') {
  console.log(JSON.stringify(current(home)))
} else if ((sourceError || designError) && process.env.FORMA_PROJECT === 'forma')
  throw Error(sourceError || designError)
else await import('./application/cli.mjs')
