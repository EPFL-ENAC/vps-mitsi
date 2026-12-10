import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    BoundaryItemAnswersSchema,
    ScopeAnswersSchema,
    ScopeSchema,
} from '../src/models/Scope/schema.ts';
import {
    DatacenterAnswersSchema,
    DatacenterGeneralInfoAnswersSchema,
    DatacenterGeneralInfoSchema,
    DatacenterEnergyAnswersSchema,
    DatacenterEnergySchema,
} from '../src/models/Datacenter/schema.ts';
import {
    FunctionalUnitAnswersSchema,
    FunctionalUnitSchema,
    ResourceTypeSchema,
} from '../src/models/FunctionalUnit/schema.ts';
import {
    HardwareCategorySchema,
    HardwareItemAnswersSchema,
    HardwareItemSchema,
} from '../src/models/HardwareItem/schema.ts';
import {
    MITSI_SCHEMA_VERSION,
    AssessmentAnswersSchema,
    AssessmentShapeSchema,
    CompleteAssessmentSchema,
    createAssessmentDraft,
} from '../src/models/MitsiState/schema.ts';
import { MonitoringPeriodAnswersSchema } from '../src/models/MonitoringPeriod/schema.ts';
import { UnderlyingServiceAnswersSchema } from '../src/models/UnderlyingService/schema.ts';
import { nullableNumber } from '../src/models/shared/schema.ts';
import { validEnergy, validHardware } from './helpers/survey-fixtures.mjs';

const jsonRoundTrip = (value) => JSON.parse(JSON.stringify(value));

test('canonical and draft hardware schemas strip derived capacity totals', () => {
    const hardware = {
        ...validHardware(),
        memoryQuantity: 4,
        memorySizeGb: 16,
        storageQuantity: 2,
        storageSize: 1000,
    };
    for (const schema of [HardwareItemSchema, HardwareItemAnswersSchema]) {
        assert.deepEqual(
            schema.parse({ ...hardware, memoryTotalGb: 999, storageTotal: 999 }),
            hardware,
        );
    }
});

test('hardware categories declare the custom "other" option and keep its name optional', () => {
    assert.deepEqual(HardwareCategorySchema.options, [
        'server',
        'compute_server',
        'storage_bay',
        'network_device',
        'spare_part',
        'other',
    ]);
    assert.equal(HardwareCategorySchema.safeParse('other').success, true);
    assert.equal(HardwareCategorySchema.safeParse('racks').success, false);

    const hardware = validHardware();

    // Canonical rows accept both the absent and the supplied custom name.
    const withoutName = { ...hardware };
    delete withoutName.categoryOther;
    const parsedWithoutName = HardwareItemSchema.parse({ ...withoutName, category: 'other' });
    assert.equal(parsedWithoutName.category, 'other');
    assert.equal(parsedWithoutName.categoryOther, undefined);
    assert.equal(
        HardwareItemSchema.parse({ ...hardware, category: 'other', categoryOther: 'Rack PDU' })
            .categoryOther,
        'Rack PDU',
    );
    assert.equal(HardwareItemSchema.safeParse({ ...hardware, categoryOther: 42 }).success, false);

    // Drafts default the custom name to '' so a blank row stays round-trippable.
    assert.equal(HardwareItemAnswersSchema.parse({}).categoryOther, '');
    assert.equal(
        HardwareItemAnswersSchema.parse({ category: 'other', categoryOther: '' }).categoryOther,
        '',
    );
    assert.equal(
        HardwareItemAnswersSchema.parse({ category: 'other', categoryOther: 'Rack PDU' })
            .categoryOther,
        'Rack PDU',
    );
});

test('blank assessment and entity defaults retain their persisted shape', () => {
    assert.deepEqual(createAssessmentDraft(), {
        schemaVersion: MITSI_SCHEMA_VERSION,
        scope: {
            organizationName: '',
            assessors: '',
            serviceName: '',
            function: '',
            functionalUnit: {
                timeUnit: 'hour',
                usageDuration: null,
                resourceCount: null,
                resourceType: '',
                resourceTypeOther: '',
                manualFleetCount: null,
            },
            includedItems: [],
            excludedItems: [],
            lifespanYears: null,
        },
        hardware: [],
        monitoringPeriod: { unit: 'day', value: null, comment: '' },
        datacenters: [],
        includeSecondHandEmbodied: false,
        includeUnderlyingServices: false,
        underlyingServices: [],
    });
    assert.deepEqual(jsonRoundTrip(HardwareItemAnswersSchema.parse({})), {
        id: '',
        category: 'server',
        categoryOther: '',
        name: '',
        quantity: null,
        datacenterId: '',
        isSecondHand: false,
        impactManufacturingDistributionEol: null,
        cpuQuantity: null,
        memoryQuantity: null,
        memorySizeGb: null,
        storageQuantity: null,
        storageSize: null,
        gpuQuantity: null,
    });
    assert.deepEqual(jsonRoundTrip(DatacenterEnergyAnswersSchema.parse({})), {
        comment: '',
        location: '',
        locationComment: '',
        carbonIntensity: null,
        carbonIntensityComment: '',
        pue: null,
        pueComment: '',
        energyConsumption: null,
        energyComment: '',
    });
    assert.deepEqual(UnderlyingServiceAnswersSchema.parse({}), {
        id: '',
        name: '',
        usageDescription: '',
        co2EstimateKg: null,
    });
});

test('every draft can parse its own defaults after JSON serialization', () => {
    for (const schema of [
        FunctionalUnitAnswersSchema,
        DatacenterGeneralInfoAnswersSchema,
        DatacenterEnergyAnswersSchema,
        BoundaryItemAnswersSchema,
        ScopeAnswersSchema,
        HardwareItemAnswersSchema,
        MonitoringPeriodAnswersSchema,
        UnderlyingServiceAnswersSchema,
    ]) {
        const blank = schema.parse({});
        assert.deepEqual(jsonRoundTrip(schema.parse(jsonRoundTrip(blank))), jsonRoundTrip(blank));
    }
});

test('partial drafts retain blank required strings and empty numeric fields', () => {
    const partial = AssessmentAnswersSchema.parse({
        schemaVersion: MITSI_SCHEMA_VERSION,
        scope: {
            organizationName: 'EPFL',
            includedItems: [{ type: 'IT' }],
        },
        hardware: [{ id: 'h1', name: 'Server', datacenterId: 'dc1' }],
        datacenters: [{ id: 'dc1' }],
    });
    assert.equal(partial.datacenters[0].energy.location, '');
    assert.equal(partial.datacenters[0].energy.carbonIntensity, null);
    assert.deepEqual(AssessmentAnswersSchema.parse(jsonRoundTrip(partial)), partial);
    assert.deepEqual(AssessmentShapeSchema.parse(jsonRoundTrip(partial)), partial);
    assert.equal(CompleteAssessmentSchema.safeParse(partial).success, false);
    assert.equal(HardwareItemSchema.safeParse(partial.hardware[0]).success, false);
    assert.equal(DatacenterEnergySchema.safeParse(partial.datacenters[0].energy).success, false);

    // Filled energy also round-trips unchanged.
    const filled = AssessmentAnswersSchema.parse({
        ...partial,
        datacenters: [{ ...partial.datacenters[0], energy: validEnergy() }],
    });
    assert.deepEqual(
        jsonRoundTrip(AssessmentAnswersSchema.parse(jsonRoundTrip(filled))),
        jsonRoundTrip(filled),
    );
});

test('assessment shape, answers, and complete validation distinguish invalid and blank answers', () => {
    const draft = AssessmentAnswersSchema.parse({
        schemaVersion: MITSI_SCHEMA_VERSION,
        scope: {
            organizationName: 'EPFL',
            assessors: 'Assessor',
            serviceName: 'Service',
            function: 'Research',
            lifespanYears: 1,
            functionalUnit: { usageDuration: 1, resourceCount: 1, resourceType: 'CPU' },
        },
        monitoringPeriod: { value: 1 },
        hardware: [validHardware()],
        datacenters: [
            {
                id: 'dc1',
                generalInfo: { name: 'First', abbreviation: 'DC' },
                energy: validEnergy(),
            },
        ],
    });

    for (const [quantity, answers, complete] of [
        [0, false, false],
        [null, true, false],
        [2, true, true],
        ['abc', false, false],
    ]) {
        draft.hardware[0].quantity = quantity;
        assert.equal(
            AssessmentShapeSchema.parse(jsonRoundTrip(draft)).hardware[0].quantity,
            quantity,
        );
        assert.equal(AssessmentAnswersSchema.safeParse(draft).success, answers);
        assert.equal(CompleteAssessmentSchema.safeParse(draft).success, complete);
    }

    draft.hardware[0].quantity = 2;
    draft.hardware[0].category = 'unknown';
    assert.equal(AssessmentShapeSchema.parse(draft).hardware[0].category, 'unknown');
    assert.equal(AssessmentAnswersSchema.safeParse(draft).success, false);

    delete draft.hardware[0].quantity;
    assert.equal(AssessmentShapeSchema.safeParse(draft).success, false);
    assert.equal(
        AssessmentShapeSchema.safeParse({ schemaVersion: MITSI_SCHEMA_VERSION }).success,
        false,
    );
    assert.deepEqual(
        AssessmentAnswersSchema.parse({ schemaVersion: MITSI_SCHEMA_VERSION }),
        createAssessmentDraft(),
    );
});

test('default factories do not share nested objects or arrays', () => {
    const first = createAssessmentDraft();
    const second = createAssessmentDraft();
    first.scope.functionalUnit.usageDuration = 4;
    first.datacenters.push(DatacenterAnswersSchema.parse({ id: 'dc1' }));
    first.hardware.push(HardwareItemAnswersSchema.parse({}));
    first.monitoringPeriod.value = 3;
    assert.equal(second.scope.functionalUnit.usageDuration, null);
    assert.deepEqual(second.datacenters, []);
    assert.deepEqual(second.hardware, []);
    assert.equal(second.monitoringPeriod.value, null);
});

test('numeric drafts do not admit negative, fractional or mistyped quantities', () => {
    for (const quantity of [-1, 0.5, '2', Infinity, NaN]) {
        assert.equal(HardwareItemAnswersSchema.safeParse({ quantity }).success, false);
        assert.equal(HardwareItemSchema.shape.quantity.safeParse(quantity).success, false);
    }
    assert.equal(HardwareItemAnswersSchema.safeParse({ quantity: 0 }).success, false);
    assert.equal(HardwareItemSchema.shape.quantity.safeParse(0).success, false);
    for (const field of [
        'cpuQuantity',
        'memoryQuantity',
        'memorySizeGb',
        'storageQuantity',
        'storageSize',
        'gpuQuantity',
    ]) {
        assert.equal(HardwareItemAnswersSchema.safeParse({ [field]: 0.5 }).success, false);
        assert.equal(HardwareItemAnswersSchema.safeParse({ [field]: -1 }).success, false);
    }
});

test('invalid supplied values cannot fall back to defaults', () => {
    for (const raw of [
        { scope: { lifespanYears: 0 } },
        { scope: { functionalUnit: { resourceCount: 0 } } },
        { scope: { functionalUnit: { timeUnit: 'century' } } },
        { monitoringPeriod: { value: 0.5 } },
        { monitoringPeriod: { unit: 'century' } },
        { hardware: [{ category: 'unknown' }] },
        { hardware: [{ impactManufacturing: -1 }] },
        { datacenters: [{ id: 'dc1', energy: { carbonIntensity: -1 } }] },
        { datacenters: [{ id: 'dc1', energy: { energyConsumption: -1 } }] },
        { datacenters: [{ id: 'dc1', energy: { pue: -1 } }] },
        { schemaVersion: MITSI_SCHEMA_VERSION + 1 },
    ])
        assert.equal(
            AssessmentAnswersSchema.safeParse({ schemaVersion: MITSI_SCHEMA_VERSION, ...raw })
                .success,
            false,
            JSON.stringify(raw),
        );
});

test('cleared numeric drafts normalize and optional numbers accept blanks', () => {
    const manufacturingImpact = HardwareItemSchema.shape.impactManufacturing;
    for (const empty of ['', null, undefined]) {
        assert.equal(HardwareItemAnswersSchema.parse({ quantity: empty }).quantity, null);
        assert.equal(ScopeAnswersSchema.parse({ lifespanYears: empty }).lifespanYears, null);
        assert.equal(DatacenterEnergyAnswersSchema.parse({ pue: empty }).pue, null);
        assert.equal(DatacenterEnergySchema.shape.pue.safeParse(empty).success, true);
        assert.equal(
            HardwareItemAnswersSchema.parse({ impactManufacturing: empty }).impactManufacturing,
            undefined,
        );
        assert.equal(manufacturingImpact.parse(empty), undefined);
    }
    assert.equal(manufacturingImpact.parse(0), 0);
    assert.equal(manufacturingImpact.safeParse(-1).success, false);
});

test('scope validates its own fields independently of datacenters', () => {
    const valid = ScopeAnswersSchema.parse({
        organizationName: 'EPFL',
        assessors: 'Assessor',
        serviceName: 'Service',
        function: 'Research',
        lifespanYears: 1,
        functionalUnit: { usageDuration: 1, resourceCount: 1, resourceType: 'CPU' },
    });
    assert.equal(ScopeSchema.safeParse(valid).success, true);
    for (const patch of [
        { assessors: '' },
        { lifespanYears: 0 },
        { functionalUnit: { ...valid.functionalUnit, resourceCount: 0 } },
        { includedItems: [BoundaryItemAnswersSchema.parse({})] },
        { excludedItems: [BoundaryItemAnswersSchema.parse({})] },
    ])
        assert.equal(ScopeSchema.safeParse({ ...valid, ...patch }).success, false);
});

test('datacenters require IDs and own independent, round-trippable nested drafts', () => {
    for (const id of [undefined, '', null]) {
        assert.equal(DatacenterAnswersSchema.safeParse({ id }).success, false);
    }
    const first = DatacenterAnswersSchema.parse({ id: 'a' });
    const second = DatacenterAnswersSchema.parse({ id: 'b' });
    first.generalInfo.name = 'A';
    first.energy.energyConsumption = 0;
    assert.equal(second.generalInfo.name, '');
    assert.equal(second.energy.energyConsumption, null);
    assert.equal(DatacenterGeneralInfoSchema.safeParse(first.generalInfo).success, false);
    first.generalInfo.abbreviation = 'A';
    assert.equal(DatacenterGeneralInfoSchema.safeParse(first.generalInfo).success, true);
    assert.equal(DatacenterEnergySchema.safeParse(first.energy).success, false);

    assert.deepEqual(DatacenterAnswersSchema.parse(jsonRoundTrip(first)), first);

    // Completed energy validates against the canonical schema as well.
    first.energy = DatacenterEnergyAnswersSchema.parse(validEnergy());
    assert.deepEqual(DatacenterAnswersSchema.parse(jsonRoundTrip(first)), first);
    assert.equal(DatacenterEnergySchema.safeParse(first.energy).success, true);
});

test('nullable numbers preserve bounds and distinguish missing values from zero', () => {
    for (const empty of ['', undefined, null]) {
        assert.equal(nullableNumber().parse(empty), null);
        const energy = DatacenterEnergyAnswersSchema.parse({
            carbonIntensity: empty,
            energyConsumption: empty,
            pue: empty,
        });
        assert.equal(energy.carbonIntensity, null);
        assert.equal(energy.energyConsumption, null);
        assert.equal(energy.pue, null);
        assert.equal(DatacenterEnergySchema.safeParse(energy).success, false);
    }
    assert.equal(nullableNumber().parse(0), 0);
    assert.equal(nullableNumber().parse(-2), -2);
    for (const field of ['carbonIntensity', 'energyConsumption', 'pue']) {
        for (const value of [-1, '2', NaN, Infinity, -Infinity]) {
            assert.equal(
                DatacenterEnergyAnswersSchema.safeParse({ [field]: value }).success,
                false,
            );
        }
    }
    const energy = DatacenterEnergyAnswersSchema.parse(
        validEnergy({ carbonIntensity: 100, energyConsumption: 0 }),
    );
    assert.equal(DatacenterEnergySchema.safeParse(energy).success, true);
    assert.equal(DatacenterEnergyAnswersSchema.safeParse({ carbonIntensity: 0 }).success, true);

    // Canonical energy still requires string properties, even though they may be empty.
    assert.equal(
        DatacenterEnergySchema.safeParse({ carbonIntensity: 100, energyConsumption: 0 }).success,
        false,
    );
    for (const field of [
        'comment',
        'location',
        'locationComment',
        'carbonIntensityComment',
        'energyComment',
    ]) {
        for (const blank of ['', '   ']) {
            assert.equal(
                DatacenterEnergySchema.parse({ ...validEnergy(), [field]: blank })[field],
                '',
            );
        }
        assert.equal(
            DatacenterEnergySchema.safeParse({ ...validEnergy(), [field]: undefined }).success,
            false,
            `${field} is mandatory`,
        );
    }
});

test('resource selection uses exact enum values while drafts retain an unanswered selection', () => {
    assert.deepEqual(ResourceTypeSchema.options, ['CPU', 'GPU', 'Disk', 'RAM', 'Other']);
    const input = { timeUnit: 'hour', usageDuration: 1, resourceCount: 1 };
    assert.equal(FunctionalUnitAnswersSchema.parse(input).resourceType, '');
    assert.equal(FunctionalUnitSchema.safeParse(input).success, false);
    for (const resourceType of ['CPU', 'GPU', 'Disk', 'RAM', 'Other']) {
        const custom = resourceType === 'Other';
        for (const schema of [FunctionalUnitSchema, FunctionalUnitAnswersSchema]) {
            const parsed = schema.safeParse({
                ...input,
                resourceType,
                ...(custom ? { resourceTypeOther: 'sessions', manualFleetCount: 5 } : {}),
            });
            assert.equal(parsed.success, true, `${resourceType} should parse`);
            assert.equal(parsed.data.resourceType, resourceType);
        }
    }
    for (const resourceType of [
        '',
        undefined,
        null,
        ' ',
        'cpu',
        'gpu',
        ' CPU ',
        'other',
        'disk',
        'ram',
        'DISK',
    ]) {
        const parsed = FunctionalUnitSchema.safeParse({ ...input, resourceType });
        assert.equal(parsed.success, false);
        assert.deepEqual(parsed.error.issues[0].path, ['resourceType']);
        assert.equal(parsed.error.issues[0].code, 'invalid_value');
        assert.deepEqual(parsed.error.issues[0].values, ResourceTypeSchema.options);
        if (resourceType !== '' && resourceType !== undefined) {
            assert.equal(
                FunctionalUnitAnswersSchema.safeParse({ ...input, resourceType }).success,
                false,
            );
        }
    }
});

test('selecting Other requires a custom name and fleet count on the validated schema', () => {
    const input = { timeUnit: 'hour', usageDuration: 1, resourceCount: 1, resourceType: 'Other' };

    // The cross-field rule lives on the validated schema; blank name or total is rejected.
    for (const missing of [
        {},
        { resourceTypeOther: 'seats' },
        { manualFleetCount: 4 },
        { resourceTypeOther: '', manualFleetCount: 4 },
        { resourceTypeOther: '   ', manualFleetCount: 4 },
        { resourceTypeOther: 'seats', manualFleetCount: null },
        { resourceTypeOther: 'seats', manualFleetCount: '' },
    ]) {
        const parsed = FunctionalUnitSchema.safeParse({ ...input, ...missing });
        assert.equal(parsed.success, false, JSON.stringify(missing));
    }

    // Supplying both fields satisfies the refinement and preserves them verbatim.
    const valid = FunctionalUnitSchema.safeParse({
        ...input,
        resourceTypeOther: '  seats  ',
        manualFleetCount: 4,
    });
    assert.equal(valid.success, true);
    assert.equal(valid.data.resourceTypeOther, '  seats  ');
    assert.equal(valid.data.manualFleetCount, 4);
});

test('custom resource fields stay optional on drafts and validate their own shape', () => {
    const input = { timeUnit: 'hour', usageDuration: 1, resourceCount: 1, resourceType: 'Other' };

    // Drafts stay permissive: an unfinished custom resource is not an error yet.
    assert.equal(FunctionalUnitAnswersSchema.safeParse(input).success, true);
    assert.equal(
        FunctionalUnitAnswersSchema.safeParse({ ...input, resourceTypeOther: '   ' }).success,
        true,
    );
    assert.equal(
        FunctionalUnitAnswersSchema.safeParse({ ...input, manualFleetCount: '' }).success,
        true,
    );
    assert.equal(
        FunctionalUnitAnswersSchema.safeParse({ ...input, manualFleetCount: null }).success,
        true,
    );

    // A custom name is optional free text and is preserved verbatim.
    for (const resourceTypeOther of ['', '   ', 'seats']) {
        const parsed = FunctionalUnitAnswersSchema.safeParse({ ...input, resourceTypeOther });
        assert.equal(parsed.success, true, JSON.stringify(resourceTypeOther));
        assert.equal(parsed.data.resourceTypeOther, resourceTypeOther);
    }

    // The total, when supplied, must be a positive integer.
    for (const manualFleetCount of [0, 1.5, -1, '4']) {
        const invalid = FunctionalUnitAnswersSchema.safeParse({ ...input, manualFleetCount });
        assert.equal(invalid.success, false, JSON.stringify(manualFleetCount));
        assert.deepEqual(
            invalid.error.issues.map((issue) => issue.path),
            [['manualFleetCount']],
        );
    }

    const valid = FunctionalUnitAnswersSchema.safeParse({
        ...input,
        resourceTypeOther: 'seats',
        manualFleetCount: 4,
    });
    assert.equal(valid.success, true);
    assert.equal(valid.data.resourceTypeOther, 'seats');
    assert.equal(valid.data.manualFleetCount, 4);
});

test('the custom-resource requirement only applies to the Other type', () => {
    const input = { timeUnit: 'hour', usageDuration: 1, resourceCount: 1 };
    for (const resourceType of ['CPU', 'GPU', 'Disk', 'RAM']) {
        assert.equal(
            FunctionalUnitSchema.safeParse({ ...input, resourceType }).success,
            true,
            resourceType,
        );
        // The optional custom fields are accepted alongside concrete resource types.
        assert.equal(
            FunctionalUnitSchema.safeParse({
                ...input,
                resourceType,
                resourceTypeOther: 'seats',
                manualFleetCount: 4,
            }).success,
            true,
            resourceType,
        );
    }
});
