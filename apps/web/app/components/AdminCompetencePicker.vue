<!-- SPDX-License-Identifier: EUPL-1.2 -->
<script setup lang="ts">
// Tags of a course from the enabled competence frameworks (ADR-0019): one fieldset
// per framework, its competences as native checkboxes grouped under their area (a
// term that is not assignable and has no parent; the area is a group label, never a
// checkbox) with each term's description as help. A tag the course has on an
// OBSOLETE term is shown ticked with an "Obsolete" badge and can be removed; it can
// be ticked again until the form is saved, because it is one of the course's
// tags, but obsolete terms the course does not have are never offered. A framework
// too large to be listed (`searched`: ESCO) has a search box instead, and lists the
// terms the parent hands over in `terms`: the course's own and those just found.
import type { CompetenceSearchTerm } from '~/types/catalogue';
import type { AdminCompetenceFrameworkReference, AdminCompetenceTerm } from '~/types/admin';

const props = withDefaults(
  defineProps<{
    /** DOM id of the outer fieldset; every control derives its id from it. */
    id: string;
    /** Enabled frameworks, in display order. */
    frameworks: readonly AdminCompetenceFrameworkReference[];
    /** Ticked tags as `<framework>:<code>`; tags of other frameworks are kept as they are. */
    modelValue: readonly string[];
    /** The tags the course had when the form was loaded (obsolete ones stay offered). */
    existing?: readonly string[];
    /** Messages per framework key, shown on its fieldset. */
    errors?: Readonly<Record<string, readonly string[]>>;
    /** Message that concerns the step as a whole. */
    error?: string | null;
    disabled?: boolean;
    describedBy?: string;
  }>(),
  {
    existing: () => [],
    errors: () => ({}),
    error: null,
    disabled: false,
    describedBy: undefined,
  },
);
const emit = defineEmits<{
  'update:modelValue': [value: string[]];
  /** A term found with the search box, already ticked: the parent adds it to `terms`. */
  found: [term: CompetenceSearchTerm];
}>();
const { t, locale } = useI18n();

interface Group {
  /** The area, or null for terms without one (flat frameworks). */
  area: AdminCompetenceTerm | null;
  terms: AdminCompetenceTerm[];
}

const reference = (framework: AdminCompetenceFrameworkReference, term: AdminCompetenceTerm) =>
  `${framework.key}:${term.code}`;
const checked = computed(() => new Set(props.modelValue));
const known = computed(() => new Set([...props.existing, ...props.modelValue]));

/** Terms offered, by area in display order: active ones, and the course's own obsolete ones. */
function groupsOf(framework: AdminCompetenceFrameworkReference): Group[] {
  const areas = new Map<string, Group>();
  const groups: Group[] = [];
  let flat: Group | null = null;
  for (const term of framework.terms) {
    if (!term.assignable && term.parents.length === 0) {
      if (term.status === 'obsolete') continue;
      const group: Group = { area: term, terms: [] };
      areas.set(term.code, group);
      groups.push(group);
      continue;
    }
    if (!term.assignable) continue;
    if (term.status === 'obsolete' && !known.value.has(reference(framework, term))) continue;
    const parent = term.parents.map((code) => areas.get(code)).find(Boolean);
    if (parent) {
      parent.terms.push(term);
    } else {
      if (!flat) {
        flat = { area: null, terms: [] };
        groups.push(flat);
      }
      flat.terms.push(term);
    }
  }
  return groups.filter((g) => g.terms.length > 0);
}

const sections = computed(() =>
  props.frameworks.map((framework) => ({
    framework,
    groups: groupsOf(framework),
    messages: props.errors[framework.key] ?? [],
  })),
);

const label = (term: AdminCompetenceTerm) => adminLabel(term.label, locale.value) || term.code;
const description = (term: AdminCompetenceTerm) =>
  term.description ? adminLabel(term.description, locale.value) : '';
const fid = (framework: AdminCompetenceFrameworkReference, ...parts: string[]) =>
  [props.id, framework.key, ...parts].join('-').replace(/[^A-Za-z0-9_-]+/g, '-');

function describedByOf(framework: AdminCompetenceFrameworkReference, term: AdminCompetenceTerm) {
  const base = fid(framework, term.code);
  return (
    [description(term) ? `${base}-help` : '', term.status === 'obsolete' ? `${base}-note` : '']
      .filter(Boolean)
      .join(' ') || undefined
  );
}

function toggle(
  framework: AdminCompetenceFrameworkReference,
  term: AdminCompetenceTerm,
  on: boolean,
) {
  const ref = reference(framework, term);
  const next = new Set(props.modelValue);
  if (on) next.add(ref);
  else next.delete(ref);
  emit('update:modelValue', [...next]);
}

function add(term: CompetenceSearchTerm) {
  emit('found', term);
  emit('update:modelValue', [...new Set([...props.modelValue, `${term.framework}:${term.code}`])]);
}

const outerDescribedBy = computed(
  () =>
    [props.error ? `${props.id}-error` : '', props.describedBy ?? ''].filter(Boolean).join(' ') ||
    undefined,
);
</script>

<template>
  <fieldset
    :id="props.id"
    class="admin-fieldset admin-fieldset--plain admin-competences"
    :disabled="props.disabled"
    :aria-describedby="outerDescribedBy"
  >
    <legend class="visually-hidden">{{ t('admin.wizard.steps.competences') }}</legend>
    <AdminFieldError :id="`${props.id}-error`" :message="props.error" />
    <fieldset
      v-for="section in sections"
      :id="`${props.id}-${section.framework.key}`"
      :key="section.framework.key"
      class="admin-fieldset admin-competences__framework"
      :data-framework="section.framework.key"
      :aria-describedby="
        section.messages.length ? `${props.id}-${section.framework.key}-error` : undefined
      "
    >
      <legend>{{ adminLabel(section.framework.title, locale) || section.framework.key }}</legend>
      <AdminFieldError
        :id="`${props.id}-${section.framework.key}-error`"
        :message="section.messages.length ? section.messages.join(' ') : null"
      />
      <CompetenceSearchBox
        v-if="section.framework.searched"
        :id="fid(section.framework, 'search')"
        :framework="section.framework.key"
        :label="t('admin.courses.competences.searchLabel')"
        :hint="t('admin.courses.competences.searchHint')"
        :chosen="props.modelValue"
        :disabled="props.disabled"
        assignable
        @choose="add"
      />
      <p v-if="!section.groups.length" class="admin-hint">
        {{
          t(
            section.framework.searched
              ? 'admin.courses.competences.noneChosen'
              : 'admin.courses.competences.noTerms',
          )
        }}
      </p>
      <component
        :is="group.area ? 'fieldset' : 'div'"
        v-for="group in section.groups"
        :key="group.area?.code ?? '_'"
        :class="group.area ? 'admin-fieldset admin-competences__area' : 'admin-competences__flat'"
        :data-area="group.area?.code"
      >
        <legend v-if="group.area">{{ label(group.area) }}</legend>
        <ul class="admin-choices admin-competences__terms">
          <li v-for="term in group.terms" :key="term.code" class="admin-competences__term">
            <input
              :id="fid(section.framework, term.code)"
              type="checkbox"
              :checked="checked.has(reference(section.framework, term))"
              :aria-describedby="describedByOf(section.framework, term)"
              @change="toggle(section.framework, term, ($event.target as HTMLInputElement).checked)"
            />
            <div>
              <label :for="fid(section.framework, term.code)">{{ label(term) }}</label>
              <AdminBadge
                v-if="term.status === 'obsolete'"
                tone="warn"
                :label="t('admin.courses.competences.obsolete')"
              />
              <p
                v-if="description(term)"
                :id="`${fid(section.framework, term.code)}-help`"
                class="admin-hint"
              >
                {{ description(term) }}
              </p>
              <p
                v-if="term.status === 'obsolete'"
                :id="`${fid(section.framework, term.code)}-note`"
                class="admin-hint"
              >
                {{ t('admin.courses.competences.obsoleteNote') }}
              </p>
            </div>
          </li>
        </ul>
      </component>
    </fieldset>
  </fieldset>
</template>

<style scoped>
.admin-competences__term {
  align-items: flex-start;
}
.admin-competences__term input {
  margin-top: 0.35rem;
}
.admin-competences__term .admin-hint {
  margin: 0;
}
.admin-competences__area {
  margin-bottom: 0.75rem;
}
</style>
