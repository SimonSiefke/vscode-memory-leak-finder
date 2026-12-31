import type { Snapshot } from '../Snapshot/Snapshot.ts'

/**
 * Creates a function that returns the name of the edge at an offset of the edges array.
 * V8 stores numeric indices for element and hidden edges, not string-table offsets.
 */
export const createGetEdgeName = ({ edges, meta, strings }: Snapshot): ((edgeOffset: number) => string | number) => {
  const { edge_fields, edge_types } = meta
  const typeOffset = edge_fields.indexOf('type')
  const nameOffset = edge_fields.indexOf('name_or_index')
  const elementType = edge_types[0].indexOf('element')
  const hiddenType = edge_types[0].indexOf('hidden')
  return (edgeOffset) => {
    const type = edges[edgeOffset + typeOffset]
    const value = edges[edgeOffset + nameOffset]
    return type === elementType || type === hiddenType ? value : strings[value]
  }
}
