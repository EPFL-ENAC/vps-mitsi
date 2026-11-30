import {
    AssessmentAnswersSchema,
    type AssessmentDraft,
    AssessmentShapeSchema,
    createAssessmentDraft,
} from 'src/models/MitsiState/schema';

const emptyAssessment = JSON.stringify(AssessmentShapeSchema.parse(createAssessmentDraft()));

/** True when an assessment holds nothing worth warning about. */
export function isStateEmpty(state: AssessmentDraft): boolean {
    const parsed = AssessmentShapeSchema.safeParse(state);
    return parsed.success && JSON.stringify(parsed.data) === emptyAssessment;
}

/** True when the file is a valid assessment that contains no survey data. Applies nothing. */
export function isImportEmpty(json: string): boolean {
    try {
        const parsed = AssessmentAnswersSchema.safeParse(JSON.parse(json));
        return parsed.success && isStateEmpty(parsed.data);
    } catch {
        return false;
    }
}
