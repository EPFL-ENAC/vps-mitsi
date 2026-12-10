import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import { Quasar } from 'quasar';
import { z } from 'zod';
import ZodValidatedNumberInput from '../src/components/inputs/ZodValidatedNumberInput.vue';
import ZodValidatedTextInput from '../src/components/inputs/ZodValidatedTextInput.vue';
import ZodValidatedSelect from '../src/components/inputs/ZodValidatedSelect.vue';
import { DatacenterEnergySchema } from '../src/models/Datacenter/schema.ts';
import { HardwareItemSchema } from '../src/models/HardwareItem/schema.ts';
import { useSurveyDataStore } from '../src/stores/surveyData.ts';
import en from '../src/i18n/en-GB/index.ts';

/** Render the real Quasar input and capture its public API, without a DOM stub. */
async function renderInput(component, props, slots = {}) {
    let input;
    const updates = [];
    const context = { req: { headers: {} } };
    const pinia = createPinia();
    const app = createSSRApp({
        render: () =>
            h(
                component,
                {
                    modelValue: '',
                    ...props,
                    'onUpdate:modelValue': (value) => updates.push(value),
                },
                slots,
            ),
    });
    app.mixin({
        created() {
            // eslint-disable-next-line @typescript-eslint/no-this-alias -- capture the rendered instance
            if (this.$options.name === 'QInput' || this.$options.name === 'QSelect') input = this;
        },
    });
    app.use(Quasar, {}, context);
    app.use(pinia);
    app.use(createI18n({ legacy: false, locale: 'en', messages: { en } }));
    const html = await renderToString(app, context);
    assert.ok(input);
    return { html, input, updates, store: useSurveyDataStore(pinia) };
}

test('field wrappers autosave on blur by default and forward the blur event with either setting', async (t) => {
    const blurEvent = new Event('blur');
    for (const [component, schema] of [
        [ZodValidatedNumberInput, HardwareItemSchema.shape.quantity],
        [ZodValidatedTextInput, z.string()],
        [ZodValidatedSelect, HardwareItemSchema.shape.category],
    ]) {
        for (const options of [{}, { autosaveOnBlur: false }]) {
            const forwarded = [];
            const { input, store } = await renderInput(component, {
                schema,
                ...options,
                onBlur: (event) => forwarded.push(event),
            });
            const autosave = t.mock.method(store, 'autosave', () => {});
            input.$emit('blur', blurEvent);
            assert.equal(autosave.mock.callCount(), options.autosaveOnBlur === false ? 0 : 1);
            assert.deepEqual(forwarded, [blurEvent]);
        }
    }
});

test('number inputs convert values without clamping, defaulting or losing clear values', async () => {
    const { input, updates } = await renderInput(ZodValidatedNumberInput, {
        schema: HardwareItemSchema.shape.quantity,
    });
    for (const value of ['2', '1.5', '-1', 0, 'invalid', '', null])
        input.$emit('update:modelValue', value);
    assert.deepEqual(updates, [2, 1.5, -1, 0, 'invalid', null, null]);
    assert.equal(input.rules[0](-1), 'Must be at least 1.');
    assert.equal(input.rules[0](1.5), 'Must be a whole number.');
});

test('optional numeric inputs normalize clearing to undefined and preserve zero', async () => {
    const { input, updates } = await renderInput(ZodValidatedNumberInput, {
        schema: HardwareItemSchema.shape.rackUnit,
    });
    for (const value of ['', null, undefined, 0]) input.$emit('update:modelValue', value);
    assert.deepEqual(updates, [undefined, undefined, undefined, 0]);
});

test('nullable decimals accept clearing and unbounded attributes are omitted', async () => {
    const { html, input } = await renderInput(ZodValidatedNumberInput, {
        schema: DatacenterEnergySchema.shape.pue,
        modelValue: null,
    });
    assert.match(html, /min="0"/);
    assert.match(html, /step="any"/);
    assert.doesNotMatch(html, /\bmax=/);
    assert.equal(input.rules[0](null), true);
    assert.equal(input.rules[0](''), true);
    assert.equal(input.rules[0](1.25), true);
    assert.equal(input.rules[0](-1), 'Must be at least 0.');
});

test('text inputs forward textarea styling, slots and events while preserving text', async () => {
    let focused = 0;
    const { html, input, updates } = await renderInput(
        ZodValidatedTextInput,
        {
            schema: z.string().min(1),
            type: 'textarea',
            class: 'description-field',
            style: { width: '240px' },
            outlined: true,
            dense: true,
            placeholder: 'Describe the service',
            'aria-label': 'Description',
            onFocus: () => focused++,
        },
        {
            default: () => h('span', 'Tooltip content'),
            append: () => h('span', 'Append content'),
        },
    );
    assert.match(html, /<textarea/);
    assert.match(html, /description-field/);
    assert.match(html, /width:240px/);
    assert.match(html, /q-field--outlined/);
    assert.match(html, /q-field--dense/);
    assert.match(html, /placeholder="Describe the service"/);
    assert.match(html, /aria-label="Description"/);
    assert.match(html, /Tooltip content/);
    assert.match(html, /Append content/);
    input.$emit('focus', {});
    input.$emit('update:modelValue', '001');
    input.$emit('update:modelValue', '');
    assert.equal(focused, 1);
    assert.deepEqual(updates, ['001', '']);
    assert.equal(input.rules[0](''), 'This field is required.');
});

test('formatted number inputs display thousand separators and parse grouped text back', async () => {
    const schema = DatacenterEnergySchema.shape.energyConsumption;
    const { html, input } = await renderInput(ZodValidatedNumberInput, {
        schema,
        formatThousands: true,
        modelValue: 1234.5,
    });
    // The model keeps the number; only the displayed value is grouped.
    assert.equal(input.$props.modelValue, '1,234.5');
    assert.match(html, /1,234\.5/);
    // Grouped fields type as text so a comma is never rejected by the browser.
    assert.match(html, /type="text"/);
    assert.match(html, /inputmode="decimal"/);

    // Grouped text is parsed back to a number, so the model stays numeric.
    const grouped = await renderInput(ZodValidatedNumberInput, {
        schema,
        formatThousands: true,
        modelValue: 0,
    });
    for (const value of ['1,234', '2,500.75', '']) grouped.input.$emit('update:modelValue', value);
    assert.deepEqual(grouped.updates, [1234, 2500.75, null]);

    // Rules run against the grouped display text, so separators must not read as invalid.
    assert.equal(input.rules[0]('1,568.32'), true);
    assert.equal(input.rules[0]('14,921'), true);
    assert.equal(input.rules[0]('12a'), 'Must be a number.');

    // Without the flag the raw number is displayed and no group separator appears.
    const plain = await renderInput(ZodValidatedNumberInput, { schema, modelValue: 1234.5 });
    assert.equal(plain.input.$props.modelValue, 1234.5);
    assert.doesNotMatch(plain.html, /1,234\.5/);
    assert.match(plain.html, /type="number"/);
});
