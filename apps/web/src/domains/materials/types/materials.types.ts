import type { AnimatedDeckAppearance } from "@/domains/production/animated-deck/animated-deck-appearance.service";
import type { VideoDurationContract } from "@/domains/video-duration/video-duration-policy";

// Estados del Paso 5 (ya definidos en SQL)
export type Esp05StepState =
    | 'PHASE3_DRAFT'
    | 'PHASE3_GENERATING'
    | 'PHASE3_VALIDATING'
    | 'PHASE3_NEEDS_FIX'
    | 'PHASE3_READY_FOR_QA'
    | 'PHASE3_APPROVED'
    | 'PHASE3_REJECTED'
    | 'PHASE3_ESCALATED';

// Estado por lección
export type LessonMaterialState =
    | 'PENDING'
    | 'GENERATING'
    | 'GENERATED'
    | 'VALIDATING'
    | 'APPROVABLE'
    | 'NEEDS_FIX'
    | 'BLOCKED';

// Tipos de componente
export type ComponentType =
    | 'DIALOGUE'
    | 'READING'
    | 'QUIZ'
    | 'DEMO_GUIDE'
    | 'EXERCISE'
    | 'VIDEO_THEORETICAL'
    | 'VIDEO_DEMO'
    | 'VIDEO_GUIDE';

// Especificación de Quiz
export interface QuizSpec {
    min_questions: number;
    max_questions: number;
    types: ('MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'FILL_BLANK')[];
}

// DoD por lección
export interface LessonDod {
    control3_consistency: 'PASS' | 'FAIL' | 'PENDING';
    control4_sources: 'PASS' | 'FAIL' | 'PENDING';
    control5_quiz: 'PASS' | 'FAIL' | 'PENDING';
    errors: string[];
}

// Bloqueador
export interface MaterialBlocker {
    id: string;
    lesson_id: string;
    lesson_title: string;
    component: ComponentType;
    impact: string;
    owner: string;
    status: 'OPEN' | 'MITIGATING' | 'ACCEPTED';
    created_at: string;
}

// DoD global
export interface GlobalDod {
    checklist: DodCheck[];
    automatic_checks: ValidationCheck[];
}

// Check DoD individual
export interface DodCheck {
    code: string;
    label: string;
    pass: boolean;
    evidence?: string;
    notes?: string;
}

// Resultado de validación
export interface ValidationCheck {
    code: string;
    pass: boolean;
    message: string;
    severity: 'error' | 'warning';
    lesson_id?: string;
    component?: string;
}

// QA Decision
export interface QADecision {
    decision: 'APPROVED' | 'REJECTED';
    reviewed_by?: string;
    reviewed_at?: string;
    notes?: string;
}

// Componente generado
export interface MaterialComponent {
    id: string;
    material_lesson_id: string;
    type: ComponentType;
    content: Record<string, unknown>; // JSON dinámico según tipo
    source_refs: string[];
    validation_status: 'PENDING' | 'PASS' | 'FAIL';
    validation_errors: string[];
    generated_at: string;
    iteration_number: number;
    assets: MaterialAssets;
}

// Estado del workflow de producción visual (Fase 6)
export type ProductionStatus =
    | 'PENDING'           // Listo para iniciar producción
    | 'IN_PROGRESS'       // En proceso de creación
    | 'DECK_READY'        // Deck creado, pendiente de exportar
    | 'EXPORTED'          // PNG exportado
    | 'COMPLETED';        // Todo listo

// Checklist de DoD para producción visual
export interface ProductionDodChecklist {
    has_slides_url: boolean;      // URL de Gamma guardada
    has_video_url: boolean;       // URL de video B-roll
    has_screencast_url: boolean;  // URL de screencast (si aplica)
    has_b_roll_prompts: boolean;  // Prompts generados
    has_final_video_url: boolean; // URL del video final de producción
}

export type AvatarGenerationMode = 'scene_clips' | 'single_video' | 'voiceover';

export type AvatarClipStatus =
    | 'DRAFT'
    | 'WAITING_PROVIDER'
    | 'COMPLETED'
    | 'FAILED'
    | 'STALE';

/** Defines the media contract used to decide whether a scene is complete. */
export type AvatarClipExpectedMediaMode = 'avatar' | 'voice_only' | 'none';

export interface AvatarClip {
    visual_plan?: import('../../production/composition-editor/composition-narrative.types').SceneVisualPlan;
    id: string;
    order: number;
    /** Optional author-facing name used for HeyGen and returned media files. */
    asset_name?: string;
    /** Increments when generated media is cleared so a retry cannot reuse an old successful job. */
    generation_revision?: number;
    /** Undefined means a legacy or new scene still needs an explicit editorial decision. */
    expected_media_mode?: AvatarClipExpectedMediaMode;
    deleted?: boolean;
    origin?: 'storyboard' | 'manual';
    storyboard_take_number?: number;
    visual_type?: string;
    script_text: string;
    avatar_preset_id?: string;
    voice_preset_id?: string;
    scene_render?: import("../../production/providers/heygen/heygen-scene-presets").SceneRender;
    voice_speed?: number;
    background?: {
        value?: string;
        url?: string;
        asset_id?: string;
    };
    public_url?: string;
    storage_path?: string;
    file_name?: string;
    has_audio?: boolean;
    duration?: number;
    provider?: string;
    external_id?: string;
    job_id?: string;
    status: AvatarClipStatus;
    error_message?: string;
    voice_status?: AvatarClipStatus;
    voice_error_message?: string;
    script_hash?: string;
    source_hash?: string;
}

export interface VoiceClip {
    asset_id?: string;
    id: string;
    clip_id: string;
    order: number;
    storage_path?: string;
    public_url?: string;
    file_name?: string;
    duration?: number;
    external_id?: string;
    provider?: string;
    script_hash: string;
    word_timestamps?: { word: string; start: number; end: number }[];
    status: Extract<AvatarClipStatus, 'DRAFT' | 'COMPLETED' | 'FAILED' | 'STALE'>;
    error_message?: string;
}

export interface MaterialAssets {
    /** El contrato curricular cambió; conservar archivos no habilita reutilizar el contenido. */
    material_plan_requires_generation?: boolean;
    /** Distribución híbrida con la que se generó el recurso asíncrono. */
    delivery_route_hash?: string;
    // Campos existentes
    slides_url?: string;
    b_roll_prompts?: string;
    video_url?: string;
    screencast_url?: string;
    notes?: string;
    // Campo de video final (post-producción)
    final_video_url?: string;
    final_video_asset_provider?: string;
    final_video_source?: 'upload' | 'link' | 'desktop_worker' | 'hyperframes_cloud'; // Tracks how the final video was provided
    final_video_file_name?: string;
    final_video_storage_path?: string;
    final_video_layout_stale?: boolean;
    video_duration?: number;
    assembly_target_duration_seconds?: number;
    video_duration_contract?: VideoDurationContract;
    layout_overrides?: Record<string, unknown>[];
    layout_overrides_updated_at?: string;
    timeline_overrides?: Record<string, unknown>[];
    timeline_overrides_updated_at?: string;
    final_video_assembly_stale?: boolean;
    // Campos de producción visual (Fase 6)
    production_status?: ProductionStatus;
    gamma_deck_id?: string;
    png_export_path?: string;
    dod_checklist?: ProductionDodChecklist;
    updated_at?: string;

    // Nuevos campos estructurados de assets crudos
    voice_audio?: {
        storage_path: string;
        public_url: string;
        file_name?: string;
        duration?: number;
        external_id?: string;
        provider?: string;
        script_hash?: string;
        word_timestamps?: { word: string; start: number; end: number }[];
        last_uploaded_at?: string;
    } | null;
    manual_voice_clips?: {
        id: string;
        order: number;
        storage_path: string;
        public_url: string;
        file_name?: string;
        duration?: number;
        provider?: string;
        last_uploaded_at?: string;
    }[];
    voice_clips?: VoiceClip[];
    background_music?: {
        storage_path: string;
        public_url: string;
        file_name?: string;
        duration?: number;
        volume_multiplier?: number;
    } | null;
    b_roll_clips?: {
        id: string;
        storage_path: string;
        public_url: string;
        file_name?: string;
        duration?: number;
        height?: number;
        has_audio?: boolean;
        prompt_used?: string;
        order: number;
        width?: number;
    }[];
    avatar_generation_mode?: AvatarGenerationMode;
    detached_audio_clips?: {
        content_type: 'audio/wav';
        detached_from_asset_id: string;
        detached_from_clip_id: string;
        duration: number;
        file_name: string;
        has_audio: true;
        public_url?: string | null;
        storage_path: string;
    }[];
    avatar_clips?: AvatarClip[];
    avatar_video?: {
        storage_path: string;
        public_url: string;
        file_name?: string;
        duration?: number;
        has_audio?: boolean;
        height?: number;
        provider?: string;
        external_id?: string;
        script_hash?: string;
        sync_status?: 'SYNCING' | 'COMPLETED' | 'FAILED';
        width?: number;
    } | null;
    slides?: {
        appearance?: AnimatedDeckAppearance;
        open_design_project_id?: string;
        html_content_path?: string;
        html_public_url?: string;
        prepared_at?: string;
        prepared_from_storyboard?: boolean;
        prepared_slide_count?: number;
        prepared_spec?: Record<string, unknown>;
        /** Generated source preparation; not proof of active draft registration. */
        editable_deck?: {
            format: string;
            storage_path: string;
            sha256: string;
            source_spec_sha256: string;
            slide_count: number;
            field_count: number;
            activation: 'REQUIRES_AUTHORIZED_DRAFT_REGISTRATION';
        } | null;
        copy_pipeline_version?: string;
        copy_synthesis_signature?: string;
        qa_content_path?: string;
        qa_report?: Record<string, unknown>;
        selected_slide_template_run_id?: string;
        selected_slide_template_title?: string | null;
        spec_content_path?: string;
        animated_deck?: {
            status: 'PENDING' | 'VALIDATING' | 'READY_FOR_PREVIEW' | 'READY_FOR_RENDER' | 'FAILED';
            appearance?: AnimatedDeckAppearance;
            source: 'manual_upload' | 'open_design_import';
            source_html_path: string;
            deck_json_path?: string;
            deck_css_path?: string;
            slide_count: number;
            animated_slide_count: number;
            static_slide_count: number;
            width: number;
            height: number;
            fonts: {
                family: string;
                source: 'google';
                href: string;
                weights?: string[];
            }[];
            remote_assets?: {
                source_url: string;
                storage_path: string;
                public_url: string;
                content_type: string;
                bytes: number;
                status?: 'imported' | 'placeholder';
                fallback_reason?: string;
            }[];
            css: string;
            slides: {
                index: number;
                label: string;
                classes: string;
                html: string;
                animationCount: number;
            }[];
            cleanup_report: Record<string, unknown>;
            validation_report: Record<string, unknown>;
            error_message?: string;
            generated_at?: string;
        };
        images?: {
            slide_index: number;
            storage_path: string;
            public_url: string;
            file_name?: string;
            content_type?: string;
        }[];
    } | null;
}

// Lección con materiales
export interface MaterialLesson {
    id: string;
    materials_id: string;
    lesson_id: string;
    lesson_title: string;
    module_id: string;
    module_title: string;
    oa_text: string;
    expected_components: ComponentType[];
    quiz_spec: QuizSpec | null;
    requires_demo_guide: boolean;
    dod: LessonDod;
    state: LessonMaterialState;
    iteration_count: number;
    max_iterations: number;
    created_at: string;
    updated_at: string;
}

// Payload completo de materiales (tabla materials)
export interface MaterialsPayload {
    id: string;
    artifact_id: string;
    version: number;
    prompt_version: string;
    state: Esp05StepState;
    lessons: MaterialLesson[];
    global_blockers: MaterialBlocker[];
    dod: GlobalDod;
    qa_decision: QADecision | null;
    package: MaterialsPackage | null;
    created_at: string;
    updated_at: string;
}

// Paquete de materiales (naming/versionado)
export interface MaterialsPackage {
    naming_convention_version: string;
    files: PackageFile[];
}

export interface PackageFile {
    path: string;
    hash: string;
    component: ComponentType;
    lesson_id: string;
}

// Input para generación de materiales
export interface MaterialsGenerationInput {
    lesson: {
        lesson_id: string;
        lesson_title: string;
        module_id: string;
        module_title: string;
        oa_text: string;
        components: {
            type: ComponentType;
            summary: string;
            duration_contract?: VideoDurationContract;
        }[];
        quiz_spec: QuizSpec | null;
        requires_demo_guide: boolean;
    };
    sources: {
        id: string;
        source_title: string;
        source_ref: string;
        source_excerpt?: string;
        source_locator?: Record<string, unknown>;
        source_kind?: 'DOCUMENT' | 'WEB';
        cobertura_completa: boolean;
    }[];
    course_source_snapshot_id?: string;
    /** Minimum distinct validated sources that the generated content must cite. */
    required_source_count?: number;
    /** False only for the explicit no-sources syllabus route. */
    requires_sources?: boolean;
    iteration_number: number;
    fix_instructions?: string;
}

// Output de generación de materiales (respuesta del modelo)
export interface MaterialsGenerationOutput {
    components: {
        DIALOGUE?: DialogueContent;
        READING?: ReadingContent;
        QUIZ?: QuizContent;
        DEMO_GUIDE?: DemoGuideContent;
        EXERCISE?: ExerciseContent;
        VIDEO_THEORETICAL?: VideoContent;
        VIDEO_DEMO?: VideoContent;
        VIDEO_GUIDE?: VideoGuideContent;
    };
    source_refs_used: string[];
}

// Brief de misión para el enfoque metaprompt legacy de SofLIA (3 flujos adaptativos)
export interface MissionBrief {
    objetivo_acreditacion: string;
    verbo_bloom: 'Recordar' | 'Comprender' | 'Aplicar' | 'Analizar' | 'Evaluar' | 'Crear';
    conceptos_ancla: [string, string, string]; // exactamente 3 términos técnicos
    escenario_inicial: string;                 // máx. 40 palabras, sin preámbulos
    criterios_de_exito: [string, string];      // exactamente 2 hitos conversacionales
    contenido_de_rescate: string;              // respuesta sintetizada para uso interno de IA
}

export interface SofliaDialogueCriterion {
    id: string;
    label: string;
    description: string;
    required: boolean;
}

export interface SofliaDialogueHint {
    id: string;
    level: number;
    targetCriterionId: string;
    content: string;
}

export interface SofliaDialogueRubricItem {
    id: string;
    label: string;
    description: string;
    weight: number;
}

export interface SofliaDialogueContent {
    interactionType: 'soflia_dialogue';
    runtimeType: 'SOFLIA_DIALOGUE';
    schemaVersion: string;
    title: string;
    visibleGoal: string;
    learningObjective: string;
    scenario: string;
    openingMessage: string;
    studentRole: string;
    sofliaRole: string;
    successCriteria: SofliaDialogueCriterion[];
    expectedEvidence: string[];
    commonMistakes: string[];
    hintLadder: SofliaDialogueHint[];
    challengePrompts: string[];
    contextAdaptation?: {
        enabled: boolean;
        instructions: string;
        focus: string[];
    };
    rescueContent: string;
    rubric: SofliaDialogueRubricItem[];
    policy: {
        approvalMinimum: number;
        maxTurns: number;
        maxHints: number;
        rescueAfterLowEvidenceTurns: number;
        allowRetry: boolean;
    };
    tutor: {
        tone: string;
        maxResponseSentences: number;
    };
    evaluator: {
        promptVersion: string;
    };
    analytics: {
        trackEvents: string[];
    };
    versioning: {
        materialVersion: string;
        rubricVersion: string;
        promptVersion: string;
    };
}

// Contenido de Diálogo legacy basado en scenes
export interface LegacyDialogueContent {
    title: string;
    introduction?: string;
    scenes: {
        character: 'SofLIA' | 'Lia' | 'Usuario' | 'Narrador';
        message: string;
        emotion?: 'neutral' | 'happy' | 'thinking' | 'surprised';
    }[];
    conclusion?: string;
    reflection_prompt: string;
    improvement_log?: {
        description: string;
        fields: string[];
    };
    mission_brief?: MissionBrief; // presente solo en generaciones nuevas
}

// Contenido de Diálogo: legacy para lectura y nuevo runtime para nuevas generaciones
export type DialogueContent = LegacyDialogueContent | SofliaDialogueContent;

// Contenido de Lectura
export interface ReadingContent {
    title: string;
    body_html: string;
    sections: {
        heading: string;
        content: string;
    }[];
    estimated_reading_time_min: number;
    key_points: string[];
    reflection_question: string;
}

// Contenido de Quiz
export interface QuizContent {
    title: string;
    instructions: string;
    items: QuizItem[];
    passing_score: number;
}

export interface QuizItem {
    id: string;
    question: string;
    type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'FILL_BLANK';
    options?: string[];
    correct_answer: number | string | boolean;
    explanation: string;
    difficulty: 'EASY' | 'MEDIUM' | 'HARD';
    bloom_level?: 'REMEMBER' | 'UNDERSTAND' | 'APPLY' | 'ANALYZE';
}

// Contenido de Demo Guide
export interface DemoGuideContent {
    title: string;
    objective: string;
    prerequisites: string[];
    steps: {
        step_number: number;
        instruction: string;
        screenshot_placeholder: string;
        tip?: string;
        warning?: string;
    }[];
    summary: string;
    video_script?: VideoScript;
    storyboard?: StoryboardItem[];
    parallel_exercise?: ParallelExercise;
}

// Contenido de Exercise
export interface ExerciseContent {
    title: string;
    body_html: string;
    instructions: string;
    expected_outcome: string;
}

// Contenido de Video (Teórico/Demo)
export interface VideoContent {
    title: string;
    duration_estimate_minutes: number;
    script: VideoScript;
    storyboard: StoryboardItem[];
}

// Contenido de Video Guide
export interface VideoGuideContent extends VideoContent {
    parallel_exercise?: ParallelExercise;
}

// Script de video
export interface VideoScript {
    title?: string;
    duration_estimate_minutes?: number;
    sections: VideoSection[];
}

export interface VideoSection {
    section_number: number;
    section_type: string;
    narration_text: string;
    on_screen_text?: string;
    on_screen_action?: string;
    visual_notes: string;
    duration_seconds: number;
    timecode_start: string;
    timecode_end: string;
    reflection_question?: string;
    best_practices?: string[];
    common_errors?: string[];
    success_criteria?: string;
}

// Storyboard item
export interface StoryboardItem {
    take_number: number;
    timecode_start: string;
    timecode_end: string;
    visual_type: string;
    visual_content: string;
    on_screen_action?: string;
    on_screen_text?: string;
    narration_text: string;
    operational_notes?: string;
    success_criteria_visible?: string;
}

// Ejercicio paralelo
export interface ParallelExercise {
    title: string;
    instructions: string;
    steps: {
        step_number: number;
        instruction: string;
        expected_result?: string;
    }[];
}
