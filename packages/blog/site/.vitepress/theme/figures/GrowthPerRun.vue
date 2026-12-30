<script setup lang="ts">
import Fig from './Fig.vue'

// CI run 43116144343 with 37 runs.
const groups = [
  {
    items: [
      ['NotebookMultiDiffEditorCellItem', 33],
      ['NotebookMultiDiffEditorMetadataItem', 33],
      ['NotebookMultiDiffEditorOutputItem', 33],
    ],
    perRun: 16,
  },
  { items: [['StringBuffer', 19]], perRun: 4 },
  {
    items: [
      ['PieceTreeSearchCache', 15],
      ['PieceTreeBase', 15],
      ['PieceTreeTextBuffer', 15],
      ['TreeNode', 6],
      ['Piece', 5],
      ['StoredFileWorkingCopy', 5],
      ['SimpleNotebookEditorModel', 5],
      ['NotebookOperationManager', 5],
      ['NotebookEventEmitter', 5],
      ['NotebookTextModel', 5],
      ['NotebookDocumentMetadataTextModel', 5],
      ['NotebookTextModel (2)', 4],
      ['NotebookTextModel (3)', 4],
      ['maybeUpdateCellTextModel', 4],
      ['StoredFileWorkingCopyManager.doResolve', 4],
    ],
    perRun: 2,
  },
  {
    items: [
      ['NotebookDiffEditorEventDispatcher._onDidChangeLayout', 3],
      ['NotebookDocumentMetadataViewModel', 3],
      ['NotebookDiffViewModel', 3],
    ],
    perRun: 1,
  },
] as const
const runs = 37
const rows = groups.flatMap(({ items, perRun }) =>
  items.map(([name, before]) => [name, before, before + perRun * runs, perRun * runs, perRun]),
)
</script>

<template>
  <Fig
    title="Growth per run in the notebook diff editor"
    caption="Result of 37 runs in VS Code on GitHub Actions. One square is one object that each run left behind."
    :columns="['Name', 'Before', 'After', 'Growth', 'Growth per run']"
    :rows="rows"
  >
    <ul class="PerRun">
      <li v-for="group of groups" :key="group.perRun">
        <p class="PerRunCount">
          <b>{{ group.perRun }}</b> per run
        </p>
        <div>
          <div class="Cells" aria-hidden="true"><i v-for="i of group.perRun" :key="i" class="leak"></i></div>
          <ul class="PerRunNames">
            <li v-for="[name] of group.items" :key="name">{{ name }}</li>
          </ul>
        </div>
      </li>
    </ul>
  </Fig>
</template>
