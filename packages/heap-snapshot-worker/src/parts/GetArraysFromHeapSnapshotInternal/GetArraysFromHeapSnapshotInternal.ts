import { computeHeapSnapshotIndices } from '../ComputeHeapSnapshotIndices/ComputeHeapSnapshotIndices.ts'
import * as CreateNameMap from '../CreateNameMap/CreateNameMap.ts'
import { isInternalArray } from '../IsInternalArray/IsInternalArray.ts'

export const getArraysFromHeapSnapshotInternal = (
  strings: any,
  nodes: any,
  node_types: any,
  node_fields: any,
  edges: any,
  edge_types: any,
  edge_fields: any,
  parsedNodes: any,
  graph: any,
): any[] => {
  const {
    detachednessFieldIndex,
    edgeCountFieldIndex,
    edgeNameFieldIndex,
    edgeToNodeFieldIndex,
    edgeTypeFieldIndex,
    edgeTypes,
    idFieldIndex,
    ITEMS_PER_EDGE,
    ITEMS_PER_NODE,
    nameFieldIndex,
    nodeTypes,
    objectTypeIndex,
    selfSizeFieldIndex,
    typeFieldIndex,
  } = computeHeapSnapshotIndices(node_types, node_fields, edge_types, edge_fields)

  const arrayObjects: any[] = []
  const arrayNodeMap = new Map<number, any>() // nodeDataIndex -> array object

  // First pass: find all array objects
  for (let i = 0; i < nodes.length; i += ITEMS_PER_NODE) {
    const typeIndex = nodes[i + typeFieldIndex]
    if (typeIndex === objectTypeIndex) {
      const nameIndex = nodes[i + nameFieldIndex]
      const name = strings[nameIndex] || ''

      // Look for Array objects only
      if (name === 'Array') {
        const id = nodes[i + idFieldIndex]
        const selfSize = nodes[i + selfSizeFieldIndex]
        const edgeCount = nodes[i + edgeCountFieldIndex]
        const detachedness = nodes[i + detachednessFieldIndex]

        const arrayObj = {
          detachedness,
          edgeCount,
          id,
          length: 0, // Will be calculated
          name,
          nodeDataIndex: i,
          selfSize,
          type: 'array',
          variableNames: [],
        }

        arrayObjects.push(arrayObj)
        arrayNodeMap.set(i, arrayObj)
      }
    }
  }

  // Second pass: find variable names by scanning edges that reference array objects
  let currentEdgeOffset = 0

  for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += ITEMS_PER_NODE) {
    const edgeCount = nodes[nodeIndex + edgeCountFieldIndex]

    // Scan this node's edges
    for (let j = 0; j < edgeCount; j++) {
      const edgeIndex = (currentEdgeOffset + j) * ITEMS_PER_EDGE
      const edgeToNode = edges[edgeIndex + edgeToNodeFieldIndex]

      // Check if this edge points to an array object
      const arrayObj = arrayNodeMap.get(edgeToNode)
      if (arrayObj) {
        const edgeType = edges[edgeIndex + edgeTypeFieldIndex]
        const edgeNameOrIndex = edges[edgeIndex + edgeNameFieldIndex]
        const edgeTypeName = edgeTypes[edgeType] || `type_${edgeType}`

        let edgeName = ''
        if (edgeTypeName === 'element') {
          edgeName = `[${edgeNameOrIndex}]`
        } else {
          edgeName = strings[edgeNameOrIndex] || `<string_${edgeNameOrIndex}>`
        }

        // Get source node info
        const sourceTypeIndex = nodes[nodeIndex + typeFieldIndex]
        const sourceNameIndex = nodes[nodeIndex + nameFieldIndex]
        const sourceTypeName = nodeTypes[sourceTypeIndex] || `type_${sourceTypeIndex}`
        const sourceName = strings[sourceNameIndex] || `<string_${sourceNameIndex}>`

        // Collect variable names from property edges, excluding prototypes and internal properties
        if (
          edgeTypeName === 'property' &&
          edgeName !== 'constructor' &&
          edgeName !== '__proto__' &&
          edgeName !== 'prototype' &&
          !edgeName.startsWith('<symbol')
        ) {
          arrayObj.variableNames.push({
            name: edgeName,
            sourceName: sourceName,
            sourceType: sourceTypeName,
          })
        }
      }
    }

    currentEdgeOffset += edgeCount
  }

  // Third pass: calculate array lengths by counting element edges directly on array nodes
  currentEdgeOffset = 0
  let foundElementsEdges = 0

  for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += ITEMS_PER_NODE) {
    const edgeCount = nodes[nodeIndex + edgeCountFieldIndex]
    const arrayObj = arrayNodeMap.get(nodeIndex)

    if (arrayObj) {
      // Count the 'element' edges directly on this array node
      let elementCount = 0
      for (let j = 0; j < edgeCount; j++) {
        const edgeIndex = (currentEdgeOffset + j) * ITEMS_PER_EDGE
        const edgeType = edges[edgeIndex + edgeTypeFieldIndex]
        const edgeTypeName = edgeTypes[edgeType] || `type_${edgeType}`

        if (edgeTypeName === 'element') {
          elementCount++
        }
      }

      arrayObj.length = elementCount
      if (elementCount > 0) {
        foundElementsEdges++
      }
    }

    currentEdgeOffset += edgeCount
  }

  // Create name map to get real display names
  const nameMap = CreateNameMap.createNameMap(parsedNodes, graph)

  // Sort by length (longest first) and return with real display names
  const result = arrayObjects
    .map((obj) => {
      const nameObject = nameMap[obj.id]

      // If we have variable names from property edges, use them as an array
      // Otherwise fall back to the single name from nameMap or obj.name
      let displayName
      if (obj.variableNames && obj.variableNames.length > 0) {
        // Extract unique variable names and sort them for consistent ordering
        // @ts-expect-error
        const uniqueNames = [...new Set(obj.variableNames.map((v) => v.name))].sort()
        // If only one name, use string; if multiple, use array
        displayName = uniqueNames.length === 1 ? uniqueNames[0] : uniqueNames
      } else {
        displayName = nameObject ? nameObject.edgeName || nameObject.nodeName : obj.name
      }

      return {
        id: obj.id,
        length: obj.length,
        name: displayName,
        type: obj.type,
      }
    })
    .filter((obj) => {
      // Filter out Chrome internal arrays that are not relevant for measurement
      return !isInternalArray(obj.name)
    })
    .sort((a, b) => b.length - a.length)

  return result
}
