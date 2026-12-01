import {
  AnswerSelectionLike,
  CAMPUS_ROOMS,
  PRE_CAMPUS_ROOMS,
} from './questionnaires';
import { CounselingAreaId, RoomId, SimulationStage } from '../types';

export interface AreaScoreResult {
  stage: SimulationStage;
  roomId: RoomId;
  areaId: CounselingAreaId;
  areaNumber: 1 | 2 | 3 | 4;
  areaLabel: string;
  areaShortTitle: string;
  areaFullTitle: string;
  focus: string;
  score: number;
  total: number;
  percent: number;
  ratingLabel: string;
  feedbackMessage: string;
}

interface AreaMetadata {
  roomId: RoomId;
  areaId: CounselingAreaId;
  areaNumber: 1 | 2 | 3 | 4;
  areaLabel: string;
  areaShortTitle: string;
  areaFullTitle: string;
  focus: string;
}

export const AREA_ORDER: RoomId[] = ['classroom', 'library', 'canteen', 'principal'];

export const AREA_METADATA: Record<RoomId, AreaMetadata> = {
  classroom: {
    roomId: 'classroom',
    areaId: 'area1',
    areaNumber: 1,
    areaLabel: 'Area 1',
    areaShortTitle: 'Confidentiality',
    areaFullTitle: 'Confidentiality',
    focus:
      'Understanding privacy, trust, and professional responsibilities when handling sensitive student information.',
  },
  library: {
    roomId: 'library',
    areaId: 'area2',
    areaNumber: 2,
    areaLabel: 'Area 2',
    areaShortTitle: 'Academic, Career & Social/Emotional Planning',
    areaFullTitle: 'Academic, Career, and Social/Emotional Planning',
    focus:
      'Recognizing student needs and supporting informed, student-centered decisions in academic, career, and social/emotional planning.',
  },
  canteen: {
    roomId: 'canteen',
    areaId: 'area3',
    areaNumber: 3,
    areaLabel: 'Area 3',
    areaShortTitle: 'Relationships, Boundaries & Foreseeable Harm',
    areaFullTitle:
      'Sustaining Healthy Relationships and Managing Boundaries, Serious and Foreseeable Harm to Self and Others',
    focus:
      'Understanding appropriate professional relationships and boundaries, together with responsibilities when safety concerns involving possible harm arise.',
  },
  principal: {
    roomId: 'principal',
    areaId: 'area4',
    areaNumber: 4,
    areaLabel: 'Area 4',
    areaShortTitle: 'Bullying, Harassment & Discrimination',
    areaFullTitle: 'Bullying, Harassment, Discrimination, Bias, and Hate Incidents',
    focus:
      'Recognizing the importance of dignity, fairness, respect, and appropriate professional responses to harmful or discriminatory conduct.',
  },
};

export function getAreaRatingLabel(score: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(score)));
  switch (clamped) {
    case 5:
      return 'Excellent';
    case 4:
      return 'Very Good';
    case 3:
      return 'Satisfactory';
    case 2:
      return 'Needs Improvement';
    case 1:
      return 'Needs Significant Improvement';
    default:
      return 'Beginning Level';
  }
}

const PRE_TEST_FEEDBACK: Record<RoomId, Record<number, string>> = {
  classroom: {
    5: 'You demonstrated a strong initial understanding of confidentiality and the responsibilities involved in handling sensitive information. Continue developing your professional judgment through further learning and practice.',
    4: 'You showed a good initial understanding of confidentiality. Some aspects of this competency may still need attention. Continue strengthening your knowledge and applying it consistently across different situations.',
    3: 'Your responses suggest a developing understanding of confidentiality. Further learning and practice may help you become more consistent and confident when considering situations involving sensitive information.',
    2: 'Your results indicate that your initial understanding of confidentiality needs improvement. Use this as an opportunity to revisit the foundations of this competency and build your professional judgment through guided practice.',
    1: 'Your results suggest limited initial familiarity with confidentiality-related responsibilities. Additional learning and guided practice are recommended to help establish a stronger foundation.',
    0: 'Your results indicate that you need substantial support in developing an initial understanding of confidentiality. This is a starting point for learning; focus on building foundational knowledge through the upcoming learning activities.',
  },
  library: {
    5: "You demonstrated a strong initial understanding of student-centered planning and the considerations involved in supporting students' academic, career, and social/emotional needs. Continue developing this competency through practical application.",
    4: "You showed a good initial understanding of student-centered planning. Some aspects may still need further attention. Continue strengthening your ability to consider students' needs across different planning situations.",
    3: "Your responses suggest a developing understanding of academic, career, and social/emotional planning. Further learning and practice can help you become more consistent when considering students' circumstances and needs.",
    2: 'Your results indicate that your initial understanding of student-centered planning needs improvement. Use this opportunity to strengthen your foundational knowledge and develop your professional judgment through guided practice.',
    1: 'Your results suggest limited initial familiarity with the considerations involved in academic, career, and social/emotional planning. Additional learning and practice are recommended to build a stronger foundation.',
    0: 'Your results indicate that you need substantial support in developing an initial understanding of student-centered planning. This is a starting point for learning; use the upcoming activities to build foundational knowledge.',
  },
  canteen: {
    5: 'You demonstrated a strong initial understanding of professional relationships, boundaries, and safety-related responsibilities. Continue developing sound professional judgment through further learning and practical application.',
    4: 'You showed a good initial understanding of this competency. Some aspects may still require attention. Continue strengthening your ability to evaluate professional responsibilities across different situations.',
    3: 'Your responses suggest a developing understanding of professional boundaries and safety-related responsibilities. Further learning and practice can help improve the consistency of your professional judgment.',
    2: 'Your results indicate that your initial understanding of this area needs improvement. Use this opportunity to revisit the foundations of professional responsibility and strengthen your judgment through guided practice.',
    1: 'Your results suggest limited initial familiarity with the responsibilities involved in professional relationships, boundaries, and safety concerns. Additional learning and guided practice are recommended.',
    0: 'Your results indicate that you need substantial support in developing an initial understanding of this competency. This is a starting point for learning; focus on building foundational knowledge through the upcoming activities.',
  },
  principal: {
    5: 'You demonstrated a strong initial understanding of the professional responsibilities involved in addressing bullying, harassment, discrimination, bias, and hate incidents. Continue developing this competency through further learning and practice.',
    4: 'You showed a good initial understanding of this area. Some aspects may still need attention. Continue strengthening your ability to approach different situations with fairness, respect, and professional care.',
    3: 'Your responses suggest a developing understanding of this competency. Further learning and practice can help you become more consistent when evaluating situations involving harmful or discriminatory conduct.',
    2: 'Your results indicate that your initial understanding of this area needs improvement. Use this opportunity to strengthen your foundational knowledge and develop your professional judgment through guided practice.',
    1: 'Your results suggest limited initial familiarity with the professional responsibilities involved in this area. Additional learning and guided practice are recommended to build a stronger foundation.',
    0: 'Your results indicate that you need substantial support in developing an initial understanding of this competency. This is a starting point for learning; use the upcoming activities to build foundational knowledge.',
  },
};

const POST_TEST_FEEDBACK: Record<RoomId, Record<number, string>> = {
  classroom: {
    5: 'You demonstrated a strong understanding of confidentiality after completing the ETHOS learning activities. Your performance reflects a well-developed awareness of this professional competency. Continue applying this understanding consistently in varied situations.',
    4: 'You demonstrated a good level of understanding of confidentiality following the ETHOS activities. A few aspects may still benefit from further reflection and practice as you continue developing your professional judgment.',
    3: 'Your results show a satisfactory understanding of confidentiality after the ETHOS activities. You have demonstrated an understanding of this competency, while further practice can help make your judgment more consistent.',
    2: 'Your results indicate that your understanding of confidentiality remains an area for improvement. Revisit the learning activities and continue practicing how to evaluate professional situations carefully.',
    1: 'Your results suggest that additional development in confidentiality is still needed. Use the learning materials and guided practice to strengthen your understanding and build greater confidence in this competency.',
    0: 'Your results indicate that substantial further development in confidentiality is needed. Treat this assessment as guidance for continued learning, and revisit the relevant ETHOS activities to build your foundational understanding.',
  },
  library: {
    5: "You demonstrated a strong understanding of student-centered planning after completing the ETHOS learning activities. Your performance reflects a well-developed awareness of students' varied needs. Continue applying this understanding thoughtfully in different situations.",
    4: 'You demonstrated a good understanding of academic, career, and social/emotional planning following the ETHOS activities. Further reflection on a few aspects can help strengthen the consistency of your professional judgment.',
    3: "Your results show a satisfactory understanding of student-centered planning after the ETHOS activities. Continued practice can help you respond more consistently to situations involving students' different needs and circumstances.",
    2: 'Your results indicate that your understanding of student-centered planning still needs improvement. Revisit the learning activities and continue practicing how to assess situations from a student-centered perspective.',
    1: 'Your results suggest that additional development in this area is needed. Use the ETHOS learning materials and guided practice to strengthen your understanding of the considerations involved in supporting students.',
    0: 'Your results indicate that substantial further development in student-centered planning is needed. Treat this assessment as guidance for continued learning and revisit the relevant ETHOS activities to strengthen your foundation.',
  },
  canteen: {
    5: 'You demonstrated a strong understanding of professional relationships, boundaries, and safety-related responsibilities after the ETHOS activities. Continue applying this understanding with care and consistency in different professional situations.',
    4: 'You demonstrated a good understanding of this competency following the ETHOS activities. Some aspects may still benefit from further reflection and practice to strengthen your professional judgment.',
    3: 'Your results show a satisfactory understanding of professional boundaries and safety-related responsibilities after the ETHOS activities. Continued practice can help make your decisions more consistent and well-considered.',
    2: 'Your results indicate that your understanding of this area remains an area for improvement. Revisit the learning activities and continue practicing how to evaluate professional responsibilities in complex situations.',
    1: 'Your results suggest that further development in this competency is needed. Use the ETHOS learning materials and guided practice to strengthen your understanding and professional judgment.',
    0: 'Your results indicate that substantial further development in this competency is needed. Treat this assessment as guidance for continued learning and revisit the relevant ETHOS activities to build a stronger foundation.',
  },
  principal: {
    5: 'You demonstrated a strong understanding of this competency after completing the ETHOS learning activities. Your performance reflects a well-developed awareness of dignity, fairness, and professional responsibility. Continue applying this understanding consistently.',
    4: 'You demonstrated a good understanding of this area following the ETHOS activities. Further reflection on a few aspects can help strengthen your consistency when evaluating different situations.',
    3: 'Your results show a satisfactory understanding of this competency after the ETHOS activities. Continued practice can help strengthen your confidence and consistency when responding to complex situations.',
    2: 'Your results indicate that your understanding of this area still needs improvement. Revisit the learning activities and continue developing your ability to evaluate situations carefully and professionally.',
    1: 'Your results suggest that additional development in this competency is needed. Use the ETHOS learning materials and guided practice to strengthen your understanding of professional responsibilities in this area.',
    0: 'Your results indicate that substantial further development in this competency is needed. Treat this assessment as guidance for continued learning and revisit the relevant ETHOS activities to build your foundational understanding.',
  },
};

export function calculateSingleAreaFeedback(
  stage: SimulationStage,
  roomId: RoomId,
  answers: AnswerSelectionLike[]
): AreaScoreResult {
  const rooms = stage === 'pre' ? PRE_CAMPUS_ROOMS : CAMPUS_ROOMS;
  const room = rooms.find((r) => r.id === roomId);
  const meta = AREA_METADATA[roomId];
  const answerById = new Map(answers.map((a) => [a.questionId, a.selectedOption]));

  const questions = room?.questions ?? [];
  const total = questions.length > 0 ? questions.length : 5;
  const rawCorrect = questions.reduce(
    (sum, q) => (answerById.get(q.id) === q.correctOption ? sum + 1 : sum),
    0
  );
  const clampedScore = Math.max(0, Math.min(5, rawCorrect));
  const percent = Math.round((clampedScore / total) * 100);
  const feedbackMap = stage === 'pre' ? PRE_TEST_FEEDBACK : POST_TEST_FEEDBACK;

  return {
    stage,
    roomId,
    areaId: meta.areaId,
    areaNumber: meta.areaNumber,
    areaLabel: meta.areaLabel,
    areaShortTitle: meta.areaShortTitle,
    areaFullTitle: meta.areaFullTitle,
    focus: meta.focus,
    score: clampedScore,
    total,
    percent,
    ratingLabel: getAreaRatingLabel(clampedScore),
    feedbackMessage: feedbackMap[roomId][clampedScore] ?? feedbackMap[roomId][0],
  };
}

export function calculateAreaFeedbackResults(
  stage: SimulationStage,
  answers: AnswerSelectionLike[]
): AreaScoreResult[] {
  return AREA_ORDER.map((roomId) => calculateSingleAreaFeedback(stage, roomId, answers));
}
