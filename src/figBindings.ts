import type { NodeChange } from '@open-pencil/kiwi/fig/codec'

// Figma can leave the legacy alias behind after Detach variable. The scene
// reader merges both maps, so prefer an explicit parameter list, even [].
// Only modify records freshly decoded from the archive, before expansion.
export function preferParameterBindings(records: NodeChange[]) {
  function select(n: NodeChange) {
    if (n.parameterConsumptionMap?.entries) delete n.variableConsumptionMap
  }
  for (const n of records) {
    select(n)
    const symbol = n.symbolData as { symbolOverrides?: NodeChange[] } | undefined
    symbol?.symbolOverrides?.forEach(select)
  }
}
