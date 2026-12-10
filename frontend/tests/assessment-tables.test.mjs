import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import AssessmentSection from '../src/components/AssessmentSection.vue';
import ScopeDatacentersTable from '../src/components/scope/ScopeDatacentersTable.vue';
import ScopeBoundaryItemsTable from '../src/components/scope/ScopeBoundaryItemsTable.vue';
import EnergyDatacentersTable from '../src/components/energy/EnergyDatacentersTable.vue';
import EnergyMonitoringPeriodForm from '../src/components/energy/EnergyMonitoringPeriodForm.vue';
import EnergyConsumptionPage from '../src/pages/EnergyConsumptionPage.vue';
import ResultsPage from '../src/pages/ResultsPage.vue';
import ResultsEmbodiedSection from '../src/components/results/ResultsEmbodiedSection.vue';
import ResultsTotalSection from '../src/components/results/ResultsTotalSection.vue';
import ResultsFunctionalUnitSection from '../src/components/results/ResultsFunctionalUnitSection.vue';
import ReportPreviewPage from '../src/pages/ReportPreviewPage.vue';
import ScopePage from '../src/pages/ScopePage.vue';
import { useErrorSummary } from '../src/composables/useErrorSummary.ts';
import { ScopeAnswersSchema, BoundaryItemAnswersSchema } from '../src/models/Scope/schema.ts';
import {
    DatacenterAnswersSchema,
    DatacenterGeneralInfoSchema,
} from '../src/models/Datacenter/schema.ts';
import { HardwareItemAnswersSchema } from '../src/models/HardwareItem/schema.ts';
import { ResourceTypeSchema } from '../src/models/FunctionalUnit/schema.ts';
import en from '../src/i18n/en-GB/index.ts';
import { renderTables, renderInventoryDialog } from './helpers/render-tables.mjs';
import { setupScope, validEnergy, validHardware } from './helpers/survey-fixtures.mjs';

const text = (html) => html.replace(/<[^>]*>/g, '');

async function tooltipText(tooltip) {
    const html = await renderToString(
        createSSRApp({ render: () => h('div', tooltip.$slots.default()) }),
    );
    return text(html);
}

const datacenter = () =>
    DatacenterAnswersSchema.parse({
        id: 'dc-1',
        generalInfo: { abbreviation: 'DC', name: 'Test datacenter' },
    });
const input = (result, label) =>
    result.inputs.find(
        (control) => control.$attrs['aria-label'] === label || control.$attrs.placeholder === label,
    );
const button = (result, label) =>
    result.buttons.find((control) => control.$attrs['aria-label'] === label);

function assertCellKinds({ html, tables }) {
    const columns = tables[0].columns;
    for (const tag of ['th', 'td']) {
        const kinds = [...html.matchAll(new RegExp(`<${tag}\\b[^>]*data-kind="([^"]+)"`, 'g'))].map(
            (m) => m[1],
        );
        assert.deepEqual(
            kinds,
            columns.map((column) => column.kind),
        );
    }
}

test('scope datacenter columns validate and edit general information without touching energy', async () => {
    const result = await renderTables(ScopeDatacentersTable, {
        setupStore(store) {
            store.datacenters = [datacenter()];
        },
        messages: {
            ...en,
            scopeDatacenterColumns: { ...en.scopeDatacenterColumns, name: 'Translated name' },
        },
    });
    assertCellKinds(result);
    assert.deepEqual(
        result.tables[0].columns.map((c) => c.name),
        ['abbreviation', 'name', 'comment', 'usedBy'],
    );
    for (const column of result.tables[0].columns.filter((c) => c.zod)) {
        assert.equal(column.zod, DatacenterGeneralInfoSchema.shape[column.name]);
    }
    const name = input(result, 'Translated name');
    name.$emit('update:modelValue', 'Renamed');
    assert.equal(result.store.datacenters[0].generalInfo.name, 'Renamed');
    assert.equal(result.store.datacenters[0].energy.comment, '');
    assert.equal(typeof name.rules[0](''), 'string');
});

test('scope deletion still blocks referenced datacenters and confirms unreferenced deletion', async () => {
    const used = await renderTables(ScopeDatacentersTable, {
        setupStore(store) {
            store.datacenters = [datacenter()];
            store.hardware = [HardwareItemAnswersSchema.parse({ id: 'h1', datacenterId: 'dc-1' })];
        },
    });
    assert.match(used.html, /1 inventory row/);
    button(used, en.scopeDcDelete).$emit('click');
    assert.equal(used.dialogs[0].options.title, en.scopeDcDeleteBlockedTitle);
    assert.equal(used.dialogs[0].confirm, undefined);
    assert.equal(used.store.datacenters.length, 1);

    const unused = await renderTables(ScopeDatacentersTable, {
        setupStore(store) {
            store.datacenters = [datacenter()];
        },
    });
    button(unused, en.scopeDcDelete).$emit('click');
    assert.equal(unused.store.datacenters.length, 1);
    unused.dialogs[0].confirm();
    assert.equal(unused.store.datacenters.length, 0);
});

test('boundary rows render sentence inputs and edit selected collection only', async () => {
    for (const kind of ['included', 'excluded']) {
        const result = await renderTables(ScopeBoundaryItemsTable, {
            props: { kind },
            setupStore(store) {
                store.scope[`${kind}Items`] = [BoundaryItemAnswersSchema.parse({ id: 'b1' })];
            },
        });
        const { prefix, add } = en.scopeBoundary[kind];
        const { usedFor, because } = en.scopeBoundary.separators;
        const placeholders = en.scopeBoundary.placeholders;

        // Sentence flow: prefix, then 'used for' / 'because' separators around the inputs.
        assert.match(result.html, new RegExp(prefix));
        assert.match(result.html, new RegExp(usedFor));
        assert.match(result.html, new RegExp(because));
        assert.deepEqual(
            result.inputs.map((control) => control.$attrs.placeholder),
            [placeholders.type, placeholders.purpose, placeholders[kind + 'Reason']],
        );

        // Two-way binding writes every field to the selected collection only.
        const otherKind = kind === 'included' ? 'excluded' : 'included';
        for (const [placeholder, field] of [
            [placeholders.type, 'type'],
            [placeholders.purpose, 'purpose'],
            [placeholders[kind + 'Reason'], 'reason'],
        ]) {
            input(result, placeholder).$emit('update:modelValue', `${field}-value`);
            assert.equal(result.store.scope[`${kind}Items`][0][field], `${field}-value`);
        }
        assert.equal(result.store.scope[`${otherKind}Items`].length, 0);

        // The kind-specific add button appends to the selected collection only.
        const addButton = result.buttons.find((control) => control.$props.label === `+ ${add}`);
        addButton.$emit('click');
        assert.equal(result.store.scope[`${kind}Items`].length, 2);
        assert.equal(result.store.scope[`${otherKind}Items`].length, 0);

        // Deleting a row removes it from the selected collection only.
        button(result, en.scopeBndDelete).$emit('click');
        const remaining = result.store.scope[`${kind}Items`];
        assert.equal(remaining.length, 1);
        assert.notEqual(remaining[0].id, 'b1');
        assert.equal(result.store.scope[`${otherKind}Items`].length, 0);
    }
});

test('energy summary table is a compact master list; clear requires confirmation', async () => {
    const result = await renderTables(EnergyDatacentersTable, {
        setupStore(store) {
            store.datacenters = [
                DatacenterAnswersSchema.parse({
                    id: 'dc-1',
                    generalInfo: { abbreviation: 'DC', name: 'Test datacenter' },
                    energy: validEnergy({
                        location: 'Lausanne',
                        carbonIntensity: 125,
                        energyConsumption: 100,
                        comment: 'Energy note',
                    }),
                }),
            ];
        },
    });

    // Same master-detail contract as the hardware inventory table, plus the PUE column.
    assert.deepEqual(
        result.tables[0].columns.map((c) => c.name),
        ['datacenter', 'location', 'carbonIntensity', 'pue', 'energyConsumption', 'actions'],
    );
    assert.equal(result.tables[0].columns.at(-1).align, 'right');
    assert.equal(result.tables[0].columns.at(-1).label, '');
    // No inline inputs: editing happens in the detail dialog.
    assert.equal(result.inputs.length, 0);
    // The master list carries no schema metadata; only the dialog edits values.
    assert.deepEqual(
        result.tables[0].columns.filter((c) => c.zod),
        [],
    );
    // Calculation parameters render in the summary row.
    assert.ok(result.html.includes('125 gCO₂/kWh'));
    assert.ok(result.html.includes('100 kWh'));
    // Comments stay in the detail form only.
    assert.ok(!result.html.includes('Energy note'));

    button(result, en.energyDcClear).$emit('click');
    // The confirmation is required before anything is reset.
    assert.equal(result.store.datacenters[0].energy.carbonIntensity, 125);
    assert.equal(
        result.dialogs[0].options.message,
        en.energyClearConfirmMessage.replace('{name}', 'DC — Test datacenter'),
    );
    result.dialogs[0].confirm();
    // Both calculation parameters are cleared together.
    assert.equal(result.store.datacenters[0].energy.carbonIntensity, null);
    assert.equal(result.store.datacenters[0].energy.energyConsumption, null);
    assert.equal(result.store.datacenters[0].energy.comment, '');
    assert.equal(result.store.datacenters[0].generalInfo.name, 'Test datacenter');
});

test('empty editable tables still render translated column headers', async () => {
    for (const [component, props, expected] of [
        [ScopeDatacentersTable, {}, en.scopeDatacenterColumns.name],
        [EnergyDatacentersTable, {}, en.energyColumns.carbonIntensity],
    ]) {
        const result = await renderTables(component, { props });
        assert.ok(result.html.includes(expected));
        assert.equal(result.tables[0].rows.length, 0);
    }
});

test('empty boundary state renders only kind-specific add button', async () => {
    for (const kind of ['included', 'excluded']) {
        const { html, inputs, buttons } = await renderTables(ScopeBoundaryItemsTable, {
            props: { kind },
        });
        // No rows yet: no sentence inputs and no dangling prefix, only the add action.
        assert.equal(inputs.length, 0);
        assert.doesNotMatch(html, new RegExp(en.scopeBoundary[kind].prefix));
        assert.equal(
            buttons.some((control) => control.$props.label === `+ ${en.scopeBoundary[kind].add}`),
            true,
        );
    }
});

test('results preserve translated report headers, excluded totals and missing operational values', async () => {
    const result = await renderTables(ResultsPage, {
        setupStore(store) {
            store.datacenters = [datacenter()];
            store.hardware = [
                HardwareItemAnswersSchema.parse({
                    id: 'h1',
                    name: 'Reused server',
                    quantity: 2,
                    impactManufacturingDistributionEol: 12,
                    isSecondHand: true,
                }),
            ];
        },
        messages: {
            ...en,
            resultsEmbodiedColumns: { ...en.resultsEmbodiedColumns, name: 'Translated equipment' },
            resultsOperationalColumns: {
                ...en.resultsOperationalColumns,
                datacenterId: 'Translated datacenter',
            },
        },
    });
    assert.match(result.html, /Translated equipment/);
    assert.match(result.html, /Translated datacenter/);
    assert.match(result.html, /results-strike[^>]*>24\.00<\/span>/);
    assert.match(result.html, /not counted/);
    const operationalTable = result.tables.find((table) =>
        table.columns.some((column) => column.name === 'pue'),
    );
    assert.deepEqual(operationalTable.rows, []);
    assert.deepEqual(result.datacenterCharts[0].rows, []);
    assert.match(
        result.html,
        /data-kind="number"[^>]*>[\s\S]*?class="computation-result-display">[\s\S]*?—/,
    );
    assert.match(result.html, /<td class="results-key/);
    assert.equal(result.results.totalEmbodiedEmissionsKg.result, 0);
});

test('embodied results render the available partial total while retaining unfinished rows', async () => {
    const result = await renderTables(ResultsEmbodiedSection, {
        setupStore(store) {
            store.hardware = [
                HardwareItemAnswersSchema.parse({
                    id: 'valid',
                    quantity: 2,
                    impactManufacturingDistributionEol: 12,
                }),
                HardwareItemAnswersSchema.parse({ id: 'unfinished' }),
            ];
        },
    });
    assert.equal(result.results.totalEmbodiedEmissionsKg.success, 'partial');
    assert.equal(result.results.totalEmbodiedEmissionsKg.result, 24);
    const group = result.results.embodiedEmissionsByCategory[0];
    assert.equal(group.totalEmbodiedEmissionsKg.success, 'partial');
    assert.equal(group.totalEmbodiedEmissionsKg.result, 24);
    assert.equal(group.totalEmbodiedEmissionsKg.ignoredInputs[0], result.store.hardware[1]);
    assert.equal(result.tables[0].rows.length, 2);
    assert.match(
        result.html,
        /results-category-total[\s\S]*<strong><span class="computation-result-display">[\s\S]*?24\.00/,
    );
    assert.match(
        result.html,
        /results-total-table[\s\S]*<strong><span class="computation-result-display">[\s\S]*?24\.00/,
    );
});

test('select and toggle edits write through to the store', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1' });
    const inventory = await renderInventoryDialog({
        row,
        datacenters: [datacenter()],
    });
    const [category, datacenterSelect] = inventory.selects;
    category.$emit('update:modelValue', 'storage_bay');
    datacenterSelect.$emit('update:modelValue', 'dc-1');
    inventory.toggles[0].$emit('update:modelValue', true);
    assert.deepEqual(
        [row.category, row.datacenterId, row.isSecondHand],
        ['storage_bay', 'dc-1', true],
    );

    const period = await renderTables(EnergyMonitoringPeriodForm);
    // Target the unit select by field so the grid order can change freely.
    period.selects
        .find((control) => control.$attrs['data-field'] === 'unit')
        .$emit('update:modelValue', 'week');
    assert.equal(period.store.monitoringPeriod.unit, 'week');

    const scope = await renderTables(ScopePage);
    const [timeUnit, resourceType] = scope.selects;
    timeUnit.$emit('update:modelValue', 'day');
    resourceType.$emit('update:modelValue', 'GPU');
    assert.equal(scope.store.scope.functionalUnit.timeUnit, 'day');
    assert.equal(scope.store.scope.functionalUnit.resourceType, 'GPU');
});

test('monitoring period shows value, unit, and comment with shared diagnostic labels', async () => {
    let issues;
    const result = await renderTables({
        setup() {
            ({ issues } = useErrorSummary());
            return () => h(EnergyConsumptionPage);
        },
    });
    const controls = result.instances.filter((control) =>
        control.$options.__name?.startsWith('ZodValidated'),
    );
    assert.deepEqual(
        controls.map((control) => [control.$attrs['data-field'], control.$props.label]),
        [
            ['value', en.energyColumns.value],
            ['unit', en.energyColumns.unit],
            ['comment', en.energyMonitorCommentLabel],
        ],
    );
    const issue = issues.value.find(({ id }) => id === 'energy-period-static-value');
    assert.equal(issue.fieldLabel, en.energyColumns.value);
    const tooltips = await Promise.all(result.tooltips.map(tooltipText));
    assert.ok(tooltips.includes(en.energyMonitorTooltip));
});

test('results and report share partial totals, PUE labels, functional units and stable row keys', async () => {
    for (const component of [ResultsPage, ReportPreviewPage]) {
        const result = await renderTables(component, {
            setupStore(store) {
                store.scope = ScopeAnswersSchema.parse({
                    organizationName: 'EPFL',
                    assessors: 'Assessor',
                    serviceName: 'Research service',
                    function: 'Research',
                    lifespanYears: 1,
                    functionalUnit: {
                        timeUnit: 'day',
                        usageDuration: 2,
                        resourceCount: 3,
                        resourceType: 'CPU',
                    },
                });
                store.monitoringPeriod.unit = 'year';
                store.monitoringPeriod.value = 1;
                store.datacenters = [
                    DatacenterAnswersSchema.parse({
                        id: 'ready',
                        generalInfo: { name: 'Ready', abbreviation: 'R' },
                        energy: validEnergy({
                            carbonIntensity: 1000,
                            energyConsumption: 100,
                            pue: 1.5,
                        }),
                    }),
                    DatacenterAnswersSchema.parse({
                        id: 'draft',
                        generalInfo: { name: 'Draft', abbreviation: 'D' },
                    }),
                ];
            },
        });
        assert.match(result.html, /150\.00 \(Partial — 1 of 2 datacenters\)/);
        if (component === ReportPreviewPage) {
            assert.match(result.html, /150\.00[\s\S]*?status--partial">Partial result/);
            assert.doesNotMatch(result.html, /150\.00 \(Partial\)/);
        } else {
            assert.match(text(result.html), /150\.00 \(Partial\)/);
        }
        assert.match(result.html, /included \(1\.5\)/);
        assert.match(result.html, /Usage of 2 day of the service with 3 CPU/);
        const table = result.tables.find((table) =>
            table.columns.some((column) => column.name === 'pue'),
        );
        assert.deepEqual(table.rows.map(table.rowKey), ['ready']);
        assert.deepEqual(
            result.datacenterCharts[0].rows.map((row) => row.datacenter.id),
            ['ready'],
        );
        assert.equal(result.datacenterCharts[0].total, 150);
        if (component === ReportPreviewPage) {
            assert.equal((result.html.match(/class="report-sheet"/g) || []).length, 5);
            assert.match(result.html, /Research service/);
        }
    }
});

test('combined totals and ratios render partial values and pass computations to the split chart', async () => {
    for (const component of [ResultsTotalSection, ResultsFunctionalUnitSection]) {
        const result = await renderTables(component, {
            props: component === ResultsTotalSection ? { showChart: true } : {},
            setupStore(store) {
                setupScope(store);
                store.datacenters = [];
                store.scope.functionalUnit.resourceType = 'CPU';
                store.scope.functionalUnit.timeUnit = 'year';
                store.hardware = [
                    { ...validHardware(), cpuQuantity: 1, impactManufacturingDistributionEol: 10 },
                    {
                        ...validHardware(),
                        id: 'editing',
                        cpuQuantity: 1,
                        impactManufacturingDistributionEol: null,
                    },
                ];
            },
        });
        assert.equal(result.results.totalLifespanEmissionsKg.success, 'partial');
        if (component === ResultsTotalSection) {
            assert.match(text(result.html), /10\.00 \(Partial\)/);
            assert.equal(result.splitCharts[0].embodied, result.results.totalEmbodiedEmissionsKg);
            assert.equal(
                result.splitCharts[0].operational,
                result.results.totalOperationalEmissionsKg,
            );
        } else {
            assert.match(text(result.html), /5\.00 kg CO₂ \(Partial\)/);
            assert.match(text(result.html), /5\.0000 kg CO₂ \/ 5000\.0000 g CO₂ \(Partial\)/);
        }
    }
});

test('unfinished descriptive scope fields do not mark complete emission values as partial', async () => {
    const result = await renderTables(ResultsTotalSection, {
        setupStore(store) {
            store.hardware = [{ ...validHardware(), impactManufacturingDistributionEol: 10 }];
        },
    });
    assert.equal(result.results.totalLifespanEmissionsKg.success, 'success');
    assert.match(
        result.html,
        /<strong><span class="computation-result-display">[^<]*(?:<!--[\s\S]*?-->)?10\.00/,
    );
    assert.doesNotMatch(result.html, /10\.00 \(Partial\)/);
});

test('section titles expose the info icon tooltip when a title tooltip is provided', async () => {
    const scope = await renderTables(ScopePage);
    // Every scope section heading gains the info icon: Function, Functional unit
    // and Lifespan are wired here, datacenters/boundaries already had one.
    for (const heading of [
        'Function',
        'Functional unit',
        'Boundaries — datacenters',
        'Boundaries — included &amp; excluded',
        'Lifespan',
    ]) {
        assert.match(
            scope.html,
            new RegExp(
                `${heading}[\\s\\S]{0,120}?class="q-icon q-ml-xs text-grey-7 cursor-pointer"`,
            ),
            heading,
        );
    }
    // General has no tooltip, so its heading stays plain.
    assert.match(scope.html, /q-item__label">General <!--v-if-->/);

    const tooltipTexts = await Promise.all(scope.tooltips.map(tooltipText));
    for (const message of [
        en.scopeFunctionSectionTooltip,
        en.scopeFuSectionTooltip,
        en.scopeLifespanTooltip,
        en.scopeDcColumnsTooltip,
    ]) {
        assert.ok(tooltipTexts.includes(message), message);
    }

    const plain = await renderTables(AssessmentSection, { props: { title: 'No tooltip' } });
    assert.equal(plain.tooltips.length, 0);
    assert.doesNotMatch(plain.html, /q-ml-xs text-grey-7 cursor-pointer/);
});

test('resource select derives translated options from the enum and requires a supported selection', async () => {
    const labels = {
        CPU: 'Processors',
        GPU: 'Graphics processors',
        Disk: 'Storage devices',
        RAM: 'Memory modules',
        Other: 'Custom resources',
    };
    const result = await renderTables(ScopePage, {
        messages: { ...en, scopeResourceType: labels },
        setupStore: setupScope,
    });
    const resourceSelect = result.selects[1];
    assert.deepEqual(
        resourceSelect.options,
        ResourceTypeSchema.options.map((value) => ({ value, label: labels[value] })),
    );
    for (const invalid of ['', null, undefined, 'cpu', 'other', 'disk', 'ram']) {
        assert.equal(typeof resourceSelect.rules[0](invalid), 'string');
    }
    for (const resourceType of ['CPU', 'GPU', 'Disk', 'RAM']) {
        assert.equal(resourceSelect.rules[0](resourceType), true);
        resourceSelect.$emit('update:modelValue', resourceType);
        assert.equal(result.store.scope.functionalUnit.resourceType, resourceType);
        assert.equal(result.store.isScopeValid, true);
    }
    // A custom resource is a supported selection, but it needs a name and a total to be valid.
    assert.equal(resourceSelect.rules[0]('Other'), true);
    resourceSelect.$emit('update:modelValue', 'Other');
    assert.equal(result.store.scope.functionalUnit.resourceType, 'Other');
    assert.equal(result.store.isScopeValid, false);
    result.store.scope.functionalUnit.resourceTypeOther = 'sessions';
    assert.equal(result.store.isScopeValid, false);
    result.store.scope.functionalUnit.manualFleetCount = 5;
    assert.equal(result.store.isScopeValid, true);
    // An unusable total still invalidates the scope through the field's own rule.
    result.store.scope.functionalUnit.manualFleetCount = 0;
    assert.equal(result.store.isScopeValid, false);
    result.store.scope.functionalUnit.manualFleetCount = 5;
    resourceSelect.$emit('update:modelValue', '');
    assert.equal(result.store.scope.functionalUnit.resourceType, '');
    assert.equal(result.store.isScopeValid, false);
});
