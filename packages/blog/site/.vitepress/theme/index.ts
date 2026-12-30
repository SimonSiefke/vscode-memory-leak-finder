import type { Theme } from 'vitepress'
import Bars from './figures/Bars.vue'
import BufferSlice from './figures/BufferSlice.vue'
import CancelSim from './figures/CancelSim.vue'
import Columns from './figures/Columns.vue'
import GrowthSim from './figures/GrowthSim.vue'
import HeapGraph from './figures/HeapGraph.vue'
import HolderSteps from './figures/HolderSteps.vue'
import KeyLookup from './figures/KeyLookup.vue'
import LeakCauses from './figures/LeakCauses.vue'
import Lines from './figures/Lines.vue'
import RetainingPath from './figures/RetainingPath.vue'
import ScopeChain from './figures/ScopeChain.vue'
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
  GrowthSim,
  HeapGraph,
  HolderSteps,
  KeyLookup,
  LeakCauses,
  Lines,
  RetainingPath,
  ScopeChain,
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
