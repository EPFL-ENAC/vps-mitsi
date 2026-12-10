<template>
    <div class="q-pa-md scope-page">
        <div class="text-h4 q-mb-sm">{{ $t('scopePageTitle') }}</div>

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
            {{ $t('scopeBlockFirstHint') }}
        </q-banner>

        <!-- General (report-only) -->
        <AssessmentSection
            :ref="registerSection"
            :title="$t('scopeGeneralTitle')"
            purpose="report"
            default-opened
        >
            <div class="row q-col-gutter-md">
                <div class="col-12 col-md-4">
                    <ZodValidatedTextInput
                        v-model="surveyData.scope.organizationName"
                        :label="$t('scope.organizationName')"
                        :schema="ScopeSchema.shape.organizationName"
                        data-field="organizationName"
                        dense
                        outlined
                    />
                </div>
                <div class="col-12 col-md-4">
                    <ZodValidatedTextInput
                        v-model="surveyData.scope.assessors"
                        :label="$t('scope.assessors')"
                        :schema="ScopeSchema.shape.assessors"
                        data-field="assessors"
                        dense
                        outlined
                    />
                </div>
                <div class="col-12 col-md-4">
                    <ZodValidatedTextInput
                        v-model="surveyData.scope.serviceName"
                        :label="$t('scope.serviceName')"
                        :schema="ScopeSchema.shape.serviceName"
                        data-field="serviceName"
                        dense
                        outlined
                    >
                        <q-tooltip>{{ $t('scopeServiceNameTooltip') }}</q-tooltip>
                    </ZodValidatedTextInput>
                </div>
            </div>
        </AssessmentSection>

        <!-- Function (used in calculation) -->
        <AssessmentSection
            :ref="registerSection"
            :title="$t('scopeFunctionTitle')"
            :title-tooltip="$t('scopeFunctionSectionTooltip')"
            purpose="calculation"
            :default-opened="!surveyData.isScopeValid"
        >
            <div class="row q-col-gutter-md">
                <div class="col-12">
                    <ZodValidatedTextInput
                        v-model="surveyData.scope.function"
                        :label="$t('scope.function')"
                        :schema="ScopeSchema.shape.function"
                        data-field="function"
                        dense
                        outlined
                    >
                        <q-tooltip>{{ $t('scopeFunctionTooltip') }}</q-tooltip>
                    </ZodValidatedTextInput>
                </div>

                <div class="col-12">
                    <div class="text-subtitle2 q-mb-xs">
                        <span :class="{ 'zod-required-label': fuRequired }">
                            {{ $t('scope.functionalUnit') }}
                        </span>
                        <InfoTooltip :text="$t('scopeFuSectionTooltip')" />
                    </div>
                    <div class="scope-fu row items-center q-gutter-sm flex-nowrap">
                        <span>{{ $t('scopeFuBefore') }}</span>
                        <ZodValidatedNumberInput
                            v-model="surveyData.scope.functionalUnit.usageDuration"
                            class="scope-fu-input"
                            :schema="FunctionalUnitSchema.shape.usageDuration"
                            data-field="usageDuration"
                            dense
                            outlined
                            hide-bottom-space
                        >
                            <q-tooltip>{{ $t('scopeFuDurationTooltip') }}</q-tooltip>
                        </ZodValidatedNumberInput>
                        <ZodValidatedSelect
                            v-model="surveyData.scope.functionalUnit.timeUnit"
                            class="scope-fu-select"
                            :options="timeUnitOptions"
                            :schema="FunctionalUnitSchema.shape.timeUnit"
                            data-field="timeUnit"
                            emit-value
                            map-options
                            dense
                            hide-bottom-space
                            outlined
                        >
                            <q-tooltip anchor="top middle" self="top middle">{{
                                $t('scopeFuTimeUnitTooltip')
                            }}</q-tooltip>
                        </ZodValidatedSelect>
                        <span>{{ $t('scopeFuMiddle') }}</span>
                        <ZodValidatedNumberInput
                            v-model="surveyData.scope.functionalUnit.resourceCount"
                            class="scope-fu-input"
                            :schema="FunctionalUnitSchema.shape.resourceCount"
                            data-field="resourceCount"
                            dense
                            outlined
                            hide-bottom-space
                        >
                            <q-tooltip>{{ $t('scopeFuResourceCountTooltip') }}</q-tooltip>
                        </ZodValidatedNumberInput>
                        <ZodValidatedSelect
                            v-model="surveyData.scope.functionalUnit.resourceType"
                            class="scope-fu-select scope-fu-select--grow"
                            :options="resourceTypeOptions"
                            :schema="FunctionalUnitSchema.shape.resourceType"
                            data-field="resourceType"
                            emit-value
                            map-options
                            dense
                            outlined
                            hide-bottom-space
                        >
                            <q-tooltip anchor="center right" self="center left">{{
                                $t('scopeFuResourceTypeTooltip')
                            }}</q-tooltip>
                        </ZodValidatedSelect>
                        <ZodValidatedTextInput
                            v-if="isCustomResource"
                            v-model="surveyData.scope.functionalUnit.resourceTypeOther"
                            class="scope-fu-text"
                            :schema="FunctionalUnitSchema.shape.resourceTypeOther"
                            data-field="resourceTypeOther"
                            :placeholder="$t('scope.resourceTypeOther')"
                            dense
                            outlined
                            hide-bottom-space
                        >
                            <q-tooltip anchor="center right" self="center left">{{
                                $t('scopeFuResourceTypeOtherTooltip')
                            }}</q-tooltip>
                        </ZodValidatedTextInput>
                        <ZodValidatedNumberInput
                            v-if="isCustomResource"
                            v-model="surveyData.scope.functionalUnit.manualFleetCount"
                            class="scope-fu-input"
                            :schema="FunctionalUnitSchema.shape.manualFleetCount"
                            data-field="manualFleetCount"
                            dense
                            outlined
                            hide-bottom-space
                        >
                            <q-tooltip>{{ $t('scopeFuManualFleetCountTooltip') }}</q-tooltip>
                        </ZodValidatedNumberInput>
                    </div>
                </div>
            </div>
        </AssessmentSection>

        <!-- Boundaries — datacenters -->
        <AssessmentSection
            :ref="registerSection"
            :title="$t('scopeBoundariesDcTitle')"
            :title-tooltip="$t('scopeDcColumnsTooltip')"
            purpose="report"
            default-opened
        >
            <ScopeDatacentersTable />
        </AssessmentSection>

        <!-- Boundaries — included & excluded -->
        <AssessmentSection
            :ref="registerSection"
            :title="$t('scopeBoundariesInclExclTitle')"
            :title-tooltip="$t('scopeBndColumnsTooltip')"
            purpose="report"
            default-opened
        >
            <ScopeBoundaryItemsTable kind="included" />

            <q-separator spaced />

            <ScopeBoundaryItemsTable kind="excluded" />
        </AssessmentSection>

        <!-- Lifespan -->
        <AssessmentSection
            :ref="registerSection"
            :title="$t('scopeLifespanTitle')"
            :title-tooltip="$t('scopeLifespanTooltip')"
            purpose="calculation"
            default-opened
        >
            <ZodValidatedNumberInput
                v-model="surveyData.scope.lifespanYears"
                class="scope-lifespan"
                :label="$t('scope.lifespanYears')"
                :suffix="$t('scopeLifespanYears')"
                :schema="ScopeSchema.shape.lifespanYears"
                data-field="lifespanYears"
                dense
                outlined
            />
        </AssessmentSection>
    </div>
</template>

<script setup lang="ts">
import { symRoundedInfo } from '@quasar/extras/material-symbols-rounded';
import { useSurveyDataStore } from 'src/stores/surveyData';

import AssessmentSection from 'src/components/AssessmentSection.vue';
import InfoTooltip from 'src/components/InfoTooltip.vue';
import ZodValidatedNumberInput from 'src/components/inputs/ZodValidatedNumberInput.vue';
import ZodValidatedTextInput from 'src/components/inputs/ZodValidatedTextInput.vue';
import ZodValidatedSelect from 'src/components/inputs/ZodValidatedSelect.vue';
import { isSchemaRequired } from 'src/composables/useValidation';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave } from 'vue-router';

import ScopeDatacentersTable from 'src/components/scope/ScopeDatacentersTable.vue';
import ScopeBoundaryItemsTable from 'src/components/scope/ScopeBoundaryItemsTable.vue';
import { FunctionalUnitSchema, ResourceTypeSchema } from 'src/models/FunctionalUnit/schema';
import { ScopeSchema } from 'src/models/Scope/schema';
import { TimeUnitSchema } from 'src/models/TimeUnit/schema';
import { normalizeKey } from 'src/utils/format';
import { useAssessmentQueryFocus } from 'src/composables/useAssessmentQueryFocus';

const surveyData = useSurveyDataStore();
onBeforeRouteLeave(() => surveyData.autosave());

const { registerSection } = useAssessmentQueryFocus();

const { t } = useI18n();
const fuRequired = computed(() => Object.values(FunctionalUnitSchema.shape).some(isSchemaRequired));

const timeUnitOptions = computed(() =>
    TimeUnitSchema.options.map((unit) => ({
        label: t('scopeTimeUnit_' + normalizeKey(unit)),
        value: unit,
    })),
);

const resourceTypeOptions = computed(() =>
    ResourceTypeSchema.options.map((value) => ({
        value,
        label: t(`scopeResourceType.${value}`),
    })),
);

/** Custom resources need a name and a hand-stated total, both entered by the user. */
const isCustomResource = computed(
    () => surveyData.scope.functionalUnit.resourceType === ResourceTypeSchema.enum.Other,
);
</script>

<style scoped>
.scope-fu-input {
    width: 90px;
}

.scope-fu-select {
    width: 120px;
    min-width: 110px;
}

.scope-fu-select--grow {
    width: 160px;
    min-width: 140px;
}

.scope-fu-text {
    width: 160px;
    min-width: 140px;
}

.scope-lifespan {
    max-width: 220px;
}
</style>
