import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetScopeCount from '../GetScopeCount/GetScopeCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

// TODO
// 1. use queryObjects to query all functions
// 2. for all functions, query all properties, including internal#scopeList
// 3. for all scopeListids query all properties
// 4. repeat step 3 until all scope lists have been found
// 5. sum up all unique scope lists counts

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetScopeCount.getScopeCount,
  id: MeasureId.ScopeCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
