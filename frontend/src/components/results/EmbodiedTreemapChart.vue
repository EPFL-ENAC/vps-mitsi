<template>
    <div v-if="hasData">
        <v-chart class="embodied-treemap" :option="chartOption" autoresize />
    </div>
    <div v-else class="text-grey-6 text-center q-py-md">{{ t('mainNotApplicable') }}</div>
</template>

<script setup lang="ts">
import type { EmbodiedGroup } from 'src/stores/surveyResults';

import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import VChart from 'vue-echarts';
import * as echarts from 'echarts/core';
import { TreemapChart, type TreemapSeriesOption } from 'echarts/charts';
import type { CallbackDataParams } from 'echarts/types/dist/shared';
import {
    AriaComponent,
    TooltipComponent,
    type AriaComponentOption,
    type TooltipComponentOption,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { getCategoryColor } from 'src/utils/charts';
import { formatCategoryName, formatKg } from 'src/utils/format';
import { useUserPreferencesStore } from 'src/stores/userPreferences';

echarts.use([TreemapChart, TooltipComponent, AriaComponent, CanvasRenderer]);

type ECOption = echarts.ComposeOption<
    TreemapSeriesOption | TooltipComponentOption | AriaComponentOption
>;

const props = withDefaults(
    defineProps<{
        groups: EmbodiedGroup[];
        grandTotal: number | null;
        variant?: 'element' | 'category';
        interactive?: boolean;
    }>(),
    { variant: 'category', interactive: false },
);

const { t } = useI18n();
const userPrefs = useUserPreferencesStore();

/** Custom categories display the user-typed name, standard ones their translation. */
function categoryLabel(group: EmbodiedGroup): string {
    return formatCategoryName(group.category, group.categoryName, t);
}

/** Flat treemap (by element): one tile per counted hardware item, distinct colours. */
function toElementTreemapData(groups: EmbodiedGroup[]): NonNullable<TreemapSeriesOption['data']> {
    let elementIdx = 0;
    return groups.flatMap((g) => {
        const groupLabel = categoryLabel(g);

        return g.rows.flatMap((row) => {
            const value = row.rowEmbodiedEmissionsKg.result;
            return row.excluded || value === null || !(value > 0)
                ? []
                : [
                      {
                          name: row.name.trim() || t('resultsChartUntitledElement'),
                          categoryLabel: groupLabel,
                          value,
                          itemStyle: { color: getCategoryColor(elementIdx++) },
                      },
                  ];
        });
    });
}

/** Flat treemap (by category): one aggregated tile per category. */
function toCategoryTreemapData(groups: EmbodiedGroup[]): NonNullable<TreemapSeriesOption['data']> {
    return groups.flatMap((g, i) => {
        const total = g.rows.reduce((sum, row) => {
            const value = row.rowEmbodiedEmissionsKg.result;
            return row.excluded || value === null || !(value > 0) ? sum : sum + value;
        }, 0);
        return total > 0
            ? [
                  {
                      name: categoryLabel(g),
                      value: total,
                      itemStyle: { color: getCategoryColor(i) },
                  },
              ]
            : [];
    });
}

/** Pre-computed data items for the treemap. */
const chartData = computed(() =>
    props.variant === 'category'
        ? toCategoryTreemapData(props.groups)
        : toElementTreemapData(props.groups),
);

/** Determines whether the chart should render or show an empty fallback. */
const hasData = computed(
    () => props.grandTotal !== null && props.grandTotal > 0 && chartData.value.length > 0,
);

/** Reactive ECharts option configuration. */
const chartOption = computed<ECOption>(() => ({
    aria: { enabled: userPrefs.colorBlind, decal: { show: userPrefs.colorBlind } },
    tooltip: {
        trigger: 'item',
        formatter: (p) => {
            const item = Array.isArray(p) ? p[0] : p;
            if (!item) return '';
            const value = Number(item.value);
            const pct =
                props.grandTotal !== null && props.grandTotal > 0
                    ? (value / props.grandTotal) * 100
                    : 0;
            const category = (item.data as { categoryLabel?: string } | undefined)?.categoryLabel;
            const title = category ? `${item.name} (${category})` : `${item.name}`;
            return `${echarts.format.encodeHTML(title)}<br/>${formatKg(value)} (${pct.toFixed(1)}${t('resultsColPercent')})`;
        },
    },
    series: [
        {
            type: 'treemap',
            top: 4,
            left: -5,
            right: 0,
            bottom: 35,
            data: chartData.value,
            leafDepth: 1,
            roam: props.interactive,
            nodeClick: props.interactive ? 'zoomToNode' : false,
            breadcrumb: { show: false },
            label: {
                show: true,
                position: 'insideTopLeft',
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 'bold',
                lineHeight: 18,
                formatter: (p: CallbackDataParams) => `${p.name}\n${formatKg(Number(p.value))}`,
            },
            itemStyle: {
                borderColor: '#fff',
                borderWidth: 2,
                gapWidth: 2,
            },
        },
    ],
}));
</script>

<style scoped>
.embodied-treemap {
    width: 100%;
    height: 260px;
}
</style>
