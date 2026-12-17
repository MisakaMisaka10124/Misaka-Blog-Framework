<template>
  <p role="alert" class="load-error">
    <slot>加载失败</slot>
    <button type="button" @click="$emit('retry')">重试</button>
  </p>
</template>

<script setup lang="ts">
defineEmits<{ retry: [] }>()
</script>

<style scoped>
.load-error {
  text-align: center;
  padding: var(--space-md);
  color: var(--color-text-primary);
}
button {
  margin-left: var(--space-sm);
  color: var(--color-accent);
  background: transparent;
  border: none;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>
