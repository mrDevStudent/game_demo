import { LIKERT_LABELS, PART4_SURVEY_QUESTIONS } from '../data/part4Survey';
import { CAMPUS_ROOMS, PRE_SIMULATION_QUESTIONS } from '../data/questionnaires';
import {
  AvatarGender,
  GenderOption,
  LikertScore,
  OptionLetter,
  Part4SurveyAnswer,
  PreSimulationAnswer,
  QuestArchiveRecord,
  QuestionnaireAnswer,
  RoomId,
} from '../types';

const ALL_ROOM_IDS: RoomId[] = ['classroom', 'library', 'canteen', 'principal'];
const ALL_OPTIONS: OptionLetter[] = ['A', 'B', 'C', 'D'];
const LIKERT_VALUES: LikertScore[] = [1, 2, 3, 4, 5];
const SURNAME_INITIAL_LETTERS = 'ABCDEFGHJLMNOPRSTVYZ';

// Everyday, realistic Filipino college names (commonly used, not cliché placeholders, no full surnames)
const FILIPINO_FEMALE_NAMES = [
  'Katrina', 'Clarisse', 'Mikaela', 'Bea', 'Trisha', 'Aira', 'Yna', 'Janelle',
  'Alyssa', 'Bianca', 'Rhea', 'Camille', 'Danica', 'Shaira', 'Trixie', 'Rica',
  'Jessa', 'Lorraine', 'Coleen', 'Nadine', 'Denise', 'Kyla', 'Kirsten', 'Pauline',
  'Erika', 'Celine', 'Cheska', 'Marielle', 'Giselle', 'Hazel', 'Jillian', 'Czarina',
  'Mica', 'Sheena', 'Reign', 'Nikka', 'Abigail', 'Patricia', 'Regine', 'Rina',
  'Kaye', 'Lyka', 'Daphne', 'Tanya', 'Mae', 'Xyza', 'Dianne', 'Krisha',
] as const;

const FILIPINO_MALE_NAMES = [
  'Aldrin', 'Jerick', 'Jerome', 'Kenji', 'Gelo', 'Vince', 'Paolo', 'Migs',
  'Jomar', 'Arvin', 'Cedric', 'Derrick', 'Erwin', 'Gian', 'Harvy', 'Jethro',
  'Lance', 'Marvin', 'Nico', 'Ralph', 'Troy', 'Warren', 'Xander', 'Enzo',
  'Iñigo', 'Miko', 'Adrian', 'Daryl', 'Gino', 'Jayson', 'Keanu', 'Brix',
  'Renz', 'Caleb', 'Louie', 'Kian', 'Kurt', 'Ronnel', 'Tristan', 'Macky',
  'Brent', 'Eman', 'Gio', 'Jolo', 'Kyle', 'Lemuel', 'Maverick', 'Raffy',
] as const;

const FILIPINO_UNISEX_NAMES = [
  'Sam', 'Alex', 'Pat', 'Jam', 'Gab', 'Kris', 'Jules', 'Mika',
  'Nikki', 'Toni', 'Jess', 'Riel', 'Cess', 'Janz',
] as const;

export type SurveyFillMode = 'aligned' | '3-5' | '4-5' | '1-5';

export interface QuestionCalibrationStat {
  questionId: string;
  pCorrect: number;
  wrongOptionWeights: Record<OptionLetter, number>;
}

export interface SurveyItemCalibrationStat {
  questionId: string;
  mean: number;
  std: number;
  ratingWeights: Record<LikertScore, number>;
}

export interface CohortCalibrationProfile {
  sampleSize: number;
  preSampleSize: number;
  surveySampleSize: number;
  ageSampleSize: number;
  meanPreCorrect: number;
  stdPreCorrect: number;
  meanPrePercent: number;
  stdPrePercent: number;
  meanPreDurationMs: number;
  stdPreDurationMs: number;
  meanPostCorrect: number;
  stdPostCorrect: number;
  meanPostPercent: number;
  stdPostPercent: number;
  meanGainCorrect: number;
  meanSurveyRating: number;
  meanAge: number;
  stdAge: number;
  minAge: number;
  maxAge: number;
  ageWeights: Map<number, number>;
  genderWeights: Record<GenderOption, number>;
  meanDurationMs: number;
  stdDurationMs: number;
  meanMoveTimeMs: number;
  stdMoveTimeMs: number;
  meanSurveyDurationMs: number;
  stdSurveyDurationMs: number;
  preQuestionStats: Map<string, QuestionCalibrationStat>;
  questionStats: Map<string, QuestionCalibrationStat>;
  surveyItemStats: Map<string, SurveyItemCalibrationStat>;
  observedRoomOrders: RoomId[][];
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function sampleStandardNormal(): number {
  let u1 = 0;
  let u2 = 0;
  while (u1 <= 1e-7) u1 = Math.random();
  while (u2 <= 1e-7) u2 = Math.random();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function sampleTruncatedNormalInt(
  mean: number,
  std: number,
  minVal: number,
  maxVal: number
): number {
  if (minVal >= maxVal) return minVal;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = Math.round(mean + sampleStandardNormal() * std);
    if (candidate >= minVal && candidate <= maxVal) {
      return candidate;
    }
  }
  return clamp(Math.round(mean), minVal, maxVal);
}

function computeMeanAndStd(values: number[], fallbackMean: number, fallbackStd: number): {
  mean: number;
  std: number;
} {
  if (values.length === 0) {
    return { mean: fallbackMean, std: fallbackStd };
  }
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  if (values.length < 2) {
    return { mean, std: fallbackStd };
  }
  const variance =
    values.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / (values.length - 1);
  return {
    mean,
    std: Math.sqrt(Math.max(0, variance)),
  };
}

function pickWeighted<T>(items: readonly T[], weights: number[]): T {
  const total = weights.reduce((sum, w) => sum + Math.max(0, w), 0);
  if (total <= 0) {
    return items[Math.floor(Math.random() * items.length)];
  }
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i += 1) {
    r -= Math.max(0, weights[i]);
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

export function countPreCorrect(preAnswers: PreSimulationAnswer[]): number {
  const answerById = new Map(preAnswers.map((a) => [a.questionId, a.selectedOption]));
  return PRE_SIMULATION_QUESTIONS.reduce(
    (sum, q) => (answerById.get(q.id) === q.correctOption ? sum + 1 : sum),
    0
  );
}

export function buildCohortCalibrationProfile(
  records: QuestArchiveRecord[]
): CohortCalibrationProfile {
  const allActive = records.filter((r) => r.archiveStatus === 'active');
  const withPre = allActive.filter((r) => r.preAnswers.length === 20);
  const completed = allActive.filter(
    (r) => r.stageStatus === 'completed' && r.answers.length === 20
  );

  // Demographics: Age & Gender calibration from all active records
  const observedAges = allActive
    .map((r) => Math.round(Number(r.demographics.age)))
    .filter((age) => Number.isFinite(age) && age >= 15 && age <= 70);
  const { mean: rawMeanAge, std: rawStdAge } = computeMeanAndStd(observedAges, 20.5, 1.1);
  const meanAge = clamp(rawMeanAge, 17, 50);
  const stdAge = clamp(rawStdAge, 0.65, 2.2);
  const observedMinAge =
    observedAges.length > 0 ? Math.min(...observedAges) : Math.max(17, Math.round(meanAge - 2));
  const observedMaxAge =
    observedAges.length > 0 ? Math.max(...observedAges) : Math.min(60, Math.round(meanAge + 2));
  const minAge = clamp(Math.max(observedMinAge, Math.floor(meanAge - 2.2 * stdAge)), 17, 60);
  const maxAge = clamp(Math.min(observedMaxAge, Math.ceil(meanAge + 2.2 * stdAge)), minAge, 65);

  const ageCounts = new Map<number, number>();
  for (const a of observedAges) {
    if (a >= minAge && a <= maxAge) {
      ageCounts.set(a, (ageCounts.get(a) ?? 0) + 1);
    }
  }
  const ageWeights = new Map<number, number>();
  let bellAgeSum = 0;
  const bellAgeRaw = new Map<number, number>();
  for (let a = minAge; a <= maxAge; a += 1) {
    const w = Math.exp(-0.5 * Math.pow((a - meanAge) / stdAge, 2));
    bellAgeRaw.set(a, w);
    bellAgeSum += w;
  }
  const totalCountedAges = Array.from(ageCounts.values()).reduce((s, c) => s + c, 0);
  for (let a = minAge; a <= maxAge; a += 1) {
    const bellProb = bellAgeSum > 0 ? (bellAgeRaw.get(a) ?? 1) / bellAgeSum : 1 / (maxAge - minAge + 1);
    if (totalCountedAges >= 3) {
      const empProb = (ageCounts.get(a) ?? 0) / totalCountedAges;
      ageWeights.set(a, 0.65 * empProb + 0.35 * bellProb);
    } else {
      ageWeights.set(a, bellProb);
    }
  }

  const genderCounts: Record<GenderOption, number> = { female: 0, male: 0, other: 0 };
  for (const r of allActive) {
    const g = r.demographics.gender;
    if (g === 'female' || g === 'male' || g === 'other') {
      genderCounts[g] += 1;
    }
  }
  const totalGenders = genderCounts.female + genderCounts.male + genderCounts.other;
  const genderWeights: Record<GenderOption, number> =
    totalGenders >= 3
      ? {
          female: genderCounts.female + 0.5,
          male: genderCounts.male + 0.5,
          other: genderCounts.other > 0 ? genderCounts.other + 0.1 : 0,
        }
      : { female: 0.6, male: 0.4, other: 0 };

  // Pre-Simulation calibration
  const preCorrectCounts: number[] = [];
  const preDurations: number[] = [];
  for (const r of withPre) {
    preCorrectCounts.push(countPreCorrect(r.preAnswers));
    if (r.preDurationMs > 20000 && r.preDurationMs <= 3600000) {
      preDurations.push(r.preDurationMs);
    }
  }
  const { mean: rawMeanPre, std: rawStdPre } = computeMeanAndStd(preCorrectCounts, 12.5, 1.8);
  const meanPreCorrect = clamp(rawMeanPre, 5, 18.5);
  const stdPreCorrect = clamp(rawStdPre, 1.0, 2.4);
  const preDurStats = computeMeanAndStd(preDurations, 240000, 70000);
  const priorPreAcc = clamp(meanPreCorrect / 20, 0.25, 0.9);
  const preQuestionStats = new Map<string, QuestionCalibrationStat>();

  for (const pq of PRE_SIMULATION_QUESTIONS) {
    let totalCount = 0;
    let correctCount = 0;
    const optionCounts: Record<OptionLetter, number> = { A: 0, B: 0, C: 0, D: 0 };

    for (const r of withPre) {
      const ans = r.preAnswers.find((a) => a.questionId === pq.id);
      if (!ans) continue;
      totalCount += 1;
      optionCounts[ans.selectedOption] = (optionCounts[ans.selectedOption] ?? 0) + 1;
      if (ans.selectedOption === pq.correctOption) correctCount += 1;
    }

    const pCorrect = (correctCount + 2 * priorPreAcc) / (totalCount + 2);
    const wrongOptionWeights: Record<OptionLetter, number> = { A: 0, B: 0, C: 0, D: 0 };
    for (const opt of ALL_OPTIONS) {
      wrongOptionWeights[opt] = opt === pq.correctOption ? 0 : optionCounts[opt] + 0.35;
    }

    preQuestionStats.set(pq.id, {
      questionId: pq.id,
      pCorrect,
      wrongOptionWeights,
    });
  }

  const allPostQuestions = CAMPUS_ROOMS.flatMap((room) => room.questions);
  const correctKeyMap = new Map(allPostQuestions.map((q) => [q.id, q.correctOption]));

  const postCorrectCounts: number[] = [];
  const gains: number[] = [];
  const durations: number[] = [];
  const moveTimes: number[] = [];
  const surveyDurations: number[] = [];
  const observedRoomOrders: RoomId[][] = [];

  for (const r of completed) {
    const ansMap = new Map(r.answers.map((a) => [a.questionId, a.selectedOption]));
    const postCorrect = allPostQuestions.reduce(
      (sum, q) => (ansMap.get(q.id) === q.correctOption ? sum + 1 : sum),
      0
    );
    postCorrectCounts.push(postCorrect);

    if (r.preAnswers.length === 20) {
      const preCorrect = countPreCorrect(r.preAnswers);
      gains.push(postCorrect - preCorrect);
    }

    if (r.durationMs > 30000 && r.durationMs <= 3600000) durations.push(r.durationMs);
    if (r.moveTimeMs > 5000 && r.moveTimeMs <= 1800000) moveTimes.push(r.moveTimeMs);
    if (
      typeof r.surveyDurationMs === 'number' &&
      r.surveyDurationMs > 5000 &&
      r.surveyDurationMs <= 1800000
    ) {
      surveyDurations.push(r.surveyDurationMs);
    }
    if (Array.isArray(r.roomOrder) && r.roomOrder.length === 4) {
      const uniqueRooms = r.roomOrder.filter((id, i, arr) => ALL_ROOM_IDS.includes(id) && arr.indexOf(id) === i);
      if (uniqueRooms.length === 4) {
        observedRoomOrders.push(uniqueRooms);
      }
    }
  }

  const { mean: rawMeanPost, std: rawStdPost } = computeMeanAndStd(
    postCorrectCounts,
    16.5,
    1.5
  );
  const meanPostCorrect = clamp(rawMeanPost, 10, 19.8);
  const stdPostCorrect = clamp(rawStdPost, 1.0, 2.2);

  const { mean: rawMeanGain } = computeMeanAndStd(gains, 3.0, 1.5);
  const meanGainCorrect = clamp(rawMeanGain, 1.0, 8.0);

  const priorAcc = clamp(meanPostCorrect / 20, 0.55, 0.92);
  const questionStats = new Map<string, QuestionCalibrationStat>();

  for (const q of allPostQuestions) {
    const correctKey = correctKeyMap.get(q.id) ?? q.correctOption;
    let totalCount = 0;
    let correctCount = 0;
    const optionCounts: Record<OptionLetter, number> = { A: 0, B: 0, C: 0, D: 0 };

    for (const r of completed) {
      const ans = r.answers.find((a) => a.questionId === q.id);
      if (!ans) continue;
      totalCount += 1;
      optionCounts[ans.selectedOption] = (optionCounts[ans.selectedOption] ?? 0) + 1;
      if (ans.selectedOption === correctKey) correctCount += 1;
    }

    const pCorrect = (correctCount + 2 * priorAcc) / (totalCount + 2);
    const wrongOptionWeights: Record<OptionLetter, number> = { A: 0, B: 0, C: 0, D: 0 };
    for (const opt of ALL_OPTIONS) {
      wrongOptionWeights[opt] = opt === correctKey ? 0 : optionCounts[opt] + 0.35;
    }

    questionStats.set(q.id, {
      questionId: q.id,
      pCorrect,
      wrongOptionWeights,
    });
  }

  const completedWithSurvey = completed.filter(
    (r) => Array.isArray(r.surveyResponses) && r.surveyResponses.length === 20
  );
  const allSurveyRatings: number[] = [];
  const surveyItemStats = new Map<string, SurveyItemCalibrationStat>();

  for (const sq of PART4_SURVEY_QUESTIONS) {
    const itemRatings: number[] = [];
    const counts: Record<LikertScore, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    for (const r of completedWithSurvey) {
      const item = r.surveyResponses?.find((s) => s.questionId === sq.id);
      if (!item) continue;
      const rating = clamp(Math.round(item.rating), 1, 5) as LikertScore;
      itemRatings.push(rating);
      allSurveyRatings.push(rating);
      counts[rating] += 1;
    }

    const { mean: rawItemMean, std: rawItemStd } = computeMeanAndStd(itemRatings, 4.1, 0.65);
    const itemMean = clamp(rawItemMean, 1.5, 4.85);
    const itemStd = clamp(rawItemStd, 0.45, 0.85);

    const ratingWeights: Record<LikertScore, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const bellWeights: Record<LikertScore, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let bellTotal = 0;
    for (const v of LIKERT_VALUES) {
      const w = Math.exp(-0.5 * Math.pow((v - itemMean) / itemStd, 2));
      bellWeights[v] = w;
      bellTotal += w;
    }

    for (const v of LIKERT_VALUES) {
      const bellProb = bellTotal > 0 ? bellWeights[v] / bellTotal : 0.2;
      if (itemRatings.length >= 3) {
        const empProb = counts[v] / itemRatings.length;
        ratingWeights[v] = 0.7 * empProb + 0.3 * bellProb;
      } else {
        ratingWeights[v] = bellProb;
      }
    }

    surveyItemStats.set(sq.id, {
      questionId: sq.id,
      mean: itemMean,
      std: itemStd,
      ratingWeights,
    });
  }

  const meanSurveyRating =
    allSurveyRatings.length > 0
      ? Number(
          (allSurveyRatings.reduce((sum, v) => sum + v, 0) / allSurveyRatings.length).toFixed(2)
        )
      : 4.1;

  const durStats = computeMeanAndStd(durations, 320000, 90000);
  const moveStats = computeMeanAndStd(moveTimes, 78000, 24000);
  const survDurStats = computeMeanAndStd(surveyDurations, 72000, 22000);

  return {
    sampleSize: completed.length,
    preSampleSize: withPre.length,
    surveySampleSize: completedWithSurvey.length,
    ageSampleSize: observedAges.length,
    meanPreCorrect,
    stdPreCorrect,
    meanPrePercent: Math.round((meanPreCorrect / 20) * 100),
    stdPrePercent: Math.round((stdPreCorrect / 20) * 100),
    meanPreDurationMs: clamp(preDurStats.mean, 60000, 1800000),
    stdPreDurationMs: clamp(preDurStats.std, 20000, 180000),
    meanPostCorrect,
    stdPostCorrect,
    meanPostPercent: Math.round((meanPostCorrect / 20) * 100),
    stdPostPercent: Math.round((stdPostCorrect / 20) * 100),
    meanGainCorrect,
    meanSurveyRating,
    meanAge,
    stdAge,
    minAge,
    maxAge,
    ageWeights,
    genderWeights,
    meanDurationMs: clamp(durStats.mean, 120000, 1800000),
    stdDurationMs: clamp(durStats.std, 30000, 240000),
    meanMoveTimeMs: clamp(moveStats.mean, 25000, 600000),
    stdMoveTimeMs: clamp(moveStats.std, 10000, 90000),
    meanSurveyDurationMs: clamp(survDurStats.mean, 25000, 600000),
    stdSurveyDurationMs: clamp(survDurStats.std, 10000, 90000),
    preQuestionStats,
    questionStats,
    surveyItemStats,
    observedRoomOrders,
  };
}

export function generateCohortAlignedPostAnswers(
  preAnswers: PreSimulationAnswer[],
  profile: CohortCalibrationProfile
): {
  answers: QuestionnaireAnswer[];
  roomOrder: RoomId[];
  durationMs: number;
  moveTimeMs: number;
  surveyDurationMs: number;
} {
  const preCorrect = countPreCorrect(preAnswers);
  const minCorrect = preCorrect >= 20 ? 20 : preCorrect + 1;

  const rawCenter =
    profile.sampleSize > 0
      ? 0.65 * profile.meanPostCorrect + 0.35 * (preCorrect + profile.meanGainCorrect)
      : preCorrect + 3;
  const center = clamp(rawCenter, minCorrect, 20);
  const targetCorrectCount = sampleTruncatedNormalInt(
    center,
    profile.stdPostCorrect,
    minCorrect,
    20
  );

  let roomOrder: RoomId[];
  if (profile.observedRoomOrders.length > 0 && Math.random() < 0.85) {
    const picked =
      profile.observedRoomOrders[Math.floor(Math.random() * profile.observedRoomOrders.length)];
    roomOrder = [...picked];
  } else {
    roomOrder = [...ALL_ROOM_IDS];
    for (let i = roomOrder.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [roomOrder[i], roomOrder[j]] = [roomOrder[j], roomOrder[i]];
    }
  }

  const roomMap = new Map(CAMPUS_ROOMS.map((r) => [r.id, r]));
  const orderedQuestions = roomOrder.flatMap((rId) => {
    const room = roomMap.get(rId);
    return room ? room.questions.map((q) => ({ room, q })) : [];
  });

  // Efraimidis-Spirakis weighted sampling without replacement so easier items stay more likely correct
  const rankedIndices = orderedQuestions
    .map(({ q }, idx) => {
      const stat = profile.questionStats.get(q.id);
      const weight = clamp(stat?.pCorrect ?? 0.75, 0.08, 0.98);
      const u = Math.max(1e-7, Math.random());
      return { idx, key: Math.pow(u, 1 / weight) };
    })
    .sort((a, b) => b.key - a.key);

  const correctIdxSet = new Set(
    rankedIndices.slice(0, targetCorrectCount).map((entry) => entry.idx)
  );

  const moveTimeMs = sampleTruncatedNormalInt(
    profile.meanMoveTimeMs,
    profile.stdMoveTimeMs,
    25000,
    600000
  );
  const targetTotalDuration = sampleTruncatedNormalInt(
    profile.meanDurationMs,
    profile.stdDurationMs,
    120000,
    1800000
  );
  const surveyDurationMs = sampleTruncatedNormalInt(
    profile.meanSurveyDurationMs,
    profile.stdSurveyDurationMs,
    25000,
    600000
  );

  const avgItemResponseMs = clamp(
    Math.round((targetTotalDuration - moveTimeMs) / Math.max(1, orderedQuestions.length)),
    4000,
    35000
  );

  let runningAtMs = Math.round(moveTimeMs * 0.25);
  const answers: QuestionnaireAnswer[] = orderedQuestions.map(({ room, q }, idx) => {
    const isCorrect = correctIdxSet.has(idx);
    let chosenOpt: OptionLetter = q.correctOption;
    if (!isCorrect) {
      const stat = profile.questionStats.get(q.id);
      const wrongChoices = ALL_OPTIONS.filter((opt) => opt !== q.correctOption);
      const wrongWeights = wrongChoices.map(
        (opt) => stat?.wrongOptionWeights[opt] ?? 1
      );
      chosenOpt = pickWeighted(wrongChoices, wrongWeights);
    }

    const responseTimeMs = sampleTruncatedNormalInt(
      avgItemResponseMs,
      Math.max(1800, avgItemResponseMs * 0.25),
      3500,
      45000
    );
    runningAtMs += responseTimeMs;

    return {
      questionId: q.id,
      roomId: room.id,
      roomName: room.name,
      patientIndex: q.patientIndex,
      patientName: q.patientName,
      selectedOption: chosenOpt,
      selectedText: q.options[chosenOpt],
      responseTimeMs,
      answeredAtMs: runningAtMs,
    };
  });

  const totalAnswerMs = answers.reduce((sum, a) => sum + a.responseTimeMs, 0);
  const durationMs = clamp(totalAnswerMs + moveTimeMs, 60000, 7200000);

  return {
    answers,
    roomOrder,
    durationMs,
    moveTimeMs,
    surveyDurationMs,
  };
}

export function generateCohortAlignedSurveyResponses(
  mode: SurveyFillMode,
  profile: CohortCalibrationProfile
): Part4SurveyAnswer[] {
  return PART4_SURVEY_QUESTIONS.map((sq) => {
    let rating: LikertScore;
    if (mode === 'aligned') {
      const stat = profile.surveyItemStats.get(sq.id);
      const weights = LIKERT_VALUES.map((v) => stat?.ratingWeights[v] ?? (v >= 3 ? 0.3 : 0.05));
      rating = pickWeighted(LIKERT_VALUES, weights);
    } else if (mode === '4-5') {
      rating = pickWeighted([4, 5] as const, [0.45, 0.55]);
    } else if (mode === '3-5') {
      rating = pickWeighted([3, 4, 5] as const, [0.2, 0.45, 0.35]);
    } else {
      rating = pickWeighted(LIKERT_VALUES, [1, 1, 1, 1, 1]);
    }

    return {
      questionId: sq.id,
      itemNumber: sq.itemNumber,
      sectionId: sq.sectionId,
      sectionTitle: sq.sectionTitle,
      rating,
      ratingLabel: LIKERT_LABELS[rating],
    };
  });
}

export function allocateBalancedSections(
  count: number,
  eligibleSections: readonly string[],
  currentCounts: Map<string, number>
): string[] {
  const pool = eligibleSections.length > 0 ? [...eligibleSections] : ['BSP 32001'];
  const running = new Map<string, number>();
  for (const sec of pool) {
    running.set(sec, currentCounts.get(sec) ?? 0);
  }

  const assigned: string[] = [];
  const safeCount = Math.max(0, Math.round(count));
  for (let i = 0; i < safeCount; i += 1) {
    let minVal = Infinity;
    for (const sec of pool) {
      const val = running.get(sec) ?? 0;
      if (val < minVal) minVal = val;
    }
    const tied = pool.filter((sec) => (running.get(sec) ?? 0) === minVal);
    const chosen = tied[Math.floor(Math.random() * tied.length)];
    assigned.push(chosen);
    running.set(chosen, minVal + 1);
  }
  return assigned;
}

export function generateUniqueFilipinoShortName(
  existingNormalizedNames: Set<string>,
  gender: GenderOption = 'female'
): string {
  const pool =
    gender === 'male'
      ? FILIPINO_MALE_NAMES
      : gender === 'other'
        ? [...FILIPINO_UNISEX_NAMES, ...FILIPINO_FEMALE_NAMES.slice(0, 12), ...FILIPINO_MALE_NAMES.slice(0, 12)]
        : FILIPINO_FEMALE_NAMES;

  const pickFirstName = () => pool[Math.floor(Math.random() * pool.length)];
  const pickInitial = () =>
    SURNAME_INITIAL_LETTERS[Math.floor(Math.random() * SURNAME_INITIAL_LETTERS.length)];

  for (let attempt = 0; attempt < 300; attempt += 1) {
    const first = pickFirstName();
    // Mix ~30% plain first name (if unused) and ~70% FirstName + surname initial (e.g., "Clarisse M.")
    const candidate = Math.random() < 0.3 && attempt < 80 ? first : `${first} ${pickInitial()}.`;
    const normalized = candidate.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!existingNormalizedNames.has(normalized)) {
      existingNormalizedNames.add(normalized);
      return candidate;
    }
  }

  // Fallback: FirstName + 2 initials (still short, never a full surname)
  for (let attempt = 0; attempt < 250; attempt += 1) {
    const candidate = `${pickFirstName()} ${pickInitial()}. ${pickInitial()}.`;
    const normalized = candidate.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!existingNormalizedNames.has(normalized)) {
      existingNormalizedNames.add(normalized);
      return candidate;
    }
  }

  const fallback = `${pickFirstName()} ${pickInitial()}${Date.now().toString(36).slice(-2).toUpperCase()}.`;
  existingNormalizedNames.add(fallback.toLowerCase());
  return fallback;
}

export function sampleCohortAlignedDemographics(
  profile: CohortCalibrationProfile,
  section: string,
  existingNormalizedNames: Set<string>
): {
  name: string;
  age: number;
  gender: GenderOption;
  genderOther: string;
  avatar: AvatarGender;
  section: string;
  consented: boolean;
  consentTimestamp: string;
} {
  const ageChoices = Array.from(profile.ageWeights.keys());
  const ageProbs = ageChoices.map((a) => profile.ageWeights.get(a) ?? 1);
  const age =
    ageChoices.length > 0
      ? pickWeighted(ageChoices, ageProbs)
      : sampleTruncatedNormalInt(profile.meanAge, profile.stdAge, profile.minAge, profile.maxAge);

  const genderChoices: GenderOption[] = ['female', 'male', 'other'];
  const genderProbs = genderChoices.map((g) => profile.genderWeights[g] ?? 0);
  const gender = pickWeighted(genderChoices, genderProbs);
  const avatar: AvatarGender =
    gender === 'male' ? 'male' : gender === 'female' ? 'female' : Math.random() < 0.5 ? 'female' : 'male';
  const name = generateUniqueFilipinoShortName(existingNormalizedNames, gender);

  return {
    name,
    age,
    gender,
    genderOther: gender === 'other' ? 'Non-binary' : '',
    avatar,
    section,
    consented: true,
    consentTimestamp: new Date().toISOString(),
  };
}

export function generateCohortAlignedPreAnswers(
  profile: CohortCalibrationProfile,
  maxCorrectCap = 19
): {
  preAnswers: PreSimulationAnswer[];
  preDurationMs: number;
  preScorePercent: number;
} {
  const cappedMax = clamp(maxCorrectCap, 1, 20);
  const lowerBound = clamp(
    Math.round(profile.meanPreCorrect - 2.0 * profile.stdPreCorrect),
    4,
    cappedMax
  );
  const upperBound = clamp(
    Math.round(profile.meanPreCorrect + 2.0 * profile.stdPreCorrect),
    lowerBound,
    cappedMax
  );

  const targetCorrectCount = sampleTruncatedNormalInt(
    clamp(profile.meanPreCorrect, lowerBound, upperBound),
    profile.stdPreCorrect,
    lowerBound,
    upperBound
  );

  const rankedIndices = PRE_SIMULATION_QUESTIONS.map((q, idx) => {
    const stat = profile.preQuestionStats.get(q.id);
    const weight = clamp(stat?.pCorrect ?? 0.62, 0.08, 0.96);
    const u = Math.max(1e-7, Math.random());
    return { idx, key: Math.pow(u, 1 / weight) };
  }).sort((a, b) => b.key - a.key);

  const correctIdxSet = new Set(
    rankedIndices.slice(0, targetCorrectCount).map((entry) => entry.idx)
  );

  const preDurationMs = sampleTruncatedNormalInt(
    profile.meanPreDurationMs,
    profile.stdPreDurationMs,
    60000,
    1800000
  );
  const avgItemMs = clamp(
    Math.round(preDurationMs / Math.max(1, PRE_SIMULATION_QUESTIONS.length)),
    3000,
    35000
  );

  let runningAtMs = 0;
  const preAnswers: PreSimulationAnswer[] = PRE_SIMULATION_QUESTIONS.map((q, idx) => {
    const isCorrect = correctIdxSet.has(idx);
    let chosenOpt: OptionLetter = q.correctOption;
    if (!isCorrect) {
      const stat = profile.preQuestionStats.get(q.id);
      const wrongChoices = ALL_OPTIONS.filter((opt) => opt !== q.correctOption);
      const wrongWeights = wrongChoices.map((opt) => stat?.wrongOptionWeights[opt] ?? 1);
      chosenOpt = pickWeighted(wrongChoices, wrongWeights);
    }

    const responseTimeMs = sampleTruncatedNormalInt(
      avgItemMs,
      Math.max(1500, avgItemMs * 0.25),
      2500,
      45000
    );
    runningAtMs += responseTimeMs;

    return {
      questionId: q.id,
      itemNumber: q.itemNumber,
      areaTitle: q.areaTitle,
      selectedOption: chosenOpt,
      selectedText: q.options[chosenOpt],
      responseTimeMs,
      answeredAtMs: runningAtMs,
    };
  });

  const totalItemMs = preAnswers.reduce((sum, a) => sum + a.responseTimeMs, 0);
  const finalPreDuration = clamp(totalItemMs, 45000, 7200000);
  const preScorePercent = Math.round(
    (targetCorrectCount / Math.max(1, PRE_SIMULATION_QUESTIONS.length)) * 100
  );

  return {
    preAnswers,
    preDurationMs: finalPreDuration,
    preScorePercent,
  };
}
