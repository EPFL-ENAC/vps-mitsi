<template>
    <div>
        <q-table
            :rows="surveyData.hardware"
            :columns="columns"
            row-key="id"
            flat
            bordered
            dense
            :pagination="{ rowsPerPage: 0 }"
            :rows-per-page-options="[0]"
            hide-bottom
            class="inventory-table bg-white"
        >
            <template #body="slotProps">
                <q-tr
                    :props="slotProps"
                    :class="{
                        'inventory-row--excluded': surveyResults.isSecondHandExcluded(
                            slotProps.row,
                        ),
                    }"
                >
                    <q-td key="category">{{ categoryLabel(slotProps.row) }}</q-td>
                    <q-td key="name" class="text-weight-medium">{{ rowName(slotProps.row) }}</q-td>
                    <q-td key="description">{{ slotProps.row.description?.trim() || '—' }}</q-td>
                    <q-td key="quantity">{{ slotProps.row.quantity ?? '—' }}</q-td>
                    <q-td key="datacenterId">{{ datacenterLabel(slotProps.row) }}</q-td>

                    <!-- Actions buttons: read, edit, delete -->
                    <q-td key="actions" class="text-right">
                        <div class="row items-center justify-end no-wrap q-gutter-x-xs">
                            <q-btn
                                flat
                                round
                                dense
                                size="sm"
                                :icon="symRoundedVisibility"
                                text-color="dark"
                                :aria-label="$t('inventoryViewRow')"
                                @click="openDialog(slotProps.row, 'view')"
                            >
                                <q-tooltip>{{ $t('inventoryViewRow') }}</q-tooltip>
                            </q-btn>
                            <q-btn
                                flat
                                round
                                dense
                                size="sm"
                                :icon="symRoundedEdit"
                                text-color="dark"
                                :aria-label="$t('inventoryEditRow')"
                                @click="openDialog(slotProps.row)"
                            >
                                <q-tooltip>{{ $t('inventoryEditRow') }}</q-tooltip>
                            </q-btn>
                            <q-btn
                                flat
                                round
                                dense
                                size="sm"
                                :icon="symRoundedContentCopy"
                                text-color="dark"
                                :aria-label="$t('inventoryDuplicateRow')"
                                @click="duplicateRow(slotProps.row)"
                            >
                                <q-tooltip>{{ $t('inventoryDuplicateRow') }}</q-tooltip>
                            </q-btn>
                            <q-btn
                                flat
                                round
                                dense
                                size="sm"
                                :icon="symRoundedDelete"
                                text-color="negative"
                                :aria-label="$t('inventoryDeleteRow')"
                                @click="confirmDeleteRow(slotProps.row)"
                            >
                                <q-tooltip>{{ $t('inventoryDeleteRow') }}</q-tooltip>
                            </q-btn>
                        </div>
                    </q-td>
                </q-tr>
            </template>
        </q-table>

        <HardwareDetailDialog ref="dialog" @close="emit('close', $event)" />
    </div>
</template>

<script setup lang="ts">
import {
    symRoundedDelete,
    symRoundedEdit,
    symRoundedVisibility,
    symRoundedContentCopy,
} from '@quasar/extras/material-symbols-rounded';
import { computed, useTemplateRef, toRaw } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuasar, type QTableColumn } from 'quasar';
import type { z } from 'zod';

import HardwareDetailDialog from 'src/components/inventory/HardwareDetailDialog.vue';
import { useSurveyDataStore } from 'src/stores/surveyData';
import { useSurveyResultsStore } from 'src/stores/surveyResults';
import { HardwareItemSchema, type HardwareItem } from 'src/models/HardwareItem/schema';
import type { DialogMode } from 'src/types/ui';
import { formatCategoryName, formatDatacenterName } from 'src/utils/format';

const surveyData = useSurveyDataStore();
const surveyResults = useSurveyResultsStore();
const dialog = useTemplateRef<InstanceType<typeof HardwareDetailDialog>>('dialog');
const emit = defineEmits<{ close: [rowId: string] }>();

const { t } = useI18n();
const $q = useQuasar();

interface InventoryColumn extends QTableColumn<HardwareItem> {
    kind?: 'enum' | 'datacenter' | 'text' | 'number' | 'toggle' | 'derived';
    zod?: z.ZodType;
}

const columns = computed<InventoryColumn[]>(() => [
    {
        name: 'category',
        label: t('inventoryColumns.category'),
        field: 'category',
        align: 'left',
        kind: 'enum',
        zod: HardwareItemSchema.shape.category,
    },
    {
        name: 'name',
        label: t('inventoryColumns.name'),
        field: 'name',
        align: 'left',
        kind: 'text',
        zod: HardwareItemSchema.shape.name,
    },
    {
        name: 'description',
        label: t('inventoryColumns.description'),
        field: 'description',
        align: 'left',
        kind: 'text',
        zod: HardwareItemSchema.shape.description,
    },
    {
        name: 'quantity',
        label: t('inventoryColumns.quantity'),
        field: 'quantity',
        align: 'left',
        kind: 'number',
        zod: HardwareItemSchema.shape.quantity,
    },
    {
        name: 'datacenterId',
        label: t('inventoryColumns.datacenterId'),
        field: 'datacenterId',
        align: 'left',
        kind: 'datacenter',
        zod: HardwareItemSchema.shape.datacenterId,
    },
    {
        name: 'actions',
        label: '',
        field: 'id',
        align: 'right',
        kind: 'derived',
    },
]);

function categoryLabel(row: HardwareItem): string {
    return formatCategoryName(row.category, row.categoryOther, t);
}

function rowName(row: HardwareItem): string {
    return row.name.trim() || '—';
}

function datacenterLabel(row: HardwareItem): string {
    const dc = surveyData.datacenters.find((item) => item.id === row.datacenterId);
    return dc ? formatDatacenterName(dc) : '—';
}

function nextDuplicateName(source: HardwareItem): string {
    const trimmed = source.name.trim();
    if (!trimmed) return source.name;

    const base = trimmed.replace(/_\d+$/, '');
    const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`^${escapedBase}(?:_(\\d+))?$`);

    let maxCopy = 1;
    for (const item of surveyData.hardware) {
        if (item.datacenterId !== source.datacenterId) continue;

        const match = item.name.trim().match(pattern);
        if (match) {
            maxCopy = Math.max(maxCopy, match[1] ? Number(match[1]) : 1);
        }
    }

    return `${base}_${maxCopy + 1}`;
}

function duplicateRow(row: HardwareItem): void {
    const index = surveyData.hardware.findIndex((h) => h.id === row.id);
    if (index < 0) return;

    const raw = toRaw(row);
    const copy: HardwareItem = {
        ...raw,
        id: crypto.randomUUID(),
        name: nextDuplicateName(raw),
    };
    surveyData.hardware.splice(index + 1, 0, copy);
    surveyData.autosave();
}

function confirmDeleteRow(row: HardwareItem): void {
    $q.dialog({
        title: t('inventoryDeleteConfirmTitle'),
        message: t('inventoryDeleteConfirmMessage', { name: rowName(row) }),
        cancel: true,
        persistent: true,
    }).onOk(() => {
        const i = surveyData.hardware.findIndex((h) => h.id === row.id);
        if (i >= 0) {
            surveyData.hardware.splice(i, 1);
            surveyData.autosave();
        }
        dialog.value?.closeIfShowing(row.id);
    });
}

function openDialog(row: HardwareItem, mode: DialogMode = 'edit', isNew = false): void {
    void dialog.value?.showAndFocus(row, isNew ? { mode, isNew } : { mode });
}

function showAndFocus(rowId: string, field?: string): Promise<void> | undefined {
    const row = surveyData.hardware.find((item) => item.id === rowId);
    if (row) return dialog.value?.showAndFocus(row, { field });
}

defineExpose({ openDialog, showAndFocus });
</script>

<style scoped lang="scss">
@use 'src/css/table-cells';

.inventory-table {
    @include table-cells.master-detail-table;
}

.inventory-row--excluded .q-td {
    background: var(--epfl-grey-50);
}
</style>
