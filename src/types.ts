export type AvatarGender = 'female' | 'male';

export type GenderOption = 'female' | 'male' | 'other';

export type SimulationStage = 'pre' | 'post';

export type SimPhase =
  | 'landing'
  | 'pre_briefing'
  | 'pre_playing'
  | 'pre_complete'
  | 'post_briefing'
  | 'post_playing'
  | 'part4_survey'
  | 'complete';

export type SubmissionStageStatus = 'pre_completed' | 'completed';

export type RoomId = 'classroom' | 'library' | 'canteen' | 'principal';

export type CampusMode = 'outdoor' | 'room_walk' | 'seated_first_person';

export type OptionLetter = 'A' | 'B' | 'C' | 'D';

export type ArchiveStatus = 'active' | 'archived';

export type CounselingAreaId = 'area1' | 'area2' | 'area3' | 'area4';

export type Part4SectionId = 'CE' | 'RO' | 'AC' | 'AE';

export type LikertScore = 1 | 2 | 3 | 4 | 5;

export const COURSE_SECTIONS = [
  'BSP 32001',
  'BSP 32002',
  'BSP 32003',
  'BSP 32004',
  'BSP 32005',
  'BSP 32006',
  'BSP 32007',
  'BSP 32008',
  'BSP 32009',
  'BSP 32010',
  'BSP 32011',
] as const;

export interface DemographicsData {
  name: string;
  age: number;
  gender: GenderOption;
  genderOther: string;
  avatar: AvatarGender;
  section: string;
  consented: boolean;
  consentTimestamp: string;
}

export interface QuestionFeedback {
  title: string;
  scenarioFocus: string;
  learningFeedback: string;
  keyLesson: string;
}

export interface PreSimulationQuestion {
  id: string;
  itemNumber: number;
  areaId: CounselingAreaId;
  areaTitle: string;
  prompt: string;
  options: Record<OptionLetter, string>;
  correctOption: OptionLetter;
  feedback: QuestionFeedback;
}

export interface PreSimulationAnswer {
  questionId: string;
  itemNumber: number;
  areaTitle: string;
  selectedOption: OptionLetter;
  selectedText: string;
  responseTimeMs: number;
  answeredAtMs: number;
}

export interface Part4SurveyQuestion {
  id: string;
  itemNumber: number;
  sectionId: Part4SectionId;
  sectionTitle: string;
  statement: string;
}

export interface Part4SurveyAnswer {
  questionId: string;
  itemNumber: number;
  sectionId: Part4SectionId;
  sectionTitle: string;
  rating: LikertScore;
  ratingLabel: string;
}

export interface PatientQuestion {
  id: string;
  roomId: RoomId;
  patientIndex: number;
  itemNumber?: number;
  areaTitle?: string;
  patientName: string;
  patientRole: string;
  modelFile: string;
  scale?: number;
  prompt: string;
  options: Record<OptionLetter, string>;
  correctOption: OptionLetter;
  feedback: QuestionFeedback;
}

export interface RoomConfig {
  id: RoomId;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  facingSign: number;
  doorX: number;
  doorZ: number;
  wallColor: number;
  roofColor: number;
  trimColor: number;
  questions: PatientQuestion[];
}

export interface RoomProgress {
  id: RoomId;
  name: string;
  subtitle: string;
  completedCount: number;
  totalCount: number;
  completed: boolean;
}

export interface QuestionnaireAnswer {
  questionId: string;
  roomId: RoomId;
  roomName: string;
  patientIndex: number;
  patientName: string;
  selectedOption: OptionLetter;
  selectedText: string;
  responseTimeMs: number;
  answeredAtMs: number;
}

export interface TelemetryEvent {
  t: number;
  type: string;
  roomId?: RoomId;
  questionId?: string;
  selectedOption?: OptionLetter;
  character?: AvatarGender;
  gender?: GenderOption;
  section?: string;
}

export interface SpatialSample {
  t: number;
  x: number;
  z: number;
}

export interface ParticipantAccount {
  accountKey: string;
  participant: string;
  submissionId: string;
  demographics: {
    name: string;
    age: number;
    gender: GenderOption;
    genderOther: string;
    section: string;
    consented: boolean;
    consentTimestamp: string;
  };
  character: AvatarGender;
  preScorePercent: number;
  preAnsweredCount: number;
  preDurationMs: number;
  postCompleted: boolean;
  archiveStatus?: ArchiveStatus;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface PreSimulationResult {
  accountKey: string;
  submissionId: string;
  participant: string;
  demographics: {
    name: string;
    age: number;
    gender: GenderOption;
    genderOther: string;
    section: string;
    consented: boolean;
    consentTimestamp: string;
  };
  character: AvatarGender;
  preDurationMs: number;
  preAnswers: PreSimulationAnswer[];
  preScorePercent: number;
}

export interface QuestResult {
  accountKey?: string;
  submissionId?: string;
  stageStatus?: SubmissionStageStatus;
  participant: string;
  demographics: {
    name: string;
    age: number;
    gender: GenderOption;
    genderOther: string;
    section: string;
    consented: boolean;
    consentTimestamp: string;
  };
  character: AvatarGender;
  durationMs: number;
  preDurationMs: number;
  surveyDurationMs?: number;
  preScorePercentOverride?: number;
  preAnsweredCountOverride?: number;
  totalAnswered: number;
  roomOrder: RoomId[];
  preAnswers: PreSimulationAnswer[];
  answers: QuestionnaireAnswer[];
  surveyResponses?: Part4SurveyAnswer[];
  moveTimeMs: number;
  events: TelemetryEvent[];
  samples: [number, number, number][];
}

export interface QuestArchiveRecord {
  id: string;
  accountKey?: string;
  stageStatus: SubmissionStageStatus;
  participant: string;
  demographics: {
    name: string;
    age: number;
    gender: GenderOption;
    genderOther: string;
    section: string;
    consented: boolean;
    consentTimestamp: string;
  };
  character: AvatarGender;
  durationMs: number;
  preDurationMs: number;
  surveyDurationMs?: number;
  totalAnswered: number;
  roomOrder: RoomId[];
  preAnswers: PreSimulationAnswer[];
  answers: QuestionnaireAnswer[];
  surveyResponses?: Part4SurveyAnswer[];
  moveTimeMs: number;
  events: TelemetryEvent[];
  samples: SpatialSample[];
  archiveStatus: ArchiveStatus;
  adminNotes: string;
  editedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type SessionProgressStage = 'pre' | 'pre_completed' | 'post' | 'survey' | 'completed';

export interface CanvasProgressSnapshot {
  stage: SimulationStage;
  answeredByRoom: Record<RoomId, QuestionnaireAnswer[]>;
  roomOrder: RoomId[];
  elapsedMs: number;
  moveTimeMs: number;
  events: TelemetryEvent[];
  samples: [number, number, number][];
}

export interface SessionProgressRecord {
  accountKey: string;
  stage: SessionProgressStage;
  participant: string;
  submissionId: string;
  demographics: {
    name: string;
    age: number;
    gender: GenderOption;
    genderOther: string;
    section: string;
    consented: boolean;
    consentTimestamp: string;
  };
  character: AvatarGender;
  answeredCount: number;
  answeredByRoom: Record<RoomId, QuestionnaireAnswer[]>;
  roomOrder: RoomId[];
  elapsedMs: number;
  moveTimeMs: number;
  part4Ratings: Record<string, LikertScore>;
  part4SectionIndex: number;
  part4ElapsedMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ActivityLogEventType =
  | 'entered_pre'
  | 'completed_pre'
  | 'entered_post'
  | 'entered_survey'
  | 'completed_post_survey'
  | 'post_save_failed';

export interface ActivityLogRecord {
  id: string;
  eventType: ActivityLogEventType;
  accountKey: string;
  participant: string;
  name: string;
  section: string;
  stage: SimulationStage;
  answeredCount: number;
  scorePercent: number;
  surveyMean: number;
  submissionId: string;
  detail: string;
  createdAtMs: number;
}

export function formatGenderDisplay(gender: GenderOption, genderOther?: string): string {
  if (gender === 'female') return 'Female';
  if (gender === 'male') return 'Male';
  const custom = (genderOther ?? '').trim();
  return custom ? `Other: ${custom}` : 'Other';
}
