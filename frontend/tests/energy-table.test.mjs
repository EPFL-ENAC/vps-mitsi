import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    symRoundedArrowBack,
    symRoundedClose,
    symRoundedInfo,
} from '@quasar/extras/material-symbols-rounded';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import {
    renderTables,
    renderEnergyTable,
    renderEnergyDialog,
    renderEnergyDialogShell,
    renderDialogContent,
} from './helpers/render-tables.mjs';
import {
    DatacenterAnswersSchema,
    DatacenterEnergySchema,
} from '../src/models/Datacenter/schema.ts';
import { formatNumber } from '../src/utils/format.ts';
import en from '../src/i18n/en-GB/index.ts';

const backPath = `d="${symRoundedArrowBack.split('|')[0]}"`;
const closePath = `d="${symRoundedClose.split('|')[0]}"`;

const datacenter = (overrides = {}) =>
    DatacenterAnswersSchema.parse({
        id: 'dc-1',
        generalInfo: { name: 'Main datacenter', abbreviation: 'DC' },
        ...overrides,
    });

const filled = (overrides = {}) =>
    datacenter({
        energy: {
            location: 'Lausanne, Switzerland',
            locationComment: 'Primary site',
            carbonIntensity: 500,
            carbonIntensityComment: 'Swiss grid mix average',
            pue: 1.2,
            pueComment: 'Includes cooling',
            energyConsumption: 100,
            energyComment: 'Metered via PDU',
            comment: 'Datacenter note',
            ...overrides,
        },
    });

test('summary table exposes the master-detail columns, including PUE', async () => {
    const { columns } = await renderEnergyTable();
    assert.deepEqual(
        columns.map((column) => column.name),
        ['datacenter', 'location', 'carbonIntensity', 'pue', 'energyConsumption', 'actions'],
    );
    assert.equal(columns.at(-1).align, 'right');
    assert.equal(columns.at(-1).label, '');
    assert.deepEqual(
        columns.map((column) => column.label),
        [
            en.energyColumns.datacenter,
            en.energyColumns.location,
            en.energyColumns.carbonIntensity,
            en.energyColumns.pue,
            en.energyColumns.energyConsumption,
            '',
        ],
    );
});

test('measured column headers carry an info icon with a translated tooltip', async () => {
    const result = await renderEnergyTable({ datacenters: [filled()] });
    const columnTooltips = result.columns
        .filter((column) => 'headerTooltip' in column)
        .map((column) => [column.name, column.headerTooltip]);
    assert.deepEqual(columnTooltips, [
        ['location', en.energyLocationTooltip],
        ['carbonIntensity', en.energyCarbonIntensityTooltip],
        ['pue', en.energyPueTooltip],
        ['energyConsumption', en.energyConsumptionTooltip],
    ]);

    // The datacenter column stays plain; the four measured headers get the icon.
    const infoPath = `d="${symRoundedInfo.split('|')[0]}"`;
    assert.equal(result.html.split(infoPath).length - 1, 4);
    assert.match(result.html, /Datacenter (?:<!--[\s\S]*?-->)?<\/th>/);
    assert.match(result.html, /Location <i aria-hidden="true" class="q-icon q-ml-xs/);
});

test('master list columns stay schema-free now that editing happens in the dialog', async () => {
    const { columns } = await renderEnergyTable();
    assert.deepEqual(
        columns.filter((column) => column.zod).map((column) => column.name),
        [],
    );
});

test('summary rows format measurements and keep comments out of the master list', async () => {
    const { html, inputs } = await renderEnergyTable({ datacenters: [filled()] });
    assert.ok(html.includes('DC — Main datacenter'));
    assert.ok(html.includes('Lausanne, Switzerland'));
    assert.ok(html.includes('500 gCO₂/kWh'));
    // PUE is a calculation parameter rendered in its own summary column.
    assert.ok(html.includes(`>${formatNumber(1.2)}<`));
    // Energy consumption is a calculation parameter, so it is summarised with its unit.
    assert.ok(html.includes('100 kWh'));
    // Every comment still lives in the detail dialog only.
    assert.doesNotMatch(html, /Swiss grid mix average/);
    assert.doesNotMatch(html, /Datacenter note/);
    assert.doesNotMatch(html, /Metered via PDU/);
    // Master list is read-only: no inline validated inputs.
    assert.equal(inputs.length, 0);
});

test('energy consumption is rendered with a thousands separator', async () => {
    const { html } = await renderEnergyTable({
        datacenters: [filled({ energyConsumption: 12345 })],
    });
    assert.ok(html.includes('12,345 kWh'));
});

test('summary rows fall back to a dash for empty values', async () => {
    const { html } = await renderEnergyTable({ datacenters: [datacenter()] });
    const dashes = html.match(/—/g) ?? [];
    assert.ok(
        dashes.length >= 3,
        'location, carbon intensity and energy consumption fall back to a dash',
    );
    assert.doesNotMatch(html, /null|undefined|NaN/);
});

test('view, edit and clear actions are rendered per row', async () => {
    const { buttons } = await renderEnergyTable({ datacenters: [datacenter()] });
    const labels = buttons.map((control) => control.$attrs['aria-label']);
    assert.ok(labels.includes(en.energyViewRow));
    assert.ok(labels.includes(en.energyEditRow));
    assert.ok(labels.includes(en.energyDcClear));
});

test('clear action confirms and resets the energy block only', async () => {
    const result = await renderEnergyTable({ datacenters: [filled()] });
    const clear = result.buttons.find(
        (control) => control.$attrs['aria-label'] === en.energyDcClear,
    );
    clear.$emit('click');

    assert.equal(result.dialogs.length, 1);
    assert.equal(
        result.dialogs[0].options.message,
        en.energyClearConfirmMessage.replace('{name}', 'DC — Main datacenter'),
    );
    // Nothing is cleared before the confirmation is accepted.
    assert.equal(result.store.datacenters[0].energy.carbonIntensity, 500);

    result.dialogs[0].confirm();
    // Both calculation parameters are cleared together.
    assert.equal(result.store.datacenters[0].energy.carbonIntensity, null);
    assert.equal(result.store.datacenters[0].energy.energyConsumption, null);
    assert.equal(result.store.datacenters[0].energy.comment, '');
    // General information is preserved.
    assert.equal(result.store.datacenters[0].generalInfo.name, 'Main datacenter');
});

test('detail dialog shell shows the title, mode badge and mode-specific header actions', async () => {
    const readShell = await renderEnergyDialogShell({ row: filled(), readonly: true });
    const readHtml = await renderDialogContent(readShell);
    // The header no longer offers a back arrow; viewing ends with a single close action.
    assert.ok(!readHtml.includes(backPath));
    assert.ok(readHtml.includes('DC — Main datacenter'));
    assert.ok(readHtml.includes(en.energyDcTitle));
    assert.ok(readHtml.includes(en.inventoryModeReadonly));
    assert.ok(readHtml.includes(closePath));
    assert.ok(!readHtml.includes(en.commonCancel));
    assert.ok(!readHtml.includes(en.commonSave));

    const editShell = await renderEnergyDialogShell({ row: filled() });
    const editHtml = await renderDialogContent(editShell);
    assert.ok(!editHtml.includes(backPath));
    assert.ok(editHtml.includes(en.inventoryModeEditing));
    assert.ok(editHtml.includes(en.commonCancel));
    assert.ok(editHtml.includes(en.commonSave));
    assert.ok(!editHtml.includes(closePath));
});

test('Cancel discards the draft while Save publishes it to the row', async () => {
    for (const [label, committed] of [
        [en.commonSave, true],
        [en.commonCancel, false],
    ]) {
        const row = filled();
        const shell = await renderEnergyDialogShell({ row });
        // Render the dialog body so the header buttons belong to this dialog instance.
        const content = await renderTables({
            render: () => h('div', shell.modalDialogs[0].$slots.default()),
        });

        const location = content.zodInputs.find(
            (control) => control.$attrs['data-field'] === 'location',
        );
        location.$emit('update:modelValue', 'Geneva');

        const action = content.buttons.find((control) => control.$props.label === label);
        action.$.vnode.props.onClick();

        // Neither action touches the row until Save publishes the draft.
        assert.equal(row.energy.location, committed ? 'Geneva' : 'Lausanne, Switzerland');
    }
});

test('detail form renders every energy field with deep-link attributes', async () => {
    const { html, zodInputs } = await renderEnergyDialog({ row: filled() });

    for (const group of Object.values(en.energyGroups)) {
        const escaped = group.replaceAll('&', '&amp;');
        assert.ok(html.includes(escaped), `missing group ${group}`);
    }

    const fields = zodInputs.map((control) => control.$attrs['data-field']);
    assert.deepEqual([...fields].toSorted(), Object.keys(DatacenterEnergySchema.shape).toSorted());
    for (const control of zodInputs) {
        assert.equal(control.$attrs['data-row-id'], 'dc-1');
    }
});

test('edit mode binds every input to its canonical schema', async () => {
    const { zodInputs } = await renderEnergyDialog({ row: filled() });
    for (const control of zodInputs) {
        assert.equal(
            control.$props.schema,
            DatacenterEnergySchema.shape[control.$attrs['data-field']],
        );
    }
});

test('readonly mode renders text blocks without editable inputs', async () => {
    const { html, zodInputs } = await renderEnergyDialog({ row: filled(), readonly: true });
    assert.equal(zodInputs.length, 0);
    assert.ok(html.includes('Lausanne, Switzerland'));
    assert.ok(html.includes('500 gCO₂/kWh'));
    assert.ok(html.includes('1.2'));
    assert.ok(html.includes('100 kWh'));
    assert.ok(html.includes('Datacenter note'));
});

test('detail section headings carry tooltips in both modes, General comment stays plain', async () => {
    for (const readonly of [false, true]) {
        const result = await renderEnergyDialog({ row: filled(), readonly });
        const texts = await Promise.all(
            result.tooltips.map(async (tooltip) => {
                const html = await renderToString(
                    createSSRApp({ render: () => h('div', tooltip.$slots.default()) }),
                );
                return html.replace(/<[^>]*>/g, '').replaceAll('&#39;', "'");
            }),
        );
        assert.equal(texts.length, 4, `mode ${readonly ? 'readonly' : 'edit'}`);
        assert.deepEqual(
            texts.toSorted(),
            [
                en.energyLocationTooltip,
                en.energyCarbonIntensityTooltip,
                en.energyPueTooltip,
                en.energyConsumptionTooltip,
            ].toSorted(),
        );
        const infoPath = `d="${symRoundedInfo.split('|')[0]}"`;
        assert.equal(result.html.split(infoPath).length - 1, 4);
        // The General comment heading stays plain: the label meets `</div>` directly.
        assert.ok(
            result.html.includes(`text-dark">${en.energyGroups.general}</div>`),
            `General comment must stay plain in ${readonly ? 'readonly' : 'edit'} mode`,
        );
    }
});
