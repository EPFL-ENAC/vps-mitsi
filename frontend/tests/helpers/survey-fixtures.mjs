import { ScopeAnswersSchema } from '../../src/models/Scope/schema.ts';
import { DatacenterAnswersSchema } from '../../src/models/Datacenter/schema.ts';
import { HardwareItemAnswersSchema } from '../../src/models/HardwareItem/schema.ts';

function validScope() {
    return ScopeAnswersSchema.parse({
        organizationName: 'EPFL',
        assessors: 'Assessor',
        serviceName: 'Service',
        function: 'Research',
        lifespanYears: 1,
        functionalUnit: { usageDuration: 1, resourceCount: 1, resourceType: 'CPU' },
    });
}

/**
 * A datacenter energy block that satisfies `DatacenterEnergySchema`.
 * Includes descriptive text; blank text is also valid when measurements are supplied.
 */
export function validEnergy(overrides = {}) {
    return {
        location: 'Lausanne, Switzerland',
        comment: 'Measured via PDU',
        locationComment: 'Primary site',
        carbonIntensity: 500,
        carbonIntensityComment: 'Swiss grid mix average',
        energyConsumption: 100,
        energyComment: 'Metered over the monitoring period',
        ...overrides,
    };
}
export function setupScope(store) {
    store.scope = validScope();
    store.monitoringPeriod.value = 1;
    store.datacenters.push(
        DatacenterAnswersSchema.parse({
            id: 'dc1',
            generalInfo: { name: 'Datacenter', abbreviation: 'DC' },
        }),
    );
}
export function validHardware() {
    return HardwareItemAnswersSchema.parse({
        id: 'h1',
        datacenterId: 'dc1',
        name: 'Server',
        quantity: 1,
        impactManufacturing: 0,
        impactManufacturingDistributionEol: 0,
        cpuQuantity: 0,
        memoryQuantity: 0,
        memorySizeGb: 0,
        storageQuantity: 0,
        storageSize: 0,
        gpuQuantity: 0,
    });
}
export function defaultExportMetadata(overrides = {}) {
    return { exportedBy: 'Test Assessor', comment: '', ...overrides };
}
/** Exported metadata is stamped per call and is never persisted, so compare payloads without it. */
export function withoutMetadata(exported) {
    const state = { ...exported };
    delete state.metadata;
    return state;
}
