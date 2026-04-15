<template>
  <span class="source-badge" :style="{ background: cfg.bg, color: cfg.color }">
    <span v-html="cfg.icon"></span>
    {{ cfg.label }}
  </span>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ source: { type: String, required: true } })

const SOURCES = {
  redis_zset:     { label: 'Redis ZSET',     color: '#dc382d', bg: '#dc382d22', icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10"/></svg>' },
  redis_streams:  { label: 'Redis Streams',  color: '#dc382d', bg: '#dc382d22', icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10"/></svg>' },
  redis_geo:      { label: 'Redis GEO',      color: '#dc382d', bg: '#dc382d22', icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10"/></svg>' },
  redis_pubsub:   { label: 'Redis Pub/Sub',  color: '#dc382d', bg: '#dc382d22', icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10"/></svg>' },
  clickhouse:     { label: 'ClickHouse',     color: '#ffcc00', bg: '#ffcc0022', icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><rect x="2" y="2" width="20" height="20" rx="2"/></svg>' },
  postgresql_range_partition: { label: 'PG Range Partition', color: '#336791', bg: '#33679122', icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 100 20A10 10 0 0012 2z"/></svg>' },
  postgresql_system_catalog:  { label: 'PG Catalog', color: '#336791', bg: '#33679122', icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 100 20A10 10 0 0012 2z"/></svg>' },
  kafka:          { label: 'Kafka CDC',      color: '#f5a623', bg: '#f5a62322', icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="12,2 22,22 2,22"/></svg>' },
}

const cfg = computed(() =>
  SOURCES[props.source] || { label: props.source, color: '#888', bg: '#88888822', icon: '' }
)
</script>
