import type { Snapshot } from '../Snapshot/Snapshot.ts'

/**
 * Finds the first edge that points to each node.
 * @returns An array where the value at i is the offset of the edge in the edges array, or -1 if no edge points to node i
 */
export const getFirstIncomingEdges = ({ edges, meta, nodes }: Snapshot): Int32Array => {
  const itemsPerNode = meta.node_fields.length
  const itemsPerEdge = meta.edge_fields.length
  const toNodeOffset = meta.edge_fields.indexOf('to_node')
  const firstEdges = new Int32Array(nodes.length / itemsPerNode).fill(-1)
  for (let i = 0; i < edges.length; i += itemsPerEdge) {
    const nodeIndex = edges[i + toNodeOffset] / itemsPerNode
    if (firstEdges[nodeIndex] === -1) {
      firstEdges[nodeIndex] = i
    }
  }
  return firstEdges
}
