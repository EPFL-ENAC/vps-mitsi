/** Editable survey inputs, validation, progress, and browser persistence. */
import { LocalStorage } from 'quasar';
import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { z } from 'zod';

import {
    MITSI_SCHEMA_VERSION,
    AssessmentAnswersSchema,
    type AssessmentDraft,
    AssessmentShapeSchema,
    createAssessmentDraft,
} from 'src/models/MitsiState/schema';
import { isStateEmpty } from 'src/models/MitsiState/utils';
import type { BlockStatus } from 'src/types/ui';
import {
    type DatacenterDraft,
    DatacenterEnergySchema,
    DatacenterEnergyAnswersSchema,
    DatacenterAnswersSchema,
    DatacenterGeneralInfoSchema,
} from 'src/models/Datacenter/schema';
import {
    type HardwareItem,
    HardwareItemAnswersSchema,
    HardwareItemSchema,
} from 'src/models/HardwareItem/schema';
import { type MonitoringPeriod, MonitoringPeriodSchema } from 'src/models/MonitoringPeriod/schema';
import {
    type Scope,
    BoundaryItemAnswersSchema,
    BoundaryItemSchema,
    ScopeSchema,
} from 'src/models/Scope/schema';
import {
    type UnderlyingService,
    UnderlyingServiceSchema,
} from 'src/models/UnderlyingService/schema';
import type { ExportMetadataInput } from 'src/models/ExportMetadata/schema';
import { requireBrowserStorage } from 'src/utils/storage';

/** Storage key used for browser persistence. */
export const MITSI_STORAGE_KEY = 'mitsi-assessment';

/** Upper bound accepted for an imported assessment file (100 MB). */
export const MAX_IMPORT_BYTES = 100 * 1024 * 1024;

export type DatacenterDeletionBlock = { hardwareRowCount: number };

export type RemoveDatacenterResult =
    | { removed: true }
    | { removed: false; reason: 'not_found' }
    | { removed: false; reason: 'in_use'; usage: DatacenterDeletionBlock };

/** Browser persistence metadata stays separate from the exported assessment. */
const StoredDraftSchema = z.object({
    assessment: AssessmentShapeSchema,
    savedAt: z.number().int().min(0).max(8.64e15).nullable().catch(null),
});
type StoredDraft = z.infer<typeof StoredDraftSchema>;
type SaveStatus = 'idle' | 'failed' | 'unreadable';

function statusFor(requiredInputsAreValid: boolean, hasUserInput: boolean): BlockStatus {
    if (requiredInputsAreValid) return 'complete';
    if (hasUserInput) return 'partial';
    return 'not_started';
}

export const useSurveyDataStore = defineStore('surveyData', () => {
    const initial = createAssessmentDraft();
    const scope = ref<Scope>(initial.scope);
    const hardware = ref<HardwareItem[]>(initial.hardware);
    const monitoringPeriod = ref<MonitoringPeriod>({ ...initial.monitoringPeriod });
    const datacenters = ref<DatacenterDraft[]>(initial.datacenters);
    const includeSecondHandEmbodied = ref(initial.includeSecondHandEmbodied);
    const includeUnderlyingServices = ref(initial.includeUnderlyingServices);
    const underlyingServices = ref<UnderlyingService[]>(initial.underlyingServices);
    const savedAt = ref<number | null>(null);
    const exportedAt = ref<number | null>(null);
    const saveStatus = ref<SaveStatus>('idle');

    let lastSavedSnapshot = JSON.stringify(AssessmentShapeSchema.parse(initial));

    // ── Getters ──────────────────────────────────────────────────────────────
    const isScopeValid = computed<boolean>(
        () =>
            ScopeSchema.safeParse(scope.value).success &&
            datacenters.value.length > 0 &&
            datacenters.value.every(
                (dc) => DatacenterGeneralInfoSchema.safeParse(dc.generalInfo).success,
            ),
    );

    /** True when a hardware row carries every field needed for the totals. */
    const hardwareRowValid = (h: HardwareItem): boolean => HardwareItemSchema.safeParse(h).success;

    /** Count of hardware rows missing a mandatory value (reuses hardwareRowValid). */
    const missingMandatoryHardware = computed<number>(
        () => hardware.value.filter((h) => !hardwareRowValid(h)).length,
    );

    const hardwareRowsComplete = computed<boolean>(
        () => hardware.value.length > 0 && missingMandatoryHardware.value === 0,
    );
    /** Empty cleared inputs count as untouched; an explicit numeric zero counts as entered. */
    const energyStarted = computed(() => {
        const period = monitoringPeriod.value;
        return (
            period.unit !== initial.monitoringPeriod.unit ||
            period.value !== initial.monitoringPeriod.value ||
            period.comment.trim() !== '' ||
            datacenters.value.some((dc) =>
                Object.values(dc.energy).some(
                    (value) =>
                        value !== null &&
                        value !== undefined &&
                        (typeof value !== 'string' || value.trim() !== ''),
                ),
            )
        );
    });

    // Compare against separate defaults: editable refs must never mutate the baseline.
    const scopeDefaults = createAssessmentDraft().scope;
    const scopeHasUserInput = computed(() => {
        const current = scope.value;
        const fu = current.functionalUnit;
        const defaultFu = scopeDefaults.functionalUnit;
        return (
            current.organizationName !== scopeDefaults.organizationName ||
            current.assessors !== scopeDefaults.assessors ||
            current.serviceName !== scopeDefaults.serviceName ||
            current.function !== scopeDefaults.function ||
            current.lifespanYears !== scopeDefaults.lifespanYears ||
            fu.timeUnit !== defaultFu.timeUnit ||
            fu.usageDuration !== defaultFu.usageDuration ||
            fu.resourceCount !== defaultFu.resourceCount ||
            fu.resourceType !== defaultFu.resourceType ||
            current.includedItems.length > 0 ||
            current.excludedItems.length > 0 ||
            datacenters.value.length > 0
        );
    });
    const hardwareHasUserInput = computed(() => hardware.value.length > 0);
    const hasUserInput = computed(
        () =>
            scopeHasUserInput.value ||
            hardwareHasUserInput.value ||
            energyStarted.value ||
            includeSecondHandEmbodied.value !== initial.includeSecondHandEmbodied ||
            includeUnderlyingServices.value !== initial.includeUnderlyingServices ||
            underlyingServices.value.length > 0,
    );

    const energyInputsValid = computed(
        () =>
            isScopeValid.value &&
            MonitoringPeriodSchema.safeParse(monitoringPeriod.value).success &&
            datacenters.value.every((dc) => DatacenterEnergySchema.safeParse(dc.energy).success),
    );

    /** True when energy has been started or has datacenters, but some inputs are still missing */
    const hasIncompleteEnergy = computed<boolean>(
        () =>
            datacenters.value.length > 0 &&
            (!MonitoringPeriodSchema.safeParse(monitoringPeriod.value).success ||
                datacenters.value.some(
                    (dc) => !DatacenterEnergySchema.safeParse(dc.energy).success,
                )),
    );

    // ── Scope progress ("x/3") ───────────────────────────
    const scopeCompletedStepCount = computed<number>(() => {
        const step1 = ScopeSchema.pick({
            organizationName: true,
            assessors: true,
            serviceName: true,
            function: true,
        }).safeParse(scope.value).success;

        const step2 = ScopeSchema.shape.functionalUnit.safeParse(
            scope.value.functionalUnit,
        ).success;

        const step3 =
            datacenters.value.length > 0 &&
            datacenters.value.every(
                (dc) => DatacenterGeneralInfoSchema.safeParse(dc.generalInfo).success,
            ) &&
            [...scope.value.includedItems, ...scope.value.excludedItems].every(
                (item) => BoundaryItemSchema.safeParse(item).success,
            );

        return [step1, step2, step3].filter((x) => x === true).length;
    });

    const scopeStatus = computed(() => statusFor(isScopeValid.value, scopeHasUserInput.value));
    const hardwareInventoryStatus = computed(() =>
        statusFor(isScopeValid.value && hardwareRowsComplete.value, hardwareHasUserInput.value),
    );
    const energyConsumptionStatus = computed(() =>
        statusFor(energyInputsValid.value, energyStarted.value),
    );
    const resultsStatus = computed(() =>
        statusFor(
            scopeStatus.value === 'complete' &&
                hardwareInventoryStatus.value === 'complete' &&
                energyConsumptionStatus.value === 'complete' &&
                (!includeUnderlyingServices.value ||
                    underlyingServices.value.every(
                        (service) => UnderlyingServiceSchema.safeParse(service).success,
                    )),
            hasUserInput.value,
        ),
    );

    // ── Persistence (client-side, Quasar LocalStorage) ───────────────────────
    function loadFromStorage(): void {
        try {
            const raw: unknown = LocalStorage.getItem(MITSI_STORAGE_KEY);
            if (raw === null) return;

            const stored = StoredDraftSchema.parse(raw);
            applyState(stored.assessment);
            lastSavedSnapshot = JSON.stringify(stored.assessment);
            savedAt.value = stored.savedAt;
            saveStatus.value = 'idle';
        } catch {
            saveStatus.value = 'unreadable';
        }
    }

    function persistDraft(draft: AssessmentDraft, skipUnchanged = false): void {
        const assessment = AssessmentShapeSchema.parse(draft);
        const snapshot = JSON.stringify(assessment);
        if (skipUnchanged && snapshot === lastSavedSnapshot) return;

        requireBrowserStorage();
        const timestamp = Date.now();
        LocalStorage.set(MITSI_STORAGE_KEY, {
            assessment,
            savedAt: timestamp,
        } satisfies StoredDraft);
        lastSavedSnapshot = snapshot;
        savedAt.value = timestamp;
        saveStatus.value = 'idle';
    }

    function saveCurrentDraft(skipUnchanged: boolean): boolean {
        try {
            persistDraft(buildState(), skipUnchanged);
            return true;
        } catch {
            markSaveFailed();
            return false;
        }
    }

    function saveToStorage(): boolean {
        return saveCurrentDraft(false);
    }

    function autosave(): void {
        if (saveStatus.value !== 'unreadable') saveCurrentDraft(true);
    }

    function markSaveFailed(): void {
        if (saveStatus.value !== 'unreadable') saveStatus.value = 'failed';
    }

    function reset(): void {
        try {
            requireBrowserStorage();
            LocalStorage.remove(MITSI_STORAGE_KEY);
        } catch {
            markSaveFailed();
            return;
        }
        const draft = createAssessmentDraft();
        applyState(draft);
        lastSavedSnapshot = JSON.stringify(AssessmentShapeSchema.parse(draft));
        savedAt.value = null;
        exportedAt.value = null;
        saveStatus.value = 'idle';
    }

    // ── Import / export (versioned JSON) ─────────────────────────────────────
    function exportJson(metadata: ExportMetadataInput): string {
        const state = AssessmentAnswersSchema.parse({
            metadata: {
                ...metadata,
                exportedAt: new Date().toISOString(),
            },
            ...buildState(),
        });
        const json = JSON.stringify(state, null, 2);
        exportedAt.value = Date.now();
        return json;
    }

    function importJson(json: string): boolean {
        if (json.length > MAX_IMPORT_BYTES) return false;
        try {
            const parsed = AssessmentAnswersSchema.safeParse(JSON.parse(json));
            if (!parsed.success) return false;
            persistDraft(parsed.data);
            applyState(parsed.data);
            return true;
        } catch {
            return false;
        }
    }
    /** True when the current draft holds no survey data; delegates to the pure model helper. */
    const isEmpty = computed<boolean>(() => isStateEmpty(buildState()));

    // ── Datacenter lifecycle ─────────────────────────────────────────────────
    function getDatacenterDeletionBlock(id: string): DatacenterDeletionBlock | null {
        const hardwareRowCount = hardware.value.filter((row) => row.datacenterId === id).length;
        return hardwareRowCount > 0 ? { hardwareRowCount } : null;
    }

    function removeDatacenter(id: string): RemoveDatacenterResult {
        const index = datacenters.value.findIndex((dc) => dc.id === id);
        if (index === -1) return { removed: false, reason: 'not_found' };
        const usage = getDatacenterDeletionBlock(id);
        if (usage) return { removed: false, reason: 'in_use', usage };
        datacenters.value.splice(index, 1);
        return { removed: true };
    }

    function clearDatacenterEnergy(id: string): boolean {
        const dc = datacenters.value.find((dc) => dc.id === id);
        if (!dc) return false;
        dc.energy = DatacenterEnergyAnswersSchema.parse({});
        return true;
    }

    function addDatacenter(): string {
        const dc = DatacenterAnswersSchema.parse({ id: crypto.randomUUID() });
        datacenters.value.push(dc);
        return dc.id;
    }

    /** Appends a blank hardware row and returns it so the caller can open it. */
    function addHardwareItem(): HardwareItem {
        const item = reactive(HardwareItemAnswersSchema.parse({ id: crypto.randomUUID() }));
        hardware.value.push(item);
        return item;
    }

    /** Creates a blank included/excluded boundary row (fresh uuid). */
    function addBoundaryItem(which: 'included' | 'excluded'): void {
        const item = BoundaryItemAnswersSchema.parse({ id: crypto.randomUUID() });
        if (which === 'included') scope.value.includedItems.push(item);
        else scope.value.excludedItems.push(item);
    }

    // ── Internal helpers ─────────────────────────────────────────────────────
    function buildState(): AssessmentDraft {
        return {
            schemaVersion: MITSI_SCHEMA_VERSION,
            scope: scope.value,
            hardware: hardware.value,
            monitoringPeriod: monitoringPeriod.value,
            datacenters: datacenters.value,
            includeSecondHandEmbodied: includeSecondHandEmbodied.value,
            includeUnderlyingServices: includeUnderlyingServices.value,
            underlyingServices: underlyingServices.value,
        };
    }

    /** Applies a validated assessment to the editable refs. */
    function applyState(state: AssessmentDraft): void {
        scope.value = state.scope;
        hardware.value = state.hardware;
        monitoringPeriod.value = state.monitoringPeriod;
        datacenters.value = state.datacenters;
        includeSecondHandEmbodied.value = state.includeSecondHandEmbodied;
        includeUnderlyingServices.value = state.includeUnderlyingServices;
        underlyingServices.value = state.underlyingServices;
    }

    return {
        scope,
        hardware,
        monitoringPeriod,
        datacenters,
        includeSecondHandEmbodied,
        includeUnderlyingServices,
        underlyingServices,
        savedAt,
        exportedAt,
        saveStatus,
        isScopeValid,
        missingMandatoryHardware,
        scopeCompletedStepCount,
        scopeStatus,
        hardwareInventoryStatus,
        energyConsumptionStatus,
        hasIncompleteEnergy,
        resultsStatus,
        loadFromStorage,
        saveToStorage,
        autosave,
        reset,
        exportJson,
        importJson,
        getDatacenterDeletionBlock,
        removeDatacenter,
        clearDatacenterEnergy,
        addDatacenter,
        addBoundaryItem,
        addHardwareItem,
        isEmpty,
    };
});
