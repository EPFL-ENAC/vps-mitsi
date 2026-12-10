import { z } from 'zod';
import { EditorNumberSchema, draftField, draftNumber } from 'src/models/shared/schema';

export const MonitoringUnitSchema = z.enum(['day', 'week', 'month', 'year']);

/** The usage monitoring period (how long measured consumption covers). */
export const MonitoringPeriodShapeSchema = z.object({
    unit: z.string(),
    value: EditorNumberSchema,
    comment: z.string(),
});

export const MonitoringPeriodSchema = MonitoringPeriodShapeSchema.extend({
    unit: MonitoringUnitSchema,
    value: z.number().min(1),
    comment: z.string().optional().default(''),
});

export const MonitoringPeriodAnswersSchema = MonitoringPeriodSchema.extend({
    unit: draftField(MonitoringPeriodSchema.shape.unit, 'day'),
    value: draftNumber(MonitoringPeriodSchema.shape.value),
    comment: draftField(MonitoringPeriodSchema.shape.comment, ''),
});

export type MonitoringUnit = z.infer<typeof MonitoringUnitSchema>;

export type MonitoringPeriod = z.output<typeof MonitoringPeriodShapeSchema>;
