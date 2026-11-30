import { z } from 'zod';
import {
    FunctionalUnitAnswersSchema,
    FunctionalUnitSchema,
    FunctionalUnitShapeSchema,
} from 'src/models/FunctionalUnit/schema';
import { EditorNumberSchema, draftField, draftNumber } from 'src/models/shared/schema';

/** A line in the "included in the IT service" or "excluded from the IT service" tables. */
const BoundaryItemShapeSchema = z.object({
    // UI must generate a uuid when creating a row; '' is only a parse fallback.
    id: z.string(),
    type: z.string(),
    purpose: z.string(),
    reason: z.string(),
});

export const BoundaryItemSchema = BoundaryItemShapeSchema.extend({
    type: z.string().min(1),
    purpose: z.string().min(1),
    reason: z.string().min(1),
});

export const BoundaryItemAnswersSchema = BoundaryItemSchema.extend({
    id: draftField(BoundaryItemSchema.shape.id, ''),
    type: draftField(BoundaryItemSchema.shape.type, ''),
    purpose: draftField(BoundaryItemSchema.shape.purpose, ''),
    reason: draftField(BoundaryItemSchema.shape.reason, ''),
});

/** Everything captured in the "Scope of the assessment" block. */
export const ScopeShapeSchema = z.object({
    organizationName: z.string(),
    assessors: z.string(),
    serviceName: z.string(),
    function: z.string(),
    functionalUnit: FunctionalUnitShapeSchema,
    includedItems: z.array(BoundaryItemShapeSchema),
    excludedItems: z.array(BoundaryItemShapeSchema),
    /** Assessment lifespan, in years. */
    lifespanYears: EditorNumberSchema,
});

export const ScopeSchema = ScopeShapeSchema.extend({
    organizationName: z.string().min(1),
    assessors: z.string().min(1),
    serviceName: z.string().min(1),
    function: z.string().min(1),
    functionalUnit: FunctionalUnitSchema,
    includedItems: z.array(BoundaryItemSchema),
    excludedItems: z.array(BoundaryItemSchema),
    lifespanYears: z.number().min(1),
});

export const ScopeAnswersSchema = ScopeSchema.extend({
    organizationName: draftField(ScopeSchema.shape.organizationName, ''),
    assessors: draftField(ScopeSchema.shape.assessors, ''),
    serviceName: draftField(ScopeSchema.shape.serviceName, ''),
    function: draftField(ScopeSchema.shape.function, ''),
    functionalUnit: FunctionalUnitAnswersSchema.default(() =>
        FunctionalUnitAnswersSchema.parse({}),
    ),
    includedItems: z.array(BoundaryItemAnswersSchema).default(() => []),
    excludedItems: z.array(BoundaryItemAnswersSchema).default(() => []),
    lifespanYears: draftNumber(ScopeSchema.shape.lifespanYears),
});

export type BoundaryItem = z.output<typeof BoundaryItemShapeSchema>;

export type Scope = z.output<typeof ScopeShapeSchema>;
