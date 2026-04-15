<template>
  <div style="overflow-x:auto">
    <table class="data-table">
      <thead>
        <tr>
          <th v-for="col in columns" :key="col.key"
            :style="col.width ? { width: col.width } : {}">
            {{ col.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="loading">
          <td :colspan="columns.length" style="padding:24px;text-align:center">
            <div v-for="i in 5" :key="i"
              class="skeleton" style="height:32px;margin-bottom:6px;border-radius:6px"></div>
          </td>
        </tr>
        <tr v-else-if="!rows.length">
          <td :colspan="columns.length" style="padding:32px;text-align:center;color:var(--text-3)">
            {{ emptyText }}
          </td>
        </tr>
        <slot v-else name="rows" :rows="rows">
          <tr v-for="(row, i) in rows" :key="row.id || i">
            <td v-for="col in columns" :key="col.key">
              {{ row[col.key] }}
            </td>
          </tr>
        </slot>
      </tbody>
    </table>
  </div>
</template>

<script setup>
defineProps({
  columns:   { type: Array, required: true },
  rows:      { type: Array, default: () => [] },
  loading:   { type: Boolean, default: false },
  emptyText: { type: String, default: 'No data' },
})
</script>
