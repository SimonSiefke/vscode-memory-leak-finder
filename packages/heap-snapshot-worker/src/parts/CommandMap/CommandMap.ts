import { compareDuplicateObjectGraphs } from '../CompareDuplicateObjectGraphs/CompareDuplicateObjectGraphs.ts'
import { compareDeadClosureVariables } from '../CompareDeadClosureVariables/CompareDeadClosureVariables.ts'
import { compareClosureCount } from '../CompareClosureCount/CompareClosureCount.ts'
import { compareDomTimerCount } from '../CompareDomTimerCount/CompareDomTimerCount.ts'
import * as CompareArrayBufferBytes from '../CompareArrayBufferBytes/CompareArrayBufferBytes.ts'
import { readBufferViewOwners } from '../GetBufferViewOwners/GetBufferViewOwners.ts'
import * as CompareNativeContextCount from '../CompareNativeContextCount/CompareNativeContextCount.ts'
import * as CompareCompiledCodeSize from '../CompareCompiledCodeSize/CompareCompiledCodeSize.ts'
import { compareConcatenatedErrorStringCount } from '../CompareConcatenatedErrorStringCount/CompareConcatenatedErrorStringCount.ts'
import { compareConcatenatedStrings } from '../CompareConcatenatedStrings/CompareConcatenatedStrings.ts'
import { compareDuplicatedStrings } from '../CompareDuplicatedStrings/CompareDuplicatedStrings.ts'
import * as CompareGrowingArrays from '../CompareGrowingArrays/CompareGrowingArrays.ts'
import * as CompareHeapsnapshotArrays2 from '../CompareHeapsnapshotArrays2/CompareHeapsnapshotArrays2.ts'
import * as CompareHeapSnapshotsFunctions2 from '../CompareHeapSnapshotsFunctions2/CompareHeapSnapshotsFunctions2.ts'
import * as CompareHeapSnapshotsFunctions from '../CompareHeapSnapshotsFunctions/CompareHeapSnapshotsFunctions.ts'
import * as CompareNamedClosureCount from '../CompareNamedClosureCount/CompareNamedClosureCount.ts'
import * as CompareObjectShapeDifference from '../CompareObjectShapeDifference/CompareObjectShapeDifference.ts'
import * as ComparePerformanceMarks from '../ComparePerformanceMarks/ComparePerformanceMarks.ts'
import * as CompareNamedClosureCountWithReferences2 from '../CompareNamedClosureCountWithReferences2/CompareNamedClosureCountWithReferences2.ts'
import * as CompareStringCount from '../CompareStringCount/CompareStringCount.ts'
import * as CompareStringObjects from '../CompareStringObjects/CompareStringObjects.ts'
import * as CompareStringsWithLocations from '../CompareStringsWithLocations/CompareStringsWithLocations.ts'
import * as CompareRetainedSubstrings from '../CompareRetainedSubstrings/CompareRetainedSubstrings.ts'
import * as CreateMemoryCitySnapshot from '../CreateMemoryCitySnapshot/CreateMemoryCitySnapshot.ts'
import * as CreatePendingPromiseRetainers from '../CreatePendingPromiseRetainers/CreatePendingPromiseRetainers.ts'
import * as CreateRetainedBytesBySource from '../CreateRetainedBytesBySource/CreateRetainedBytesBySource.ts'
import { compareStrings2 } from '../CompareStrings2/CompareStrings2.ts'
import * as GetArraysByClosureLocationFromHeapSnapshotCommand from '../GetArraysByClosureLocationFromHeapSnapshotCommand/GetArraysByClosureLocationFromHeapSnapshotCommand.ts'
import * as GetCollectionOwners from '../GetCollectionOwners/GetCollectionOwners.ts'
import { readCollectionSize } from '../GetCollectionSize/GetCollectionSize.ts'
import { readEsmModuleGrowth } from '../GetEsmModuleGrowth/GetEsmModuleGrowth.ts'
import { readPromiseReactionGrowth } from '../GetPromiseReactionGrowth/GetPromiseReactionGrowth.ts'
import * as GetDomTimerCountFromHeapSnapshot from '../GetDomTimerCountFromHeapSnapshot/GetDomTimerCountFromHeapSnapshot.ts'
import { readFinalizationRegistryHoldings } from '../GetFinalizationRegistryHoldings/GetFinalizationRegistryHoldings.ts'
import * as GetLargestArraysFromHeapSnapshot from '../GetLargestArraysFromHeapSnapshot/GetLargestArraysFromHeapSnapshot.ts'
import * as GetMediaQueryListCountFromHeapSnapshot from '../GetMediaQueryListCountFromHeapSnapshot/GetMediaQueryListCountFromHeapSnapshot.ts'
import * as GetNamedArrayCountFromHeapSnapshot from '../GetNamedArrayCountFromHeapSnapshot/GetNamedArrayCountFromHeapSnapshot.ts'
import * as GetNamedClosureCountFromHeapSnapshot from '../GetNamedClosureCountFromHeapSnapshot/GetNamedClosureCountFromHeapSnapshot.ts'
import * as GetNamedEmitterCountFromHeapSnapshot from '../GetNamedEmitterCountFromHeapSnapshot/GetNamedEmitterCountFromHeapSnapshot.ts'
import * as GetNamedFunctionCountFromHeapSnapshot from '../GetNamedFunctionCountFromHeapSnapshot/GetNamedFunctionCountFromHeapSnapshot.ts'
import * as GetObjectShapeCountFromHeapSnapshot from '../GetObjectShapeCountFromHeapSnapshot/GetObjectShapeCountFromHeapSnapshot.ts'
import * as GetObjectsWithProperties from '../GetObjectsWithProperties/GetObjectsWithProperties.ts'
import * as GetPrototypeChainAnalysisFromHeapSnapshot from '../GetPrototypeChainAnalysisFromHeapSnapshot/GetPrototypeChainAnalysisFromHeapSnapshot.ts'
import * as RetainerCutImpact from '../RetainerCutImpact/RetainerCutImpact.ts'
import * as GetRetainerRiver from '../GetRetainerRiver/GetRetainerRiver.ts'
import * as GetRetiredResourceOwners from '../GetRetiredResourceOwners/GetRetiredResourceOwners.ts'
import * as GetRegexpObjectsFromHeapSnapshot from '../GetRegexpObjectsFromHeapSnapshot/GetRegexpObjectsFromHeapSnapshot.ts'
import * as HeapSnapshotState from '../HeapSnapshotState/HeapSnapshotState.ts'
import * as LoadHeapSnapshot from '../LoadHeapSnapshot/LoadHeapSnapshot.ts'
import * as ParseHeapSnapshotNumbers from '../ParseHeapSnapshotNumbers/ParseHeapSnapshotNumbers.ts'
import * as ParseHeapSnapshotStrings from '../ParseHeapSnapshotStrings/ParseHeapSnapshotStrings.ts'
import * as ParseHeapSnapshotStringsCount from '../ParseHeapSnapshotStringsCount/ParseHeapSnapshotStringsCount.ts'
import * as SurvivorsByRun from '../SurvivorsByRun/SurvivorsByRun.ts'
import * as ParseUserStrings from '../ParseUserStrings/ParseUserStrings.ts'

export const commandMap = {
  'HeapSnapshot.compareDuplicateObjectGraphs': compareDuplicateObjectGraphs,
  'HeapSnapshot.compareDeadClosureVariables': compareDeadClosureVariables,
  'HeapSnapshot.compareArrayBufferBytes': CompareArrayBufferBytes.compareArrayBufferBytes,
  'HeapSnapshot.readBufferViewOwners': readBufferViewOwners,
  'HeapSnapshot.compareNativeContextCount': CompareNativeContextCount.compareNativeContextCount,
  'HeapSnapshot.compareCompiledCodeSize': CompareCompiledCodeSize.compareCompiledCodeSize,
  'HeapSnapshot.compareArrays2': CompareHeapsnapshotArrays2.compareHeapsnapshotArrays2,
  'HeapSnapshot.compareConcatenatedErrorStringCount': compareConcatenatedErrorStringCount,
  'HeapSnapshot.compareConcatenatedStrings': compareConcatenatedStrings,
  'HeapSnapshot.compareClosureCount': compareClosureCount,
  'HeapSnapshot.compareDomTimerCount': compareDomTimerCount,
  'HeapSnapshot.compareDuplicatedStrings': compareDuplicatedStrings,
  'HeapSnapshot.compareFunctions': CompareHeapSnapshotsFunctions.compareHeapSnapshotFunctions,
  'HeapSnapshot.compareFunctions2': CompareHeapSnapshotsFunctions2.compareHeapSnapshotFunctions2,
  'HeapSnapshot.compareGrowingArrays': CompareGrowingArrays.compareGrowingArrays,
  'HeapSnapshot.compareNamedClosureCount': CompareNamedClosureCount.compareNamedClosureCountFromHeapSnapshot,
  'HeapSnapshot.compareObjectShapeDifference': CompareObjectShapeDifference.compareObjectShapeDifference,
  'HeapSnapshot.comparePerformanceMarks': ComparePerformanceMarks.comparePerformanceMarks,
  'HeapSnapshot.compareNamedClosureCountWithReferences2':
    CompareNamedClosureCountWithReferences2.compareNamedClosureCountWithReferencesFromHeapSnapshot2,
  'HeapSnapshot.compareRetainerCutImpact': RetainerCutImpact.compareRetainerCutImpact,
  'HeapSnapshot.compareRetainedSubstrings': CompareRetainedSubstrings.compareRetainedSubstrings,
  'HeapSnapshot.compareStringCount': CompareStringCount.compareStringCount,
  'HeapSnapshot.compareStringObjects': CompareStringObjects.compareStringObjects,
  'HeapSnapshot.compareStringsWithLocations': CompareStringsWithLocations.compareStringsWithLocations,
  'HeapSnapshot.compareStrings2': compareStrings2,
  'HeapSnapshot.createMemoryCitySnapshot': CreateMemoryCitySnapshot.createMemoryCitySnapshot,
  'HeapSnapshot.createPendingPromiseRetainers': CreatePendingPromiseRetainers.createPendingPromiseRetainers,
  'HeapSnapshot.createRetainedBytesBySource': CreateRetainedBytesBySource.createRetainedBytesBySource,
  'HeapSnapshot.dispose': HeapSnapshotState.dispose,
  'HeapSnapshot.getArraysByClosureLocation':
    GetArraysByClosureLocationFromHeapSnapshotCommand.getArraysByClosureLocationFromHeapSnapshotCommand,
  'HeapSnapshot.getCollectionSize': readCollectionSize,
  'HeapSnapshot.getCollectionOwners': GetCollectionOwners.getCollectionOwners,
  'HeapSnapshot.getEsmModuleGrowth': readEsmModuleGrowth,
  'HeapSnapshot.getPromiseReactionGrowth': readPromiseReactionGrowth,
  'HeapSnapshot.getLargestArraysFromHeapSnapshot': GetLargestArraysFromHeapSnapshot.getLargestArraysFromHeapSnapshot,
  'HeapSnapshot.getFinalizationRegistryHoldings': readFinalizationRegistryHoldings,
  'HeapSnapshot.getObjectsWithProperties': GetObjectsWithProperties.getObjectsWithProperties,
  'HeapSnapshot.getRegexpObjects': GetRegexpObjectsFromHeapSnapshot.getRegexpObjectsFromHeapSnapshot,
  'HeapSnapshot.getRetainerRiver': GetRetainerRiver.getRetainerRiver,
  'HeapSnapshot.getRetiredResourceOwners': GetRetiredResourceOwners.getRetiredResourceOwners,
  'HeapSnapshot.load': LoadHeapSnapshot.loadHeapSnapshot,
  'HeapSnapshot.parseDomTimerCount': GetDomTimerCountFromHeapSnapshot.getDomTimerCountFromHeapSnapshot,
  'HeapSnapshot.parseFunctions': GetNamedFunctionCountFromHeapSnapshot.getNamedFunctionCountFromHeapSnapshot,
  'HeapSnapshot.parseMediaQueryListCount': GetMediaQueryListCountFromHeapSnapshot.getMediaQueryListCountFromHeapSnapshot,
  'HeapSnapshot.parseNamedArrayCount': GetNamedArrayCountFromHeapSnapshot.getNamedArrayCountFromHeapSnapshot,
  'HeapSnapshot.parseNamedClosureCount': GetNamedClosureCountFromHeapSnapshot.getNamedClosureCountFromHeapSnapshot,
  'HeapSnapshot.parseNamedEmitterCount': GetNamedEmitterCountFromHeapSnapshot.getNamedEmitterCountFromHeapSnapshot,
  'HeapSnapshot.parseNumbers': ParseHeapSnapshotNumbers.parseHeapSnapshotNumbers,
  'HeapSnapshot.parseObjectShapeCount': GetObjectShapeCountFromHeapSnapshot.getObjectShapeCountFromHeapSnapshot,
  'HeapSnapshot.parsePrototypeChains': GetPrototypeChainAnalysisFromHeapSnapshot.getPrototypeChainAnalysisFromHeapSnapshot,
  'HeapSnapshot.recordSurvivorCheckpoint': SurvivorsByRun.recordSurvivorCheckpoint,
  'HeapSnapshot.finishSurvivorsByRun': SurvivorsByRun.finishSurvivorsByRun,
  'HeapSnapshot.parseStringCount': ParseHeapSnapshotStringsCount.parseHeapSnapshotStringsCount,
  'HeapSnapshot.parseStrings': ParseHeapSnapshotStrings.parseHeapSnapshotStrings,
  'HeapSnapshot.parseUserStrings': ParseUserStrings.parseUserStrings,
}
