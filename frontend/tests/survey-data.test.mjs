import assert from 'node:assert/strict';
import { beforeEach, afterEach, mock, test } from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { LocalStorage } from 'quasar';
import { useSurveyDataStore, MITSI_STORAGE_KEY } from '../src/stores/surveyData.ts';

import { BoundaryItemAnswersSchema, ScopeAnswersSchema } from '../src/models/Scope/schema.ts';
import { DatacenterEnergyAnswersSchema } from '../src/models/Datacenter/schema.ts';
import { HardwareItemAnswersSchema } from '../src/models/HardwareItem/schema.ts';
import { AssessmentAnswersSchema, MITSI_SCHEMA_VERSION } from '../src/models/MitsiState/schema.ts';
import { UnderlyingServiceAnswersSchema } from '../src/models/UnderlyingService/schema.ts';

import {
    defaultExportMetadata,
    setupScope,
    validEnergy,
    validHardware,
    withoutMetadata,
} from './helpers/survey-fixtures.mjs';

let stored;
beforeEach(() => {
    stored = new Map();
    setActivePinia(createPinia());
    mock.method(LocalStorage, 'set', (key, value) => stored.set(key, JSON.stringify(value)));
    mock.method(LocalStorage, 'getItem', (key) =>
        stored.has(key) ? JSON.parse(stored.get(key)) : null,
    );
    mock.method(LocalStorage, 'remove', (key) => stored.delete(key));
});
afterEach(() => mock.restoreAll());

test('save and export omit stale capacity totals while preserving source measurements', () => {
    const store = useSurveyDataStore();
    const hardware = {
        ...validHardware(),
        memoryQuantity: 4,
        memorySizeGb: 16,
        storageQuantity: 2,
        storageSize: 1000,
    };
    store.hardware.push({ ...hardware, memoryTotalGb: 999, storageTotal: 999 });

    assert.equal(store.saveToStorage(), true);
    const saved = JSON.parse(stored.get(MITSI_STORAGE_KEY)).assessment;
    const exported = JSON.parse(store.exportJson(defaultExportMetadata()));
    for (const assessment of [saved, exported]) {
        assert.equal(assessment.schemaVersion, MITSI_SCHEMA_VERSION);
        assert.deepEqual(assessment.hardware, [hardware]);
    }
});

test('blank and partially edited assessments survive save and reload, including unassigned rows', () => {
    const store = useSurveyDataStore();
    assert.equal(store.saveToStorage(), true);
    store.addDatacenter();
    store.addBoundaryItem('included');
    store.addHardwareItem();
    store.scope.organizationName = 'EPFL';
    assert.equal(store.saveToStorage(), true);
    const snapshot = store.exportJson(defaultExportMetadata());
    setActivePinia(createPinia());
    const restored = useSurveyDataStore();
    restored.loadFromStorage();
    // exportedAt is stamped per call, so compare the assessment payload without it.
    const { metadata: firstMetadata, ...stateSnapshot } = JSON.parse(snapshot);
    const { metadata: secondMetadata, ...restoredSnapshot } = JSON.parse(
        restored.exportJson(defaultExportMetadata()),
    );
    assert.deepEqual(restoredSnapshot, stateSnapshot);
    assert.equal(firstMetadata.exportedBy, 'Test Assessor');
    assert.equal(secondMetadata.exportedBy, 'Test Assessor');
    assert.match(firstMetadata.exportedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(restored.hardware.length, 1);
    assert.equal(restored.datacenters.length, 1);
    assert.equal(restored.scope.includedItems.length, 1);
    assert.equal(restored.isScopeValid, false);
});

test('imported missing or blank energy text survives saving, export and reload', () => {
    for (const field of [
        'comment',
        'location',
        'locationComment',
        'carbonIntensityComment',
        'energyComment',
    ]) {
        for (const value of [undefined, '', '   ']) {
            const store = useSurveyDataStore(createPinia());
            setupScope(store);
            store.hardware.push(validHardware());
            Object.assign(store.datacenters[0].energy, validEnergy());
            const assessment = JSON.parse(store.exportJson(defaultExportMetadata()));
            assessment.datacenters[0].energy[field] = value;

            assert.equal(store.importJson(JSON.stringify(assessment)), true, field);
            const importedSavedAt = store.savedAt;
            const restored = useSurveyDataStore(createPinia());
            restored.loadFromStorage();
            assert.equal(restored.scope.serviceName, 'Service');
            assert.equal(restored.hardware.length, 1);
            assert.equal(restored.datacenters[0].energy[field], '');
            assert.equal(restored.savedAt, importedSavedAt);
            assert.equal(restored.saveToStorage(), true);
            assert.deepEqual(
                withoutMetadata(JSON.parse(restored.exportJson(defaultExportMetadata()))),
                withoutMetadata(JSON.parse(store.exportJson(defaultExportMetadata()))),
            );
        }
    }
});

test('energy completion accepts blank text while still requiring measurements', () => {
    const store = useSurveyDataStore();
    setupScope(store);
    store.hardware.push(validHardware());
    Object.assign(store.datacenters[0].energy, {
        carbonIntensity: 0,
        energyConsumption: 0,
    });
    assert.equal(store.energyConsumptionStatus, 'complete');
    assert.equal(store.resultsStatus, 'complete');
    store.datacenters[0].energy.energyConsumption = null;
    assert.equal(store.energyConsumptionStatus, 'partial');
    assert.equal(store.resultsStatus, 'partial');
});

test('save timestamps survive reload and only advance on successful persistence', () => {
    let now = 1_790_000_000_000;
    mock.method(Date, 'now', () => now);
    const store = useSurveyDataStore();
    store.loadFromStorage();
    assert.equal(store.savedAt, null);
    assert.equal(store.saveToStorage(), true);
    const firstSavedAt = now;
    assert.equal(store.savedAt, firstSavedAt);
    // Storage holds the assessment only; export metadata is never persisted with it.
    const exportedState = withoutMetadata(JSON.parse(store.exportJson(defaultExportMetadata())));
    assert.deepEqual(JSON.parse(stored.get(MITSI_STORAGE_KEY)), {
        assessment: exportedState,
        savedAt: firstSavedAt,
    });

    now += 60_000;
    store.scope.organizationName = 'Edited';
    const exported = JSON.parse(store.exportJson(defaultExportMetadata()));
    assert.equal('savedAt' in exported, false);
    assert.equal('assessment' in exported, false);
    assert.equal(exported.metadata.exportedBy, 'Test Assessor');
    assert.equal(store.savedAt, firstSavedAt);
    assert.equal(JSON.parse(stored.get(MITSI_STORAGE_KEY)).savedAt, firstSavedAt);

    setActivePinia(createPinia());
    const restored = useSurveyDataStore();
    restored.loadFromStorage();
    assert.equal(restored.savedAt, firstSavedAt);
    assert.equal(restored.scope.organizationName, '');
    assert.equal(restored.saveToStorage(), true);
    assert.equal(restored.savedAt, now);
    assert.equal(JSON.parse(stored.get(MITSI_STORAGE_KEY)).savedAt, now);
});

test('import persists its local save time and restores it on reload', () => {
    const now = 1_790_000_000_000;
    mock.method(Date, 'now', () => now);
    const store = useSurveyDataStore();
    const assessment = AssessmentAnswersSchema.parse({
        schemaVersion: MITSI_SCHEMA_VERSION,
        scope: { organizationName: 'Imported' },
    });
    assert.equal(store.importJson(JSON.stringify({ ...assessment, savedAt: 123 })), true);
    assert.equal(store.savedAt, now);
    assert.deepEqual(JSON.parse(stored.get(MITSI_STORAGE_KEY)), { assessment, savedAt: now });
    setActivePinia(createPinia());
    const restored = useSurveyDataStore();
    restored.loadFromStorage();
    assert.equal(restored.savedAt, now);
    assert.equal(restored.scope.organizationName, 'Imported');
});

test('missing or invalid timestamp metadata does not discard valid assessments', () => {
    const assessment = AssessmentAnswersSchema.parse({
        schemaVersion: MITSI_SCHEMA_VERSION,
        scope: { organizationName: 'Keep me' },
    });
    const store = useSurveyDataStore();
    for (const savedAt of [undefined, null, '123', -1, 1.5, {}, 8_640_000_000_000_001]) {
        const json = JSON.stringify({ assessment, savedAt });
        stored.set(MITSI_STORAGE_KEY, json);
        store.savedAt = 123;
        store.scope.organizationName = '';
        store.loadFromStorage();
        assert.equal(store.savedAt, null);
        assert.equal(store.scope.organizationName, 'Keep me');
        assert.equal(stored.get(MITSI_STORAGE_KEY), json);
    }
    stored.set(MITSI_STORAGE_KEY, JSON.stringify({ assessment, savedAt: 0 }));
    store.loadFromStorage();
    assert.equal(store.savedAt, 0);
});

test('hardware creation uses draft defaults and gives each row its own id', () => {
    const store = useSurveyDataStore();
    store.addHardwareItem();
    store.addHardwareItem();
    const [first, second] = store.hardware;
    assert.ok(first.id);
    assert.ok(second.id);
    assert.notEqual(first.id, second.id);
    for (const row of store.hardware) {
        assert.deepEqual({ ...row, id: '' }, HardwareItemAnswersSchema.parse({}));
    }
    first.name = 'Edited';
    assert.equal(second.name, '');
});

test('browser drafts round-trip invalid answers while JSON import and export reject them', () => {
    const store = useSurveyDataStore();
    setupScope(store);
    store.hardware.push(validHardware());
    store.exportJson(defaultExportMetadata());
    const exportedAt = store.exportedAt;
    const hardware = store.hardware[0];
    hardware.quantity = 0;
    hardware.cpuQuantity = 0.5;
    hardware.category = 'unsupported';
    hardware.impactManufacturing = 'abc';
    store.datacenters[0].energy.energyConsumption = -1;
    store.datacenters[0].energy.location = '  Lausanne  ';
    assert.equal(store.saveToStorage(), true);
    const snapshot = stored.get(MITSI_STORAGE_KEY);
    assert.throws(() => store.exportJson(defaultExportMetadata()));
    assert.equal(store.exportedAt, exportedAt);

    const restored = useSurveyDataStore(createPinia());
    restored.loadFromStorage();
    assert.deepEqual(restored.hardware[0], hardware);
    assert.deepEqual(restored.datacenters[0].energy, store.datacenters[0].energy);
    assert.equal(restored.missingMandatoryHardware, 1);
    assert.equal(restored.energyConsumptionStatus, 'partial');
    assert.equal(restored.importJson(JSON.stringify(JSON.parse(snapshot).assessment)), false);
    assert.equal(stored.get(MITSI_STORAGE_KEY), snapshot);
});

test('storage failures return false and do not mark the assessment saved', () => {
    const store = useSurveyDataStore();
    assert.equal(store.saveToStorage(), true);
    const savedAt = store.savedAt;
    const previous = stored.get(MITSI_STORAGE_KEY);
    mock.method(LocalStorage, 'set', () => {
        throw new Error('Storage full');
    });
    store.scope.organizationName = 'Edited';
    assert.equal(store.saveToStorage(), false);
    assert.equal(store.savedAt, savedAt);
    assert.equal(stored.get(MITSI_STORAGE_KEY), previous);
    // persistDraft is attempted inside the import, so the blocked write surfaces
    // as a failed import even though the file itself parses.
    assert.equal(store.importJson(JSON.stringify({ schemaVersion: MITSI_SCHEMA_VERSION })), false);
    assert.equal(store.scope.organizationName, 'Edited');
    assert.equal(store.savedAt, savedAt);
    assert.equal(stored.get(MITSI_STORAGE_KEY), previous);
});

test('browser save preserves cleared numerics and JSON export normalizes them', () => {
    const store = useSurveyDataStore();
    store.scope.lifespanYears = '';
    store.hardware.push({ ...validHardware(), quantity: null });
    store.addDatacenter();
    store.datacenters[0].energy.pue = '';
    store.datacenters[0].energy.energyConsumption = '';
    assert.equal(store.saveToStorage(), true);
    const snapshot = JSON.parse(store.exportJson(defaultExportMetadata()));
    assert.equal(snapshot.metadata.exportedBy, 'Test Assessor');
    assert.equal(snapshot.scope.lifespanYears, null);
    assert.equal(snapshot.hardware[0].quantity, null);
    assert.equal(snapshot.datacenters[0].energy.pue, null);
    const storedAssessment = JSON.parse(stored.get(MITSI_STORAGE_KEY)).assessment;
    assert.equal(storedAssessment.scope.lifespanYears, '');
    assert.equal(storedAssessment.hardware[0].quantity, null);
    assert.equal(storedAssessment.datacenters[0].energy.pue, '');
    assert.equal(storedAssessment.datacenters[0].energy.energyConsumption, '');
    assert.equal('metadata' in storedAssessment, false);
});

test('imports reject invalid values and future versions without changing state or storage', () => {
    const store = useSurveyDataStore();
    store.scope.organizationName = 'Keep me';
    store.saveToStorage();
    const previous = stored.get(MITSI_STORAGE_KEY);
    const savedAt = store.savedAt;
    for (const input of [
        '{',
        JSON.stringify({ schemaVersion: MITSI_SCHEMA_VERSION, hardware: [{ quantity: -1 }] }),
        '{}',
        JSON.stringify({ schemaVersion: MITSI_SCHEMA_VERSION - 1 }),
        JSON.stringify({ schemaVersion: MITSI_SCHEMA_VERSION + 1 }),
    ]) {
        assert.equal(store.importJson(input), false);
        assert.equal(store.scope.organizationName, 'Keep me');
        assert.equal(stored.get(MITSI_STORAGE_KEY), previous);
        assert.equal(store.savedAt, savedAt);
    }
});

test('load and import keep every hardware row, including unknown and unassigned references', () => {
    const store = useSurveyDataStore();
    setupScope(store);
    store.hardware.push(
        validHardware(),
        HardwareItemAnswersSchema.parse({ id: 'blank' }),
        HardwareItemAnswersSchema.parse({ id: 'orphan', datacenterId: 'unknown' }),
    );
    assert.equal(store.saveToStorage(), true);
    assert.equal(JSON.parse(store.exportJson(defaultExportMetadata())).hardware.length, 3);
    assert.equal(store.importJson(store.exportJson(defaultExportMetadata())), true);
    // References are never silently filtered, so all three rows survive the round trip.
    assert.deepEqual(
        store.hardware.map((row) => row.id),
        ['h1', 'blank', 'orphan'],
    );
});

test('completion validates all canonical scope and hardware fields', () => {
    const store = useSurveyDataStore();
    setupScope(store);
    store.hardware.push(validHardware());
    assert.equal(store.isScopeValid, true);
    assert.equal(store.hardwareInventoryStatus, 'complete');
    store.scope.assessors = '';
    assert.equal(store.isScopeValid, false);
    store.scope.assessors = 'Assessor';
    store.scope.includedItems.push(BoundaryItemAnswersSchema.parse({}));
    assert.equal(store.isScopeValid, false);
    store.scope.includedItems = [];
    store.scope.functionalUnit.resourceCount = 0;
    assert.equal(store.isScopeValid, false);
    store.scope.functionalUnit.resourceCount = 1;
    store.scope.lifespanYears = 0;
    assert.equal(store.isScopeValid, false);
    store.scope.lifespanYears = 1;
    for (const patch of [{ quantity: 0 }, { quantity: 1.5 }, { cpuQuantity: -1 }]) {
        store.hardware[0] = { ...validHardware(), ...patch };
        assert.equal(store.hardwareInventoryStatus, 'partial');
        assert.equal(store.missingMandatoryHardware, 1);
    }
    // The manufacturing-only impact is optional and never blocks completion.
    store.hardware[0] = { ...validHardware(), impactManufacturing: undefined };
    assert.equal(store.hardwareInventoryStatus, 'complete');
    assert.equal(store.missingMandatoryHardware, 0);
});

test('energy and results completion require a valid monitoring period and optional PUE', () => {
    const store = useSurveyDataStore();
    setupScope(store);
    store.datacenters[0].energy = DatacenterEnergyAnswersSchema.parse(
        validEnergy({ carbonIntensity: 1, energyConsumption: 0 }),
    );
    assert.equal(store.energyConsumptionStatus, 'complete');
    assert.equal(store.resultsStatus, 'partial');
    for (const patch of [{ value: 0.5 }, { unit: 'unknown' }]) {
        store.monitoringPeriod = { value: 1, unit: 'day', comment: '', ...patch };
        assert.equal(store.energyConsumptionStatus, 'partial');
        assert.equal(store.resultsStatus, 'partial');
    }
    store.monitoringPeriod = { value: 1, unit: 'day', comment: '' };
    store.datacenters[0].energy.pue = -1;
    assert.equal(store.energyConsumptionStatus, 'partial');
    store.datacenters[0].energy.pue = '';
    assert.equal(store.energyConsumptionStatus, 'complete');
    store.datacenters[0].energy.carbonIntensity = 0;
    assert.equal(store.energyConsumptionStatus, 'complete');
});

test('datacenter lifecycle owns energy and checks current hardware references', () => {
    const store = useSurveyDataStore();
    const a = store.addDatacenter();
    const b = store.addDatacenter();
    assert.notEqual(a, b);
    const first = store.datacenters[0];
    first.generalInfo.name = 'A';
    first.energy.energyConsumption = 42;
    assert.equal(store.datacenters[1].energy.energyConsumption, null);
    assert.equal(store.getDatacenterDeletionBlock(a), null);
    store.hardware.push({ ...validHardware(), datacenterId: a });
    assert.deepEqual(store.removeDatacenter(a), {
        removed: false,
        reason: 'in_use',
        usage: { hardwareRowCount: 1 },
    });
    assert.equal(first.energy.energyConsumption, 42);
    assert.equal(store.clearDatacenterEnergy(a), true);
    assert.equal(first.generalInfo.name, 'A');
    assert.equal(first.id, a);
    assert.equal(first.energy.energyConsumption, null);
    assert.equal(store.datacenters.length, 2);
    first.energy.comment = 'Owned energy data';
    store.hardware[0].datacenterId = b;
    assert.deepEqual(store.removeDatacenter(a), { removed: true });
    assert.deepEqual(
        store.datacenters.map((dc) => dc.id),
        [b],
    );
    assert.equal(store.clearDatacenterEnergy('missing'), false);
    assert.deepEqual(store.removeDatacenter('missing'), { removed: false, reason: 'not_found' });
    assert.equal(store.getDatacenterDeletionBlock('missing'), null);
});

test('unsupported stored versions are ignored without modifying state or storage', () => {
    const store = useSurveyDataStore();
    store.scope.organizationName = 'Keep me';
    for (const raw of [
        {},
        { schemaVersion: 3 },
        { schemaVersion: 4 },
        { schemaVersion: MITSI_SCHEMA_VERSION + 1 },
        { assessment: { schemaVersion: 3 }, savedAt: 123 },
        { assessment: { schemaVersion: 4 }, savedAt: 123 },
        { assessment: { schemaVersion: MITSI_SCHEMA_VERSION + 1 }, savedAt: 123 },
    ]) {
        const json = JSON.stringify(raw);
        stored.set(MITSI_STORAGE_KEY, json);
        store.loadFromStorage();
        assert.equal(store.scope.organizationName, 'Keep me');
        assert.equal(stored.get(MITSI_STORAGE_KEY), json);
    }
});

test('autosave writes invalid edits immediately and skips unchanged drafts', () => {
    const initial = useSurveyDataStore();
    initial.addHardwareItem();
    assert.equal(initial.saveToStorage(), true);
    const before = stored.get(MITSI_STORAGE_KEY);
    const store = useSurveyDataStore(createPinia());
    store.loadFromStorage();
    store.autosave();
    assert.equal(LocalStorage.set.mock.callCount(), 1);
    assert.equal(stored.get(MITSI_STORAGE_KEY), before);

    store.hardware[0].quantity = 0;
    store.hardware[0].impactManufacturing = 'abc';
    assert.equal(LocalStorage.set.mock.callCount(), 1);
    store.autosave();
    assert.equal(LocalStorage.set.mock.callCount(), 2);
    assert.equal(store.saveStatus, 'idle');
    store.autosave();
    assert.equal(LocalStorage.set.mock.callCount(), 2);

    const restored = useSurveyDataStore(createPinia());
    restored.loadFromStorage();
    assert.equal(restored.hardware[0].quantity, 0);
    assert.equal(restored.hardware[0].impactManufacturing, 'abc');
});

test('initial defaults, manual Save, import, and reset establish the autosave baseline', () => {
    const store = useSurveyDataStore();
    store.loadFromStorage();
    store.autosave();
    assert.equal(LocalStorage.set.mock.callCount(), 0);

    store.scope.lifespanYears = 0;
    store.autosave();
    assert.equal(JSON.parse(stored.get(MITSI_STORAGE_KEY)).assessment.scope.lifespanYears, 0);
    assert.equal(store.saveToStorage(), true);
    store.autosave();
    assert.equal(LocalStorage.set.mock.callCount(), 2);

    store.scope.lifespanYears = -1;
    assert.equal(store.importJson(JSON.stringify({ schemaVersion: MITSI_SCHEMA_VERSION })), true);
    store.autosave();
    assert.equal(store.scope.lifespanYears, null);
    assert.equal(LocalStorage.set.mock.callCount(), 3);

    store.scope.lifespanYears = -2;
    store.reset();
    store.autosave();
    assert.equal(store.scope.lifespanYears, null);
    assert.equal(LocalStorage.set.mock.callCount(), 3);
    assert.equal(stored.has(MITSI_STORAGE_KEY), false);
    assert.equal(store.savedAt, null);
});

test('autosave preserves unreadable storage and reports failed writes until retry', () => {
    const malformed = JSON.stringify({ assessment: { schemaVersion: MITSI_SCHEMA_VERSION } });
    stored.set(MITSI_STORAGE_KEY, malformed);
    const store = useSurveyDataStore();
    store.loadFromStorage();
    store.scope.lifespanYears = 0;
    store.autosave();
    assert.equal(store.saveStatus, 'unreadable');
    assert.equal(stored.get(MITSI_STORAGE_KEY), malformed);

    assert.equal(store.saveToStorage(), true);
    const before = stored.get(MITSI_STORAGE_KEY);
    const savedAt = store.savedAt;
    const originalSet = LocalStorage.set;
    let failWrite = true;
    mock.method(LocalStorage, 'set', (key, value) => {
        if (failWrite) throw new Error('Storage full');
        originalSet(key, value);
    });
    store.scope.lifespanYears = 0.5;
    store.autosave();
    assert.equal(store.saveStatus, 'failed');
    assert.equal(store.savedAt, savedAt);
    assert.equal(store.scope.lifespanYears, 0.5);
    assert.equal(stored.get(MITSI_STORAGE_KEY), before);

    failWrite = false;
    store.autosave();
    assert.equal(store.saveStatus, 'idle');
    assert.equal(JSON.parse(stored.get(MITSI_STORAGE_KEY)).assessment.scope.lifespanYears, 0.5);
});

test('fresh and saved defaults have no progress and never instantiate the results store', () => {
    const pinia = createPinia();
    const data = useSurveyDataStore(pinia);
    const statuses = () => [
        data.scopeStatus,
        data.hardwareInventoryStatus,
        data.energyConsumptionStatus,
        data.resultsStatus,
    ];
    assert.deepEqual(statuses(), Array(4).fill('not_started'));
    data.saveToStorage();
    data.exportJson(defaultExportMetadata());
    data.loadFromStorage();
    assert.deepEqual(statuses(), Array(4).fill('not_started'));
    data.scope.organizationName = 'EPFL';
    assert.equal(data.scopeStatus, 'partial');
    assert.equal(data.resultsStatus, 'partial');
    data.scope.organizationName = '';
    assert.deepEqual(statuses(), Array(4).fill('not_started'));
    assert.deepEqual(Object.keys(pinia.state.value), ['surveyData']);
});

test('each scope input marks current progress and restoring defaults clears it', () => {
    const data = useSurveyDataStore();
    const edits = [
        (scope) => {
            scope.organizationName = 'EPFL';
        },
        (scope) => {
            scope.assessors = 'Assessor';
        },
        (scope) => {
            scope.serviceName = 'Service';
        },
        (scope) => {
            scope.function = 'Research';
        },
        (scope) => {
            scope.lifespanYears = 2;
        },
        (scope) => {
            scope.functionalUnit.timeUnit = 'day';
        },
        (scope) => {
            scope.functionalUnit.usageDuration = 2;
        },
        (scope) => {
            scope.functionalUnit.resourceCount = 2;
        },
        (scope) => {
            scope.functionalUnit.resourceType = 'CPU';
        },
        (scope) => {
            scope.includedItems.push(BoundaryItemAnswersSchema.parse({}));
        },
        (scope) => {
            scope.excludedItems.push(BoundaryItemAnswersSchema.parse({}));
        },
    ];
    for (const edit of edits) {
        edit(data.scope);
        assert.equal(data.scopeStatus, 'partial');
        assert.equal(data.resultsStatus, 'partial');
        data.scope = ScopeAnswersSchema.parse({});
        assert.equal(data.scopeStatus, 'not_started');
        assert.equal(data.resultsStatus, 'not_started');
    }
    const id = data.addDatacenter();
    assert.equal(data.scopeStatus, 'partial');
    assert.equal(data.energyConsumptionStatus, 'not_started');
    data.removeDatacenter(id);
    assert.equal(data.scopeStatus, 'not_started');
});

test('section statuses follow input validity, invalidation, clearing, and reset', () => {
    const data = useSurveyDataStore();
    data.addHardwareItem();
    assert.equal(data.hardwareInventoryStatus, 'partial');
    assert.equal(data.resultsStatus, 'partial');
    data.hardware = [];
    assert.equal(data.hardwareInventoryStatus, 'not_started');
    assert.equal(data.resultsStatus, 'not_started');

    setupScope(data);
    data.hardware = [validHardware()];
    data.datacenters[0].energy = DatacenterEnergyAnswersSchema.parse(
        validEnergy({ carbonIntensity: 100, energyConsumption: 0 }),
    );
    assert.equal(data.scopeStatus, 'complete');
    assert.equal(data.hardwareInventoryStatus, 'complete');
    assert.equal(data.energyConsumptionStatus, 'complete');
    assert.equal(data.resultsStatus, 'complete');

    data.scope.assessors = '';
    assert.equal(data.scopeStatus, 'partial');
    assert.equal(data.hardwareInventoryStatus, 'partial');
    assert.equal(data.energyConsumptionStatus, 'partial');
    assert.equal(data.resultsStatus, 'partial');
    data.scope.assessors = 'Assessor';
    data.hardware[0].quantity = 0;
    assert.equal(data.hardwareInventoryStatus, 'partial');
    assert.equal(data.resultsStatus, 'partial');
    data.hardware[0].quantity = 1;
    assert.equal(data.resultsStatus, 'complete');

    data.monitoringPeriod.value = 0;
    assert.equal(data.energyConsumptionStatus, 'partial');
    data.monitoringPeriod.value = 1;
    assert.equal(data.resultsStatus, 'complete');
    data.clearDatacenterEnergy('dc1');
    data.monitoringPeriod.value = null;
    assert.equal(data.energyConsumptionStatus, 'not_started');
    assert.equal(data.resultsStatus, 'partial');
    data.datacenters[0].energy.energyConsumption = 0;
    assert.equal(data.energyConsumptionStatus, 'partial');
    for (const cleared of ['', null, undefined]) {
        data.datacenters[0].energy.energyConsumption = cleared;
        assert.equal(data.energyConsumptionStatus, 'not_started');
    }
    data.reset();
    assert.equal(data.scopeStatus, 'not_started');
    assert.equal(data.hardwareInventoryStatus, 'not_started');
    assert.equal(data.energyConsumptionStatus, 'not_started');
    assert.equal(data.resultsStatus, 'not_started');
});

test('results progress includes standalone energy inputs, settings, and underlying services', () => {
    const data = useSurveyDataStore();
    data.monitoringPeriod.comment = 'Measured';
    assert.equal(data.energyConsumptionStatus, 'partial');
    assert.equal(data.resultsStatus, 'partial');
    data.monitoringPeriod.comment = '';
    assert.equal(data.resultsStatus, 'not_started');
    for (const setting of ['includeSecondHandEmbodied', 'includeUnderlyingServices']) {
        data[setting] = true;
        assert.equal(data.resultsStatus, 'partial');
        data[setting] = false;
        assert.equal(data.resultsStatus, 'not_started');
    }
    data.underlyingServices.push(UnderlyingServiceAnswersSchema.parse({}));
    assert.equal(data.resultsStatus, 'partial');
    data.underlyingServices = [];
    assert.equal(data.resultsStatus, 'not_started');
});

test('every cleared numeric field stays empty through export, import, and storage reload', () => {
    for (const empty of ['', undefined, null]) {
        const data = useSurveyDataStore();
        data.reset();
        data.scope.lifespanYears = empty;
        data.scope.functionalUnit.usageDuration = empty;
        data.scope.functionalUnit.resourceCount = empty;
        data.monitoringPeriod.value = empty;
        data.addHardwareItem();
        const row = data.hardware[0];
        const fields = [
            'quantity',
            'impactManufacturingDistributionEol',
            'cpuQuantity',
            'gpuQuantity',
            'memoryQuantity',
            'memorySizeGb',
            'storageQuantity',
            'storageSize',
        ];
        for (const field of fields) row[field] = empty;
        row.rackUnit = empty;
        row.impactManufacturing = empty;
        data.addDatacenter();
        for (const field of ['pue', 'carbonIntensity', 'energyConsumption'])
            data.datacenters[0].energy[field] = empty;
        data.underlyingServices = [UnderlyingServiceAnswersSchema.parse({})];
        data.underlyingServices[0].co2EstimateKg = empty;
        assert.equal(data.saveToStorage(), empty !== undefined);
        if (empty === null) {
            const restored = useSurveyDataStore(createPinia());
            restored.loadFromStorage();
            assert.equal(restored.hardware[0].impactManufacturing, null);
        }
        const metadata = defaultExportMetadata({ exportedBy: 'Cleared Fields' });
        const json = data.exportJson(metadata);
        const snapshot = JSON.parse(json);
        assert.equal(snapshot.metadata.exportedBy, 'Cleared Fields');
        assert.equal(snapshot.scope.lifespanYears, null);
        assert.equal(snapshot.scope.functionalUnit.usageDuration, null);
        assert.equal(snapshot.scope.functionalUnit.resourceCount, null);
        assert.equal(snapshot.monitoringPeriod.value, null);
        for (const field of fields) assert.equal(snapshot.hardware[0][field], null, field);
        // Cleared optional numbers are absent in portable JSON.
        assert.equal('rackUnit' in snapshot.hardware[0], false);
        assert.equal('impactManufacturing' in snapshot.hardware[0], false);
        for (const field of ['pue', 'carbonIntensity', 'energyConsumption'])
            assert.equal(snapshot.datacenters[0].energy[field], null);
        assert.equal(snapshot.underlyingServices[0].co2EstimateKg, null);
        assert.equal(data.importJson(json), true);
        // Same metadata, same payload; only exportedAt is re-stamped on each call.
        const afterReimport = withoutMetadata(JSON.parse(data.exportJson(metadata)));
        const original = withoutMetadata(snapshot);
        assert.deepEqual(afterReimport, original);
        setActivePinia(createPinia());
        const restored = useSurveyDataStore();
        restored.loadFromStorage();
        const afterReload = withoutMetadata(JSON.parse(restored.exportJson(metadata)));
        assert.deepEqual(afterReload, original);
        assert.equal(restored.scopeStatus, 'partial');
        assert.equal(restored.resultsStatus, 'partial');
    }
});

test('explicit zero measurements survive saving and loading unchanged', () => {
    const data = useSurveyDataStore();
    setupScope(data);
    data.hardware = [{ ...validHardware(), rackUnit: 0 }];
    data.datacenters[0].energy = DatacenterEnergyAnswersSchema.parse(
        validEnergy({ carbonIntensity: 0, energyConsumption: 0, pue: 0 }),
    );
    data.includeUnderlyingServices = true;
    data.underlyingServices = [UnderlyingServiceAnswersSchema.parse({ co2EstimateKg: 0 })];
    assert.equal(data.resultsStatus, 'complete');
    assert.equal(data.saveToStorage(), true);
    const metadata = defaultExportMetadata({ exportedBy: 'Zero Measurements' });
    const json = data.exportJson(metadata);
    const snapshot = JSON.parse(json);
    assert.equal(snapshot.metadata.exportedBy, 'Zero Measurements');
    assert.equal(snapshot.hardware[0].impactManufacturingDistributionEol, 0);
    assert.equal(snapshot.hardware[0].rackUnit, 0);
    assert.equal(snapshot.datacenters[0].energy.pue, 0);
    assert.equal(snapshot.underlyingServices[0].co2EstimateKg, 0);
    assert.equal(data.importJson(json), true);
    // Same metadata, same payload; only exportedAt is re-stamped on each call.
    const afterReimport = withoutMetadata(JSON.parse(data.exportJson(metadata)));
    const original = withoutMetadata(snapshot);
    assert.deepEqual(afterReimport, original);
    setActivePinia(createPinia());
    const restored = useSurveyDataStore();
    restored.loadFromStorage();
    const afterReload = withoutMetadata(JSON.parse(restored.exportJson(metadata)));
    assert.deepEqual(afterReload, original);
    assert.equal(restored.resultsStatus, 'complete');
});
