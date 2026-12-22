<!-- SPDX-License-Identifier: EUPL-1.2 -->
<script setup lang="ts">
// Search for a term of a competence framework too large to be listed (ESCO,
// ADR-0019): in the catalogue filters and in the course form. Same WAI-ARIA APG
// pattern as CourseSearchBox ("combobox with listbox popup", list autocomplete),
// but choosing a term emits it and leaves the field empty for the next one. It
// needs JavaScript, so it appears once hydrated; it has no `name`, so the forms
// around it never send what is typed.
import type { CompetenceSearchTerm } from '../types/catalogue';

const props = withDefaults(
  defineProps<{
    /** Input id; the hint, the listbox and the options derive their ids from it. */
    id: string;
    /** Framework key: only its terms are searched. */
    framework: string;
    label: string;
    hint?: string;
    /** Only terms a course can be tagged with (no areas or groups). */
    assignable?: boolean;
    /** References (`<framework>:<code>`) already chosen: not offered again. */
    chosen?: readonly string[];
    disabled?: boolean;
    debounceMs?: number;
  }>(),
  { hint: undefined, assignable: false, chosen: () => [], disabled: false, debounceMs: 250 },
);
const emit = defineEmits<{ choose: [term: CompetenceSearchTerm] }>();
const { t, te, locale } = useI18n();
const api = useCatalogueApi();

const SHOWN = 10;
const value = ref('');
const items = ref<CompetenceSearchTerm[]>([]);
const open = ref(false);
const active = ref(-1);
const status = ref('');
/** Shown under the field: nothing found, or the search failed. */
const message = ref('');
const enhanced = ref(false);
onMounted(() => {
  enhanced.value = true;
});

const listboxId = computed(() => `${props.id}-listbox`);
const optionId = (index: number) => `${props.id}-option-${index}`;
const refOf = (term: CompetenceSearchTerm) => `${term.framework}:${term.code}`;

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;
onBeforeUnmount(() => {
  clearTimeout(timer);
  controller?.abort();
});

function close() {
  open.value = false;
  active.value = -1;
}

function reset() {
  clearTimeout(timer);
  controller?.abort();
  items.value = [];
  status.value = '';
  message.value = '';
  close();
}

async function search(q: string) {
  controller?.abort();
  const current = new AbortController();
  controller = current;
  try {
    const found = await api.competences(
      { q, framework: props.framework, assignable: props.assignable, limit: 20 },
      current.signal,
    );
    if (current.signal.aborted || value.value.trim() !== q) return;
    const chosen = new Set(props.chosen);
    items.value = found.filter((term) => !chosen.has(refOf(term))).slice(0, SHOWN);
    active.value = -1;
    open.value = items.value.length > 0;
    const n = items.value.length;
    status.value = n ? t('competenceSearch.found', { n }, n) : '';
    message.value = n
      ? ''
      : t(found.length ? 'competenceSearch.allChosen' : 'competenceSearch.none');
  } catch {
    if (current.signal.aborted) return;
    reset();
    message.value = t('competenceSearch.failed');
  }
}

function onInput() {
  clearTimeout(timer);
  const q = value.value.trim();
  if (q.length < 2) {
    reset();
    return;
  }
  timer = setTimeout(() => search(q), props.debounceMs);
}

function choose(term: CompetenceSearchTerm) {
  value.value = '';
  reset();
  status.value = t('competenceSearch.added', { term: termLabel(term) });
  emit('choose', term);
}

function move(step: 1 | -1) {
  const count = items.value.length;
  if (!count) return;
  if (!open.value) {
    open.value = true;
    active.value = step === 1 ? 0 : count - 1;
  } else if (active.value < 0) {
    active.value = step === 1 ? 0 : count - 1;
  } else {
    active.value = (active.value + step + count) % count;
  }
}

function onKeydown(event: KeyboardEvent) {
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      if (!items.value.length) return;
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
      break;
    case 'Enter': {
      // Never submits the form around it.
      event.preventDefault();
      const term = open.value ? items.value[active.value] : undefined;
      if (term) choose(term);
      break;
    }
    case 'Escape':
      if (open.value) {
        event.preventDefault();
        close();
      } else if (value.value) {
        event.preventDefault();
        value.value = '';
        reset();
      }
      break;
    case 'Tab':
      close();
      break;
  }
}

const termLabel = (term: CompetenceSearchTerm) => labelText(term.label, locale.value) ?? term.code;
const kindLabel = (term: CompetenceSearchTerm) =>
  te(`competenceKind.${term.kind}`) ? t(`competenceKind.${term.kind}`) : '';
const describedBy = computed(
  () =>
    [props.hint ? `${props.id}-hint` : '', message.value ? `${props.id}-message` : '']
      .filter(Boolean)
      .join(' ') || undefined,
);
</script>

<template>
  <div v-if="enhanced" class="competence-search">
    <label :for="props.id">{{ props.label }}</label>
    <p v-if="props.hint" :id="`${props.id}-hint`" class="competence-search__hint">
      {{ props.hint }}
    </p>
    <div class="competence-search__field">
      <input
        :id="props.id"
        v-model="value"
        type="search"
        autocomplete="off"
        spellcheck="false"
        maxlength="100"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="open"
        :aria-controls="listboxId"
        :aria-activedescendant="open && active >= 0 ? optionId(active) : undefined"
        :aria-describedby="describedBy"
        :disabled="props.disabled"
        @input="onInput"
        @keydown="onKeydown"
        @blur="close"
      />
      <ul
        v-show="open"
        :id="listboxId"
        class="competence-search__listbox"
        role="listbox"
        :aria-label="props.label"
      >
        <li
          v-for="(term, index) in items"
          :id="optionId(index)"
          :key="term.code"
          role="option"
          class="competence-search__option"
          :class="{ 'is-active': index === active }"
          :aria-selected="index === active ? 'true' : 'false'"
          @mousedown.prevent
          @click="choose(term)"
        >
          <span>{{ termLabel(term) }}</span>
          <span v-if="kindLabel(term)" class="competence-search__kind">{{ kindLabel(term) }}</span>
        </li>
      </ul>
    </div>
    <p
      v-if="message"
      :id="`${props.id}-message`"
      class="competence-search__hint"
      data-testid="competence-search-message"
    >
      {{ message }}
    </p>
    <div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
      {{ status || message }}
    </div>
  </div>
</template>

<style scoped>
.competence-search {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-bottom: 0.75rem;
  max-width: 36rem;
}
.competence-search label {
  font-weight: 600;
}
.competence-search__hint {
  margin: 0;
  font-size: 0.9rem;
  color: var(--c-muted);
}
.competence-search__field {
  position: relative;
}
.competence-search__field input {
  width: 100%;
}
.competence-search__listbox {
  position: absolute;
  z-index: 10;
  top: calc(100% + 2px);
  left: 0;
  right: 0;
  margin: 0;
  padding: 0.25rem 0;
  list-style: none;
  background: var(--c-bg);
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
  box-shadow: 0 4px 12px rgb(0 0 0 / 15%);
  max-height: 22rem;
  overflow-y: auto;
}
.competence-search__option {
  display: flex;
  flex-direction: column;
  padding: 0.5rem 0.75rem;
  cursor: pointer;
}
.competence-search__option:hover,
.competence-search__option.is-active {
  background: var(--c-chip);
}
.competence-search__option.is-active {
  outline: 2px solid var(--c-focus);
  outline-offset: -2px;
}
.competence-search__kind {
  font-size: 0.9rem;
  color: var(--c-muted);
}
</style>
