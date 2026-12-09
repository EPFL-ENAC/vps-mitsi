<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';

import InfoTooltip from 'src/components/InfoTooltip.vue';
import { buildFieldSelector, focusAndPulseField } from 'src/utils/error-navigation';

const props = defineProps<{
    title: string;
    titleTooltip?: string;
    purpose?: 'calculation' | 'report';
    defaultOpened?: boolean;
}>();

defineSlots<{
    default(): unknown;
}>();

const { t } = useI18n();

const sectionEl = ref<HTMLElement | null>(null);
const isOpen = ref(Boolean(props.defaultOpened));
let pendingTarget: { field: string; rowId?: string } | null = null;

function focusPendingField(): void {
    if (!pendingTarget || !sectionEl.value) return;

    const { field, rowId } = pendingTarget;
    pendingTarget = null;
    focusAndPulseField(sectionEl.value, field, rowId);
}

/** Expands this section if it contains the requested field and focuses it once visible. */
function focusField(field: string, rowId?: string): boolean {
    const root = sectionEl.value;
    if (!root?.querySelector(buildFieldSelector(field, rowId))) return false;

    if (isOpen.value) {
        focusAndPulseField(root, field, rowId);
    } else {
        pendingTarget = rowId ? { field, rowId } : { field };
        isOpen.value = true;
    }
    return true;
}

defineExpose({ focusField });
</script>

<template>
    <div ref="sectionEl">
        <q-card
            flat
            bordered
            class="assessment-section q-mb-md"
            :class="purpose && `assessment-section--${purpose}`"
        >
            <q-expansion-item
                v-model="isOpen"
                header-class="assessment-section__header"
                @after-show="focusPendingField"
            >
                <template #header>
                    <q-item-section class="assessment-section__title">
                        <q-item-label>
                            {{ title }}
                            <InfoTooltip v-if="titleTooltip" :text="titleTooltip" />
                        </q-item-label>
                    </q-item-section>
                    <q-item-section v-if="purpose" side>
                        <span
                            class="assessment-section__badge"
                            :class="`assessment-section__badge--${purpose}`"
                        >
                            {{ t(`assessmentSection.${purpose}.label`) }}
                            <q-tooltip>{{ t(`assessmentSection.${purpose}.tooltip`) }}</q-tooltip>
                        </span>
                    </q-item-section>
                </template>
                <q-separator />
                <q-card-section class="q-pa-md">
                    <slot />
                </q-card-section>
            </q-expansion-item>
        </q-card>
    </div>
</template>

<style scoped>
.assessment-section__title {
    font-weight: 600;
}

.assessment-section__badge {
    font-size: 12px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
    white-space: nowrap;
}

.assessment-section__badge--calculation {
    background: var(--epfl-red-tint);
    color: var(--epfl-red-text);
}

.assessment-section__badge--report {
    background: var(--epfl-white);
    color: var(--epfl-grey-700);
}
</style>
