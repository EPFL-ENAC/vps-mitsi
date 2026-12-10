<template>
    <div class="q-pa-md">
        <div class="text-h4 q-mb-sm">{{ $t('energyPageTitle') }}</div>
        <p class="text-grey-7 q-mb-md">{{ $t('energyPageHint') }}</p>
        <!-- Scope gating hint (informational) -->
        <q-banner
            v-if="!surveyData.isScopeValid"
            dense
            inline-actions
            class="bg-blue-1 text-blue-9 q-mb-md rounded-borders"
        >
            <template #avatar>
                <q-icon :name="symRoundedInfo" size="sm" />
            </template>
            {{ $t('energyNoScopeHint') }}
        </q-banner>

        <!-- Usage monitoring period -->
        <AssessmentSection
            :ref="registerSection"
            :title="$t('energyMonitorTitle')"
            :title-tooltip="$t('energyMonitorTooltip')"
            purpose="calculation"
            default-opened
        >
            <EnergyMonitoringPeriodForm />
        </AssessmentSection>

        <q-banner
            v-if="!surveyData.datacenters.length"
            inline-actions
            class="bg-grey-3 text-grey-8 q-mb-md"
        >
            {{ $t('energyNoDatacentersHint') }}
        </q-banner>

        <!-- Datacenters' information -->
        <AssessmentSection
            :ref="registerSection"
            :title="$t('energyDcTitle')"
            :title-tooltip="$t('energyDcColumnsTooltip')"
            purpose="calculation"
            default-opened
        >
            <EnergyDatacentersTable ref="table" @close="clearRowSelection" />
        </AssessmentSection>
    </div>
</template>

<script setup lang="ts">
import { symRoundedInfo } from '@quasar/extras/material-symbols-rounded';
import { useTemplateRef } from 'vue';
import { useSurveyDataStore } from 'src/stores/surveyData';

import AssessmentSection from 'src/components/AssessmentSection.vue';
import EnergyMonitoringPeriodForm from 'src/components/energy/EnergyMonitoringPeriodForm.vue';
import EnergyDatacentersTable from 'src/components/energy/EnergyDatacentersTable.vue';
import { useAssessmentQueryFocus } from 'src/composables/useAssessmentQueryFocus';
import { onBeforeRouteLeave } from 'vue-router';

const surveyData = useSurveyDataStore();
onBeforeRouteLeave(() => surveyData.autosave());
const table = useTemplateRef<InstanceType<typeof EnergyDatacentersTable>>('table');
const { registerSection, clearRowSelection } = useAssessmentQueryFocus((rowId, field) =>
    table.value?.showAndFocus(rowId, field),
);
</script>
