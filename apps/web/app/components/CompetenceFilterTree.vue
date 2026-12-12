<!-- SPDX-License-Identifier: EUPL-1.2 -->
<script setup lang="ts">
// One level of a competence framework's filter options (ADR-0019): a checkbox
// per term (`competence=<framework>:<code>`) owned by the catalogue GET form, so
// it works without JavaScript, and the narrower terms in a nested list. The
// component renders itself for the next level.
import type { CompetenceNode } from '../utils/catalogue';

const props = defineProps<{
  nodes: CompetenceNode[];
  /** id of the catalogue `<form>` the checkboxes belong to. */
  formId: string;
}>();
const { t } = useI18n();

const optionId = (ref: string) => `filter-competence-${ref.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
</script>

<template>
  <ul class="competence-tree">
    <li v-for="node in props.nodes" :key="node.ref">
      <div class="competence-tree__option">
        <input
          :id="optionId(node.ref)"
          type="checkbox"
          :name="COMPETENCE_PARAM"
          :value="node.ref"
          :checked="node.checked"
          :form="props.formId"
        />
        <label :for="optionId(node.ref)">
          {{ node.label }}
          <template v-if="node.count !== null">
            <span class="filters__n" aria-hidden="true">({{ node.count }})</span>
            <span
              class="visually-hidden"
              v-text="`, ${t('filters.courseCount', { n: node.count }, node.count)}`"
            />
          </template>
        </label>
      </div>
      <CompetenceFilterTree
        v-if="node.children.length"
        :nodes="node.children"
        :form-id="props.formId"
      />
    </li>
  </ul>
</template>

<style scoped>
.competence-tree {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.competence-tree .competence-tree {
  margin: 0.15rem 0 0.3rem 1.6rem;
}
.competence-tree__option {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}
.competence-tree__option label {
  flex: 1 1 0;
  min-width: 0;
  padding: 0.1rem 0;
  cursor: pointer;
}
.competence-tree__option input {
  margin-top: 0.2rem;
}
.filters__n {
  color: var(--c-muted);
}
</style>
