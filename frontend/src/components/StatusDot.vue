<template>
  <div class="status-dot-wrap" :title="`${name}: ${ok ? 'OK' : 'DOWN'}`">
    <div class="dot-container">
      <div class="dot" :class="ok ? 'dot-ok' : 'dot-down'"></div>
      <div v-if="ok" class="dot-ring"></div>
    </div>
    <span class="dot-label">{{ name }}</span>
  </div>
</template>

<script setup>
defineProps({ name: String, ok: Boolean })
</script>

<style scoped>
.status-dot-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  cursor: default;
}

.dot-container {
  position: relative;
  width: 8px;
  height: 8px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  position: relative;
  z-index: 1;
}

.dot-ok   { background: var(--success); }
.dot-down { background: var(--danger); }

.dot-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: var(--success);
  animation: pulse-ring 2s ease infinite;
}

@keyframes pulse-ring {
  0%   { transform: scale(1); opacity: 0.7; }
  70%  { transform: scale(2.5); opacity: 0; }
  100% { transform: scale(1); opacity: 0; }
}

.dot-label {
  font-size: 9px;
  color: var(--text-3);
  font-weight: 600;
  letter-spacing: 0.04em;
}
</style>
