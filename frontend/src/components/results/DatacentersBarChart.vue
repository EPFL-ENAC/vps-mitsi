<template>
    <div v-if="hasData">
        <v-chart
            class="datacenter-chart"
            :style="{ height: `${chartHeight}px` }"
            :option="chartOption"
            autoresize
        />
    </div>
    <div v-else class="text-grey-6 text-center q-py-md">
        {{ t('mainNotApplicable') }}
    </div>
</template>

<script setup lang="ts">
import type { DatacenterOperationalResult } from 'src/models/Datacenter/computations';

import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import VChart from 'vue-echarts';
import * as echarts from 'echarts/core';
import { BarChart, type BarSeriesOption } from 'echarts/charts';
import {
    AriaComponent,
    GridComponent,
    TooltipComponent,
    type AriaComponentOption,
    type GridComponentOption,
    type TooltipComponentOption,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { RED_SCALE } from 'src/utils/charts';
import { formatDatacenterName, formatKg } from 'src/utils/format';
import { useUserPreferencesStore } from 'src/stores/userPreferences';

echarts.use([BarChart, GridComponent, TooltipComponent, AriaComponent, CanvasRenderer]);

type ECOption = echarts.ComposeOption<
    BarSeriesOption | GridComponentOption | TooltipComponentOption | AriaComponentOption
>;

const props = withDefaults(
    defineProps<{
        rows: DatacenterOperationalResult[];
        total: number | null;
        metric?: 'period' | 'lifespan';
    }>(),
    { metric: 'lifespan' },
);

const { t } = useI18n();
const userPrefs = useUserPreferencesStore();

/** Datacenters sorted by emission contribution descending. */
const items = computed(() =>
    props.rows
        .map((row) => ({
            name: formatDatacenterName(row.datacenter),
            value: row[props.metric === 'period' ? 'co2Period' : 'co2Lifespan'],
        }))
        .filter((item): item is { name: string; value: number } => item.value > 0)
        .sort((a, b) => b.value - a.value),
);

/** Share of the operational total, as a one-decimal percentage label. */
function shareOf(value: number): string {
    const share = props.total !== null && props.total > 0 ? (value / props.total) * 100 : 0;
    return `${share.toFixed(1)}${t('resultsColPercent')}`;
}

/** Determines if chart should render or show an empty fallback. */
const hasData = computed(() => props.total !== null && props.total > 0 && items.value.length > 0);
const chartHeight = computed(() => Math.max(80, items.value.length * 40));

const chartOption = computed<ECOption>(() => ({
    aria: {
        enabled: userPrefs.colorBlind,
        decal: { show: userPrefs.colorBlind },
    },
    grid: { left: 8, right: 12, top: 8, bottom: 8, containLabel: true },
    tooltip: {
        trigger: 'item',
        confine: true,
        formatter: (p) => {
            const point = Array.isArray(p) ? p[0] : p;
            const entry = point ? items.value[point.dataIndex] : undefined;
            if (!entry) return '';
            return `${echarts.format.encodeHTML(entry.name)}<br/>${formatKg(entry.value)} (${shareOf(entry.value)})`;
        },
    },
    xAxis: {
        type: 'value',
        show: false,
        max: Math.max(props.total ?? 0, ...items.value.map((item) => item.value)),
    },
    yAxis: [
        {
            type: 'category',
            inverse: true,
            axisLine: { show: false },
            axisTick: { show: false },
            data: items.value.map((item) => item.name),
            axisLabel: { color: '#141920', fontSize: 13, width: 160, overflow: 'truncate' },
        },
        {
            type: 'category',
            position: 'right',
            inverse: true,
            axisLine: { show: false },
            axisTick: { show: false },
            data: items.value.map(
                (item) => `{value|${formatKg(item.value)}}{percent|${shareOf(item.value)}}`,
            ),
            axisLabel: {
                color: '#141920',
                fontSize: 13,
                rich: {
                    value: { fontWeight: 'bold', align: 'right', padding: [0, 8, 0, 0] },
                    percent: { color: 'rgba(0, 0, 0, 0.6)', align: 'right' },
                },
            },
        },
    ],
    series: [
        {
            type: 'bar',
            barWidth: 20,
            barMinHeight: 3,
            showBackground: true,
            backgroundStyle: { color: '#f4f4f5', borderRadius: 2 },
            itemStyle: { color: RED_SCALE[0], borderRadius: 2 },
            data: items.value.map((item) => ({ name: item.name, value: item.value })),
        },
    ],
}));
</script>

<style scoped>
.datacenter-chart {
    width: 100%;
}
</style>
