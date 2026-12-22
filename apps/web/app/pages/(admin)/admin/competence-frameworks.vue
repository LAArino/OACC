<!-- SPDX-License-Identifier: EUPL-1.2 -->
<script setup lang="ts">
// Competence frameworks (alliance administrators; ADR-0019): the frameworks the
// hosting operator has loaded (`GET /api/admin/v1/competence-frameworks`), each
// with its version, licence, terms, coverage and attribution, the three switches
// (enabled, offered as filter, shown as tag) and the display order, saved at once
// with `PATCH …/competence-frameworks/{key}` (only the changed member; the response
// replaces the row, so the switches the API implies show). Also the report of the
// last import and the obsolete terms courses still use, for the alliance to review,
// and a warning when ESCO and a framework it repeats are both enabled.
import { overlappingFrameworks, sortCompetenceFrameworks } from '@oecp/schemas';
import type { AdminCompetenceFramework, AdminCompetenceFrameworkPatch } from '~/types/admin';

definePageMeta({ layout: 'admin' });
const { t, te, locale } = useI18n();
const localePath = useLocalePath();
const auth = useAuth();
const api = useAdminAllianceApi();
const adminOrg = useAdminOrg();
const { me, failure: meFailure, loading: meLoading, isAlliance } = adminOrg;
useHead({ title: () => t('admin.competenceFrameworks.title') });

const SORT_MIN = -32768;
const SORT_MAX = 32767;

const items = ref<AdminCompetenceFramework[] | null>(null);
const loading = ref(false);
const failure = ref<AdminApiError | null>(null);
/** Frameworks with a save in flight (their controls are disabled meanwhile). */
const pending = ref<Record<string, boolean>>({});
const rowFailures = ref<Record<string, AdminApiError | null>>({});
const orderErrors = ref<Record<string, string | null>>({});
const announcement = ref('');

async function load() {
  loading.value = true;
  failure.value = null;
  try {
    items.value = (await api.listCompetenceFrameworks()).items;
  } catch (error) {
    failure.value = asAdminApiError(error);
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  if (!auth.isAuthenticated.value) return;
  await adminOrg.load();
  if (isAlliance.value) await load();
});

const text = (item: AdminCompetenceFramework) => adminLabel(item.title, locale.value) || item.key;
const onOff = (value: boolean) =>
  t(value ? 'admin.competenceFrameworks.on' : 'admin.competenceFrameworks.off');

type SwitchKey = 'enabled' | 'filterable' | 'show_as_tag';
const SWITCHES: readonly SwitchKey[] = ['enabled', 'filterable', 'show_as_tag'];
const switchLabel = (key: SwitchKey) => t(`admin.competenceFrameworks.switches.${key}`);
const controlId = (item: AdminCompetenceFramework, name: string) => `fw-${item.key}-${name}`;

/** Saves one change and replaces the row with the framework the API answers. */
async function save(
  item: AdminCompetenceFramework,
  patch: AdminCompetenceFrameworkPatch,
  focusId: string,
) {
  const key = item.key;
  pending.value = { ...pending.value, [key]: true };
  rowFailures.value = { ...rowFailures.value, [key]: null };
  announcement.value = '';
  let saved = false;
  try {
    const updated = await api.patchCompetenceFramework(key, patch);
    items.value = sortCompetenceFrameworks(
      (items.value ?? []).map((row) => (row.key === key ? updated : row)),
    );
    announcement.value = t('admin.competenceFrameworks.saved', {
      framework: text(updated),
      enabled: onOff(updated.enabled),
      filterable: onOff(updated.filterable),
      tag: onOff(updated.show_as_tag),
      order: updated.sort_order,
    });
    saved = true;
  } catch (error) {
    rowFailures.value = { ...rowFailures.value, [key]: asAdminApiError(error) };
  } finally {
    pending.value = { ...pending.value, [key]: false };
  }
  // The controls come back from `disabled`: keep the keyboard where it was; after a
  // failure the problem message takes the focus. Native inputs keep what the user
  // did, so they are set to what the row now says.
  await nextTick();
  const current = items.value?.find((row) => row.key === key);
  if (current) {
    for (const name of SWITCHES) {
      const input = document.getElementById(controlId(current, name)) as HTMLInputElement | null;
      if (input) input.checked = current[name];
    }
    const order = document.getElementById(controlId(current, 'order')) as HTMLInputElement | null;
    if (order) order.value = String(current.sort_order);
  }
  if (saved) document.getElementById(focusId)?.focus();
}

function onSwitch(item: AdminCompetenceFramework, name: SwitchKey, event: Event) {
  const input = event.target as HTMLInputElement;
  void save(item, { [name]: input.checked }, input.id);
}

function onOrder(item: AdminCompetenceFramework, event: Event) {
  const input = event.target as HTMLInputElement;
  const raw = input.value.trim();
  const value = Number(raw);
  if (raw === '' || !Number.isInteger(value) || value < SORT_MIN || value > SORT_MAX) {
    orderErrors.value = {
      ...orderErrors.value,
      [item.key]: t('admin.competenceFrameworks.orderInvalid', { min: SORT_MIN, max: SORT_MAX }),
    };
    return;
  }
  orderErrors.value = { ...orderErrors.value, [item.key]: null };
  if (value === item.sort_order) return;
  void save(item, { sort_order: value }, input.id);
}

const percent = (item: AdminCompetenceFramework): number | null => {
  const { tagged_courses: tagged, published_courses: published } = item.coverage;
  return published > 0 ? Math.round((100 * tagged) / published) : null;
};
const newerShipped = (item: AdminCompetenceFramework) =>
  item.shipped_version !== null && item.shipped_version !== item.version;
const overlaps = computed(() => overlappingFrameworks(items.value ?? []));
/** Names of the enabled frameworks that repeat this one; empty when there is none. */
const overlapNames = (item: AdminCompetenceFramework) =>
  (overlaps.value.get(item.key) ?? [])
    .map((key) => items.value?.find((row) => row.key === key))
    .filter((row) => row !== undefined)
    .map(text)
    .join(', ');
const collectionNames = (item: AdminCompetenceFramework) =>
  (item.scope?.collections ?? [])
    .map((c) =>
      te(`admin.competenceFrameworks.collections.${c}`)
        ? t(`admin.competenceFrameworks.collections.${c}`)
        : c,
    )
    .join(', ');
const safeUrl = (url: string | null | undefined) => safeHttpUrl(url);
const courseLink = (id: string) => localePath(`/admin/courses/${id}`);
const codes = (list: readonly string[]) => list.join(', ');
</script>

<template>
  <div class="admin-page admin-page--wide">
    <NuxtLink class="admin-back" :to="localePath('/admin')">
      {{ t('admin.backToDashboard') }}
    </NuxtLink>
    <h1>{{ t('admin.competenceFrameworks.title') }}</h1>

    <AdminSignInPrompt v-if="!auth.isAuthenticated.value" />
    <template v-else>
      <AdminMessage v-if="meLoading" :focus="false">
        <p>{{ t('admin.loadingAccount') }}</p>
      </AdminMessage>
      <AdminProblem v-else-if="meFailure" :error="meFailure" />
      <template v-else-if="me">
        <AdminMessage v-if="!isAlliance" kind="alert">
          <p>{{ t('admin.allianceOnly') }}</p>
        </AdminMessage>
        <template v-else>
          <p>{{ t('admin.competenceFrameworks.intro') }}</p>
          <p>{{ t('admin.competenceFrameworks.introOperator') }}</p>
          <p>{{ t('admin.competenceFrameworks.introDelay') }}</p>
          <p>{{ t('admin.competenceFrameworks.introAttributes') }}</p>

          <div class="admin-toast" role="status" aria-live="polite">
            <p v-if="announcement">{{ announcement }}</p>
          </div>

          <AdminMessage v-if="loading && !items" :focus="false">
            <p>{{ t('admin.competenceFrameworks.loading') }}</p>
          </AdminMessage>
          <AdminProblem v-else-if="failure" :error="failure" />
          <template v-else-if="items">
            <p v-if="!items.length" class="admin-card">
              {{ t('admin.competenceFrameworks.empty') }}
            </p>
            <ul v-else class="admin-frameworks">
              <li
                v-for="item in items"
                :key="item.key"
                class="admin-card admin-framework"
                :data-framework="item.key"
                :aria-labelledby="controlId(item, 'heading')"
              >
                <h2 :id="controlId(item, 'heading')">
                  {{ text(item) }}
                  <span class="admin-muted admin-framework__key">({{ item.key }})</span>
                </h2>

                <dl class="facts">
                  <dt>{{ t('admin.competenceFrameworks.version') }}</dt>
                  <dd>
                    {{ item.version }}
                    <span class="admin-muted"
                      >({{
                        t('admin.competenceFrameworks.importedAt', {
                          date: formatAdminDateTime(item.imported_at, locale),
                        })
                      }})</span
                    >
                    <template v-if="newerShipped(item)">
                      {{ ' ' }}
                      <AdminBadge
                        tone="warn"
                        :label="
                          t('admin.competenceFrameworks.newerBadge', {
                            version: item.shipped_version,
                          })
                        "
                      />
                      <span class="admin-framework__notice">
                        {{
                          t('admin.competenceFrameworks.newerNotice', {
                            version: item.shipped_version,
                          })
                        }}
                      </span>
                    </template>
                  </dd>
                  <dt>{{ t('admin.competenceFrameworks.licence') }}</dt>
                  <dd>{{ item.licence }}</dd>
                  <dt>{{ t('admin.competenceFrameworks.terms') }}</dt>
                  <dd>
                    {{
                      t('admin.competenceFrameworks.termCounts', {
                        active: item.terms.active,
                        assignable: item.terms.assignable,
                      })
                    }}<template v-if="item.terms.obsolete > 0"
                      >{{ ', '
                      }}{{
                        t('admin.competenceFrameworks.termsObsolete', { n: item.terms.obsolete })
                      }}</template
                    >
                  </dd>
                  <template v-if="item.scope">
                    <dt>{{ t('admin.competenceFrameworks.scope') }}</dt>
                    <dd>
                      {{
                        t('admin.competenceFrameworks.scopeValue', {
                          collections: collectionNames(item),
                          languages: codes(item.scope.languages),
                        })
                      }}
                    </dd>
                  </template>
                  <dt>{{ t('admin.competenceFrameworks.coverage') }}</dt>
                  <dd>
                    <template v-if="percent(item) === null">—</template>
                    <template v-else>
                      {{
                        t('admin.competenceFrameworks.coverageValue', {
                          tagged: item.coverage.tagged_courses,
                          published: item.coverage.published_courses,
                          percent: percent(item),
                        })
                      }}
                    </template>
                    <span class="admin-hint admin-framework__hint">{{
                      t('admin.competenceFrameworks.coverageHint')
                    }}</span>
                  </dd>
                </dl>

                <p v-if="overlapNames(item)" class="notice" data-testid="framework-overlap">
                  {{
                    t('admin.competenceFrameworks.overlap', {
                      framework: text(item),
                      others: overlapNames(item),
                    })
                  }}
                </p>

                <fieldset
                  class="admin-fieldset admin-framework__controls"
                  :disabled="pending[item.key]"
                  :aria-busy="pending[item.key] ? 'true' : undefined"
                >
                  <legend>{{ t('admin.competenceFrameworks.settings') }}</legend>
                  <ul class="admin-switches">
                    <li v-for="name in SWITCHES" :key="name">
                      <label class="admin-switch" :for="controlId(item, name)">
                        <input
                          :id="controlId(item, name)"
                          type="checkbox"
                          role="switch"
                          :checked="item[name]"
                          :aria-label="`${switchLabel(name)}: ${text(item)}`"
                          @change="onSwitch(item, name, $event)"
                        />
                        <span class="admin-switch__label">{{ switchLabel(name) }}</span>
                        <span class="admin-switch__state" aria-hidden="true">{{
                          onOff(item[name])
                        }}</span>
                      </label>
                    </li>
                  </ul>
                  <p class="admin-hint">{{ t('admin.competenceFrameworks.switchesHint') }}</p>
                  <div class="admin-field admin-framework__order">
                    <label :for="controlId(item, 'order')">{{
                      t('admin.competenceFrameworks.order')
                    }}</label>
                    <input
                      :id="controlId(item, 'order')"
                      type="number"
                      inputmode="numeric"
                      step="1"
                      :min="SORT_MIN"
                      :max="SORT_MAX"
                      :value="item.sort_order"
                      :aria-describedby="`${controlId(item, 'order')}-hint`"
                      :aria-invalid="orderErrors[item.key] ? 'true' : undefined"
                      @change="onOrder(item, $event)"
                    />
                    <p :id="`${controlId(item, 'order')}-hint`" class="admin-hint">
                      {{ t('admin.competenceFrameworks.orderHint') }}
                    </p>
                    <AdminFieldError
                      :id="`${controlId(item, 'order')}-error`"
                      :message="orderErrors[item.key] ?? null"
                    />
                  </div>
                </fieldset>
                <AdminProblem
                  v-if="rowFailures[item.key]"
                  :error="rowFailures[item.key]!"
                  :heading="t('admin.competenceFrameworks.saveFailed', { framework: text(item) })"
                />

                <div class="admin-framework__attribution">
                  <h3 :id="controlId(item, 'attribution')">
                    {{ t('admin.competenceFrameworks.attribution') }}
                  </h3>
                  <p class="admin-hint">{{ t('admin.competenceFrameworks.attributionHint') }}</p>
                  <p>
                    {{ adminLabel(item.attribution.text, locale) }}
                    <template v-if="item.attribution.changes">
                      {{ ' ' }}{{ adminLabel(item.attribution.changes, locale) }}
                    </template>
                  </p>
                  <p>
                    {{ t('admin.competenceFrameworks.licenceLine') }}
                    <a
                      v-if="safeUrl(item.attribution.licence_url)"
                      :href="safeUrl(item.attribution.licence_url)"
                      >{{ item.licence }}</a
                    >
                    <template v-else>{{ item.licence }}</template>.
                    <template v-if="safeUrl(item.source_url)">
                      {{ ' '
                      }}<a :href="safeUrl(item.source_url)">{{
                        t('admin.competenceFrameworks.source')
                      }}</a
                      >.
                    </template>
                  </p>
                </div>

                <details v-if="item.last_import_report" class="admin-framework__import">
                  <summary>
                    {{
                      !item.last_import_report.previous_version
                        ? t('admin.competenceFrameworks.lastImport.summaryFirst', {
                            version: item.last_import_report.version,
                          })
                        : item.last_import_report.previous_version ===
                            item.last_import_report.version
                          ? t('admin.competenceFrameworks.lastImport.summarySame', {
                              version: item.last_import_report.version,
                            })
                          : t('admin.competenceFrameworks.lastImport.summary', {
                              previous: item.last_import_report.previous_version,
                              version: item.last_import_report.version,
                            })
                    }}
                  </summary>
                  <ul class="admin-framework__counts">
                    <li>
                      {{
                        t('admin.competenceFrameworks.lastImport.created', {
                          n: item.last_import_report.created,
                        })
                      }}
                    </li>
                    <li>
                      {{
                        t('admin.competenceFrameworks.lastImport.updated', {
                          n: item.last_import_report.updated,
                        })
                      }}
                    </li>
                    <li>
                      {{
                        t('admin.competenceFrameworks.lastImport.unchanged', {
                          n: item.last_import_report.unchanged,
                        })
                      }}
                    </li>
                  </ul>
                  <template v-if="item.last_import_report.obsoleted.length">
                    <h4>{{ t('admin.competenceFrameworks.lastImport.obsoleted') }}</h4>
                    <ul class="admin-framework__terms">
                      <li v-for="term in item.last_import_report.obsoleted" :key="term.code">
                        <strong>{{ term.code }}</strong> {{ adminLabel(term.label, locale) }}
                        <span class="admin-muted"
                          >({{
                            term.replaced_by.length
                              ? t('admin.competenceFrameworks.replacedBy', {
                                  codes: codes(term.replaced_by),
                                })
                              : t('admin.competenceFrameworks.noReplacement')
                          }};
                          {{
                            t(
                              'admin.competenceFrameworks.courseCount',
                              { n: term.courses },
                              term.courses,
                            )
                          }})</span
                        >
                      </li>
                      <li v-if="item.last_import_report.obsoleted_total">
                        {{
                          t('admin.competenceFrameworks.lastImport.moreObsoleted', {
                            n:
                              item.last_import_report.obsoleted_total -
                              item.last_import_report.obsoleted.length,
                          })
                        }}
                      </li>
                    </ul>
                  </template>
                  <p v-else>{{ t('admin.competenceFrameworks.lastImport.noneObsoleted') }}</p>
                  <p v-if="item.last_import_report.reactivated.length">
                    {{
                      item.last_import_report.reactivated_total
                        ? t('admin.competenceFrameworks.lastImport.reactivatedMany', {
                            n: item.last_import_report.reactivated_total,
                          })
                        : t('admin.competenceFrameworks.lastImport.reactivated', {
                            codes: codes(item.last_import_report.reactivated),
                          })
                    }}
                  </p>
                </details>

                <div v-if="item.obsolete_in_use.length" class="admin-framework__obsolete notice">
                  <h3 :id="controlId(item, 'obsolete')">
                    {{ t('admin.competenceFrameworks.obsoleteInUse.heading') }}
                  </h3>
                  <p>{{ t('admin.competenceFrameworks.obsoleteInUse.text') }}</p>
                  <ul class="admin-framework__terms">
                    <li v-for="term in item.obsolete_in_use" :key="term.code">
                      <p>
                        <strong>{{ term.code }}</strong> {{ adminLabel(term.label, locale) }}
                        <span class="admin-muted"
                          >({{
                            term.replaced_by.length
                              ? t('admin.competenceFrameworks.replacedBy', {
                                  codes: codes(term.replaced_by),
                                })
                              : t('admin.competenceFrameworks.noReplacement')
                          }};
                          {{
                            t(
                              'admin.competenceFrameworks.courseCount',
                              { n: term.course_count },
                              term.course_count,
                            )
                          }})</span
                        >
                      </p>
                      <ul class="admin-framework__courses">
                        <li v-for="course in term.courses" :key="course.id">
                          <NuxtLink :to="courseLink(course.id)">{{
                            course.title || course.ext_id
                          }}</NuxtLink>
                          <span class="admin-muted">
                            ({{ course.organization_slug }}, {{ course.ext_id }})</span
                          >
                        </li>
                        <li v-if="term.course_count > term.courses.length" class="admin-muted">
                          {{
                            t('admin.competenceFrameworks.obsoleteInUse.more', {
                              n: term.course_count - term.courses.length,
                            })
                          }}
                        </li>
                      </ul>
                    </li>
                  </ul>
                </div>
              </li>
            </ul>
          </template>
        </template>
      </template>
    </template>
  </div>
</template>

<style src="~/assets/css/admin.css"></style>
