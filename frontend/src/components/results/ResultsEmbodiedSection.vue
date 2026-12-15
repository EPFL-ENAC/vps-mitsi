<template>
    <div class="results-embodied-wrapper">
        <div v-if="showToggle" class="row items-center q-mb-md">
            <q-toggle
                :model-value="surveyData.includeSecondHandEmbodied"
                :label="$t('resultsSecondHandToggle')"
                color="primary"
                @update:model-value="setIncludeSecondHandEmbodied"
            />
        </div>

        <div
            v-for="g in surveyResults.embodiedEmissionsByCategory"
            :key="g.category"
            class="q-mb-md"
        >
            <component
                :is="interactive ? QExpansionItem : 'div'"
                :label="groupLabel(g)"
                default-opened
                dense
                header-class="text-weight-bold"
                class="results-category"
            >
                <div v-if="!interactive" class="text-subtitle2 text-weight-bold q-mb-xs">
                    {{ groupLabel(g) }}
                </div>

                <q-table
                    flat
                    bordered
                    dense
                    hide-pagination
                    :pagination="{ rowsPerPage: 0 }"
                    :rows="g.rows"
                    :columns="embodiedColumns"
                    row-key="id"
                    table-header-class="bg-grey-2"
                    class="results-table"
                >
                    <template #header-cell="props">
                        <q-th :props="props" :data-kind="props.col.kind">
                            {{ props.col.label }}
                        </q-th>
                    </template>
                    <template #body="props">
                        <q-tr :props="props" :class="{ 'results-excluded': props.row.excluded }">
                            <q-td
                                v-for="col in props.cols"
                                :key="col.name"
                                :props="props"
                                :data-kind="col.kind"
                            >
                                <template v-if="col.computation">
                                    <ComputationResultDisplay
                                        :disable-tooltip="disableTooltip"
                                        :computation="col.computation(props.row)"
                                    >
                                        <template #default="{ result }">
                                            <span
                                                :class="{
                                                    'results-strike':
                                                        col.name === 'co2RowTotal' &&
                                                        props.row.excluded,
                                                }"
                                            >
                                                {{
                                                    col.formatValue
                                                        ? col.formatValue(result)
                                                        : result
                                                }}
                                            </span>
                                        </template>
                                        <template #failure>
                                            <span
                                                :class="{
                                                    'results-strike':
                                                        col.name === 'co2RowTotal' &&
                                                        props.row.excluded,
                                                }"
                                            >
                                                {{ t('mainNotApplicable') }}
                                            </span>
                                        </template>
                                    </ComputationResultDisplay>
                                    <span
                                        v-if="col.name === 'co2RowTotal' && props.row.excluded"
                                        class="results-not-counted q-ml-xs"
                                    >
                                        ({{ $t('inventoryNotCounted') }})
                                    </span>
                                </template>
                                <template v-else>
                                    {{ col.value }}
                                </template>
                            </q-td>
                        </q-tr>
                    </template>
                </q-table>

                <div class="results-category-total text-right q-py-xs text-caption">
                    {{ $t('resultsCategoryTotal') }}:
                    <strong>
                        <ComputationResultDisplay
                            :disable-tooltip="disableTooltip"
                            :computation="g.totalEmbodiedEmissionsKg"
                            :format-value="formatKg"
                        >
                            <template #ignored-input="{ input }">{{
                                input.name || input.id
                            }}</template>
                        </ComputationResultDisplay>
                    </strong>
                </div>
            </component>
        </div>

        <q-markup-table dense flat bordered class="results-table results-total-table q-mt-sm">
            <tbody>
                <tr class="results-total">
                    <td>
                        <strong>{{ $t('resultsTotalEmbodied') }}</strong>
                    </td>
                    <td class="text-right">
                        <strong>
                            <ComputationResultDisplay
                                :disable-tooltip="disableTooltip"
                                :computation="surveyResults.totalEmbodiedEmissionsKg"
                                :format-value="formatKg"
                            >
                                <template #ignored-input="{ input }">{{
                                    input.name || input.id
                                }}</template>
                            </ComputationResultDisplay>
                        </strong>
                    </td>
                </tr>
            </tbody>
        </q-markup-table>

        <!-- treemap by element + treemap by category -->
        <div v-if="showChart" class="row q-col-gutter-md q-mt-sm results-embodied-charts">
            <div class="col-12 col-sm-6">
                <div class="text-subtitle1 text-weight-bold text-grey-8 q-mb-xs">
                    {{ $t('resultsChartTreemapByElement') }}
                    <ComputationResultDisplay
                        :disable-tooltip="disableTooltip"
                        class="q-ml-sm"
                        :computation="surveyResults.totalEmbodiedEmissionsKg"
                        :missing-label="disableTooltip ? '' : t('resultsUnavailable')"
                        hide-value
                        :partial-flag-label="t('resultsPartial')"
                    >
                        <template #ignored-input="{ input }">{{ input.name || input.id }}</template>
                    </ComputationResultDisplay>
                </div>
                <EmbodiedTreemapChart
                    :groups="surveyResults.embodiedEmissionsByCategory"
                    :grand-total="surveyResults.totalEmbodiedEmissionsKg.result"
                    variant="element"
                    :interactive="interactive"
                />
            </div>
            <div class="col-12 col-sm-6">
                <div class="text-subtitle1 text-weight-bold text-grey-8 q-mb-xs">
                    {{ $t('resultsChartTreemapByCategory') }}
                    <ComputationResultDisplay
                        :disable-tooltip="disableTooltip"
                        class="q-ml-sm"
                        :computation="surveyResults.totalEmbodiedEmissionsKg"
                        :missing-label="disableTooltip ? '' : t('resultsUnavailable')"
                        hide-value
                        :partial-flag-label="t('resultsPartial')"
                    >
                        <template #ignored-input="{ input }">{{ input.name || input.id }}</template>
                    </ComputationResultDisplay>
                </div>
                <EmbodiedTreemapChart
                    :groups="surveyResults.embodiedEmissionsByCategory"
                    :grand-total="surveyResults.totalEmbodiedEmissionsKg.result"
                    variant="category"
                    :interactive="interactive"
                />
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useSurveyDataStore } from 'src/stores/surveyData';
import { useSurveyResultsStore, type EmbodiedGroup } from 'src/stores/surveyResults';

import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { QExpansionItem, type QTableColumn } from 'quasar';
import { formatCategoryName, formatKg } from 'src/utils/format';
import EmbodiedTreemapChart from 'src/components/results/EmbodiedTreemapChart.vue';
import ComputationResultDisplay from 'src/components/ComputationResultDisplay.vue';
import type { ComputationResult } from 'src/utils/computation';

const surveyData = useSurveyDataStore();
const surveyResults = useSurveyResultsStore();

withDefaults(
    defineProps<{
        showToggle?: boolean;
        interactive?: boolean;
        showChart?: boolean;
        disableTooltip?: boolean;
    }>(),
    {
        showToggle: false,
        interactive: false,
        showChart: false,
    },
);

const { t } = useI18n();

function setIncludeSecondHandEmbodied(value: boolean): void {
    surveyData.includeSecondHandEmbodied = value;
    surveyData.autosave();
}

/** Custom categories display the user-typed name, standard ones their translation. */
function groupLabel(group: EmbodiedGroup): string {
    return formatCategoryName(group.category, group.categoryName, t);
}

type EmbodiedRow = (typeof surveyResults.embodiedEmissionsByCategory)[number]['rows'][number];

interface EmbodiedTableColumn extends QTableColumn<EmbodiedRow> {
    kind: 'text' | 'number';
    computation?: (row: EmbodiedRow) => ComputationResult<number>;
    formatValue?: (value: number) => string;
}

const embodiedColumns = computed<EmbodiedTableColumn[]>(() => [
    {
        name: 'name',
        label: t('resultsEmbodiedColumns.name'),
        align: 'left',
        field: (row) => row.name,
        kind: 'text',
        style: 'width: 22%',
        headerStyle: 'width: 22%',
    },
    {
        name: 'description',
        label: t('resultsEmbodiedColumns.description'),
        align: 'left',
        field: (row) => row.description,
        kind: 'text',
        style: 'width: 36%',
        headerStyle: 'width: 36%',
    },
    {
        name: 'number',
        label: t('resultsEmbodiedColumns.number'),
        align: 'right',
        field: (row) => row.quantity.result,
        computation: (row) => row.quantity,
        kind: 'number',
        style: 'width: 10%',
        headerStyle: 'width: 10%',
    },
    {
        name: 'co2PerUnit',
        label: t('resultsEmbodiedColumns.co2PerUnit'),
        align: 'right',
        field: (row) => row.unitEmbodiedEmissionsKg.result,
        computation: (row) => row.unitEmbodiedEmissionsKg,
        formatValue: formatKg,
        kind: 'number',
        style: 'width: 16%',
        headerStyle: 'width: 16%',
    },
    {
        name: 'co2RowTotal',
        label: t('resultsEmbodiedColumns.co2RowTotal'),
        align: 'right',
        field: (row) => row.rowEmbodiedEmissionsKg.result,
        computation: (row) => row.rowEmbodiedEmissionsKg,
        formatValue: formatKg,
        kind: 'number',
        style: 'width: 16%',
        headerStyle: 'width: 16%',
    },
]);
</script>

<style scoped lang="scss">
@use 'src/css/table-cells';

.results-table {
    @include table-cells.cells;
    overflow: visible !important;

    :deep(th),
    :deep(td) {
        white-space: normal !important;
        word-break: break-word;
    }

    /* Fixed layout so every category table aligns vertically. */
    &:not(.results-total-table) :deep(table) {
        table-layout: fixed;
        width: 100%;
    }
}

.results-category {
    margin-bottom: 8px;
}

.results-embodied-wrapper > .q-mb-md {
    margin-bottom: 16px !important;
}

/* Stays glued to its table's last row, but the next category may start a page. */
.results-category-total {
    page-break-before: avoid;
    break-before: avoid;
    page-break-after: auto !important;
    break-after: auto !important;
}

.results-excluded {
    opacity: 0.55;
}

.results-strike {
    text-decoration: line-through;
}

.results-not-counted {
    font-style: italic;
    color: rgba(0, 0, 0, 0.5);
}

.results-embodied-charts {
    /* Both treemaps must stay on one landscape page: never split the row. */
    page-break-inside: avoid;
    break-inside: avoid;

    > * {
        break-inside: avoid;
    }
}

@media print {
    .results-embodied-wrapper > .q-mb-md {
        margin-bottom: 8px !important;
    }

    /* Quasar's row already lays both treemaps side by side: never split it. */
    .results-embodied-charts {
        page-break-inside: avoid;
        break-inside: avoid;
    }
}
</style>
