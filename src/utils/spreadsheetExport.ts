import { PART4_SURVEY_QUESTIONS } from '../data/part4Survey';
import { PRE_SIMULATION_QUESTIONS } from '../data/questionnaires';
import { Part4SectionId, PatientQuestion, QuestArchiveRecord, RoomId } from '../types';
import {
  computeParticipantMetrics,
  findPostAnswer,
  findPreAnswer,
  ParticipantComputedMetrics,
  POST_QUESTIONS_FLAT,
} from './svgReport';

type CellValue = string | number | null | undefined;

interface SheetCell {
  value: CellValue;
  style?: number; // 0 = normal, 1 = header/total, 2 = title, 3 = wrong/red
}

interface SheetSpec {
  name: string;
  colWidths: number[];
  rows: SheetCell[][];
}

const AREA_LABELS = [
  { area: 'Area 1', name: 'Confidentiality & Privacy' },
  { area: 'Area 2', name: 'Academic, Career & Social/Emotional Planning' },
  { area: 'Area 3', name: 'Relationships, Boundaries & Foreseeable Harm' },
  { area: 'Area 4', name: 'Bullying, Harassment, Discrimination & Bias' },
];

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXmlText(input: string): string {
  // Remove invalid XML 1.0 control characters before escaping
  const cleaned = input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnIndexToLetters(colIdx: number): string {
  let n = colIdx + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function buildWorksheetXml(sheet: SheetSpec): string {
  const colsXml =
    sheet.colWidths.length > 0
      ? `<cols>${sheet.colWidths
          .map(
            (w, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
          )
          .join('')}</cols>`
      : '';

  const rowsXml = sheet.rows
    .map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = row
        .map((cell, cIdx) => {
          const ref = `${columnIndexToLetters(cIdx)}${rowNum}`;
          const styleAttr = cell.style ? ` s="${cell.style}"` : '';
          if (cell.value === null || cell.value === undefined || cell.value === '') {
            return cell.style ? `<c r="${ref}"${styleAttr}/>` : '';
          }
          if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
            return `<c r="${ref}"${styleAttr}><v>${cell.value}</v></c>`;
          }
          const strVal = escapeXmlText(String(cell.value));
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${strVal}</t></is></c>`;
        })
        .filter(Boolean)
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
${colsXml}
<sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

function buildZipStore(entries: { path: string; content: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  entries.forEach((entry) => {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression: 0 = Store
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    // Central Directory File Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Compression: Store
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  });

  const centralDirSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalBytes = offset + centralDirSize + eocd.length;
  const output = new Uint8Array(totalBytes);
  let pos = 0;
  for (const part of localParts) {
    output.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    output.set(part, pos);
    pos += part.length;
  }
  output.set(eocd, pos);
  return output;
}

function buildCohortSheets(records: QuestArchiveRecord[]): SheetSpec[] {
  const activeRecords = records.filter((r) => r.archiveStatus === 'active');
  const excludedArchivedCount = records.length - activeRecords.length;
  const metrics: ParticipantComputedMetrics[] = activeRecords.map(computeParticipantMetrics);
  const n = metrics.length;
  const exportedAt = new Date().toLocaleDateString();

  const cohortPreRight = metrics.reduce((s, m) => s + m.preRight, 0);
  const cohortPreWrong = metrics.reduce((s, m) => s + m.preWrong, 0);
  const cohortPreAnswered = cohortPreRight + cohortPreWrong;
  const cohortPreAcc =
    cohortPreAnswered > 0 ? Math.round((cohortPreRight / cohortPreAnswered) * 100) : null;
  const preParticipants = metrics.filter((m) => m.preAnswered > 0);
  const avgPrePercent =
    preParticipants.length > 0
      ? Math.round(preParticipants.reduce((s, m) => s + m.prePercent, 0) / preParticipants.length)
      : null;

  const cohortPostRight = metrics.reduce((s, m) => s + m.postRight, 0);
  const cohortPostWrong = metrics.reduce((s, m) => s + m.postWrong, 0);
  const cohortPostAnswered = cohortPostRight + cohortPostWrong;
  const cohortPostAcc =
    cohortPostAnswered > 0 ? Math.round((cohortPostRight / cohortPostAnswered) * 100) : null;
  const postParticipants = metrics.filter((m) => m.postAnswered > 0);
  const avgPostPercent =
    postParticipants.length > 0
      ? Math.round(postParticipants.reduce((s, m) => s + m.postPercent, 0) / postParticipants.length)
      : null;

  const surveyParticipants = metrics.filter((m) => m.surveyMean !== null);
  const cohortSurveyMean =
    surveyParticipants.length > 0
      ? Number(
          (
            surveyParticipants.reduce((s, m) => s + (m.surveyMean ?? 0), 0) /
            surveyParticipants.length
          ).toFixed(2)
        )
      : null;

  const avgSubscale = (secId: Part4SectionId): number | string => {
    const vals = metrics.map((m) => m.subscales[secId]).filter((v): v is number => v !== null);
    if (vals.length === 0) return '—';
    return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
  };

  // Sheet 1: Summary & Demographics
  const sheet1Rows: SheetCell[][] = [
    [{ value: 'ETHOS Active Participants Data Sheet', style: 2 }],
    [
      {
        value: `Date Exported: ${exportedAt} | Active Participants: ${n}${
          excludedArchivedCount > 0 ? ` | Archived Excluded: ${excludedArchivedCount}` : ''
        }`,
      },
    ],
    [],
    [
      { value: '#', style: 1 },
      { value: 'Code', style: 1 },
      { value: 'Name', style: 1 },
      { value: 'Age', style: 1 },
      { value: 'Gender', style: 1 },
      { value: 'Course & Section', style: 1 },
      { value: 'Pre Right', style: 1 },
      { value: 'Pre Wrong', style: 1 },
      { value: 'Pre Score (%)', style: 1 },
      { value: 'Post Right', style: 1 },
      { value: 'Post Wrong', style: 1 },
      { value: 'Post Score (%)', style: 1 },
      { value: 'Total Right', style: 1 },
      { value: 'Total Wrong', style: 1 },
      { value: 'Part IV Mean (/5)', style: 1 },
      { value: 'Recorded Date', style: 1 },
    ],
  ];

  if (n === 0) {
    sheet1Rows.push([{ value: '' }, { value: 'No active participant records available.' }]);
  } else {
    metrics.forEach((m, idx) => {
      sheet1Rows.push([
        { value: idx + 1 },
        { value: m.record.participant },
        { value: m.name },
        { value: m.record.demographics.age || '—' },
        { value: m.genderDisplay },
        { value: m.record.demographics.section || '—' },
        { value: m.preAnswered > 0 ? m.preRight : '—' },
        { value: m.preAnswered > 0 ? m.preWrong : '—' },
        { value: m.preAnswered > 0 ? m.prePercent : '—' },
        { value: m.postAnswered > 0 ? m.postRight : '—' },
        { value: m.postAnswered > 0 ? m.postWrong : '—' },
        { value: m.postAnswered > 0 ? m.postPercent : '—' },
        { value: m.totalRight },
        { value: m.totalWrong },
        { value: m.surveyMean !== null ? Number(m.surveyMean.toFixed(2)) : '—' },
        { value: new Date(m.record.createdAtMs).toLocaleDateString() },
      ]);
    });
    sheet1Rows.push([
      { value: '', style: 1 },
      { value: '', style: 1 },
      { value: `TOTAL / MEAN (${n} Participants)`, style: 1 },
      { value: '', style: 1 },
      { value: '', style: 1 },
      { value: '', style: 1 },
      { value: cohortPreRight, style: 1 },
      { value: cohortPreWrong, style: 1 },
      { value: avgPrePercent ?? '—', style: 1 },
      { value: cohortPostRight, style: 1 },
      { value: cohortPostWrong, style: 1 },
      { value: avgPostPercent ?? '—', style: 1 },
      { value: cohortPreRight + cohortPostRight, style: 1 },
      { value: cohortPreWrong + cohortPostWrong, style: 1 },
      { value: cohortSurveyMean ?? '—', style: 1 },
      { value: '', style: 1 },
    ]);
  }

  // Sheet 2: Area Breakdown
  const sheet2Rows: SheetCell[][] = [
    [{ value: 'Score Summary by Counseling Area (Areas 1–4)', style: 2 }],
    [],
    [
      { value: 'Area', style: 1 },
      { value: 'Competency Domain', style: 1 },
      { value: 'Pre Right', style: 1 },
      { value: 'Pre Wrong', style: 1 },
      { value: 'Pre Accuracy (%)', style: 1 },
      { value: 'Post Right', style: 1 },
      { value: 'Post Wrong', style: 1 },
      { value: 'Post Accuracy (%)', style: 1 },
    ],
  ];

  AREA_LABELS.forEach((meta, areaIdx) => {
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
    sheet2Rows.push([
      { value: meta.area },
      { value: meta.name },
      { value: preR },
      { value: preW },
      { value: preTot > 0 ? Math.round((preR / preTot) * 100) : '—' },
      { value: postR },
      { value: postW },
      { value: postTot > 0 ? Math.round((postR / postTot) * 100) : '—' },
    ]);
  });

  // Helper for Pre & Post MCQ Sheets
  const buildMcqSheet = (
    title: string,
    sheetName: string,
    questions: {
      id: string;
      itemNumber: number;
      correctOption: string;
      roomId?: RoomId;
      patientIndex?: number;
    }[],
    isPost: boolean,
    totalRight: number,
    totalWrong: number,
    overallAcc: number | null
  ): SheetSpec => {
    const rows: SheetCell[][] = [
      [{ value: title, style: 2 }],
      [],
      [
        { value: '#', style: 1 },
        { value: 'Participant Name', style: 1 },
        ...questions.map((q) => ({ value: `Q${q.itemNumber}`, style: 1 })),
        { value: 'Right', style: 1 },
        { value: 'Wrong', style: 1 },
        { value: 'Score (%)', style: 1 },
      ],
      [
        { value: '', style: 1 },
        { value: 'Answer Key', style: 1 },
        ...questions.map((q) => ({ value: q.correctOption, style: 1 })),
        { value: '', style: 1 },
        { value: '', style: 1 },
        { value: '', style: 1 },
      ],
    ];

    if (n === 0) {
      rows.push([{ value: '' }, { value: 'No active participant records available.' }]);
    } else {
      metrics.forEach((m, rIdx) => {
        const pRight = isPost ? m.postRight : m.preRight;
        const pWrong = isPost ? m.postWrong : m.preWrong;
        const pAnswered = isPost ? m.postAnswered : m.preAnswered;
        const pPercent = isPost ? m.postPercent : m.prePercent;

        const qCells: SheetCell[] = questions.map((q) => {
          const ans = isPost
            ? findPostAnswer(m.record.answers, {
                id: q.id,
                roomId: q.roomId as RoomId,
                patientIndex: q.patientIndex ?? q.itemNumber,
              } as PatientQuestion)
            : findPreAnswer(m.record.preAnswers, q.id, q.itemNumber);

          if (!ans) return { value: '—' };
          const ok = ans.selectedOption === q.correctOption;
          return {
            value: ans.selectedOption,
            style: ok ? 0 : 3,
          };
        });

        rows.push([
          { value: rIdx + 1 },
          { value: m.name },
          ...qCells,
          { value: pAnswered > 0 ? pRight : '—' },
          { value: pAnswered > 0 ? pWrong : '—' },
          { value: pAnswered > 0 ? pPercent : '—' },
        ]);
      });
    }

    // Item Total Right Row
    rows.push([
      { value: '', style: 1 },
      { value: 'Total Right', style: 1 },
      ...questions.map((q) => {
        let count = 0;
        metrics.forEach((m) => {
          const ans = isPost
            ? findPostAnswer(m.record.answers, {
                id: q.id,
                roomId: q.roomId as RoomId,
                patientIndex: q.patientIndex ?? q.itemNumber,
              } as PatientQuestion)
            : findPreAnswer(m.record.preAnswers, q.id, q.itemNumber);
          if (ans && ans.selectedOption === q.correctOption) count += 1;
        });
        return { value: count, style: 1 };
      }),
      { value: totalRight, style: 1 },
      { value: '', style: 1 },
      { value: overallAcc ?? '—', style: 1 },
    ]);

    // Item Total Wrong Row
    rows.push([
      { value: '', style: 1 },
      { value: 'Total Wrong', style: 1 },
      ...questions.map((q) => {
        let count = 0;
        metrics.forEach((m) => {
          const ans = isPost
            ? findPostAnswer(m.record.answers, {
                id: q.id,
                roomId: q.roomId as RoomId,
                patientIndex: q.patientIndex ?? q.itemNumber,
              } as PatientQuestion)
            : findPreAnswer(m.record.preAnswers, q.id, q.itemNumber);
          if (ans && ans.selectedOption !== q.correctOption) count += 1;
        });
        return { value: count, style: 1 };
      }),
      { value: '', style: 1 },
      { value: totalWrong, style: 1 },
      { value: '', style: 1 },
    ]);

    return {
      name: sheetName,
      colWidths: [6, 26, ...questions.map(() => 6), 8, 8, 10],
      rows,
    };
  };

  const sheet3 = buildMcqSheet(
    'Pre-Simulation Multiple-Choice Answers (Q1–Q20)',
    'Pre-Sim Q1-Q20',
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

  const sheet4 = buildMcqSheet(
    'Post-Simulation Multiple-Choice Answers (Q1–Q20)',
    'Post-Sim Q1-Q20',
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

  // Sheet 5: Part IV Survey
  const sheet5Rows: SheetCell[][] = [
    [{ value: 'Part IV Survey Questionnaire Ratings (1–5 Likert)', style: 2 }],
    [],
    [
      { value: '#', style: 1 },
      { value: 'Participant Name', style: 1 },
      ...PART4_SURVEY_QUESTIONS.map((q) => ({ value: `#${q.itemNumber}`, style: 1 })),
      { value: 'CE', style: 1 },
      { value: 'RO', style: 1 },
      { value: 'AC', style: 1 },
      { value: 'AE', style: 1 },
      { value: 'Overall Mean (/5)', style: 1 },
    ],
  ];

  if (n === 0) {
    sheet5Rows.push([{ value: '' }, { value: 'No active participant records available.' }]);
  } else {
    metrics.forEach((m, rIdx) => {
      const list = m.record.surveyResponses ?? [];
      const fmtSub = (v: number | null): number | string =>
        v === null ? '—' : Number(v.toFixed(2));
      sheet5Rows.push([
        { value: rIdx + 1 },
        { value: m.name },
        ...PART4_SURVEY_QUESTIONS.map((q) => {
          const ans = list.find((s) => s.questionId === q.id || s.itemNumber === q.itemNumber);
          return { value: ans ? ans.rating : '—' };
        }),
        { value: fmtSub(m.subscales.CE) },
        { value: fmtSub(m.subscales.RO) },
        { value: fmtSub(m.subscales.AC) },
        { value: fmtSub(m.subscales.AE) },
        { value: m.surveyMean !== null ? Number(m.surveyMean.toFixed(2)) : '—' },
      ]);
    });
  }

  sheet5Rows.push([
    { value: '', style: 1 },
    { value: 'Item / Subscale Mean', style: 1 },
    ...PART4_SURVEY_QUESTIONS.map((q) => {
      const vals = metrics
        .map(
          (m) =>
            (m.record.surveyResponses ?? []).find(
              (s) => s.questionId === q.id || s.itemNumber === q.itemNumber
            )?.rating
        )
        .filter((v): v is 1 | 2 | 3 | 4 | 5 => typeof v === 'number');
      const avg =
        vals.length > 0
          ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
          : '—';
      return { value: avg, style: 1 };
    }),
    { value: avgSubscale('CE'), style: 1 },
    { value: avgSubscale('RO'), style: 1 },
    { value: avgSubscale('AC'), style: 1 },
    { value: avgSubscale('AE'), style: 1 },
    { value: cohortSurveyMean ?? '—', style: 1 },
  ]);

  return [
    {
      name: 'Summary & Demographics',
      colWidths: [6, 12, 26, 7, 14, 20, 11, 11, 13, 11, 11, 13, 12, 12, 16, 15],
      rows: sheet1Rows,
    },
    {
      name: 'Area Breakdown',
      colWidths: [10, 44, 11, 11, 16, 11, 11, 16],
      rows: sheet2Rows,
    },
    sheet3,
    sheet4,
    {
      name: 'Part IV Survey',
      colWidths: [6, 26, ...PART4_SURVEY_QUESTIONS.map(() => 6), 8, 8, 8, 8, 16],
      rows: sheet5Rows,
    },
  ];
}

/**
 * Generates a multi-tab Excel (.xlsx) workbook compatible with both Microsoft Excel and Google Sheets.
 * Only includes ACTIVE participant records (archived records excluded).
 */
export function buildArchiveCohortXlsx(records: QuestArchiveRecord[]): Uint8Array {
  const sheets = buildCohortSheets(records);

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n  ')}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets
      .map(
        (s, i) =>
          `<sheet name="${escapeXmlText(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      )
      .join('\n    ')}
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  // Note: Excel requires fill 0 (none) and fill 1 (gray125) before custom fills.
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><name val="Arial"/><color rgb="FF111827"/></font>
    <font><b/><sz val="11"/><name val="Arial"/><color rgb="FF111827"/></font>
    <font><b/><sz val="11"/><name val="Arial"/><color rgb="FFB91C1C"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;

  const entries: { path: string; content: string }[] = [
    { path: '[Content_Types].xml', content: contentTypesXml },
    { path: '_rels/.rels', content: rootRelsXml },
    { path: 'xl/workbook.xml', content: workbookXml },
    { path: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { path: 'xl/styles.xml', content: stylesXml },
    ...sheets.map((sheet, idx) => ({
      path: `xl/worksheets/sheet${idx + 1}.xml`,
      content: buildWorksheetXml(sheet),
    })),
  ];

  return buildZipStore(entries);
}

function escapeCsvField(val: CellValue): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates a UTF-8 CSV data file ready for direct import into Google Sheets or Microsoft Excel.
 * Only includes ACTIVE participant records (archived records excluded).
 */
export function buildArchiveCohortCsv(records: QuestArchiveRecord[]): string {
  const sheets = buildCohortSheets(records);
  const lines: string[] = [];

  sheets.forEach((sheet, idx) => {
    if (idx > 0) {
      lines.push('');
      lines.push('');
    }
    sheet.rows.forEach((row) => {
      lines.push(row.map((cell) => escapeCsvField(cell.value)).join(','));
    });
  });

  return lines.join('\r\n');
}

export function downloadXlsxFile(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  const blob = new Blob(['\uFEFF', csvContent], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
