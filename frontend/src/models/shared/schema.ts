import { z } from 'zod';

/** A numeric editor may hold an unanswered value or text that failed parsing. */
export const EditorNumberSchema = z.union([z.number(), z.string(), z.null()]);

/** Quasar clears numeric inputs to an empty string or null. */
const emptyToUndefined = (value: unknown) => (value === '' || value === null ? undefined : value);

/** Accept a declared placeholder in drafts without relaxing other constraints. */
export function draftField<
    S extends z.ZodType,
    D extends z.output<S> & (string | number | boolean),
>(schema: S, defaultValue: D) {
    return schema.or(z.literal(defaultValue)).default(defaultValue);
}

/** Required numeric fields may be unanswered in a draft, never fabricated measurements. */
export function draftNumber<S extends z.ZodNumber>(schema: S) {
    return nullableNumber(schema);
}

/** Empty optional numbers are absent, including during whole-row validation. */
export function optionalNumber(schema = z.number()) {
    return z.preprocess(emptyToUndefined, schema.optional());
}

/** Empty numeric inputs are unanswered values, never zero measurements. */
export function nullableNumber(schema: z.ZodNumber = z.number()) {
    return z.preprocess(
        (value) => (value === '' || value === undefined || value === null ? null : value),
        schema.nullable(),
    );
}
