import { z } from 'zod';
import {
    DatacenterAnswersSchema,
    DatacenterSchema,
    DatacenterShapeSchema,
} from 'src/models/Datacenter/schema';
import { ScopeAnswersSchema, ScopeSchema, ScopeShapeSchema } from 'src/models/Scope/schema';
import {
    HardwareItemAnswersSchema,
    HardwareItemSchema,
    HardwareItemShapeSchema,
} from 'src/models/HardwareItem/schema';
import {
    MonitoringPeriodAnswersSchema,
    MonitoringPeriodSchema,
    MonitoringPeriodShapeSchema,
} from 'src/models/MonitoringPeriod/schema';
import {
    UnderlyingServiceAnswersSchema,
    UnderlyingServiceSchema,
    UnderlyingServiceShapeSchema,
} from 'src/models/UnderlyingService/schema';
import { ExportMetadataSchema } from 'src/models/ExportMetadata/schema';

/** Bumped whenever the persisted/exported JSON shape changes. */
// v5: unanswered numeric drafts are empty instead of numeric placeholders.
// v6: functional units may carry a custom resource name and manual fleet count.
// v7: memory and storage totals are display-only calculations, not persisted fields.
export const MITSI_SCHEMA_VERSION = 7;

/** Browser snapshots carry the editor's values without filling in missing fields. */
export const AssessmentShapeSchema = z.object({
    schemaVersion: z.literal(MITSI_SCHEMA_VERSION),
    scope: ScopeShapeSchema,
    hardware: z.array(HardwareItemShapeSchema),
    monitoringPeriod: MonitoringPeriodShapeSchema,
    datacenters: z.array(DatacenterShapeSchema),
    /** Whether embodied emissions of second-hand hardware are accounted for. */
    includeSecondHandEmbodied: z.boolean(),
    /** Whether underlying-service emissions are added to the total. */
    includeUnderlyingServices: z.boolean(),
    underlyingServices: z.array(UnderlyingServiceShapeSchema),
});

/** All required answers must be valid. */
export const CompleteAssessmentSchema = AssessmentShapeSchema.extend({
    metadata: ExportMetadataSchema.optional(),
    scope: ScopeSchema,
    hardware: z.array(HardwareItemSchema),
    monitoringPeriod: MonitoringPeriodSchema,
    datacenters: z.array(DatacenterSchema).min(1),
    underlyingServices: z.array(UnderlyingServiceSchema),
});

/** Portable JSON allows unanswered fields and validates supplied answers. */
export const AssessmentAnswersSchema = CompleteAssessmentSchema.extend({
    scope: ScopeAnswersSchema.default(() => ScopeAnswersSchema.parse({})),
    hardware: z.array(HardwareItemAnswersSchema).default(() => []),
    monitoringPeriod: MonitoringPeriodAnswersSchema.default(() =>
        MonitoringPeriodAnswersSchema.parse({}),
    ),
    datacenters: z.array(DatacenterAnswersSchema).default(() => []),
    includeSecondHandEmbodied: AssessmentShapeSchema.shape.includeSecondHandEmbodied.default(false),
    includeUnderlyingServices: AssessmentShapeSchema.shape.includeUnderlyingServices.default(false),
    underlyingServices: z.array(UnderlyingServiceAnswersSchema).default(() => []),
});

export type AssessmentDraft = z.output<typeof AssessmentShapeSchema>;

export function createAssessmentDraft(): AssessmentDraft {
    return AssessmentAnswersSchema.parse({ schemaVersion: MITSI_SCHEMA_VERSION });
}
