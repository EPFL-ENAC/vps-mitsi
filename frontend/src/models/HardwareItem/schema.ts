import { z } from 'zod';
import {
    EditorNumberSchema,
    draftField,
    draftNumber,
    optionalNumber,
} from 'src/models/shared/schema';

export const HardwareCategorySchema = z.enum([
    'server',
    'compute_server',
    'storage_bay',
    'network_device',
    'spare_part',
    'other',
]);

export const StorageTypeSchema = z.enum(['HDD', 'SSD']);

export const StorageTechnologySchema = z.enum(['SLC', 'MLC', 'TLC', 'QLC']);

export const StorageCasingSchema = z.enum(['M2', '2.5 inch']);

/** Values held by one row of the hardware inventory editor. */
export const HardwareItemShapeSchema = z.object({
    // UI must generate a uuid when creating a row; '' is only a parse fallback.
    id: z.string(),

    // General
    category: z.string(),
    categoryOther: z.string().optional(),
    name: z.string(),
    rackUnit: EditorNumberSchema.optional(),
    quantity: EditorNumberSchema,
    description: z.string().optional(),
    datacenterId: z.string(),
    isSecondHand: z.boolean(),

    // Embodied impact (used for the computation)
    impactManufacturing: EditorNumberSchema,
    /** Manufacturing + distribution + EOL impact of one unit (kg CO₂-eq per IT element); multiplied by quantity for the total. */
    impactManufacturingDistributionEol: EditorNumberSchema,
    resilioDbHash: z.string().optional(),

    // CPU
    cpuName: z.string().optional(),
    cpuQuantity: EditorNumberSchema,
    cpuLithography: EditorNumberSchema.optional(),
    cpuDieSize: EditorNumberSchema.optional(),
    cpuCores: EditorNumberSchema.optional(),

    // Memory
    memoryQuantity: EditorNumberSchema,
    memorySizeGb: EditorNumberSchema,

    // Storage
    storageType: z.string().optional(),
    storageQuantity: EditorNumberSchema,
    storageSize: EditorNumberSchema,
    storageTechnology: z.string().optional(),
    storageCasing: z.string().optional(),

    // GPU
    gpuName: z.string().optional(),
    gpuQuantity: EditorNumberSchema,
    gpuLithography: EditorNumberSchema.optional(),
    gpuDieSize: EditorNumberSchema.optional(),
    gpuMemory: EditorNumberSchema.optional(),

    // Network & PSU
    networkPorts: EditorNumberSchema.optional(),
    psuQuantity: EditorNumberSchema.optional(),
    psuPower: EditorNumberSchema.optional(),
});

export const HardwareItemSchema = HardwareItemShapeSchema.extend({
    category: HardwareCategorySchema,
    name: z.string().min(1),
    rackUnit: optionalNumber(),
    quantity: z.number().int().min(1),
    datacenterId: z.string().min(1),
    impactManufacturing: z.number().min(0),
    impactManufacturingDistributionEol: z.number().min(0),
    cpuQuantity: z.number().int().min(0),
    cpuLithography: optionalNumber(),
    cpuDieSize: optionalNumber(),
    cpuCores: optionalNumber(),
    memoryQuantity: z.number().int().min(0),
    memorySizeGb: z.number().int().min(0),
    storageType: StorageTypeSchema.optional(),
    storageQuantity: z.number().int().min(0),
    storageSize: z.number().int().min(0),
    storageTechnology: StorageTechnologySchema.optional(),
    storageCasing: StorageCasingSchema.optional(),
    gpuQuantity: z.number().int().min(0),
    gpuLithography: optionalNumber(),
    gpuDieSize: optionalNumber(),
    gpuMemory: optionalNumber(),
    networkPorts: optionalNumber(),
    psuQuantity: optionalNumber(),
    psuPower: optionalNumber(),
});

export const HardwareItemAnswersSchema = HardwareItemSchema.extend({
    id: draftField(HardwareItemSchema.shape.id, ''),
    category: draftField(HardwareItemSchema.shape.category, 'server'),
    categoryOther: draftField(HardwareItemSchema.shape.categoryOther, ''),
    name: draftField(HardwareItemSchema.shape.name, ''),
    quantity: draftNumber(HardwareItemSchema.shape.quantity),
    datacenterId: draftField(HardwareItemSchema.shape.datacenterId, ''),
    isSecondHand: draftField(HardwareItemSchema.shape.isSecondHand, false),
    impactManufacturing: draftNumber(HardwareItemSchema.shape.impactManufacturing),
    impactManufacturingDistributionEol: draftNumber(
        HardwareItemSchema.shape.impactManufacturingDistributionEol,
    ),
    cpuQuantity: draftNumber(HardwareItemSchema.shape.cpuQuantity),
    memoryQuantity: draftNumber(HardwareItemSchema.shape.memoryQuantity),
    memorySizeGb: draftNumber(HardwareItemSchema.shape.memorySizeGb),
    storageQuantity: draftNumber(HardwareItemSchema.shape.storageQuantity),
    storageSize: draftNumber(HardwareItemSchema.shape.storageSize),
    gpuQuantity: draftNumber(HardwareItemSchema.shape.gpuQuantity),
});

export const HardwareImpactMeasurementsSchema = HardwareItemSchema.pick({
    quantity: true,
    impactManufacturingDistributionEol: true,
});

export const HardwareMemoryMeasurementsSchema = HardwareItemSchema.pick({
    memoryQuantity: true,
    memorySizeGb: true,
});

export const HardwareStorageMeasurementsSchema = HardwareItemSchema.pick({
    storageQuantity: true,
    storageSize: true,
});

export const HardwareCpuFleetMeasurementsSchema = HardwareItemSchema.pick({
    quantity: true,
    cpuQuantity: true,
});

export const HardwareGpuFleetMeasurementsSchema = HardwareItemSchema.pick({
    quantity: true,
    gpuQuantity: true,
});

export const HardwareDiskFleetMeasurementsSchema = HardwareItemSchema.pick({
    quantity: true,
    storageQuantity: true,
});

export const HardwareRamFleetMeasurementsSchema = HardwareItemSchema.pick({
    quantity: true,
    memoryQuantity: true,
});

export type HardwareImpactMeasurements = z.infer<typeof HardwareImpactMeasurementsSchema>;
export type HardwareMemoryMeasurements = z.infer<typeof HardwareMemoryMeasurementsSchema>;
export type HardwareStorageMeasurements = z.infer<typeof HardwareStorageMeasurementsSchema>;
export type HardwareCpuFleetMeasurements = z.infer<typeof HardwareCpuFleetMeasurementsSchema>;
export type HardwareGpuFleetMeasurements = z.infer<typeof HardwareGpuFleetMeasurementsSchema>;
export type HardwareDiskFleetMeasurements = z.infer<typeof HardwareDiskFleetMeasurementsSchema>;
export type HardwareRamFleetMeasurements = z.infer<typeof HardwareRamFleetMeasurementsSchema>;

export type HardwareCategory = z.infer<typeof HardwareCategorySchema>;

export type StorageType = z.infer<typeof StorageTypeSchema>;

export type StorageTechnology = z.infer<typeof StorageTechnologySchema>;

export type StorageCasing = z.infer<typeof StorageCasingSchema>;

export type HardwareItem = z.output<typeof HardwareItemShapeSchema>;
