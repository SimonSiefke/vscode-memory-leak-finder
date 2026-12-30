import type { Theme } from 'vitepress'
import Bars from './figures/Bars.vue'
import BufferSlice from './figures/BufferSlice.vue'
import CancelSim from './figures/CancelSim.vue'
import Columns from './figures/Columns.vue'
import GrowthPerRun from './figures/GrowthPerRun.vue'
import GrowthSim from './figures/GrowthSim.vue'
import HeapGraph from './figures/HeapGraph.vue'
import HolderSteps from './figures/HolderSteps.vue'
import KeyLookup from './figures/KeyLookup.vue'
import LeakCauses from './figures/LeakCauses.vue'
import Lines from './figures/Lines.vue'
import LocationRecord from './figures/LocationRecord.vue'
import NamesAndPositions from './figures/NamesAndPositions.vue'
import RetainingPath from './figures/RetainingPath.vue'
import ScopeChain from './figures/ScopeChain.vue'
import SourceTowers from './figures/SourceTowers.vue'
import StoreSim from './figures/StoreSim.vue'
import Timeline from './figures/Timeline.vue'
import VirtualList from './figures/VirtualList.vue'
import Layout from './Layout.vue'
import './style.css'
import './figures/figures.css'

const figures = {
  Bars,
  BufferSlice,
  CancelSim,
  Columns,
  GrowthPerRun,
  GrowthSim,
  HeapGraph,
  HolderSteps,
  KeyLookup,
  LeakCauses,
  Lines,
  LocationRecord,
  NamesAndPositions,
  RetainingPath,
  ScopeChain,
  SourceTowers,
  StoreSim,
  Timeline,
  VirtualList,
}

export default {
  Layout,
  enhanceApp({ app }) {
    for (const [name, component] of Object.entries(figures)) {
      app.component(name, component)
    }
  },
} satisfies Theme
