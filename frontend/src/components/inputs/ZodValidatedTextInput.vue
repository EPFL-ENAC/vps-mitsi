<script setup lang="ts">
import { computed, ref } from 'vue';
import { QInput, type ValidationRule } from 'quasar';
import type { z } from 'zod';
import { useValidation, isSchemaRequired } from 'src/composables/useValidation';
import { useSurveyDataStore } from 'src/stores/surveyData';

defineOptions({ inheritAttrs: false });

// Without `required: undefined`, Vue defaults an omitted Boolean prop to `false`,
// so `props.required ?? isSchemaRequired(...)` would never reach the schema check
const props = withDefaults(
    defineProps<{
        schema: z.ZodType;
        label?: string | undefined;
        rules?: ValidationRule[] | undefined;
        required?: boolean | undefined;
        autosaveOnBlur?: boolean;
    }>(),
    { label: undefined, rules: undefined, required: undefined, autosaveOnBlur: true },
);

const model = defineModel<string | number | null | undefined>({ required: true });
const input = ref<QInput>();
const surveyData = useSurveyDataStore();
const { toValidationRule } = useValidation();

const isRequired = computed(() => props.required ?? isSchemaRequired(props.schema));
const rules = computed(() => [toValidationRule(props.schema), ...(props.rules ?? [])]);

function requestAutosaveOnBlur(): void {
    if (props.autosaveOnBlur) surveyData.autosave();
}

defineExpose({ input });
</script>

<template>
    <QInput
        ref="input"
        v-bind="$attrs"
        v-model="model"
        :class="{ 'zod-required': isRequired }"
        :label="props.label"
        :rules="rules"
        @blur="requestAutosaveOnBlur"
    >
        <template v-for="(_, name) in $slots" #[name]="slotProps">
            <slot :name="name" v-bind="slotProps ?? {}" />
        </template>
    </QInput>
</template>
