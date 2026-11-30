import { LikertScore, Part4SectionId, Part4SurveyAnswer, Part4SurveyQuestion } from '../types';

export interface Part4SectionMeta {
  id: Part4SectionId;
  letter: 'A' | 'B' | 'C' | 'D';
  title: string;
  fullTitle: string;
  description: string;
}

export const LIKERT_SCALE_OPTIONS: { value: LikertScore; label: string; shortLabel: string }[] = [
  { value: 5, label: 'Strongly Agree', shortLabel: 'Strongly Agree' },
  { value: 4, label: 'Agree', shortLabel: 'Agree' },
  { value: 3, label: 'Neutral', shortLabel: 'Neutral' },
  { value: 2, label: 'Disagree', shortLabel: 'Disagree' },
  { value: 1, label: 'Strongly Disagree', shortLabel: 'Strongly Disagree' },
];

export const LIKERT_LABELS: Record<LikertScore, string> = {
  5: 'Strongly Agree',
  4: 'Agree',
  3: 'Neutral',
  2: 'Disagree',
  1: 'Strongly Disagree',
};

export const PART4_SECTIONS: Part4SectionMeta[] = [
  {
    id: 'CE',
    letter: 'A',
    title: 'Concrete Experience (CE)',
    fullTitle: 'A. Concrete Experience (CE)',
    description: 'Realism, involvement, and hands-on awareness during the simulation scenarios.',
  },
  {
    id: 'RO',
    letter: 'B',
    title: 'Reflective Observation (RO)',
    fullTitle: 'B. Reflective Observation (RO)',
    description: 'Evaluating your choices, feedback, judgment, and possible consequences.',
  },
  {
    id: 'AC',
    letter: 'C',
    title: 'Abstract Conceptualization (AC)',
    fullTitle: 'C. Abstract Conceptualization (AC)',
    description: 'Connecting ethical principles, counseling concepts, and class theories.',
  },
  {
    id: 'AE',
    letter: 'D',
    title: 'Active Experimentation (AE)',
    fullTitle: 'D. Active Experimentation (AE)',
    description: 'Confidence, practical readiness, and applying lessons to future cases.',
  },
];

export const PART4_SURVEY_QUESTIONS: Part4SurveyQuestion[] = [
  // A. Concrete Experience (CE)
  {
    id: 'p4_q1',
    itemNumber: 1,
    sectionId: 'CE',
    sectionTitle: 'Concrete Experience (CE)',
    statement: 'The simulation provided situations that resembled real-life guidance cases.',
  },
  {
    id: 'p4_q2',
    itemNumber: 2,
    sectionId: 'CE',
    sectionTitle: 'Concrete Experience (CE)',
    statement: 'I felt actively involved while completing the scenarios.',
  },
  {
    id: 'p4_q3',
    itemNumber: 3,
    sectionId: 'CE',
    sectionTitle: 'Concrete Experience (CE)',
    statement:
      'The simulation allowed me to experience the responsibilities of a guidance counselor when handling student concerns.',
  },
  {
    id: 'p4_q4',
    itemNumber: 4,
    sectionId: 'CE',
    sectionTitle: 'Concrete Experience (CE)',
    statement: 'The activities helped me understand how guidance occur in actual practice.',
  },
  {
    id: 'p4_q5',
    itemNumber: 5,
    sectionId: 'CE',
    sectionTitle: 'Concrete Experience (CE)',
    statement:
      'The scenarios increased my awareness of issues encountered by teachers, parents—especially students.',
  },

  // B. Reflective Observation (RO)
  {
    id: 'p4_q6',
    itemNumber: 6,
    sectionId: 'RO',
    sectionTitle: 'Reflective Observation (RO)',
    statement: 'I reflected on the decisions I made after completing each scenario.',
  },
  {
    id: 'p4_q7',
    itemNumber: 7,
    sectionId: 'RO',
    sectionTitle: 'Reflective Observation (RO)',
    statement:
      'The simulation encouraged me to evaluate my strengths and weaknesses in decision-making.',
  },
  {
    id: 'p4_q8',
    itemNumber: 8,
    sectionId: 'RO',
    sectionTitle: 'Reflective Observation (RO)',
    statement: 'I considered alternative decisions after receiving feedback.',
  },
  {
    id: 'p4_q9',
    itemNumber: 9,
    sectionId: 'RO',
    sectionTitle: 'Reflective Observation (RO)',
    statement: 'The experience helped me recognize mistakes in my judgment.',
  },
  {
    id: 'p4_q10',
    itemNumber: 10,
    sectionId: 'RO',
    sectionTitle: 'Reflective Observation (RO)',
    statement:
      'The simulation encouraged me to reflect on the possible consequences of my decisions when handling student concerns.',
  },

  // C. Abstract Conceptualization (AC)
  {
    id: 'p4_q11',
    itemNumber: 11,
    sectionId: 'AC',
    sectionTitle: 'Abstract Conceptualization (AC)',
    statement:
      'The simulation helped me understand the ethical principles that guide professional guidance counseling practice.',
  },
  {
    id: 'p4_q12',
    itemNumber: 12,
    sectionId: 'AC',
    sectionTitle: 'Abstract Conceptualization (AC)',
    statement: 'I learned ethical concepts that can be applied to future counseling situations.',
  },
  {
    id: 'p4_q13',
    itemNumber: 13,
    sectionId: 'AC',
    sectionTitle: 'Abstract Conceptualization (AC)',
    statement:
      'The simulation helped me understand how ethical principles guide appropriate actions in different guidance counseling situations.',
  },
  {
    id: 'p4_q14',
    itemNumber: 14,
    sectionId: 'AC',
    sectionTitle: 'Abstract Conceptualization (AC)',
    statement: 'I connected the simulation experience with theories discussed in class.',
  },
  {
    id: 'p4_q15',
    itemNumber: 15,
    sectionId: 'AC',
    sectionTitle: 'Abstract Conceptualization (AC)',
    statement:
      'The simulation enhanced my knowledge of making ethical decisions in guidance counseling.',
  },

  // D. Active Experimentation (AE)
  {
    id: 'p4_q16',
    itemNumber: 16,
    sectionId: 'AE',
    sectionTitle: 'Active Experimentation (AE)',
    statement: 'I feel more confident applying what I learned to future guidance situations.',
  },
  {
    id: 'p4_q17',
    itemNumber: 17,
    sectionId: 'AE',
    sectionTitle: 'Active Experimentation (AE)',
    statement: 'I can use the skills gained from the simulation in real-life practice.',
  },
  {
    id: 'p4_q18',
    itemNumber: 18,
    sectionId: 'AE',
    sectionTitle: 'Active Experimentation (AE)',
    statement: 'The simulation prepared me to make better decisions.',
  },
  {
    id: 'p4_q19',
    itemNumber: 19,
    sectionId: 'AE',
    sectionTitle: 'Active Experimentation (AE)',
    statement: 'I would apply the strategies learned and lessons from the simulation.',
  },
  {
    id: 'p4_q20',
    itemNumber: 20,
    sectionId: 'AE',
    sectionTitle: 'Active Experimentation (AE)',
    statement: 'I believe the simulation improved my readiness to handle guidance cases.',
  },
];

export const TOTAL_PART4_QUESTIONS = PART4_SURVEY_QUESTIONS.length;

export function calculatePart4Mean(responses: Part4SurveyAnswer[] | undefined): number | null {
  if (!responses || responses.length === 0) return null;
  const sum = responses.reduce((acc, item) => acc + item.rating, 0);
  return +(sum / responses.length).toFixed(2);
}
