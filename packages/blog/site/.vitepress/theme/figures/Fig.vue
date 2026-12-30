<script setup lang="ts">
defineProps<{ title: string; caption?: string; columns?: readonly string[]; rows?: readonly (readonly (string | number)[])[] }>()
</script>

<template>
  <figure class="Fig">
    <p class="FigTitle">{{ title }}</p>
    <slot />
    <figcaption v-if="caption">{{ caption }}</figcaption>
    <details v-if="rows">
      <summary>Show data</summary>
      <table>
        <thead>
          <tr>
            <th v-for="column of columns" :key="column">{{ column }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) of rows" :key="i">
            <td v-for="(cell, j) of row" :key="j">{{ typeof cell === 'number' ? cell.toLocaleString('en-US') : cell }}</td>
          </tr>
        </tbody>
      </table>
    </details>
  </figure>
</template>
