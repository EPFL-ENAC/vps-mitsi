import assert from 'node:assert/strict';
import { test } from 'node:test';
import { h } from 'vue';
import { createPinia } from 'pinia';
import { LocalStorage } from 'quasar';
import { symRoundedArrowBack, symRoundedClose } from '@quasar/extras/material-symbols-rounded';
import {
    renderInventoryTable,
    renderInventoryDialog,
    renderInventoryDialogShell,
    renderDialogContent,
    renderTables,
} from './helpers/render-tables.mjs';
import { DatacenterAnswersSchema } from '../src/models/Datacenter/schema.ts';
import {
    HardwareItemAnswersSchema,
    HardwareItemSchema,
} from '../src/models/HardwareItem/schema.ts';
import { useSurveyDataStore } from '../src/stores/surveyData.ts';
import en from '../src/i18n/en-GB/index.ts';

const backPath = `d="${symRoundedArrowBack.split('|')[0]}"`;
const closePath = `d="${symRoundedClose.split('|')[0]}"`;

const datacenter = (overrides = {}) =>
    DatacenterAnswersSchema.parse({
        id: 'dc-1',
        generalInfo: { name: 'Main datacenter', abbreviation: 'DC' },
        ...overrides,
    });

async function openInventoryEditor(shell, row, options = {}) {
    const dialog = shell.instances.find(
        (instance) => instance.$.type.__name === 'HardwareDetailDialog',
    );
    await dialog.$.exposed.showAndFocus(row, { mode: 'edit', ...options });
    // Render the dialog body so the form controls and header actions share one instance.
    return renderTables({
        render: () => h('div', shell.modalDialogs[0].$slots.default()),
    });
}

test('summary table exposes exactly the six master-detail columns', async () => {
    const { columns } = await renderInventoryTable();
    assert.deepEqual(
        columns.map((column) => column.name),
        ['category', 'name', 'description', 'quantity', 'datacenterId', 'actions'],
    );
    assert.equal(columns.at(-1).align, 'right');
    assert.deepEqual(
        columns.map((column) => column.label),
        [
            en.inventoryColumns.category,
            en.inventoryColumns.name,
            en.inventoryColumns.description,
            en.inventoryColumns.quantity,
            en.inventoryColumns.datacenterId,
            '',
        ],
    );
});

test('summary rows render translated category, name fallback, quantity and datacenter', async () => {
    const row = HardwareItemAnswersSchema.parse({
        id: 'h1',
        category: 'storage_bay',
        quantity: 4,
        datacenterId: 'dc-1',
    });
    const { html } = await renderInventoryTable({ hardware: [row], datacenters: [datacenter()] });
    assert.ok(html.includes(en.inventoryCategory_storage_bay));
    assert.ok(html.includes(en.inventoryColumns.name));
    assert.ok(html.includes('>4<'));
    assert.ok(html.includes('DC — Main datacenter'));

    const hidden = await renderInventoryTable({ hardware: [row] });
    assert.ok(hidden.html.includes('>—<'));
});

test('view, edit and delete actions are rendered per row', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1' });
    const { buttons } = await renderInventoryTable({ hardware: [row] });
    const labels = buttons.map((control) => control.$attrs['aria-label']);
    assert.ok(labels.includes(en.inventoryViewRow));
    assert.ok(labels.includes(en.inventoryEditRow));
    assert.ok(labels.includes(en.inventoryDeleteRow));
});

test('delete action confirms and removes the row', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1', name: 'Router' });
    const result = await renderInventoryTable({ hardware: [row] });
    const remove = result.buttons.find(
        (control) => control.$attrs['aria-label'] === en.inventoryDeleteRow,
    );
    remove.$emit('click');
    assert.equal(result.dialogs.length, 1);
    assert.equal(
        result.dialogs[0].options.message,
        en.inventoryDeleteConfirmMessage.replace('{name}', 'Router'),
    );
    result.dialogs[0].confirm();
    assert.equal(result.store.hardware.length, 0);
});

test('detail dialog shell exposes the unified header, title context and mode badge', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1', name: 'Server' });
    const readShell = await renderInventoryDialogShell({ row, readonly: true });
    const readHtml = await renderDialogContent(readShell);
    // The header no longer offers a back arrow; viewing ends with a single close action.
    assert.ok(!readHtml.includes(backPath));
    assert.ok(readHtml.includes('Server'));
    assert.ok(readHtml.includes(en.inventoryCategory_server));
    assert.ok(readHtml.includes(en.inventoryModeReadonly));
    assert.ok(readHtml.includes(closePath));
    assert.ok(!readHtml.includes(en.commonCancel));
    assert.ok(!readHtml.includes(en.inventoryDialogSave));

    const editShell = await renderInventoryDialogShell({ row });
    const editHtml = await renderDialogContent(editShell);
    assert.ok(!editHtml.includes(backPath));
    assert.ok(editHtml.includes(en.inventoryModeEditing));
    assert.ok(editHtml.includes(en.commonCancel));
    assert.ok(editHtml.includes(en.inventoryDialogSave));
    assert.ok(!editHtml.includes(closePath));

    const untitled = await renderInventoryDialogShell({
        row: HardwareItemAnswersSchema.parse({ id: 'h2' }),
    });
    const untitledHtml = await renderDialogContent(untitled);
    assert.ok(untitledHtml.includes('Untitled'));
});

test('detail form renders every group and field with deep-link attributes', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1', name: 'Server', storageType: 'SSD' });
    const { html, inputs, selects, toggles } = await renderInventoryDialog({
        row,
        datacenters: [datacenter()],
    });

    for (const group of Object.values(en.inventoryGroups)) {
        const escaped = group.replaceAll('&', '&amp;');
        assert.ok(html.includes(escaped), `missing group ${group}`);
    }

    const fields = new Set([
        ...inputs.map((control) => control.$attrs['data-field']),
        ...selects.map((control) => control.$attrs['data-field']),
        ...toggles.map((control) => control.$attrs['data-field']),
    ]);
    // The custom category name is not a grid field: it swaps into the category cell instead.
    assert.equal(fields.has('categoryOther'), false);
    assert.deepEqual(
        [...fields].toSorted(),
        Object.keys(HardwareItemSchema.shape)
            .filter(
                (field) =>
                    field !== 'id' &&
                    field !== 'categoryOther' &&
                    field !== 'memoryTotalGb' &&
                    field !== 'storageTotal',
            )
            .toSorted(),
    );
    for (const control of [...inputs, ...selects, ...toggles]) {
        assert.equal(control.$attrs['data-row-id'], 'h1');
    }
});

test('the category cell swaps in place for a validated custom name', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1', category: 'other' });
    row.categoryOther = 'Rack PDU';
    const { html, inputs, selects, zodInputs, buttons } = await renderInventoryDialog({
        row,
        datacenters: [datacenter()],
    });

    // The same grid slot renders a text input instead of the select; no extra field appears.
    const customName = inputs.find((control) => control.$attrs['data-field'] === 'categoryOther');
    assert.ok(customName, 'missing the custom category input');
    assert.equal(customName.$props.label, en.inventoryColumns.categoryOther);
    assert.equal(customName.$attrs['data-row-id'], 'h1');
    assert.equal(customName.$props.modelValue, 'Rack PDU');
    assert.equal(
        selects.some((control) => control.$attrs['data-field'] === 'category'),
        false,
    );
    assert.equal(
        zodInputs.find((control) => control.$attrs['data-field'] === 'categoryOther').$props.schema,
        HardwareItemSchema.shape.categoryOther,
    );

    // The back button leaves the custom mode and clears the name.
    const back = buttons.find((control) => control.$attrs['aria-label'] === en.commonBack);
    assert.ok(back, 'missing the back button');
    assert.equal(back.$props.icon, symRoundedArrowBack);
    assert.ok(html.includes(backPath));
    back.$emit('click');
    assert.equal(row.category, 'server');
    assert.equal(row.categoryOther, '');
});

test('the standard category select ends with the "add other" option', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1', name: 'Server A' });
    const { selects } = await renderInventoryDialog({
        row,
        datacenters: [datacenter()],
        messages: {
            ...en,
            inventoryCategory_server: 'Translated server',
        },
    });
    const category = selects.find((control) => control.$attrs['data-field'] === 'category');
    const options = category.$props.options;

    // Selecting "+ Add other category" flips the row into the custom name input.
    category.$emit('update:modelValue', options.at(-1).value);
    assert.equal(row.category, 'other');
    assert.deepEqual(options.at(-1), {
        label: `+ ${en.inventoryCategoryAddOther}`,
        value: 'other',
    });
    assert.deepEqual(
        options.map((option) => option.value),
        ['server', 'compute_server', 'storage_bay', 'network_device', 'spare_part', 'other'],
    );
    assert.equal(options[0].label, 'Translated server');
    assert.equal(options.at(-1).label.includes(en.inventoryCategoryAddOther), true);
});

test('summary rows show the custom category name instead of a category key', async () => {
    const custom = HardwareItemAnswersSchema.parse({
        id: 'h1',
        category: 'other',
        categoryOther: 'Rack PDU',
        quantity: 2,
        datacenterId: 'dc-1',
    });
    const unnamed = HardwareItemAnswersSchema.parse({ id: 'h2', category: 'other', quantity: 1 });
    const { html } = await renderInventoryTable({
        hardware: [custom, unnamed],
        datacenters: [datacenter()],
    });
    assert.ok(html.includes('Rack PDU'));
    assert.equal(html.includes('inventoryCategory_'), false);
    assert.ok(html.includes(en.inventoryCategory_other));
});

test('readonly mode renders text details without editable inputs', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1', name: 'Server A' });
    const { html, inputs, selects, toggles } = await renderInventoryDialog({ row, readonly: true });
    assert.equal(inputs.length, 0);
    assert.equal(selects.length, 0);
    assert.equal(toggles.length, 0);
    assert.ok(html.includes('Server A'));
    assert.ok(html.includes(en.inventoryColumns.memoryTotalGb));
});

test('edit mode keeps controls enabled', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1' });
    const { inputs, selects, toggles } = await renderInventoryDialog({ row });
    for (const control of [...inputs, ...selects, ...toggles]) {
        assert.equal(control.$props.disable, false);
    }
});

test('enum and datacenter options come from the schema and the store', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1' });
    const { selects } = await renderInventoryDialog({
        row,
        datacenters: [datacenter()],
        messages: {
            ...en,
            inventoryCategory_server: 'Translated server',
        },
    });
    const category = selects.find((control) => control.$attrs['data-field'] === 'category');
    assert.equal(
        category.$props.options.find((option) => option.value === 'server').label,
        'Translated server',
    );
    const datacenterSelect = selects.find(
        (control) => control.$attrs['data-field'] === 'datacenterId',
    );
    assert.deepEqual(datacenterSelect.$props.options, [
        { label: 'DC — Main datacenter', value: 'dc-1' },
    ]);
});

test('storage technology appears for SSDs only and clears when the type changes', async () => {
    const row = HardwareItemAnswersSchema.parse({ id: 'h1', storageType: 'SSD' });
    row.storageTechnology = 'TLC';
    const { selects } = await renderInventoryDialog({ row, datacenters: [datacenter()] });
    const field = (control) => control.$attrs['data-field'] === 'storageTechnology';
    const technology = selects.find(field);
    assert.ok(technology, 'missing the SSD technology select');

    const storageType = selects.find((control) => control.$attrs['data-field'] === 'storageType');
    storageType.$emit('update:modelValue', 'HDD');
    assert.equal(row.storageType, 'HDD');
    assert.equal(row.storageTechnology, undefined);

    const { selects: nextSelects } = await renderInventoryDialog({
        row,
        datacenters: [datacenter()],
    });
    assert.equal(nextSelects.some(field), false);
});

test('Save and close publishes a newly added row to the store; Cancel discards it', async () => {
    for (const [label, committed] of [
        [en.inventoryDialogSave, true],
        [en.commonCancel, false],
    ]) {
        const shell = await renderInventoryTable({ datacenters: [datacenter()] });
        const row = shell.store.addHardwareItem();
        const content = await openInventoryEditor(shell, row, { isNew: true });

        const value = (field, next) =>
            content.instances
                .find((control) => control.$attrs['data-field'] === field)
                .$emit('update:modelValue', next);
        value('name', 'Server A');
        value('quantity', 2);
        value('datacenterId', 'dc-1');
        value('impactManufacturingDistributionEol', 10);
        value('cpuQuantity', 4);

        content.buttons.find((control) => control.$props.label === label).$.vnode.props.onClick();

        const [stored] = shell.store.hardware;
        // Cancel on a new row drops it again; Save publishes the draft onto the store row.
        assert.equal(Boolean(stored), committed);
        if (committed) {
            assert.equal(shell.store.hardware[0].name, 'Server A');
            assert.equal(shell.store.hardware[0].quantity, 2);
            assert.equal(shell.store.hardware[0].datacenterId, 'dc-1');
            assert.equal(shell.store.hardware[0].impactManufacturingDistributionEol, 10);
            assert.equal(shell.store.hardware[0].cpuQuantity, 4);
            // Lower sections stay unanswered instead of being fabricated.
            assert.equal(shell.store.hardware[0].memoryQuantity, null);
            assert.equal(shell.store.hardware[0].storageQuantity, null);
            assert.equal(shell.store.hardware[0].gpuQuantity, null);
            // The saved row is incomplete, so the store still reports it as missing.
            assert.equal(shell.store.missingMandatoryHardware, 1);
        } else {
            assert.equal(shell.store.missingMandatoryHardware, 0);
        }
    }
});

test('Save and close persists cleared hardware fields and Cancel preserves the original values', async (t) => {
    let snapshot;
    t.mock.method(LocalStorage, 'set', (_key, value) => {
        snapshot = JSON.stringify(value);
    });
    t.mock.method(LocalStorage, 'getItem', () => JSON.parse(snapshot));

    for (const [label, expected] of [
        [en.inventoryDialogSave, ['HDD', undefined, undefined]],
        [en.commonCancel, ['SSD', 'TLC', 42]],
    ]) {
        const hardware = HardwareItemAnswersSchema.parse({
            id: 'h1',
            storageType: 'SSD',
            storageTechnology: 'TLC',
            impactManufacturing: 42,
        });
        const shell = await renderInventoryTable({ hardware: [hardware] });
        assert.equal(shell.store.saveToStorage(), true);
        const content = await openInventoryEditor(shell, shell.store.hardware[0]);

        content.selects
            .find((select) => select.$attrs['data-field'] === 'storageType')
            .$emit('update:modelValue', 'HDD');
        content.inputs
            .find((input) => input.$attrs['data-field'] === 'impactManufacturing')
            .$emit('update:modelValue', '');
        content.buttons.find((button) => button.$props.label === label).$.vnode.props.onClick();

        const restored = useSurveyDataStore(createPinia());
        restored.loadFromStorage();
        for (const [row] of [shell.store.hardware, restored.hardware]) {
            assert.deepEqual(
                [row.storageType, row.storageTechnology, row.impactManufacturing],
                expected,
            );
        }
    }
});
