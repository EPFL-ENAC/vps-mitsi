import { z } from 'zod';
import { EditorNumberSchema, draftField, nullableNumber } from 'src/models/shared/schema';

/** Datacenter information whose completion belongs to the Scope block. */
const DatacenterGeneralInfoShapeSchema = z.object({
    abbreviation: z.string(),
    name: z.string(),
    comment: z.string(),
});

export const DatacenterGeneralInfoSchema = DatacenterGeneralInfoShapeSchema.extend({
    abbreviation: z.string().min(1),
    name: z.string().min(1),
    comment: z.string().optional().default(''),
});

export const DatacenterGeneralInfoAnswersSchema = DatacenterGeneralInfoSchema.extend({
    abbreviation: draftField(DatacenterGeneralInfoSchema.shape.abbreviation, ''),
    name: draftField(DatacenterGeneralInfoSchema.shape.name, ''),
    comment: DatacenterGeneralInfoSchema.shape.comment.default(''),
});

/** Energy information owned by a datacenter. */
const DatacenterEnergyShapeSchema = z.object({
    comment: z.string(),
    location: z.string(),
    locationComment: z.string(),
    /** Carbon intensity of the grid mix (gCO₂/kWh). */
    carbonIntensity: EditorNumberSchema,
    carbonIntensityComment: z.string(),
    /** Optional; the report must note whether PUE was included. */
    pue: EditorNumberSchema,
    pueComment: z.string(),
    /** Grid electricity consumed (kWh over the monitoring period). */
    energyConsumption: EditorNumberSchema,
    energyComment: z.string(),
});

export const DatacenterEnergySchema = DatacenterEnergyShapeSchema.extend({
    comment: z.string().trim(),
    location: z.string().trim(),
    locationComment: z.string().trim(),
    carbonIntensity: z.number().min(0),
    carbonIntensityComment: z.string().trim(),
    pue: nullableNumber(z.number().min(0)),
    pueComment: z.string().optional().default(''),
    energyConsumption: z.number().min(0),
    energyComment: z.string().trim(),
});

export const DatacenterEnergyAnswersSchema = DatacenterEnergySchema.extend({
    comment: DatacenterEnergySchema.shape.comment.default(''),
    location: DatacenterEnergySchema.shape.location.default(''),
    locationComment: DatacenterEnergySchema.shape.locationComment.default(''),
    carbonIntensity: nullableNumber(DatacenterEnergySchema.shape.carbonIntensity).default(null),
    carbonIntensityComment: DatacenterEnergySchema.shape.carbonIntensityComment.default(''),
    pue: DatacenterEnergySchema.shape.pue.default(null),
    pueComment: DatacenterEnergySchema.shape.pueComment.default(''),
    energyConsumption: nullableNumber(DatacenterEnergySchema.shape.energyConsumption).default(null),
    energyComment: DatacenterEnergySchema.shape.energyComment.default(''),
});

export const DatacenterShapeSchema = z.object({
    id: z.string().min(1),
    generalInfo: DatacenterGeneralInfoShapeSchema,
    energy: DatacenterEnergyShapeSchema,
});

export const DatacenterSchema = DatacenterShapeSchema.extend({
    generalInfo: DatacenterGeneralInfoSchema,
    energy: DatacenterEnergySchema,
});

export const DatacenterAnswersSchema = DatacenterSchema.extend({
    generalInfo: DatacenterGeneralInfoAnswersSchema.default(() =>
        DatacenterGeneralInfoAnswersSchema.parse({}),
    ),
    energy: DatacenterEnergyAnswersSchema.default(() => DatacenterEnergyAnswersSchema.parse({})),
});

export type DatacenterGeneralInfo = z.output<typeof DatacenterGeneralInfoShapeSchema>;

export type DatacenterEnergy = z.output<typeof DatacenterEnergyShapeSchema>;

export type EnergyMeasurements = Pick<
    z.infer<typeof DatacenterEnergySchema>,
    'energyConsumption' | 'carbonIntensity' | 'pue'
>;

export type DatacenterDraft = z.output<typeof DatacenterShapeSchema>;

export type Datacenter = z.infer<typeof DatacenterSchema>;
