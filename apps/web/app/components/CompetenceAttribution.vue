<!-- SPDX-License-Identifier: EUPL-1.2 -->
<script setup lang="ts">
// Credit of competence frameworks (ADR-0019): a licence condition, so it is
// plain markup, never behind a script. Per framework: the attribution text, the
// licence (linked when the framework has a licence URL), the source and the
// note on what was changed. `collapsible` wraps it in a native <details>
// (works without JavaScript); otherwise it is shown as small print.
import type { CompetenceFramework } from '../types/catalogue';

const props = defineProps<{
  frameworks: readonly CompetenceFramework[];
  collapsible?: boolean;
}>();
const { t, locale } = useI18n();

const entries = computed(() =>
  props.frameworks.map((f) => ({
    key: f.key,
    title: labelText(f.title, locale.value) ?? f.key,
    text: labelText(f.attribution.text, locale.value),
    licence: f.licence,
    licenceUrl: safeHttpUrl(f.attribution.licence_url),
    sourceUrl: safeHttpUrl(f.source_url),
    changes: labelText(f.attribution.changes, locale.value),
  })),
);
</script>

<template>
  <component
    :is="collapsible ? 'details' : 'div'"
    v-if="entries.length"
    class="competence-attribution"
  >
    <summary v-if="collapsible">{{ t('filters.attributionSummary') }}</summary>
    <ul class="competence-attribution__list">
      <li v-for="entry in entries" :key="entry.key" :data-framework="entry.key">
        <strong>{{ entry.title }}.</strong>
        <template v-if="entry.text">{{ ' ' }}{{ entry.text }}</template>
        {{ ' ' }}{{ t('filters.attributionLicence') }}
        <a v-if="entry.licenceUrl" :href="entry.licenceUrl">{{ entry.licence }}</a>
        <template v-else>{{ entry.licence }}</template>.
        <template v-if="entry.sourceUrl">
          {{ ' ' }}<a :href="entry.sourceUrl">{{ t('filters.attributionSource') }}</a
          >.
        </template>
        <template v-if="entry.changes">{{ ' ' }}{{ entry.changes }}</template>
      </li>
    </ul>
  </component>
</template>

<style scoped>
.competence-attribution {
  margin-top: 1rem;
  font-size: 0.85rem;
  color: var(--c-muted);
}
.competence-attribution summary {
  cursor: pointer;
  font-weight: 600;
}
.competence-attribution__list {
  list-style: none;
  margin: 0.4rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
</style>
