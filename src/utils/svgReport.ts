import { calculatePart4Mean, PART4_SURVEY_QUESTIONS } from '../data/part4Survey';
import {
  calculatePostScorePercent,
  calculatePreScorePercent,
  CAMPUS_ROOMS,
  PRE_SIMULATION_QUESTIONS,
} from '../data/questionnaires';
import {
  formatGenderDisplay,
  Part4SectionId,
  PatientQuestion,
  PreSimulationAnswer,
  QuestArchiveRecord,
  QuestionnaireAnswer,
  RoomId,
} from '../types';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function buildQuestReportSvg(record: QuestArchiveRecord): string {
  const preList = record.preAnswers.slice(0, 20);
  const postList = record.answers.slice(0, 20);
  const surveyList = (record.surveyResponses ?? []).slice(0, 20);
  const isPreOnly = record.stageStatus === 'pre_completed';
  const preScore = calculatePreScorePercent(record.preAnswers);
  const postScore = calculatePostScorePercent(record.answers);
  const surveyMean = calculatePart4Mean(surveyList);
  const width = 1120;
  const hasPre = preList.length > 0;
  const hasSurvey = surveyList.length > 0;
  const height = (hasPre ? 1940 : 1360) + (hasSurvey ? 640 : 0);

  const participantLabel = record.demographics.name.trim() || 'Anonymous';
  const genderLabel = formatGenderDisplay(
    record.demographics.gender,
    record.demographics.genderOther
  );
  const createdDate = new Date(record.createdAtMs).toLocaleString();
  const statusColor = record.archiveStatus === 'archived' ? '#d97706' : '#059669';
  const statusBg = record.archiveStatus === 'archived' ? '#fef3c7' : '#d1fae5';
  const statusText = record.archiveStatus === 'archived' ? 'ARCHIVED' : 'ACTIVE';

  const mapX = 56;
  const mapY = 312;
  const mapSize = 380;
  const toSvgX = (wx: number) => mapX + ((wx + 26) / 52) * mapSize;
  const toSvgY = (wz: number) => mapY + ((wz + 26) / 52) * mapSize;

  const roomMeta = CAMPUS_ROOMS.map((room) => {
    const orderNum = record.roomOrder.indexOf(room.id) + 1;
    const roomAnswers = record.answers.filter((a) => a.roomId === room.id);
    const avgRespMs =
      roomAnswers.length > 0
        ? Math.round(roomAnswers.reduce((s, a) => s + a.responseTimeMs, 0) / roomAnswers.length)
        : 0;
    const fillHex = `#${room.wallColor.toString(16).padStart(6, '0')}`;
    return {
      ...room,
      orderNum,
      avgRespMs,
      fillHex,
    };
  });

  const pathPoints = record.samples
    .map((pt) => `${toSvgX(pt.x).toFixed(1)},${toSvgY(pt.z).toFixed(1)}`)
    .join(' ');
  const startPt = record.samples[0];
  const endPt = record.samples[record.samples.length - 1];

  const buildingRects = roomMeta
    .map((r) => {
      const bx = toSvgX(r.x - 5.2);
      const by = toSvgY(r.z - 4.2);
      const bw = (10.4 / 52) * mapSize;
      const bh = (8.4 / 52) * mapSize;
      const cx = toSvgX(r.x);
      const cy = toSvgY(r.z);
      const orderBadge =
        r.orderNum > 0
          ? `<circle cx="${bx + bw - 10}" cy="${by + 10}" r="11" fill="#0f172a"/>
             <text x="${bx + bw - 10}" y="${by + 14}" text-anchor="middle" font-size="11" font-weight="700" fill="#ffffff">${r.orderNum}</text>`
          : '';
      return `
        <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" fill="${r.fillHex}" stroke="#334155" stroke-width="1.5"/>
        <text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f172a">${escapeXml(r.name)}</text>
        ${orderBadge}
      `;
    })
    .join('\n');

  const preSectionY = 742;
  const preAnswerRows = preList
    .map((ans, idx) => {
      const y = preSectionY + 44 + idx * 25.5;
      const bg = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
      return `
        <rect x="44" y="${y - 17}" width="1032" height="25" fill="${bg}"/>
        <text x="58" y="${y}" font-size="11" font-weight="600" fill="#64748b">${ans.itemNumber}</text>
        <text x="96" y="${y}" font-size="11" font-weight="600" fill="#0f172a">${escapeXml(truncateText(ans.areaTitle, 38))}</text>
        <rect x="408" y="${y - 12}" width="24" height="17" rx="4" fill="#dbeafe"/>
        <text x="420" y="${y}" text-anchor="middle" font-size="11" font-weight="700" fill="#1d4ed8">${escapeXml(ans.selectedOption)}</text>
        <text x="448" y="${y}" font-size="11" fill="#1e293b">${escapeXml(truncateText(ans.selectedText, 68))}</text>
        <text x="1062" y="${y}" text-anchor="end" font-size="11" font-family="ui-monospace, monospace" fill="#475569">${(ans.responseTimeMs / 1000).toFixed(2)}s</text>
      `;
    })
    .join('\n');

  const postSectionY = hasPre ? 1322 : 742;
  const answerRows =
    postList.length > 0
      ? postList
          .map((ans, idx) => {
            const y = postSectionY + 44 + idx * 25.5;
            const bg = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
            return `
        <rect x="44" y="${y - 17}" width="1032" height="25" fill="${bg}"/>
        <text x="58" y="${y}" font-size="11" font-weight="600" fill="#64748b">${idx + 1}</text>
        <text x="96" y="${y}" font-size="11" font-weight="600" fill="#0f172a">${escapeXml(truncateText(ans.roomName, 18))}</text>
        <text x="235" y="${y}" font-size="11" fill="#334155">${escapeXml(truncateText(ans.patientName, 22))}</text>
        <rect x="408" y="${y - 12}" width="24" height="17" rx="4" fill="#dbeafe"/>
        <text x="420" y="${y}" text-anchor="middle" font-size="11" font-weight="700" fill="#1d4ed8">${escapeXml(ans.selectedOption)}</text>
        <text x="448" y="${y}" font-size="11" fill="#1e293b">${escapeXml(truncateText(ans.selectedText, 68))}</text>
        <text x="1062" y="${y}" text-anchor="end" font-size="11" font-family="ui-monospace, monospace" fill="#475569">${(ans.responseTimeMs / 1000).toFixed(2)}s</text>
      `;
          })
          .join('\n')
      : `<text x="58" y="${postSectionY + 52}" font-size="12" fill="#64748b">Post-Simulation has not been completed yet by this participant.</text>`;

  const surveyStatementById = new Map(PART4_SURVEY_QUESTIONS.map((q) => [q.id, q.statement]));
  const subscaleMean = (secId: Part4SectionId): string => {
    const sub = surveyList.filter((item) => item.sectionId === secId);
    const val = calculatePart4Mean(sub);
    return val === null ? '—' : val.toFixed(2);
  };
  const postBottomY =
    postList.length > 0 ? postSectionY + 44 + postList.length * 25.5 : postSectionY + 72;
  const surveySectionY = Math.round(postBottomY + 42);
  const surveyRows = hasSurvey
    ? surveyList
        .map((ans, idx) => {
          const y = surveySectionY + 78 + idx * 25.5;
          const bg = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
          const stmt = surveyStatementById.get(ans.questionId) ?? ans.sectionTitle;
          return `
        <rect x="44" y="${y - 17}" width="1032" height="25" fill="${bg}"/>
        <text x="58" y="${y}" font-size="11" font-weight="600" fill="#64748b">${ans.itemNumber}</text>
        <text x="96" y="${y}" font-size="11" font-weight="700" fill="#0f172a">${escapeXml(ans.sectionId)}</text>
        <text x="150" y="${y}" font-size="11" fill="#1e293b">${escapeXml(truncateText(stmt, 76))}</text>
        <rect x="868" y="${y - 12}" width="38" height="17" rx="4" fill="#ede9fe"/>
        <text x="887" y="${y}" text-anchor="middle" font-size="11" font-weight="700" fill="#5b21b6">${ans.rating}/5</text>
        <text x="1062" y="${y}" text-anchor="end" font-size="11" font-weight="600" fill="#334155">${escapeXml(ans.ratingLabel)}</text>
      `;
        })
        .join('\n')
    : '';

  const notesBlock = record.adminNotes.trim()
    ? escapeXml(truncateText(record.adminNotes.trim(), 170))
    : 'No administrator notes recorded.';

  const footerY = height - 36;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <style>
      text { font-family: Arial, Helvetica, sans-serif; }
    </style>
  </defs>

  <rect width="${width}" height="${height}" fill="#f1f5f9"/>
  <rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>

  <rect x="20" y="20" width="${width - 40}" height="96" rx="12" fill="#0f172a"/>
  <text x="48" y="58" font-size="12" font-weight="600" fill="#cbd5e1">CAMPUS QUEST · ADMIN ARCHIVE SVG REPORT</text>
  <text x="48" y="88" font-size="24" font-weight="700" fill="#ffffff">Participant ${escapeXml(record.participant)} · ${escapeXml(participantLabel)}</text>

  <rect x="920" y="46" width="144" height="34" rx="6" fill="${statusBg}"/>
  <text x="992" y="68" text-anchor="middle" font-size="12" font-weight="700" fill="${statusColor}">${statusText}</text>

  <rect x="44" y="136" width="510" height="116" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="64" y="160" font-size="11" font-weight="700" fill="#64748b">PARTICIPANT METADATA</text>
  <text x="64" y="184" font-size="13" fill="#0f172a"><tspan font-weight="700">Course &amp; Section:</tspan> ${escapeXml(record.demographics.section)}   <tspan font-weight="700">Age:</tspan> ${record.demographics.age}</text>
  <text x="64" y="206" font-size="13" fill="#0f172a"><tspan font-weight="700">Gender / Avatar:</tspan> ${escapeXml(truncateText(genderLabel, 28))} (${escapeXml(record.character)})</text>
  <text x="64" y="228" font-size="11.5" fill="#475569">Submitted: ${escapeXml(createdDate)}${record.editedBy ? ` · Edited by ${escapeXml(record.editedBy)}` : ''}</text>

  <rect x="572" y="136" width="116" height="116" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="630" y="164" text-anchor="middle" font-size="11" font-weight="600" fill="#64748b">PRE / POST</text>
  <text x="630" y="198" text-anchor="middle" font-size="17" font-weight="700" fill="#0f172a">${preScore}% / ${isPreOnly ? '—' : `${postScore}%`}</text>
  <text x="630" y="220" text-anchor="middle" font-size="10.5" font-weight="600" fill="#059669">${record.preAnswers.length}/20 · ${record.totalAnswered}/20</text>
  <text x="630" y="237" text-anchor="middle" font-size="10" fill="#64748b">Scores</text>

  <rect x="702" y="136" width="116" height="116" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="760" y="166" text-anchor="middle" font-size="11" font-weight="600" fill="#64748b">PRE-SIM</text>
  <text x="760" y="206" text-anchor="middle" font-size="24" font-weight="700" fill="#0f172a">${formatDuration(record.preDurationMs)}</text>
  <text x="760" y="232" text-anchor="middle" font-size="11" fill="#64748b">Stage 1</text>

  <rect x="832" y="136" width="116" height="116" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="890" y="166" text-anchor="middle" font-size="11" font-weight="600" fill="#64748b">POST-SIM</text>
  <text x="890" y="206" text-anchor="middle" font-size="${isPreOnly ? '18' : '24'}" font-weight="700" fill="#0f172a">${isPreOnly ? 'Pending' : formatDuration(record.durationMs)}</text>
  <text x="890" y="232" text-anchor="middle" font-size="11" fill="#64748b">Stage 2</text>

  <rect x="962" y="136" width="114" height="116" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="1019" y="166" text-anchor="middle" font-size="11" font-weight="600" fill="#64748b">MOVE TIME</text>
  <text x="1019" y="206" text-anchor="middle" font-size="24" font-weight="700" fill="#0f172a">${formatDuration(record.moveTimeMs)}</text>
  <text x="1019" y="232" text-anchor="middle" font-size="11" fill="#64748b">Active Walk</text>

  <text x="44" y="286" font-size="13" font-weight="700" fill="#0f172a">SPATIAL TRAJECTORY MAP (CAMPUS QUAD)</text>
  <rect x="${mapX - 12}" y="${mapY - 12}" width="${mapSize + 24}" height="${mapSize + 24}" rx="8" fill="#e2efe0" stroke="#cbd5e1"/>
  <rect x="${toSvgX(-2.6).toFixed(1)}" y="${mapY}" width="${((5.2 / 52) * mapSize).toFixed(1)}" height="${mapSize}" fill="#d6cfc2"/>
  <rect x="${mapX}" y="${toSvgY(-2.6).toFixed(1)}" width="${mapSize}" height="${((5.2 / 52) * mapSize).toFixed(1)}" fill="#d6cfc2"/>
  <circle cx="${toSvgX(0).toFixed(1)}" cy="${toSvgY(0).toFixed(1)}" r="30" fill="#d6cfc2" stroke="#94a3b8" stroke-width="1.5"/>
  ${buildingRects}
  ${pathPoints ? `<polyline points="${pathPoints}" fill="none" stroke="#2563eb" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" opacity="0.88"/>` : ''}
  ${startPt ? `<circle cx="${toSvgX(startPt.x).toFixed(1)}" cy="${toSvgY(startPt.z).toFixed(1)}" r="5.5" fill="#10b981" stroke="#ffffff" stroke-width="1.5"/>` : ''}
  ${endPt ? `<circle cx="${toSvgX(endPt.x).toFixed(1)}" cy="${toSvgY(endPt.z).toFixed(1)}" r="5.5" fill="#e11d48" stroke="#ffffff" stroke-width="1.5"/>` : ''}

  <text x="476" y="286" font-size="13" font-weight="700" fill="#0f172a">AREA SEQUENCE &amp; RESPONSE SUMMARY</text>
  <rect x="476" y="300" width="600" height="270" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  ${roomMeta
    .map((r, i) => {
      const ry = 336 + i * 58;
      return `
        <rect x="494" y="${ry - 20}" width="564" height="46" rx="6" fill="#ffffff" stroke="#e2e8f0"/>
        <circle cx="518" cy="${ry + 3}" r="13" fill="#1e293b"/>
        <text x="518" y="${ry + 7}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#ffffff">${r.orderNum || '-'}</text>
        <text x="544" y="${ry - 1}" font-size="13" font-weight="700" fill="#0f172a">${escapeXml(r.name)}</text>
        <text x="544" y="${ry + 15}" font-size="11" fill="#64748b">${escapeXml(truncateText(r.subtitle, 44))}</text>
        <text x="1042" y="${ry + 6}" text-anchor="end" font-size="12" font-weight="600" fill="#2563eb">Avg ${(r.avgRespMs / 1000).toFixed(2)}s / question</text>
      `;
    })
    .join('\n')}

  <text x="476" y="600" font-size="12" font-weight="700" fill="#0f172a">ADMIN / RESEARCHER NOTES</text>
  <rect x="476" y="612" width="600" height="92" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="496" y="642" font-size="12" fill="#334155">${notesBlock}</text>

  ${
    hasPre
      ? `
  <text x="44" y="${preSectionY}" font-size="13" font-weight="700" fill="#0f172a">PART II · PRE-SIMULATION RESPONSES (${preList.length} ITEMS)</text>
  <rect x="44" y="${preSectionY + 10}" width="1032" height="24" fill="#1e293b"/>
  <text x="58" y="${preSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">#</text>
  <text x="96" y="${preSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">AREA</text>
  <text x="408" y="${preSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">OPT</text>
  <text x="448" y="${preSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">SELECTED RESPONSE</text>
  <text x="1062" y="${preSectionY + 26}" text-anchor="end" font-size="10.5" font-weight="700" fill="#f8fafc">RT</text>
  ${preAnswerRows}
  `
      : ''
  }

  <text x="44" y="${postSectionY}" font-size="13" font-weight="700" fill="#0f172a">PART III · POST-SIMULATION RESPONSES (${postList.length} ITEMS)</text>
  <rect x="44" y="${postSectionY + 10}" width="1032" height="24" fill="#1e293b"/>
  <text x="58" y="${postSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">#</text>
  <text x="96" y="${postSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">AREA</text>
  <text x="235" y="${postSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">CLIENT NPC</text>
  <text x="408" y="${postSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">OPT</text>
  <text x="448" y="${postSectionY + 26}" font-size="10.5" font-weight="700" fill="#f8fafc">SELECTED RESPONSE</text>
  <text x="1062" y="${postSectionY + 26}" text-anchor="end" font-size="10.5" font-weight="700" fill="#f8fafc">RT</text>

  ${answerRows}

  ${
    hasSurvey
      ? `
  <text x="44" y="${surveySectionY}" font-size="13" font-weight="700" fill="#0f172a">PART IV · SURVEY QUESTIONNAIRE (${surveyList.length} ITEMS) · OVERALL MEAN ${surveyMean !== null ? `${surveyMean.toFixed(2)}/5` : '—'}</text>
  <text x="44" y="${surveySectionY + 20}" font-size="11" font-weight="600" fill="#475569">Subscale Means — CE: ${subscaleMean('CE')} · RO: ${subscaleMean('RO')} · AC: ${subscaleMean('AC')} · AE: ${subscaleMean('AE')}${typeof record.surveyDurationMs === 'number' ? ` · Time ${formatDuration(record.surveyDurationMs)}` : ''}</text>
  <rect x="44" y="${surveySectionY + 36}" width="1032" height="24" fill="#1e293b"/>
  <text x="58" y="${surveySectionY + 52}" font-size="10.5" font-weight="700" fill="#f8fafc">#</text>
  <text x="96" y="${surveySectionY + 52}" font-size="10.5" font-weight="700" fill="#f8fafc">AREA</text>
  <text x="150" y="${surveySectionY + 52}" font-size="10.5" font-weight="700" fill="#f8fafc">STATEMENT</text>
  <text x="887" y="${surveySectionY + 52}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#f8fafc">SCORE</text>
  <text x="1062" y="${surveySectionY + 52}" text-anchor="end" font-size="10.5" font-weight="700" fill="#f8fafc">LIKERT RATING</text>
  ${surveyRows}
  `
      : ''
  }

  <text x="44" y="${footerY}" font-size="10.5" fill="#64748b">Generated by Campus Quest Admin Archive · Record ID: ${escapeXml(record.id)} · Policy: No Delete</text>
</svg>`;
}

export interface PostFlatQuestion {
  index: number;
  roomId: RoomId;
  roomName: string;
  question: PatientQuestion;
}

export const POST_QUESTIONS_FLAT: PostFlatQuestion[] = CAMPUS_ROOMS.flatMap((room) =>
  room.questions.map((q) => ({
    index: 0,
    roomId: room.id,
    roomName: room.name,
    question: q,
  }))
).map((item, idx) => ({ ...item, index: idx + 1 }));

export function findPreAnswer(
  preAnswers: PreSimulationAnswer[],
  questionId: string,
  itemNumber: number
): PreSimulationAnswer | undefined {
  return (
    preAnswers.find((a) => a.questionId === questionId) ??
    preAnswers.find((a) => a.itemNumber === itemNumber)
  );
}

export function findPostAnswer(
  answers: QuestionnaireAnswer[],
  q: PatientQuestion
): QuestionnaireAnswer | undefined {
  return (
    answers.find((a) => a.questionId === q.id) ??
    answers.find((a) => a.roomId === q.roomId && a.patientIndex === q.patientIndex)
  );
}

export interface ParticipantComputedMetrics {
  record: QuestArchiveRecord;
  name: string;
  genderDisplay: string;
  preRight: number;
  preWrong: number;
  preAnswered: number;
  prePercent: number;
  postRight: number;
  postWrong: number;
  postAnswered: number;
  postPercent: number;
  totalRight: number;
  totalWrong: number;
  surveyMean: number | null;
  subscales: Record<Part4SectionId, number | null>;
}

export function computeParticipantMetrics(record: QuestArchiveRecord): ParticipantComputedMetrics {
  const preAnswered = record.preAnswers.length;
  let preRight = 0;
  let preWrong = 0;

  if (preAnswered > 0) {
    PRE_SIMULATION_QUESTIONS.forEach((q) => {
      const ans = findPreAnswer(record.preAnswers, q.id, q.itemNumber);
      if (!ans) return;
      if (ans.selectedOption === q.correctOption) preRight += 1;
      else preWrong += 1;
    });
  }

  let postRight = 0;
  let postWrong = 0;
  const postAnswered = record.answers.length;
  if (postAnswered > 0) {
    POST_QUESTIONS_FLAT.forEach(({ question }) => {
      const ans = findPostAnswer(record.answers, question);
      if (!ans) return;
      if (ans.selectedOption === question.correctOption) postRight += 1;
      else postWrong += 1;
    });
  }

  const prePercent =
    preAnswered > 0 ? Math.round((preRight / PRE_SIMULATION_QUESTIONS.length) * 100) : 0;
  const postPercent =
    postAnswered > 0 ? Math.round((postRight / POST_QUESTIONS_FLAT.length) * 100) : 0;

  const surveyList = record.surveyResponses ?? [];
  const surveyMean = calculatePart4Mean(surveyList);
  const subscaleMean = (secId: Part4SectionId) =>
    calculatePart4Mean(surveyList.filter((s) => s.sectionId === secId));

  return {
    record,
    name: record.demographics.name.trim() || 'Anonymous',
    genderDisplay: formatGenderDisplay(record.demographics.gender, record.demographics.genderOther),
    preRight,
    preWrong,
    preAnswered,
    prePercent,
    postRight,
    postWrong,
    postAnswered,
    postPercent,
    totalRight: preRight + postRight,
    totalWrong: preWrong + postWrong,
    surveyMean,
    subscales: {
      CE: subscaleMean('CE'),
      RO: subscaleMean('RO'),
      AC: subscaleMean('AC'),
      AE: subscaleMean('AE'),
    },
  };
}

/**
 * Generates a clean, spreadsheet-style SVG data sheet for ALL ACTIVE records only (excluding archived).
 * Only includes sections that actually have recorded data (Pre-Test, Post-Test, Part IV) to avoid empty clutter.
 */
export function buildArchiveCohortSvg(records: QuestArchiveRecord[]): string {
  const activeRecords = records.filter((r) => r.archiveStatus === 'active');
  const excludedArchivedCount = records.length - activeRecords.length;
  const metrics = activeRecords.map(computeParticipantMetrics);
  const n = metrics.length;

  const cohortPreRight = metrics.reduce((s, m) => s + m.preRight, 0);
  const cohortPreWrong = metrics.reduce((s, m) => s + m.preWrong, 0);
  const cohortPreAnswered = cohortPreRight + cohortPreWrong;
  const cohortPreAcc =
    cohortPreAnswered > 0 ? Math.round((cohortPreRight / cohortPreAnswered) * 100) : 0;
  const preParticipants = metrics.filter((m) => m.preAnswered > 0);
  const avgPrePercent =
    preParticipants.length > 0
      ? Math.round(preParticipants.reduce((s, m) => s + m.prePercent, 0) / preParticipants.length)
      : 0;

  const cohortPostRight = metrics.reduce((s, m) => s + m.postRight, 0);
  const cohortPostWrong = metrics.reduce((s, m) => s + m.postWrong, 0);
  const cohortPostAnswered = cohortPostRight + cohortPostWrong;
  const cohortPostAcc =
    cohortPostAnswered > 0 ? Math.round((cohortPostRight / cohortPostAnswered) * 100) : 0;
  const postParticipants = metrics.filter((m) => m.postAnswered > 0);
  const avgPostPercent =
    postParticipants.length > 0
      ? Math.round(postParticipants.reduce((s, m) => s + m.postPercent, 0) / postParticipants.length)
      : 0;

  const surveyParticipants = metrics.filter((m) => m.surveyMean !== null);
  const cohortSurveyMean =
    surveyParticipants.length > 0
      ? (
          surveyParticipants.reduce((s, m) => s + (m.surveyMean ?? 0), 0) /
          surveyParticipants.length
        ).toFixed(2)
      : '';

  const avgSubscale = (secId: Part4SectionId): string => {
    const vals = metrics.map((m) => m.subscales[secId]).filter((v): v is number => v !== null);
    if (vals.length === 0) return '—';
    return (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2);
  };

  // Area statistics
  const areaLabels = [
    { area: 'Area 1', name: 'Confidentiality & Privacy' },
    { area: 'Area 2', name: 'Academic, Career & Social/Emotional Planning' },
    { area: 'Area 3', name: 'Relationships, Boundaries & Foreseeable Harm' },
    { area: 'Area 4', name: 'Bullying, Harassment, Discrimination & Bias' },
  ];

  const areaStats = areaLabels.map((meta, areaIdx) => {
    const preSlice = PRE_SIMULATION_QUESTIONS.slice(areaIdx * 5, areaIdx * 5 + 5);
    const postSlice = POST_QUESTIONS_FLAT.slice(areaIdx * 5, areaIdx * 5 + 5);

    let preR = 0;
    let preW = 0;
    metrics.forEach((m) => {
      preSlice.forEach((q) => {
        const ans = findPreAnswer(m.record.preAnswers, q.id, q.itemNumber);
        if (!ans) return;
        if (ans.selectedOption === q.correctOption) preR += 1;
        else preW += 1;
      });
    });

    let postR = 0;
    let postW = 0;
    metrics.forEach((m) => {
      postSlice.forEach(({ question }) => {
        const ans = findPostAnswer(m.record.answers, question);
        if (!ans) return;
        if (ans.selectedOption === question.correctOption) postR += 1;
        else postW += 1;
      });
    });

    const preTot = preR + preW;
    const postTot = postR + postW;
    const prePct = preTot > 0 ? Math.round((preR / preTot) * 100) : 0;
    const postPct = postTot > 0 ? Math.round((postR / postTot) * 100) : 0;

    return {
      ...meta,
      preR,
      preW,
      prePct,
      postR,
      postW,
      postPct,
    };
  });

  // Plain spreadsheet document geometry
  const W = 1520;
  const padX = 36;
  const tableW = W - padX * 2; // 1448
  const exportedAt = new Date().toLocaleDateString();

  // Build plain summary items for header line
  const summaryParts: string[] = [`Total Participants: ${n}`];
  if (excludedArchivedCount > 0) {
    summaryParts.push(`Archived Excluded: ${excludedArchivedCount}`);
  }
  summaryParts.push(
    cohortPreAnswered > 0
      ? `Pre-Test: ${cohortPreRight} Right, ${cohortPreWrong} Wrong (${cohortPreAcc}%)`
      : 'Pre-Test: 0 Right, 0 Wrong'
  );
  summaryParts.push(
    cohortPostAnswered > 0
      ? `Post-Test: ${cohortPostRight} Right, ${cohortPostWrong} Wrong (${cohortPostAcc}%)`
      : 'Post-Test: Pending (0)'
  );
  summaryParts.push(`Part IV Mean: ${cohortSurveyMean ? `${cohortSurveyMean}/5` : '—'}`);

  let cursorY = 36;
  const parts: string[] = [];

  // Document Header (plain paper style, crisp hairline rule)
  parts.push(`
    <text x="${padX}" y="${cursorY + 20}" font-size="20" font-weight="700" fill="#111827">ETHOS Active Participants Data Sheet</text>
    <text x="${W - padX}" y="${cursorY + 20}" text-anchor="end" font-size="11" fill="#4b5563">Date Exported: ${escapeXml(exportedAt)}</text>
    <text x="${padX}" y="${cursorY + 42}" font-size="12" font-weight="600" fill="#374151">${escapeXml(summaryParts.join('   |   '))}</text>
    <line x1="${padX}" y1="${cursorY + 56}" x2="${W - padX}" y2="${cursorY + 56}" stroke="#cbd5e1" stroke-width="1"/>
  `);
  cursorY += 78;

  // SECTION 1: Participant Demographics & Scores
  parts.push(
    `<text x="${padX}" y="${cursorY}" font-size="13" font-weight="700" fill="#111827">1. Participant Demographics &amp; Score Totals</text>`
  );
  cursorY += 12;

  // Fixed full-schema columns for Section 1 (Pre, Post, Combined, Part IV always included)
  const rosterHeaderY = cursorY;
  const rowH = 26;
  parts.push(
    `<rect x="${padX}" y="${rosterHeaderY}" width="${tableW}" height="${rowH}" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1"/>`
  );

  // Compute column X positions cleanly
  const colNo = padX + 12;
  const colCode = padX + 44;
  const colName = padX + 120;
  const colAge = padX + 360;
  const colGender = padX + 415;
  const colSection = padX + 545;

  const colPreR = padX + 695;
  const colPreW = padX + 775;
  const colPrePct = padX + 855;

  const colPostR = padX + 935;
  const colPostW = padX + 1015;
  const colPostPct = padX + 1095;
  const colTotR = padX + 1175;
  const colTotW = padX + 1255;

  const colSurvey = padX + 1335;
  const colDate = W - padX - 12;

  parts.push(`
    <text x="${colNo}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">#</text>
    <text x="${colCode}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Code</text>
    <text x="${colName}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Name</text>
    <text x="${colAge}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Age</text>
    <text x="${colGender}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Gender</text>
    <text x="${colSection}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Course &amp; Section</text>
    <text x="${colPreR}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Pre Right</text>
    <text x="${colPreW}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Pre Wrong</text>
    <text x="${colPrePct}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Pre Score</text>
    <text x="${colPostR}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Post Right</text>
    <text x="${colPostW}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Post Wrong</text>
    <text x="${colPostPct}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Post Score</text>
    <text x="${colTotR}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Total Right</text>
    <text x="${colTotW}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Total Wrong</text>
    <text x="${colSurvey}" y="${rosterHeaderY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Part IV</text>
    <text x="${colDate}" y="${rosterHeaderY + 17}" text-anchor="end" font-size="10.5" font-weight="700" fill="#1f2937">Recorded Date</text>
  `);
  cursorY += rowH;

  if (n === 0) {
    parts.push(`
      <rect x="${padX}" y="${cursorY}" width="${tableW}" height="${rowH}" fill="#ffffff" stroke="#e2e8f0" stroke-width="1"/>
      <text x="${colCode}" y="${cursorY + 17}" font-size="11" fill="#6b7280">No active participant records available.</text>
    `);
    cursorY += rowH;
  } else {
    metrics.forEach((m, idx) => {
      const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      const y = cursorY;
      parts.push(`
        <rect x="${padX}" y="${y}" width="${tableW}" height="${rowH}" fill="${bg}" stroke="#e2e8f0" stroke-width="0.75"/>
        <text x="${colNo}" y="${y + 17}" font-size="11" fill="#6b7280">${idx + 1}</text>
        <text x="${colCode}" y="${y + 17}" font-size="11" font-weight="600" fill="#111827" font-family="ui-monospace, monospace">${escapeXml(m.record.participant)}</text>
        <text x="${colName}" y="${y + 17}" font-size="11" font-weight="600" fill="#111827">${escapeXml(truncateText(m.name, 30))}</text>
        <text x="${colAge}" y="${y + 17}" font-size="11" fill="#374151">${m.record.demographics.age || '—'}</text>
        <text x="${colGender}" y="${y + 17}" font-size="11" fill="#374151">${escapeXml(truncateText(m.genderDisplay, 16))}</text>
        <text x="${colSection}" y="${y + 17}" font-size="11" fill="#374151">${escapeXml(truncateText(m.record.demographics.section || '—', 18))}</text>
        <text x="${colPreR}" y="${y + 17}" font-size="11" fill="#111827">${m.preAnswered > 0 ? m.preRight : '—'}</text>
        <text x="${colPreW}" y="${y + 17}" font-size="11" fill="#374151">${m.preAnswered > 0 ? m.preWrong : '—'}</text>
        <text x="${colPrePct}" y="${y + 17}" font-size="11" font-weight="600" fill="#111827">${m.preAnswered > 0 ? `${m.prePercent}%` : '—'}</text>
        <text x="${colPostR}" y="${y + 17}" font-size="11" fill="#111827">${m.postAnswered > 0 ? m.postRight : '—'}</text>
        <text x="${colPostW}" y="${y + 17}" font-size="11" fill="#374151">${m.postAnswered > 0 ? m.postWrong : '—'}</text>
        <text x="${colPostPct}" y="${y + 17}" font-size="11" font-weight="600" fill="#111827">${m.postAnswered > 0 ? `${m.postPercent}%` : '—'}</text>
        <text x="${colTotR}" y="${y + 17}" font-size="11" font-weight="600" fill="#111827">${m.totalRight}</text>
        <text x="${colTotW}" y="${y + 17}" font-size="11" fill="#374151">${m.totalWrong}</text>
        <text x="${colSurvey}" y="${y + 17}" font-size="11" fill="#111827">${m.surveyMean !== null ? `${m.surveyMean.toFixed(2)}/5` : '—'}</text>
        <text x="${colDate}" y="${y + 17}" text-anchor="end" font-size="10.5" fill="#4b5563">${new Date(m.record.createdAtMs).toLocaleDateString()}</text>
      `);
      cursorY += rowH;
    });

    // Cohort Totals Row
    parts.push(`
      <rect x="${padX}" y="${cursorY}" width="${tableW}" height="${rowH}" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1"/>
      <text x="${colName}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">TOTAL / MEAN (${n} Participants)</text>
      <text x="${colPreR}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${cohortPreRight}</text>
      <text x="${colPreW}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${cohortPreWrong}</text>
      <text x="${colPrePct}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${preParticipants.length > 0 ? `${avgPrePercent}%` : '—'}</text>
      <text x="${colPostR}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${cohortPostRight}</text>
      <text x="${colPostW}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${cohortPostWrong}</text>
      <text x="${colPostPct}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${postParticipants.length > 0 ? `${avgPostPercent}%` : '—'}</text>
      <text x="${colTotR}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${cohortPreRight + cohortPostRight}</text>
      <text x="${colTotW}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${cohortPreWrong + cohortPostWrong}</text>
      <text x="${colSurvey}" y="${cursorY + 17}" font-size="11" font-weight="700" fill="#111827">${cohortSurveyMean ? `${cohortSurveyMean}/5` : '—'}</text>
    `);
    cursorY += rowH;
  }

  // SECTION 2: Totals by Counseling Area (Area 1–4)
  cursorY += 28;
  parts.push(
    `<text x="${padX}" y="${cursorY}" font-size="13" font-weight="700" fill="#111827">2. Score Summary by Counseling Area (Areas 1–4)</text>`
  );
  cursorY += 12;

  parts.push(`
    <rect x="${padX}" y="${cursorY}" width="${tableW}" height="${rowH}" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1"/>
    <text x="${padX + 12}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Area</text>
    <text x="${padX + 100}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Competency Domain</text>
    <text x="${padX + 695}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Pre Right</text>
    <text x="${padX + 795}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Pre Wrong</text>
    <text x="${padX + 895}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Pre Accuracy</text>
    <text x="${padX + 1060}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Post Right</text>
    <text x="${padX + 1165}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Post Wrong</text>
    <text x="${W - padX - 12}" y="${cursorY + 17}" text-anchor="end" font-size="10.5" font-weight="700" fill="#1f2937">Post Accuracy</text>
  `);
  cursorY += rowH;

  areaStats.forEach((a, i) => {
    const bg = i % 2 === 1 ? '#f8fafc' : '#ffffff';
    const hasPreArea = a.preR + a.preW > 0;
    const hasPostArea = a.postR + a.postW > 0;
    parts.push(`
      <rect x="${padX}" y="${cursorY}" width="${tableW}" height="${rowH}" fill="${bg}" stroke="#e2e8f0" stroke-width="0.75"/>
      <text x="${padX + 12}" y="${cursorY + 17}" font-size="11" font-weight="600" fill="#111827">${a.area}</text>
      <text x="${padX + 100}" y="${cursorY + 17}" font-size="11" fill="#374151">${escapeXml(a.name)}</text>
      <text x="${padX + 695}" y="${cursorY + 17}" font-size="11" fill="#111827">${a.preR}</text>
      <text x="${padX + 795}" y="${cursorY + 17}" font-size="11" fill="#374151">${a.preW}</text>
      <text x="${padX + 895}" y="${cursorY + 17}" font-size="11" font-weight="600" fill="#111827">${hasPreArea ? `${a.prePct}%` : '—'}</text>
      <text x="${padX + 1060}" y="${cursorY + 17}" font-size="11" fill="#111827">${a.postR}</text>
      <text x="${padX + 1165}" y="${cursorY + 17}" font-size="11" fill="#374151">${a.postW}</text>
      <text x="${W - padX - 12}" y="${cursorY + 17}" text-anchor="end" font-size="11" font-weight="600" fill="#111827">${hasPostArea ? `${a.postPct}%` : '—'}</text>
    `);
    cursorY += rowH;
  });

  // Helper to render plain spreadsheet Q1-Q20 Multiple-Choice Matrix
  const renderMcqMatrix = (
    sectionTitle: string,
    questions: { id: string; itemNumber: number; correctOption: string; roomId?: RoomId; patientIndex?: number }[],
    isPost: boolean,
    totalRight: number,
    totalWrong: number,
    overallAcc: number
  ) => {
    cursorY += 28;
    parts.push(
      `<text x="${padX}" y="${cursorY}" font-size="13" font-weight="700" fill="#111827">${sectionTitle}</text>`
    );
    cursorY += 12;

    const mNameX = padX + 38;
    const qStartX = padX + 258;
    const qColW = 50; // 20 * 50 = 1000px => ends at padX + 1258
    const rightColX = padX + 1295;
    const wrongColX = padX + 1358;
    const scoreColX = W - padX - 14;

    // Header Row
    parts.push(`<rect x="${padX}" y="${cursorY}" width="${tableW}" height="${rowH}" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1"/>`);
    parts.push(`
      <text x="${padX + 12}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">#</text>
      <text x="${mNameX}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Participant Name</text>
      ${questions
        .map((q, qIdx) => {
          const cx = qStartX + qIdx * qColW + qColW / 2;
          return `
            <line x1="${qStartX + qIdx * qColW}" y1="${cursorY}" x2="${qStartX + qIdx * qColW}" y2="${cursorY + rowH}" stroke="#e2e8f0" stroke-width="0.75"/>
            <text x="${cx}" y="${cursorY + 17}" text-anchor="middle" font-size="10" font-weight="700" fill="#1f2937">Q${q.itemNumber}</text>
          `;
        })
        .join('')}
      <line x1="${qStartX + 20 * qColW}" y1="${cursorY}" x2="${qStartX + 20 * qColW}" y2="${cursorY + rowH}" stroke="#cbd5e1" stroke-width="1"/>
      <text x="${rightColX}" y="${cursorY + 17}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1f2937">Right</text>
      <text x="${wrongColX}" y="${cursorY + 17}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1f2937">Wrong</text>
      <text x="${scoreColX}" y="${cursorY + 17}" text-anchor="end" font-size="10.5" font-weight="700" fill="#1f2937">Score</text>
    `);
    cursorY += rowH;

    // Answer Key Row
    parts.push(`<rect x="${padX}" y="${cursorY}" width="${tableW}" height="24" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.75"/>`);
    parts.push(`
      <text x="${mNameX}" y="${cursorY + 16}" font-size="10.5" font-weight="700" fill="#374151">Answer Key</text>
      ${questions
        .map((q, qIdx) => {
          const cx = qStartX + qIdx * qColW + qColW / 2;
          return `
            <line x1="${qStartX + qIdx * qColW}" y1="${cursorY}" x2="${qStartX + qIdx * qColW}" y2="${cursorY + 24}" stroke="#e2e8f0" stroke-width="0.75"/>
            <text x="${cx}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${q.correctOption}</text>
          `;
        })
        .join('')}
      <line x1="${qStartX + 20 * qColW}" y1="${cursorY}" x2="${qStartX + 20 * qColW}" y2="${cursorY + 24}" stroke="#cbd5e1" stroke-width="1"/>
    `);
    cursorY += 24;

    // Participant Rows
    if (n === 0) {
      parts.push(`
        <rect x="${padX}" y="${cursorY}" width="${tableW}" height="${rowH}" fill="#ffffff" stroke="#e2e8f0" stroke-width="0.75"/>
        <text x="${mNameX}" y="${cursorY + 17}" font-size="11" fill="#6b7280">No active participant records available.</text>
      `);
      cursorY += rowH;
    } else {
      metrics.forEach((m, rIdx) => {
        const y = cursorY;
        const bg = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        const pRight = isPost ? m.postRight : m.preRight;
        const pWrong = isPost ? m.postWrong : m.preWrong;
        const pAnswered = isPost ? m.postAnswered : m.preAnswered;
        const pPercent = isPost ? m.postPercent : m.prePercent;

        const cells = questions
          .map((q, qIdx) => {
            const x = qStartX + qIdx * qColW;
            const ans = isPost
              ? findPostAnswer(m.record.answers, {
                  id: q.id,
                  roomId: q.roomId as RoomId,
                  patientIndex: q.patientIndex ?? q.itemNumber,
                } as PatientQuestion)
              : findPreAnswer(m.record.preAnswers, q.id, q.itemNumber);

            if (!ans) {
              return `
                <line x1="${x}" y1="${y}" x2="${x}" y2="${y + rowH}" stroke="#e2e8f0" stroke-width="0.75"/>
                <text x="${x + qColW / 2}" y="${y + 17}" text-anchor="middle" font-size="10.5" fill="#9ca3af">—</text>
              `;
            }
            const ok = ans.selectedOption === q.correctOption;
            return `
              ${!ok ? `<rect x="${x + 1}" y="${y + 1}" width="${qColW - 2}" height="${rowH - 2}" fill="#fef2f2"/>` : ''}
              <line x1="${x}" y1="${y}" x2="${x}" y2="${y + rowH}" stroke="#e2e8f0" stroke-width="0.75"/>
              <text x="${x + qColW / 2}" y="${y + 17}" text-anchor="middle" font-size="11" font-weight="${ok ? '600' : '700'}" fill="${ok ? '#111827' : '#b91c1c'}">${ans.selectedOption}</text>
            `;
          })
          .join('');

        parts.push(`
          <rect x="${padX}" y="${y}" width="${tableW}" height="${rowH}" fill="${bg}" stroke="#e2e8f0" stroke-width="0.75"/>
          <text x="${padX + 12}" y="${y + 17}" font-size="10.5" fill="#6b7280">${rIdx + 1}</text>
          <text x="${mNameX}" y="${y + 17}" font-size="11" font-weight="600" fill="#111827">${escapeXml(truncateText(m.name, 26))}</text>
          ${cells}
          <line x1="${qStartX + 20 * qColW}" y1="${y}" x2="${qStartX + 20 * qColW}" y2="${y + rowH}" stroke="#cbd5e1" stroke-width="1"/>
          <text x="${rightColX}" y="${y + 17}" text-anchor="middle" font-size="11" font-weight="600" fill="#111827">${pAnswered > 0 ? pRight : '—'}</text>
          <text x="${wrongColX}" y="${y + 17}" text-anchor="middle" font-size="11" fill="${pWrong > 0 ? '#b91c1c' : '#374151'}">${pAnswered > 0 ? pWrong : '—'}</text>
          <text x="${scoreColX}" y="${y + 17}" text-anchor="end" font-size="11" font-weight="600" fill="#111827">${pAnswered > 0 ? `${pPercent}%` : '—'}</text>
        `);
        cursorY += rowH;
      });
    }

    // Item-Level Total Right Row
    parts.push(`<rect x="${padX}" y="${cursorY}" width="${tableW}" height="24" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="0.75"/>`);
    parts.push(`
      <text x="${mNameX}" y="${cursorY + 16}" font-size="10.5" font-weight="700" fill="#111827">Total Right</text>
      ${questions
        .map((q, qIdx) => {
          let rCount = 0;
          metrics.forEach((m) => {
            const ans = isPost
              ? findPostAnswer(m.record.answers, {
                  id: q.id,
                  roomId: q.roomId as RoomId,
                  patientIndex: q.patientIndex ?? q.itemNumber,
                } as PatientQuestion)
              : findPreAnswer(m.record.preAnswers, q.id, q.itemNumber);
            if (ans && ans.selectedOption === q.correctOption) rCount += 1;
          });
          const cx = qStartX + qIdx * qColW + qColW / 2;
          return `
            <line x1="${qStartX + qIdx * qColW}" y1="${cursorY}" x2="${qStartX + qIdx * qColW}" y2="${cursorY + 24}" stroke="#e2e8f0" stroke-width="0.75"/>
            <text x="${cx}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${rCount}</text>
          `;
        })
        .join('')}
      <line x1="${qStartX + 20 * qColW}" y1="${cursorY}" x2="${qStartX + 20 * qColW}" y2="${cursorY + 24}" stroke="#cbd5e1" stroke-width="1"/>
      <text x="${rightColX}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${totalRight}</text>
      <text x="${scoreColX}" y="${cursorY + 16}" text-anchor="end" font-size="10.5" font-weight="700" fill="#111827">${totalRight + totalWrong > 0 ? `${overallAcc}%` : '—'}</text>
    `);
    cursorY += 24;

    // Item-Level Total Wrong Row
    parts.push(`<rect x="${padX}" y="${cursorY}" width="${tableW}" height="24" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>`);
    parts.push(`
      <text x="${mNameX}" y="${cursorY + 16}" font-size="10.5" font-weight="700" fill="#374151">Total Wrong</text>
      ${questions
        .map((q, qIdx) => {
          let wCount = 0;
          metrics.forEach((m) => {
            const ans = isPost
              ? findPostAnswer(m.record.answers, {
                  id: q.id,
                  roomId: q.roomId as RoomId,
                  patientIndex: q.patientIndex ?? q.itemNumber,
                } as PatientQuestion)
              : findPreAnswer(m.record.preAnswers, q.id, q.itemNumber);
            if (ans && ans.selectedOption !== q.correctOption) wCount += 1;
          });
          const cx = qStartX + qIdx * qColW + qColW / 2;
          return `
            <line x1="${qStartX + qIdx * qColW}" y1="${cursorY}" x2="${qStartX + qIdx * qColW}" y2="${cursorY + 24}" stroke="#e2e8f0" stroke-width="0.75"/>
            <text x="${cx}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${wCount > 0 ? '#b91c1c' : '#374151'}">${wCount}</text>
          `;
        })
        .join('')}
      <line x1="${qStartX + 20 * qColW}" y1="${cursorY}" x2="${qStartX + 20 * qColW}" y2="${cursorY + 24}" stroke="#cbd5e1" stroke-width="1"/>
      <text x="${wrongColX}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#b91c1c">${totalWrong}</text>
    `);
    cursorY += 24;
  };

  // SECTION 3: Pre-Simulation Matrix (always shown)
  renderMcqMatrix(
    '3. Pre-Simulation Multiple-Choice Answers (Q1–Q20) — Note: Red shaded cells mark incorrect answers',
    PRE_SIMULATION_QUESTIONS.map((q) => ({
      id: q.id,
      itemNumber: q.itemNumber,
      correctOption: q.correctOption,
    })),
    false,
    cohortPreRight,
    cohortPreWrong,
    cohortPreAcc
  );

  // SECTION 4: Post-Simulation Matrix (always shown, even if no account has completed Post yet)
  renderMcqMatrix(
    '4. Post-Simulation Multiple-Choice Answers (Q1–Q20) — Note: Red shaded cells mark incorrect answers',
    POST_QUESTIONS_FLAT.map((p) => ({
      id: p.question.id,
      itemNumber: p.index,
      correctOption: p.question.correctOption,
      roomId: p.roomId,
      patientIndex: p.question.patientIndex,
    })),
    true,
    cohortPostRight,
    cohortPostWrong,
    cohortPostAcc
  );

  // SECTION 5: Part IV Survey Matrix (always shown, even if no account has completed Part IV yet)
  cursorY += 28;
  parts.push(
    `<text x="${padX}" y="${cursorY}" font-size="13" font-weight="700" fill="#111827">5. Part IV Survey Questionnaire Ratings (1–5 Likert)</text>`
  );
  cursorY += 12;

  const mNameX = padX + 38;
  const sStartX = padX + 258;
  const sColW = 46; // 20 * 46 = 920px => ends at padX + 1178
  const ceX = padX + 1214;
  const roX = padX + 1262;
  const acX = padX + 1310;
  const aeX = padX + 1358;
  const meanX = W - padX - 14;

  parts.push(`<rect x="${padX}" y="${cursorY}" width="${tableW}" height="${rowH}" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1"/>`);
  parts.push(`
    <text x="${padX + 12}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">#</text>
    <text x="${mNameX}" y="${cursorY + 17}" font-size="10.5" font-weight="700" fill="#1f2937">Participant Name</text>
    ${PART4_SURVEY_QUESTIONS.map((q, idx) => {
      const cx = sStartX + idx * sColW + sColW / 2;
      return `
        <line x1="${sStartX + idx * sColW}" y1="${cursorY}" x2="${sStartX + idx * sColW}" y2="${cursorY + rowH}" stroke="#e2e8f0" stroke-width="0.75"/>
        <text x="${cx}" y="${cursorY + 17}" text-anchor="middle" font-size="10" font-weight="700" fill="#1f2937">#${q.itemNumber}</text>
      `;
    }).join('')}
    <line x1="${sStartX + 20 * sColW}" y1="${cursorY}" x2="${sStartX + 20 * sColW}" y2="${cursorY + rowH}" stroke="#cbd5e1" stroke-width="1"/>
    <text x="${ceX}" y="${cursorY + 17}" text-anchor="middle" font-size="10" font-weight="700" fill="#1f2937">CE</text>
    <text x="${roX}" y="${cursorY + 17}" text-anchor="middle" font-size="10" font-weight="700" fill="#1f2937">RO</text>
    <text x="${acX}" y="${cursorY + 17}" text-anchor="middle" font-size="10" font-weight="700" fill="#1f2937">AC</text>
    <text x="${aeX}" y="${cursorY + 17}" text-anchor="middle" font-size="10" font-weight="700" fill="#1f2937">AE</text>
    <text x="${meanX}" y="${cursorY + 17}" text-anchor="end" font-size="10.5" font-weight="700" fill="#1f2937">Mean</text>
  `);
  cursorY += rowH;

  if (n === 0) {
    parts.push(`
      <rect x="${padX}" y="${cursorY}" width="${tableW}" height="${rowH}" fill="#ffffff" stroke="#e2e8f0" stroke-width="0.75"/>
      <text x="${mNameX}" y="${cursorY + 17}" font-size="11" fill="#6b7280">No active participant records available.</text>
    `);
    cursorY += rowH;
  } else {
    metrics.forEach((m, rIdx) => {
      const y = cursorY;
      const bg = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
      const list = m.record.surveyResponses ?? [];
      const fmtSub = (v: number | null) => (v === null ? '—' : v.toFixed(1));
      parts.push(`
        <rect x="${padX}" y="${y}" width="${tableW}" height="${rowH}" fill="${bg}" stroke="#e2e8f0" stroke-width="0.75"/>
        <text x="${padX + 12}" y="${y + 17}" font-size="10.5" fill="#6b7280">${rIdx + 1}</text>
        <text x="${mNameX}" y="${y + 17}" font-size="11" font-weight="600" fill="#111827">${escapeXml(truncateText(m.name, 26))}</text>
        ${PART4_SURVEY_QUESTIONS.map((q, idx) => {
          const x = sStartX + idx * sColW;
          const ans = list.find((s) => s.questionId === q.id || s.itemNumber === q.itemNumber);
          return `
            <line x1="${x}" y1="${y}" x2="${x}" y2="${y + rowH}" stroke="#e2e8f0" stroke-width="0.75"/>
            <text x="${x + sColW / 2}" y="${y + 17}" text-anchor="middle" font-size="11" fill="${ans ? '#111827' : '#9ca3af'}">${ans ? ans.rating : '—'}</text>
          `;
        }).join('')}
        <line x1="${sStartX + 20 * sColW}" y1="${y}" x2="${sStartX + 20 * sColW}" y2="${y + rowH}" stroke="#cbd5e1" stroke-width="1"/>
        <text x="${ceX}" y="${y + 17}" text-anchor="middle" font-size="10.5" fill="#374151">${fmtSub(m.subscales.CE)}</text>
        <text x="${roX}" y="${y + 17}" text-anchor="middle" font-size="10.5" fill="#374151">${fmtSub(m.subscales.RO)}</text>
        <text x="${acX}" y="${y + 17}" text-anchor="middle" font-size="10.5" fill="#374151">${fmtSub(m.subscales.AC)}</text>
        <text x="${aeX}" y="${y + 17}" text-anchor="middle" font-size="10.5" fill="#374151">${fmtSub(m.subscales.AE)}</text>
        <text x="${meanX}" y="${y + 17}" text-anchor="end" font-size="11" font-weight="600" fill="#111827">${m.surveyMean !== null ? `${m.surveyMean.toFixed(2)}/5` : '—'}</text>
      `);
      cursorY += rowH;
    });
  }

  // Cohort Mean Row
  parts.push(`<rect x="${padX}" y="${cursorY}" width="${tableW}" height="24" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1"/>`);
  parts.push(`
    <text x="${mNameX}" y="${cursorY + 16}" font-size="10.5" font-weight="700" fill="#111827">Item / Subscale Mean</text>
    ${PART4_SURVEY_QUESTIONS.map((q, idx) => {
      const vals = metrics
        .map(
          (m) =>
            (m.record.surveyResponses ?? []).find(
              (s) => s.questionId === q.id || s.itemNumber === q.itemNumber
            )?.rating
        )
        .filter((v): v is 1 | 2 | 3 | 4 | 5 => typeof v === 'number');
      const avg = vals.length > 0 ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
      const cx = sStartX + idx * sColW + sColW / 2;
      return `
        <line x1="${sStartX + idx * sColW}" y1="${cursorY}" x2="${sStartX + idx * sColW}" y2="${cursorY + 24}" stroke="#e2e8f0" stroke-width="0.75"/>
        <text x="${cx}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${avg}</text>
      `;
    }).join('')}
    <line x1="${sStartX + 20 * sColW}" y1="${cursorY}" x2="${sStartX + 20 * sColW}" y2="${cursorY + 24}" stroke="#cbd5e1" stroke-width="1"/>
    <text x="${ceX}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${avgSubscale('CE')}</text>
    <text x="${roX}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${avgSubscale('RO')}</text>
    <text x="${acX}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${avgSubscale('AC')}</text>
    <text x="${aeX}" y="${cursorY + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111827">${avgSubscale('AE')}</text>
    <text x="${meanX}" y="${cursorY + 16}" text-anchor="end" font-size="10.5" font-weight="700" fill="#111827">${cohortSurveyMean ? `${cohortSurveyMean}/5` : '—'}</text>
  `);
  cursorY += 24;

  const totalHeight = cursorY + 36;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${totalHeight}" width="${W}" height="${totalHeight}">
  <defs>
    <style>
      text { font-family: Arial, Helvetica, sans-serif; }
    </style>
  </defs>
  <rect width="${W}" height="${totalHeight}" fill="#ffffff"/>
  ${parts.join('\n')}
</svg>`;
}

export function downloadSvgFile(svgContent: string, filename: string): void {
  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.svg') ? filename : `${filename}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}
