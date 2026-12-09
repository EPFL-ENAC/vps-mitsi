/**
 * Scenario values for the assessment journey. The app ships a single en-GB locale,
 * so these values also show up in the report and in the exported JSON.
 */
export const assessment = {
    organization: 'EPFL',
    assessor: 'Test E2E',
    serviceName: 'MITSI E2E Cluster',
    function: 'Virtual private server hosting',
    usageDuration: '1',
    timeUnit: 'hour',
    resourceCount: '1',
    resourceType: 'CPU',
    lifespanYears: '5',
    exportComment: 'Automated end-to-end run',
} as const;

export const datacenter = {
    abbreviation: 'DC1',
    name: 'Lausanne DC',
    comment: 'Main campus',
} as const;

/** One boundary row: `type` used for `purpose`, kept or left out for `reason`. */
export const boundaryItems = {
    included: {
        prefix: 'The service counts',
        addLabel: '+ Add something the service counts',
        type: 'Virtual machines',
        purpose: 'hosting the service',
        reason: 'core of the assessed service',
    },
    excluded: {
        prefix: 'It leaves out',
        addLabel: '+ Add something it leaves out',
        type: 'Backup tapes',
        purpose: 'archival',
        reason: 'stored off site',
    },
} as const;

export const hardware = {
    category: 'Server',
    name: 'ThinkSystem E2E',
    quantity: '3',
    /** Built from the scope datacenter, the select reads "DC1 — Lausanne DC". */
    datacenter: `${datacenter.abbreviation} — ${datacenter.name}`,
    /** Manufacturing + distribution + end of life, for one element. */
    impactKg: '1500',
    /** Same value as rendered by a read-only `DetailField`. */
    impactKgFormatted: '1,500',
    storageType: 'SSD',
    storageTechnology: 'TLC',
    /** Filled only during the recovery step, once the gaps are reported. */
    gaps: {
        cpuQuantity: '2',
        memoryQuantity: '8',
        memorySizeGb: '32',
        storageQuantity: '4',
        storageSizeGb: '1920',
        gpuQuantity: '0',
    },
    /** Mandatory measurements the first save deliberately leaves empty. */
    emptyFieldLabels: [
        'CPU – quantity',
        'Memory – quantity (nb)',
        'Memory – size (GB)',
        'Storage – quantity (nb)',
        'Storage – size (GB)',
        'GPU – quantity (nb)',
    ],
    missingFieldCount: 6,
} as const;

export const energy = {
    monitoringCount: '12',
    monitoringUnit: 'month',
    monitoringComment: 'Annual metering',
    location: 'Switzerland',
    carbonIntensity: '41',
    carbonIntensityFormatted: '41 gCO₂/kWh',
    pue: '1.3',
    /** Left empty on the first save, then fixed from the issue panel. */
    consumptionKwh: '120000',
} as const;

/** Total emissions asserted from the restored assessment, once everything is valid. */
export const expectedTotalKg = '36,480.00';

/** Sections of the results page, in scroll order; `chart` marks the ECharts cards. */
export const resultSections = [
    { title: 'Summary', chart: false },
    { title: 'Embodied emissions', chart: true },
    { title: 'Operational emissions', chart: true },
    { title: 'Total emissions', chart: true },
    { title: 'Emissions related to the functional unit', chart: false },
] as const;

/** Table of contents of the generated report: link label and target sheet id. */
export const reportSections = [
    { link: 'Scope of the assessment', sheet: 'report-scope' },
    { link: 'Embodied emissions', sheet: 'report-embodied' },
    { link: 'Operational emissions', sheet: 'report-operational' },
    { link: 'Results', sheet: 'report-results' },
] as const;

/**
 * Shape of the JSON produced by the Export dialog, at least the parts the test
 * asserts.
 */
export type ExportedAssessment = {
    schemaVersion: number;
    metadata: { exportedBy: string; comment: string };
    scope: { serviceName: string };
    hardware: unknown[];
};
