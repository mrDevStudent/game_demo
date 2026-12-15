import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  LayoutDashboard,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  calculatePart4Mean,
  LIKERT_LABELS,
  LIKERT_SCALE_OPTIONS,
  PART4_SURVEY_QUESTIONS,
} from '../data/part4Survey';
import {
  calculatePostScorePercent,
  calculatePreScorePercent,
  CAMPUS_ROOMS,
  PRE_SIMULATION_QUESTIONS,
} from '../data/questionnaires';
import { calculateAreaFeedbackResults } from '../data/areaFeedback';
import { AreaFeedbackCard } from './AreaFeedbackCard';
import {
  adminCreateSyntheticParticipant,
  AdminRole,
  adminRestorePostSimulationForRecord,
  getAdminRole,
  recordActivityLog,
  setActiveSimulationStage,
  setLockedSectionsConfig,
  signInAdminWithGoogle,
  signOutAdmin,
  SimulationModeMeta,
  subscribeActivityLogs,
  subscribeAllSessionProgress,
  subscribeArchiveRecords,
  subscribeToAuth,
  syncArchivedParticipantAccounts,
  toggleArchiveRecordStatus,
  updateArchiveRecord,
  upsertSessionProgress,
} from '../services/firebaseArchive';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ActivityLogEventType,
  ActivityLogRecord,
  ArchiveStatus,
  AvatarGender,
  COURSE_SECTIONS,
  formatGenderDisplay,
  GenderOption,
  LikertScore,
  OptionLetter,
  Part4SurveyAnswer,
  PreSimulationAnswer,
  QuestArchiveRecord,
  QuestionnaireAnswer,
  RoomId,
  SessionProgressRecord,
  SimulationStage,
} from '../types';
import { buildArchiveCohortSvg, downloadSvgFile } from '../utils/svgReport';
import {
  buildArchiveCohortCsv,
  buildArchiveCohortXlsx,
  downloadCsvFile,
  downloadXlsxFile,
} from '../utils/spreadsheetExport';
import {
  allocateBalancedSections,
  buildCohortCalibrationProfile,
  generateCohortAlignedPostAnswers,
  generateCohortAlignedPreAnswers,
  generateCohortAlignedSurveyResponses,
  generateUniqueFilipinoShortName,
  sampleCohortAlignedDemographics,
  SurveyFillMode,
} from '../utils/cohortCalibration';

interface AdminDashboardProps {
  open: boolean;
  activeStage: SimulationStage;
  lockedSections: string[];
  stageModeMeta?: SimulationModeMeta;
  onClose: () => void;
}

type AdminNavTab = 'overview' | 'participants' | 'logs' | 'exports';

const EVENT_TYPE_META: Record<
  ActivityLogEventType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  entered_pre: {
    label: 'Entered Pre-Sim',
    shortLabel: 'Entered Pre',
    badgeClass:
      'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:border-violet-400/35',
  },
  completed_pre: {
    label: 'Completed Pre-Sim',
    shortLabel: 'Pre Done',
    badgeClass:
      'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-400/35',
  },
  entered_post: {
    label: 'Entered Post-Sim',
    shortLabel: 'Entered Post',
    badgeClass:
      'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-400/35',
  },
  entered_survey: {
    label: 'Entered Survey',
    shortLabel: 'In Survey',
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-400/35',
  },
  completed_post_survey: {
    label: 'Completed Survey + Post-Sim',
    shortLabel: 'Finished All',
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-400/35',
  },
  post_save_failed: {
    label: 'Survey Done · Save Failed',
    shortLabel: 'Save Failed',
    badgeClass:
      'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-400/35',
  },
};

const ALL_ROOM_IDS: RoomId[] = ['classroom', 'library', 'canteen', 'principal'];

function flattenProgressPostAnswers(progress: SessionProgressRecord): QuestionnaireAnswer[] {
  const orderedRooms: RoomId[] = [];
  for (const r of progress.roomOrder ?? []) {
    if (ALL_ROOM_IDS.includes(r) && !orderedRooms.includes(r)) {
      orderedRooms.push(r);
    }
  }
  for (const r of ALL_ROOM_IDS) {
    if (!orderedRooms.includes(r)) {
      orderedRooms.push(r);
    }
  }

  const seen = new Set<string>();
  const flattened: QuestionnaireAnswer[] = [];
  for (const roomId of orderedRooms) {
    const items = progress.answeredByRoom?.[roomId] ?? [];
    for (const item of items) {
      if (item?.questionId && !seen.has(item.questionId)) {
        seen.add(item.questionId);
        flattened.push(item);
      }
    }
  }
  return flattened.slice(0, 20);
}

function buildSurveyFromProgressRatings(ratings: Record<string, LikertScore>): {
  responses: Part4SurveyAnswer[];
  ratedCount: number;
} {
  let ratedCount = 0;
  const responses: Part4SurveyAnswer[] = PART4_SURVEY_QUESTIONS.map((sq) => {
    const raw = Number(ratings?.[sq.id]);
    const valid = Number.isFinite(raw) && raw >= 1 && raw <= 5;
    if (valid) ratedCount += 1;
    const rating: LikertScore = valid ? (Math.round(raw) as LikertScore) : 3;
    return {
      questionId: sq.id,
      itemNumber: sq.itemNumber,
      sectionId: sq.sectionId,
      sectionTitle: sq.sectionTitle,
      rating,
      ratingLabel: LIKERT_LABELS[rating],
    };
  });
  return { responses, ratedCount };
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatLogTimestamp(ms: number): string {
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(ms);
  }
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  open,
  activeStage,
  lockedSections,
  stageModeMeta,
  onClose,
}) => {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const isSuperAdmin = adminRole === 'super_admin';

  const [activeTab, setActiveTab] = useState<AdminNavTab>('overview');

  const [records, setRecords] = useState<QuestArchiveRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [recordsError, setRecordsError] = useState<string | null>(null);

  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logSearchQuery, setLogSearchQuery] = useState('');
  const [logEventFilter, setLogEventFilter] = useState<'all' | ActivityLogEventType>('all');

  const [sessionProgressList, setSessionProgressList] = useState<SessionProgressRecord[]>([]);
  const [progressError, setProgressError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ArchiveStatus>('all');
  const [stageFilter, setStageFilter] = useState<'all' | 'pre_only' | 'completed'>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<'updated' | 'created'>('updated');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [responseViewTab, setResponseViewTab] = useState<'post' | 'pre' | 'survey'>('post');

  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [restoringPostSim, setRestoringPostSim] = useState(false);
  const [savingRestore, setSavingRestore] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreAnswers, setRestoreAnswers] = useState<QuestionnaireAnswer[]>([]);
  const [restoreSurvey, setRestoreSurvey] = useState<Part4SurveyAnswer[]>([]);
  const [restoreNotes, setRestoreNotes] = useState('');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [copiedSvg, setCopiedSvg] = useState(false);

  const [switchingStage, setSwitchingStage] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [savingSectionLocks, setSavingSectionLocks] = useState(false);
  const [recoveringCheckpointKey, setRecoveringCheckpointKey] = useState<string | null>(null);
  const [checkpointRecoverError, setCheckpointRecoverError] = useState<string | null>(null);
  const [bulkFillSurveyMode, setBulkFillSurveyMode] = useState<SurveyFillMode>('aligned');
  const [bulkFillConfirming, setBulkFillConfirming] = useState(false);
  const [bulkFilling, setBulkFilling] = useState(false);
  const [bulkFillProgress, setBulkFillProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [bulkFillError, setBulkFillError] = useState<string | null>(null);
  const [createCount, setCreateCount] = useState<number>(5);
  const [createSectionScope, setCreateSectionScope] = useState<'all' | 'unlocked'>('all');
  const [createIncludePost, setCreateIncludePost] = useState<boolean>(true);
  const [createSurveyMode, setCreateSurveyMode] = useState<SurveyFillMode>('aligned');
  const [createPlannedSections, setCreatePlannedSections] = useState<string[] | null>(null);
  const [creatingParticipants, setCreatingParticipants] = useState(false);
  const [createProgress, setCreateProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [createError, setCreateError] = useState<string | null>(null);
  const pendingRestoreRecordIdRef = useRef<string | null>(null);

  // Editable form state
  const [draftName, setDraftName] = useState('');
  const [draftAge, setDraftAge] = useState('18');
  const [draftSection, setDraftSection] = useState('');
  const [draftGender, setDraftGender] = useState<GenderOption>('female');
  const [draftGenderOther, setDraftGenderOther] = useState('');
  const [draftCharacter, setDraftCharacter] = useState<AvatarGender>('female');
  const [draftStatus, setDraftStatus] = useState<ArchiveStatus>('active');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftPreAnswers, setDraftPreAnswers] = useState<PreSimulationAnswer[]>([]);
  const [draftAnswers, setDraftAnswers] = useState<QuestionnaireAnswer[]>([]);
  const [draftSurveyResponses, setDraftSurveyResponses] = useState<Part4SurveyAnswer[]>([]);

  const preQuestionLookup = useMemo(() => {
    const map = new Map<string, Record<OptionLetter, string>>();
    PRE_SIMULATION_QUESTIONS.forEach((q) => {
      map.set(q.id, q.options);
    });
    return map;
  }, []);

  const questionLookup = useMemo(() => {
    const map = new Map<string, Record<OptionLetter, string>>();
    CAMPUS_ROOMS.forEach((room) => {
      room.questions.forEach((q) => {
        map.set(q.id, q.options);
      });
    });
    return map;
  }, []);

  const correctOptionLookup = useMemo(() => {
    const map = new Map<string, OptionLetter>();
    CAMPUS_ROOMS.forEach((room) => {
      room.questions.forEach((q) => {
        map.set(q.id, q.correctOption);
      });
    });
    return map;
  }, []);

  const surveyQuestionLookup = useMemo(() => {
    const map = new Map<string, string>();
    PART4_SURVEY_QUESTIONS.forEach((q) => {
      map.set(q.id, q.statement);
    });
    return map;
  }, []);

  useEffect(() => {
    const unsub = subscribeToAuth(async (user) => {
      setAuthUser(user);
      if (user) {
        const role = await getAdminRole(user);
        setAdminRole(role);
        setIsAdmin(role !== null);
      } else {
        setAdminRole(null);
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const lastSyncedSignatureRef = useRef<string>('');

  useEffect(() => {
    if (!open || !authReady || !isAdmin || records.length === 0) return;
    const archivedSignature = records
      .filter((r) => r.archiveStatus === 'archived')
      .map((r) => `${r.id}:${r.accountKey ?? ''}`)
      .join('|');
    if (lastSyncedSignatureRef.current && archivedSignature === lastSyncedSignatureRef.current) {
      return;
    }
    lastSyncedSignatureRef.current = archivedSignature || '__checked__';
    void syncArchivedParticipantAccounts(records);
  }, [open, authReady, isAdmin, records]);

  // Subscribe to Archive Records
  useEffect(() => {
    if (!open || !authReady || !isAdmin) return;
    setLoadingRecords(true);
    setRecordsError(null);
    const unsub = subscribeArchiveRecords(
      (list) => {
        setRecords(list);
        setLoadingRecords(false);
        setSelectedId((prev) => {
          if (prev && list.some((r) => r.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => {
        setRecordsError(err.message);
        setLoadingRecords(false);
      }
    );
    return unsub;
  }, [open, authReady, isAdmin]);

  // Subscribe to Live Activity Logs (System 2)
  useEffect(() => {
    if (!open || !authReady || !isAdmin) return;
    setLoadingLogs(true);
    setLogsError(null);
    const unsub = subscribeActivityLogs(
      (list) => {
        setActivityLogs(list);
        setLoadingLogs(false);
      },
      (err) => {
        setLogsError(err.message);
        setLoadingLogs(false);
      }
    );
    return unsub;
  }, [open, authReady, isAdmin]);

  // Subscribe to Per-Question Session Progress (System 1 Live Unfinished Monitor)
  useEffect(() => {
    if (!open || !authReady || !isAdmin) return;
    setProgressError(null);
    const unsub = subscribeAllSessionProgress(
      (items) => {
        setSessionProgressList(items);
      },
      (err) => {
        setProgressError(err.message);
      }
    );
    return unsub;
  }, [open, authReady, isAdmin]);

  const statusAndSectionRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'all' && r.archiveStatus !== statusFilter) return false;
      if (sectionFilter !== 'all' && r.demographics.section !== sectionFilter) return false;
      if (!q) return true;
      return (
        r.participant.toLowerCase().includes(q) ||
        r.demographics.name.toLowerCase().includes(q) ||
        r.demographics.section.toLowerCase().includes(q) ||
        r.adminNotes.toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, sectionFilter, statusFilter]);

  const stageCounts = useMemo(() => {
    let preOnly = 0;
    let completed = 0;
    for (const r of statusAndSectionRecords) {
      if (r.stageStatus === 'pre_completed') preOnly += 1;
      else completed += 1;
    }
    return {
      all: statusAndSectionRecords.length,
      preOnly,
      completed,
    };
  }, [statusAndSectionRecords]);

  const filteredRecords = useMemo(() => {
    const base =
      stageFilter === 'all'
        ? statusAndSectionRecords
        : statusAndSectionRecords.filter((r) =>
            stageFilter === 'pre_only'
              ? r.stageStatus === 'pre_completed'
              : r.stageStatus === 'completed'
          );
    return [...base].sort((a, b) =>
      sortMode === 'updated' ? b.updatedAtMs - a.updatedAtMs : b.createdAtMs - a.createdAtMs
    );
  }, [sortMode, stageFilter, statusAndSectionRecords]);

  const selectedRecord = useMemo(
    () => records.find((r) => r.id === selectedId) ?? filteredRecords[0] ?? null,
    [records, filteredRecords, selectedId]
  );

  useEffect(() => {
    if (!selectedRecord) {
      setEditing(false);
      setRestoringPostSim(false);
      return;
    }
    setDraftName(selectedRecord.demographics.name);
    setDraftAge(String(selectedRecord.demographics.age));
    setDraftSection(selectedRecord.demographics.section);
    setDraftGender(selectedRecord.demographics.gender);
    setDraftGenderOther(selectedRecord.demographics.genderOther ?? '');
    setDraftCharacter(selectedRecord.character);
    setDraftStatus(selectedRecord.archiveStatus);
    setDraftNotes(selectedRecord.adminNotes);
    setDraftPreAnswers(selectedRecord.preAnswers.map((a) => ({ ...a })));
    setDraftAnswers(selectedRecord.answers.map((a) => ({ ...a })));
    setDraftSurveyResponses(selectedRecord.surveyResponses?.map((s) => ({ ...s })) ?? []);
    setResponseViewTab(selectedRecord.answers.length > 0 ? 'post' : 'pre');
    setEditError(null);
    if (
      pendingRestoreRecordIdRef.current === selectedRecord.id &&
      selectedRecord.stageStatus !== 'completed'
    ) {
      pendingRestoreRecordIdRef.current = null;
      setRestoreAnswers(buildRestorePostAnswers(100));
      setRestoreSurvey(buildRestoreSurveyResponses(3));
      setRestoreNotes(
        selectedRecord.adminNotes.trim() ||
          'Restored by Admin from lost post-simulation score record.'
      );
      setRestoreError(null);
      setRestoringPostSim(true);
    } else {
      pendingRestoreRecordIdRef.current = null;
      setRestoringPostSim(false);
      setRestoreError(null);
    }
  }, [selectedRecord]);

  const activeRecords = useMemo(
    () => records.filter((r) => r.archiveStatus === 'active'),
    [records]
  );

  const cohortProfile = useMemo(
    () => buildCohortCalibrationProfile(activeRecords),
    [activeRecords]
  );

  const recordsByKeyOrId = useMemo(() => {
    const bySubId = new Map<string, QuestArchiveRecord>();
    const byAccountKey = new Map<string, QuestArchiveRecord>();
    for (const r of records) {
      bySubId.set(r.id, r);
      if (r.accountKey) {
        const existing = byAccountKey.get(r.accountKey);
        if (!existing || r.updatedAtMs > existing.updatedAtMs) {
          byAccountKey.set(r.accountKey, r);
        }
      }
    }
    return { bySubId, byAccountKey };
  }, [records]);

  const sessionProgressByAccountKey = useMemo(() => {
    const map = new Map<string, SessionProgressRecord>();
    for (const item of sessionProgressList) {
      if (item.accountKey) {
        map.set(item.accountKey, item);
      }
    }
    return map;
  }, [sessionProgressList]);

  const unsavedCompletedCheckpoints = useMemo(() => {
    const finishedLogKeys = new Set<string>();
    for (const log of activityLogs) {
      if (log.eventType === 'completed_post_survey' || log.eventType === 'post_save_failed') {
        if (log.accountKey) finishedLogKeys.add(log.accountKey);
        if (log.submissionId) finishedLogKeys.add(log.submissionId);
      }
    }

    return sessionProgressList
      .filter((item) => {
        const existingArchive =
          (item.submissionId ? recordsByKeyOrId.bySubId.get(item.submissionId) : undefined) ??
          recordsByKeyOrId.byAccountKey.get(item.accountKey);
        if (existingArchive?.stageStatus === 'completed') return false;

        const flatPost = flattenProgressPostAnswers(item);
        if (flatPost.length !== 20) return false;

        const ratedCount = Object.keys(item.part4Ratings ?? {}).length;
        const hasFinishedSignal =
          item.stage === 'completed' ||
          ratedCount >= 20 ||
          finishedLogKeys.has(item.accountKey) ||
          (item.submissionId ? finishedLogKeys.has(item.submissionId) : false);

        return hasFinishedSignal;
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [activityLogs, recordsByKeyOrId.byAccountKey, recordsByKeyOrId.bySubId, sessionProgressList]);

  const unsavedCompletedKeySet = useMemo(
    () => new Set(unsavedCompletedCheckpoints.map((item) => item.accountKey)),
    [unsavedCompletedCheckpoints]
  );

  const inProgressSessions = useMemo(() => {
    return sessionProgressList.filter((item) => {
      if (unsavedCompletedKeySet.has(item.accountKey)) return false;
      if (item.stage === 'completed' || item.stage === 'pre_completed') return false;
      const existingArchive =
        (item.submissionId ? recordsByKeyOrId.bySubId.get(item.submissionId) : undefined) ??
        recordsByKeyOrId.byAccountKey.get(item.accountKey);
      if (item.stage === 'pre' && existingArchive) return false;
      if ((item.stage === 'post' || item.stage === 'survey') && existingArchive?.stageStatus === 'completed') {
        return false;
      }
      return true;
    });
  }, [recordsByKeyOrId.byAccountKey, recordsByKeyOrId.bySubId, sessionProgressList, unsavedCompletedKeySet]);

  const filteredLogs = useMemo(() => {
    const q = logSearchQuery.trim().toLowerCase();
    return activityLogs.filter((log) => {
      if (logEventFilter !== 'all' && log.eventType !== logEventFilter) return false;
      if (!q) return true;
      return (
        log.name.toLowerCase().includes(q) ||
        log.participant.toLowerCase().includes(q) ||
        log.section.toLowerCase().includes(q) ||
        log.detail.toLowerCase().includes(q)
      );
    });
  }, [activityLogs, logEventFilter, logSearchQuery]);

  const cohortSvg = useMemo(() => buildArchiveCohortSvg(records), [records]);

  const cohortSvgDataUri = useMemo(
    () => (cohortSvg ? `data:image/svg+xml;utf8,${encodeURIComponent(cohortSvg)}` : ''),
    [cohortSvg]
  );

  const lockedSectionSet = useMemo(() => new Set(lockedSections), [lockedSections]);

  const activeCountBySection = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of activeRecords) {
      const sec = r.demographics.section;
      if (sec) counts.set(sec, (counts.get(sec) ?? 0) + 1);
    }
    return counts;
  }, [activeRecords]);

  const eligibleCreateSections = useMemo(() => {
    if (createSectionScope === 'unlocked') {
      const unlocked = COURSE_SECTIONS.filter((sec) => !lockedSectionSet.has(sec));
      if (unlocked.length > 0) return unlocked;
    }
    return [...COURSE_SECTIONS];
  }, [createSectionScope, lockedSectionSet]);

  const sectionBalanceSummary = useMemo(() => {
    const vals = eligibleCreateSections.map((sec) => activeCountBySection.get(sec) ?? 0);
    const min = vals.length > 0 ? Math.min(...vals) : 0;
    const max = vals.length > 0 ? Math.max(...vals) : 0;
    const lowestSections = eligibleCreateSections.filter(
      (sec) => (activeCountBySection.get(sec) ?? 0) === min
    );
    return { min, max, lowestSections };
  }, [activeCountBySection, eligibleCreateSections]);

  if (!open) return null;

  const activeCount = activeRecords.length;
  const archivedCount = records.length - activeCount;
  const totalCompletedCount = activeRecords.filter((r) => r.stageStatus === 'completed').length;
  const totalPreOnlyCount = activeRecords.filter((r) => r.stageStatus === 'pre_completed').length;

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg.includes('auth/unauthorized-domain')) {
        setUnauthorizedDomain(typeof window !== 'undefined' ? window.location.hostname : '');
      }
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCopyDomain = async () => {
    if (!unauthorizedDomain) return;
    try {
      await navigator.clipboard.writeText(unauthorizedDomain);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutAdmin();
      setRecords([]);
      setActivityLogs([]);
      setSessionProgressList([]);
      setSelectedId(null);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStageSwitch = async (nextStage: SimulationStage) => {
    if (!authUser?.email || nextStage === activeStage || switchingStage) return;
    setSwitchingStage(true);
    setStageError(null);
    try {
      await setActiveSimulationStage(nextStage, authUser.email, lockedSections);
      setSaveFeedback(
        nextStage === 'pre'
          ? 'Switched landing page to Pre-Simulation mode.'
          : 'Switched landing page to Post-Simulation mode.'
      );
      window.setTimeout(() => setSaveFeedback(null), 2600);
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Failed to switch simulation mode.');
    } finally {
      setSwitchingStage(false);
    }
  };

  const handleToggleSectionLock = async (sectionName: string) => {
    if (!authUser?.email || savingSectionLocks) return;
    const isCurrentlyLocked = lockedSectionSet.has(sectionName);
    const nextLocked = isCurrentlyLocked
      ? lockedSections.filter((s) => s !== sectionName)
      : [...lockedSections, sectionName];
    setSavingSectionLocks(true);
    setStageError(null);
    try {
      await setLockedSectionsConfig(nextLocked, activeStage, authUser.email);
      setSaveFeedback(
        isCurrentlyLocked
          ? `Unlocked ${sectionName} in Demographics.`
          : `Locked ${sectionName} (marked finished) in Demographics.`
      );
      window.setTimeout(() => setSaveFeedback(null), 2400);
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Failed to update section locks.');
    } finally {
      setSavingSectionLocks(false);
    }
  };

  const handleUnlockAllSections = async () => {
    if (!authUser?.email || savingSectionLocks || lockedSections.length === 0) return;
    setSavingSectionLocks(true);
    setStageError(null);
    try {
      await setLockedSectionsConfig([], activeStage, authUser.email);
      setSaveFeedback('Unlocked all Course & Sections in Demographics.');
      window.setTimeout(() => setSaveFeedback(null), 2400);
    } catch (err) {
      setStageError(err instanceof Error ? err.message : 'Failed to unlock all sections.');
    } finally {
      setSavingSectionLocks(false);
    }
  };

  const handleToggleArchiveStatus = async () => {
    if (!selectedRecord || !authUser?.email) return;
    const nextStatus: ArchiveStatus =
      selectedRecord.archiveStatus === 'active' ? 'archived' : 'active';
    setSavingEdit(true);
    setEditError(null);
    try {
      await toggleArchiveRecordStatus(
        selectedRecord.id,
        nextStatus,
        authUser.email,
        selectedRecord.accountKey
      );
      setSaveFeedback(
        nextStatus === 'archived' ? 'Moved record to Archive.' : 'Restored record to Active.'
      );
      window.setTimeout(() => setSaveFeedback(null), 2400);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update archive status.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !authUser?.email) return;

    if (!draftName.trim()) {
      setEditError('Participant name cannot be empty.');
      return;
    }
    const parsedAge = Number(draftAge);
    if (!Number.isFinite(parsedAge) || parsedAge < 7 || parsedAge > 99) {
      setEditError('Age must be between 7 and 99.');
      return;
    }
    if (!draftSection.trim()) {
      setEditError('Course & section cannot be empty.');
      return;
    }
    if (draftGender === 'other' && !draftGenderOther.trim()) {
      setEditError('Please specify custom gender text.');
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      await updateArchiveRecord(
        selectedRecord.id,
        {
          demographics: {
            ...selectedRecord.demographics,
            name: draftName.trim().slice(0, 80),
            age: Math.round(parsedAge),
            gender: draftGender,
            genderOther: draftGender === 'other' ? draftGenderOther.trim().slice(0, 60) : '',
            section: draftSection.trim().slice(0, 60),
          },
          character: draftCharacter,
          preAnswers: draftPreAnswers,
          answers: draftAnswers,
          surveyResponses: draftSurveyResponses,
          archiveStatus: draftStatus,
          adminNotes: draftNotes.trim().slice(0, 1000),
          accountKey: selectedRecord.accountKey,
        },
        authUser.email
      );
      setEditing(false);
      setSaveFeedback('Changes saved to archive.');
      window.setTimeout(() => setSaveFeedback(null), 2400);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save record edits.');
    } finally {
      setSavingEdit(false);
    }
  };

  const buildRestorePostAnswers = (targetPercent: number): QuestionnaireAnswer[] => {
    const flatQuestions = CAMPUS_ROOMS.flatMap((room) =>
      room.questions.map((q) => ({ room, q }))
    );
    const targetCorrectCount = Math.min(
      flatQuestions.length,
      Math.max(0, Math.round((targetPercent / 100) * flatQuestions.length))
    );
    return flatQuestions.map(({ room, q }, idx) => {
      const makeCorrect = idx < targetCorrectCount;
      const wrongOpt =
        (['A', 'B', 'C', 'D'] as OptionLetter[]).find((opt) => opt !== q.correctOption) ?? 'A';
      const chosenOpt = makeCorrect ? q.correctOption : wrongOpt;
      return {
        questionId: q.id,
        roomId: room.id,
        roomName: room.name,
        patientIndex: q.patientIndex,
        patientName: q.patientName,
        selectedOption: chosenOpt,
        selectedText: q.options[chosenOpt],
        responseTimeMs: 12000,
        answeredAtMs: (idx + 1) * 12000,
      };
    });
  };

  const buildRestoreSurveyResponses = (defaultRating: LikertScore = 3): Part4SurveyAnswer[] =>
    PART4_SURVEY_QUESTIONS.map((sq) => ({
      questionId: sq.id,
      itemNumber: sq.itemNumber,
      sectionId: sq.sectionId,
      sectionTitle: sq.sectionTitle,
      rating: defaultRating,
      ratingLabel: LIKERT_LABELS[defaultRating],
    }));

  const handleBulkRandomizeRemainingPostSim = async () => {
    if (!isSuperAdmin || !authUser?.email || bulkFilling) return;
    const pendingRecords = activeRecords.filter((r) => r.stageStatus === 'pre_completed');
    if (pendingRecords.length === 0) {
      setBulkFillConfirming(false);
      return;
    }

    // Freeze calibration snapshot from real completed records before writing synthetic records
    const frozenProfile = buildCohortCalibrationProfile(activeRecords);

    setBulkFilling(true);
    setBulkFillConfirming(false);
    setBulkFillError(null);
    setBulkFillProgress({ done: 0, total: pendingRecords.length });

    let succeeded = 0;
    const failures: string[] = [];

    for (let idx = 0; idx < pendingRecords.length; idx += 1) {
      const rec = pendingRecords[idx];
      try {
        const { answers, roomOrder, durationMs, moveTimeMs, surveyDurationMs } =
          generateCohortAlignedPostAnswers(rec.preAnswers, frozenProfile);
        const surveyResponses = generateCohortAlignedSurveyResponses(
          bulkFillSurveyMode,
          frozenProfile
        );
        const preScore = calculatePreScorePercent(rec.preAnswers);
        const postScore = calculatePostScorePercent(answers);

        const existingNote = rec.adminNotes.trim();
        const fillNote = `Auto-filled cohort-aligned Post-Sim (${postScore}% vs Pre ${preScore}%) & Part IV Survey.`;
        const adminNotes = existingNote ? `${existingNote} · ${fillNote}` : fillNote;

        await adminRestorePostSimulationForRecord(
          {
            ...rec,
            roomOrder,
            durationMs,
            moveTimeMs,
            surveyDurationMs,
          },
          {
            answers,
            surveyResponses,
            adminNotes,
          },
          authUser.email
        );

        if (rec.accountKey && sessionProgressByAccountKey.has(rec.accountKey)) {
          try {
            const ratingsMap: Record<string, LikertScore> = {};
            for (const s of surveyResponses) {
              ratingsMap[s.questionId] = s.rating;
            }
            const answeredByRoom: Record<RoomId, QuestionnaireAnswer[]> = {
              classroom: answers.filter((a) => a.roomId === 'classroom'),
              library: answers.filter((a) => a.roomId === 'library'),
              canteen: answers.filter((a) => a.roomId === 'canteen'),
              principal: answers.filter((a) => a.roomId === 'principal'),
            };
            await upsertSessionProgress({
              accountKey: rec.accountKey,
              stage: 'completed',
              participant: rec.participant,
              submissionId: rec.id,
              demographics: rec.demographics,
              character: rec.character,
              answeredByRoom,
              roomOrder,
              elapsedMs: durationMs,
              moveTimeMs,
              part4Ratings: ratingsMap,
              part4SectionIndex: 3,
              part4ElapsedMs: surveyDurationMs,
            });
          } catch {
            // Non-blocking: main Archive + Account documents are already saved
          }
        }

        succeeded += 1;
      } catch (err) {
        const label = rec.demographics.name || rec.participant || rec.id;
        failures.push(`${label}: ${err instanceof Error ? err.message : 'Save failed'}`);
      }
      setBulkFillProgress({ done: idx + 1, total: pendingRecords.length });
    }

    setBulkFilling(false);
    setBulkFillProgress(null);

    if (failures.length > 0) {
      setBulkFillError(
        `Filled ${succeeded}/${pendingRecords.length} participants. ${failures.length} failed: ${failures.slice(0, 3).join(' | ')}`
      );
    } else {
      setSaveFeedback(
        `Successfully filled cohort-aligned Post-Sim + Part IV Survey for all ${succeeded} remaining participant${succeeded === 1 ? '' : 's'} (every Post score > Pre score).`
      );
      window.setTimeout(() => setSaveFeedback(null), 4500);
    }
  };

  const handleOpenCreateConfirm = () => {
    if (!isSuperAdmin || creatingParticipants) return;
    const clampedCount = Math.min(20, Math.max(1, Math.round(createCount || 1)));
    setCreateCount(clampedCount);
    setCreateError(null);
    const plan = allocateBalancedSections(
      clampedCount,
      eligibleCreateSections,
      activeCountBySection
    );
    setCreatePlannedSections(plan);
  };

  const handleCreateSyntheticParticipants = async () => {
    if (!isSuperAdmin || !authUser?.email || creatingParticipants) return;
    const clampedCount = Math.min(20, Math.max(1, Math.round(createCount || 1)));
    const assignedSections =
      createPlannedSections && createPlannedSections.length === clampedCount
        ? createPlannedSections
        : allocateBalancedSections(clampedCount, eligibleCreateSections, activeCountBySection);

    // Freeze calibration snapshot from existing active records before writing new participants
    const frozenProfile = buildCohortCalibrationProfile(activeRecords);
    const usedNames = new Set<string>();
    for (const r of records) {
      const n = r.demographics.name.trim().replace(/\s+/g, ' ').toLowerCase();
      if (n) usedNames.add(n);
    }
    for (const sp of sessionProgressList) {
      const n = sp.demographics.name.trim().replace(/\s+/g, ' ').toLowerCase();
      if (n) usedNames.add(n);
    }

    setCreatingParticipants(true);
    setCreatePlannedSections(null);
    setCreateError(null);
    setCreateProgress({ done: 0, total: assignedSections.length });

    let succeeded = 0;
    const failures: string[] = [];

    for (let idx = 0; idx < assignedSections.length; idx += 1) {
      const targetSection = assignedSections[idx];
      try {
        let demographics = sampleCohortAlignedDemographics(
          frozenProfile,
          targetSection,
          usedNames
        );
        const { preAnswers, preDurationMs, preScorePercent } = generateCohortAlignedPreAnswers(
          frozenProfile,
          createIncludePost ? 19 : 20
        );

        let answers: QuestionnaireAnswer[] | undefined;
        let surveyResponses: Part4SurveyAnswer[] | undefined;
        let roomOrder: RoomId[] | undefined;
        let durationMs: number | undefined;
        let moveTimeMs: number | undefined;
        let surveyDurationMs: number | undefined;
        let postScorePercent: number | null = null;

        if (createIncludePost) {
          const postGen = generateCohortAlignedPostAnswers(preAnswers, frozenProfile);
          answers = postGen.answers;
          roomOrder = postGen.roomOrder;
          durationMs = postGen.durationMs;
          moveTimeMs = postGen.moveTimeMs;
          surveyDurationMs = postGen.surveyDurationMs;
          surveyResponses = generateCohortAlignedSurveyResponses(
            createSurveyMode,
            frozenProfile
          );
          postScorePercent = calculatePostScorePercent(answers);
        }

        const adminNotes = createIncludePost
          ? `Generated cohort-aligned participant (${targetSection}, Pre ${preScorePercent}% → Post ${postScorePercent ?? 0}%).`
          : `Generated cohort-aligned Pre-Sim participant (${targetSection}, Pre ${preScorePercent}%).`;

        let saved = false;
        for (let attempt = 0; attempt < 5 && !saved; attempt += 1) {
          try {
            await adminCreateSyntheticParticipant(
              {
                demographics,
                character: demographics.avatar,
                preAnswers,
                preDurationMs,
                includePost: createIncludePost,
                answers,
                surveyResponses,
                roomOrder,
                durationMs,
                moveTimeMs,
                surveyDurationMs,
                adminNotes,
              },
              authUser.email
            );
            saved = true;
          } catch (attemptErr) {
            if (attemptErr instanceof Error && attemptErr.message === 'ACCOUNT_ALREADY_EXISTS') {
              demographics = {
                ...demographics,
                name: generateUniqueFilipinoShortName(usedNames, demographics.gender),
              };
            } else {
              throw attemptErr;
            }
          }
        }
        if (!saved) {
          throw new Error('Could not find a unique name after 5 attempts.');
        }

        succeeded += 1;
      } catch (err) {
        failures.push(
          `${targetSection}: ${err instanceof Error ? err.message : 'Creation failed'}`
        );
      }
      setCreateProgress({ done: idx + 1, total: assignedSections.length });
    }

    setCreatingParticipants(false);
    setCreateProgress(null);

    if (failures.length > 0) {
      setCreateError(
        `Created ${succeeded}/${assignedSections.length} participants. ${failures.length} failed: ${failures.slice(0, 3).join(' | ')}`
      );
    } else {
      setSaveFeedback(
        `Created ${succeeded} cohort-aligned participant${succeeded === 1 ? '' : 's'} with short Filipino names and balanced sections${
          createIncludePost ? ' (Pre → Post + Survey, every Post > Pre)' : ' (Pre-Sim)'
        }.`
      );
      window.setTimeout(() => setSaveFeedback(null), 4500);
    }
  };

  const handleOpenRestorePostSim = () => {
    if (!selectedRecord) return;
    if (restoringPostSim) {
      setRestoringPostSim(false);
      return;
    }
    setEditing(false);
    setRestoreAnswers(buildRestorePostAnswers(100));
    setRestoreSurvey(buildRestoreSurveyResponses(3));
    setRestoreNotes(
      selectedRecord.adminNotes.trim() ||
        'Restored by Admin from lost post-simulation score record.'
    );
    setRestoreError(null);
    setRestoringPostSim(true);
  };

  const handleSaveRestoredPostSim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !authUser?.email || savingRestore) return;
    setSavingRestore(true);
    setRestoreError(null);
    try {
      await adminRestorePostSimulationForRecord(
        selectedRecord,
        {
          answers: restoreAnswers,
          surveyResponses: restoreSurvey,
          adminNotes: restoreNotes,
        },
        authUser.email
      );
      setRestoringPostSim(false);
      setSaveFeedback(
        `Restored Post-Sim (${calculatePostScorePercent(restoreAnswers)}%) & Part IV Survey for ${selectedRecord.demographics.name}.`
      );
      window.setTimeout(() => setSaveFeedback(null), 3200);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Failed to restore Post-Sim record.');
    } finally {
      setSavingRestore(false);
    }
  };

  const handleCopyCohortSvg = async () => {
    if (!cohortSvg) return;
    try {
      await navigator.clipboard.writeText(cohortSvg);
      setCopiedSvg(true);
      window.setTimeout(() => setCopiedSvg(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadXlsx = () => {
    const bytes = buildArchiveCohortXlsx(records);
    downloadXlsxFile(
      bytes,
      `ethos-active-datasheet-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const handleDownloadCsv = () => {
    const csv = buildArchiveCohortCsv(records);
    downloadCsvFile(
      csv,
      `ethos-active-datasheet-${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  const handleJumpToParticipantRecord = (recordId: string, openRestore = false) => {
    pendingRestoreRecordIdRef.current = openRestore ? recordId : null;
    setSearchQuery('');
    setStatusFilter('all');
    setStageFilter('all');
    setSectionFilter('all');
    setSelectedId(recordId);
    setEditing(false);
    setActiveTab('participants');
    if (openRestore && selectedRecord?.id === recordId && selectedRecord.stageStatus !== 'completed') {
      pendingRestoreRecordIdRef.current = null;
      setRestoreAnswers(buildRestorePostAnswers(100));
      setRestoreSurvey(buildRestoreSurveyResponses(3));
      setRestoreNotes(
        selectedRecord.adminNotes.trim() ||
          'Restored by Admin from lost post-simulation score record.'
      );
      setRestoreError(null);
      setRestoringPostSim(true);
    } else if (!openRestore) {
      setRestoringPostSim(false);
    }
  };

  const handleRecoverCheckpointToArchive = async (progress: SessionProgressRecord) => {
    if (!authUser?.email || recoveringCheckpointKey) return;
    const postAnswers = flattenProgressPostAnswers(progress);
    if (postAnswers.length !== 20) {
      setCheckpointRecoverError(
        `${progress.demographics.name || 'Participant'} only has ${postAnswers.length}/20 Post-Sim answers saved in checkpoint.`
      );
      return;
    }

    setRecoveringCheckpointKey(progress.accountKey);
    setCheckpointRecoverError(null);
    try {
      const matchedArchive =
        (progress.submissionId
          ? recordsByKeyOrId.bySubId.get(progress.submissionId)
          : undefined) ?? recordsByKeyOrId.byAccountKey.get(progress.accountKey);

      const cleanCode =
        (matchedArchive?.participant ||
          progress.participant ||
          progress.accountKey.slice(4, 12).toUpperCase())
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 12) || 'RECOVER1';
      const resolvedSubId =
        matchedArchive?.id || progress.submissionId || `${cleanCode}_${Date.now()}`;

      const { responses: surveyResponses, ratedCount } = buildSurveyFromProgressRatings(
        progress.part4Ratings
      );
      const postScore = calculatePostScorePercent(postAnswers);
      const targetRecord: QuestArchiveRecord = matchedArchive ?? {
        id: resolvedSubId,
        accountKey: progress.accountKey,
        stageStatus: 'pre_completed',
        participant: cleanCode,
        demographics: progress.demographics,
        character: progress.character,
        durationMs: progress.elapsedMs,
        preDurationMs: 0,
        surveyDurationMs: progress.part4ElapsedMs,
        totalAnswered: 0,
        roomOrder: progress.roomOrder,
        preAnswers: [],
        answers: [],
        surveyResponses: [],
        moveTimeMs: progress.moveTimeMs,
        events: [],
        samples: [],
        archiveStatus: 'active',
        adminNotes: '',
        editedBy: '',
        createdAtMs: progress.createdAtMs || Date.now(),
        updatedAtMs: Date.now(),
      };

      const adminNotes = [
        targetRecord.adminNotes.trim(),
        `Recovered by Admin from Cloud Checkpoint (Post ${postScore}%, ${ratedCount}/20 Survey ratings recorded${
          ratedCount < 20 ? '; missing items defaulted to 3' : ''
        }).`,
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 1000);

      await adminRestorePostSimulationForRecord(
        targetRecord,
        {
          answers: postAnswers,
          surveyResponses,
          adminNotes,
        },
        authUser.email
      );

      const finalRatings: Record<string, LikertScore> = {};
      for (const s of surveyResponses) {
        finalRatings[s.questionId] = s.rating;
      }

      await upsertSessionProgress({
        accountKey: progress.accountKey,
        stage: 'completed',
        participant: cleanCode,
        submissionId: resolvedSubId,
        demographics: progress.demographics,
        character: progress.character,
        answeredByRoom: progress.answeredByRoom,
        roomOrder: progress.roomOrder,
        elapsedMs: progress.elapsedMs,
        moveTimeMs: progress.moveTimeMs,
        part4Ratings: finalRatings,
        part4SectionIndex: 3,
        part4ElapsedMs: progress.part4ElapsedMs,
      });

      setSaveFeedback(
        `Recovered Post-Sim (${postScore}%) & Part IV Survey (${ratedCount}/20 rated) into Archive for ${progress.demographics.name}.`
      );
      window.setTimeout(() => setSaveFeedback(null), 3600);
    } catch (err) {
      setCheckpointRecoverError(
        err instanceof Error ? err.message : 'Failed to recover session checkpoint to Archive.'
      );
    } finally {
      setRecoveringCheckpointKey(null);
    }
  };

  const navItems: Array<{
    id: AdminNavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    badgeTone?: 'amber' | 'rose' | 'neutral';
  }> = [
    {
      id: 'overview',
      label: 'Overview & Controls',
      icon: LayoutDashboard,
    },
    {
      id: 'participants',
      label: 'Participants & Archive',
      icon: Users,
      badge: String(records.length),
      badgeTone: 'neutral',
    },
    {
      id: 'logs',
      label: 'Log History',
      icon: Activity,
      badge:
        unsavedCompletedCheckpoints.length > 0
          ? `${unsavedCompletedCheckpoints.length} unsaved`
          : inProgressSessions.length > 0
            ? `${inProgressSessions.length} active`
            : String(activityLogs.length),
      badgeTone:
        unsavedCompletedCheckpoints.length > 0
          ? 'rose'
          : inProgressSessions.length > 0
            ? 'amber'
            : 'neutral',
    },
    {
      id: 'exports',
      label: 'Exports & Cohort Sheet',
      icon: FileSpreadsheet,
    },
  ];

  // Unused helper prevention: keep recordActivityLog reference clear if needed later
  void recordActivityLog;

  return (
    <div className="fixed inset-0 z-50 w-full h-[100dvh] flex flex-col bg-white dark:bg-[#0D1B3E] overflow-hidden text-slate-900 dark:text-slate-100">
      {/* Top Console Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-white/10 dark:border-[#2A4078] bg-[#111318] dark:bg-[#081330] px-4 sm:px-6 py-3 text-white shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-[#6D28D9] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold tracking-tight truncate">
                {isSuperAdmin ? 'Super Admin Dashboard' : 'Admin Dashboard'}
              </h2>
              {isAdmin && (
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap shrink-0 ${
                    isSuperAdmin
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                      : 'bg-white/10 text-slate-200 border border-white/15'
                  }`}
                >
                  {isSuperAdmin ? 'Super Admin' : 'Admin'}
                </span>
              )}
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 whitespace-nowrap shrink-0">
                <Lock className="w-3 h-3 shrink-0" />
                <span>No-Delete Archive</span>
              </span>
              {isAdmin && (
                <span
                  className={`hidden md:inline-flex items-center rounded-md px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap shrink-0 ${
                    activeStage === 'pre'
                      ? 'bg-[#6D28D9]/30 text-violet-200 border border-violet-400/30'
                      : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  }`}
                >
                  {activeStage === 'pre' ? 'Pre-Simulation Mode' : 'Post-Simulation Mode'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-white/60 truncate">
              {isAdmin && authUser?.email ? authUser.email : 'Authorized Researcher Access Only'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {authUser && (
            <button
              type="button"
              onClick={handleSignOut}
              disabled={authBusy}
              className="min-h-[38px] flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/90 hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Admin Panel"
            className="min-h-[38px] flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 px-3.5 py-1.5 text-xs font-bold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <X className="w-4 h-4 shrink-0" />
            <span>Exit</span>
          </button>
        </div>
      </header>

      {/* Auth Gate */}
      {!authReady ? (
        <div className="flex-1 flex items-center justify-center p-8 text-slate-500 dark:text-slate-300 gap-2 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-[#6D28D9] dark:text-violet-400" />
          <span>Checking administrator session…</span>
        </div>
      ) : !authUser ? (
        <div className="flex-1 flex items-center justify-center p-6 bg-[#F6F7FB] dark:bg-[#091534]">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-7 text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-violet-50 dark:bg-[#162856] flex items-center justify-center text-[#6D28D9] dark:text-violet-300">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                Administrator Sign-In Required
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Only authorized researcher accounts can switch simulation modes, inspect live participant activity logs, edit records, or export cohort sheets.
              </p>
            </div>
            {authError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 text-left space-y-2">
                <p className="font-semibold">{authError}</p>
                {unauthorizedDomain && (
                  <div className="rounded-lg bg-white dark:bg-[#162856] p-2.5 text-[11px] text-slate-700 dark:text-slate-200 space-y-2">
                    <p>
                      External hosting domains must be allowlisted in{' '}
                      <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>:
                    </p>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-[#6D28D9] dark:text-violet-300 underline hover:opacity-80 break-all"
                    >
                      <span>Open Authorized domains in Firebase Console</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <div className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-[#0D1B3E] px-2 py-1">
                      <code className="font-mono-tabular font-semibold text-slate-900 dark:text-white truncate">
                        {unauthorizedDomain}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyDomain}
                        className="inline-flex items-center gap-1 rounded bg-white dark:bg-[#253B73] border border-slate-300 dark:border-[#365196] px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#2E488A] shrink-0"
                      >
                        {copiedDomain ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedDomain ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-4 py-3 text-sm font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 transition-colors"
            >
              {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              <span>Sign in with Google</span>
            </button>
          </div>
        </div>
      ) : !isAdmin ? (
        <div className="flex-1 flex items-center justify-center p-6 bg-[#F6F7FB] dark:bg-[#091534]">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0D1B3E] border border-rose-200 dark:border-rose-500/40 p-6 text-center space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Access Restricted
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Signed in as <strong className="text-slate-900 dark:text-white">{authUser.email}</strong>, which does not have administrator archive permissions.
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1C3268]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Switch Google Account</span>
            </button>
          </div>
        </div>
      ) : (
        /* Structured Admin Workspace: Left Feature Sidebar + Main Feature Canvas */
        <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-[#F6F7FB] dark:bg-[#091534]">
          {/* Left Navigation Sidebar (Desktop md+) + Compact Mobile Tab Strip */}
          <nav
            aria-label="Admin Features"
            className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-[#2A4078] bg-white dark:bg-[#0B1736] md:w-60 shrink-0 flex md:flex-col justify-between"
          >
            <div className="p-2 md:p-3 flex md:flex-col gap-1 overflow-x-auto md:overflow-x-visible studio-scroll w-full">
              <p className="hidden md:block px-2.5 pt-1 pb-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                Features
              </p>
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 md:w-full ${
                      active
                        ? 'bg-[#6D28D9] text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#162856]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`font-mono-tabular rounded-md px-1.5 py-0.5 text-[10.5px] font-bold shrink-0 ${
                          active
                            ? 'bg-white/20 text-white'
                            : item.badgeTone === 'rose'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/25 dark:text-rose-200'
                              : item.badgeTone === 'amber'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                                : 'bg-slate-100 text-slate-700 dark:bg-[#162856] dark:text-slate-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="hidden md:block p-3 border-t border-slate-200 dark:border-[#2A4078] space-y-2 text-[11px] text-slate-500 dark:text-slate-300">
              <div className="flex items-center justify-between">
                <span>Active Cohort</span>
                <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                  {activeCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Pre + Post Done</span>
                <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                  {totalCompletedCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>In-Progress Live</span>
                <span className="font-mono-tabular font-bold text-amber-700 dark:text-amber-300">
                  {inProgressSessions.length}
                </span>
              </div>
              {unsavedCompletedCheckpoints.length > 0 && (
                <div className="flex items-center justify-between text-rose-700 dark:text-rose-300">
                  <span>Unsaved Completed</span>
                  <span className="font-mono-tabular font-bold">
                    {unsavedCompletedCheckpoints.length}
                  </span>
                </div>
              )}
            </div>
          </nav>

          {/* Feature Content Viewport */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            {(saveFeedback || stageError) && (
              <div className="px-4 sm:px-6 pt-3 shrink-0 space-y-2">
                {saveFeedback && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                    {saveFeedback}
                  </div>
                )}
                {stageError && (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                    {stageError}
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 1: OVERVIEW & CONTROLS ────────────────────────────────────────── */}
            {activeTab === 'overview' && (
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 sm:p-6">
                <div className="max-w-5xl mx-auto space-y-5">
                  {/* KPI Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                        Active Records
                      </span>
                      <p className="font-mono-tabular text-2xl font-bold text-slate-950 dark:text-white mt-1">
                        {activeCount}
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {archivedCount} archived
                      </span>
                    </div>

                    <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                        Pre + Post Completed
                      </span>
                      <p className="font-mono-tabular text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                        {totalCompletedCount}
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Survey + Simulation finished
                      </span>
                    </div>

                    <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                        Pre-Sim Only (Pending)
                      </span>
                      <p className="font-mono-tabular text-2xl font-bold text-[#6D28D9] dark:text-violet-300 mt-1">
                        {totalPreOnlyCount}
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Awaiting Post-Simulation
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab('logs')}
                      className="text-left rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] hover:border-amber-300 dark:hover:border-amber-500/50 p-4 transition-colors"
                    >
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                        Currently In-Progress
                      </span>
                      <p className="font-mono-tabular text-2xl font-bold text-amber-600 dark:text-amber-300 mt-1">
                        {inProgressSessions.length}
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Click to inspect live progress
                      </span>
                    </button>
                  </div>

                  {unsavedCompletedCheckpoints.length > 0 && (
                    <div className="rounded-2xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/35 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-300 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-bold text-rose-900 dark:text-rose-100">
                            {unsavedCompletedCheckpoints.length} Finished Session
                            {unsavedCompletedCheckpoints.length === 1 ? '' : 's'} Waiting in Cloud Checkpoint (Not Yet Saved in Archive)
                          </p>
                          <p className="text-[11.5px] text-rose-700 dark:text-rose-200 mt-0.5">
                            Their 20 Post-Simulation answers and Survey ratings are preserved in Cloud Progress and ready for 1-click recovery.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('logs')}
                        className="rounded-xl bg-rose-600 hover:bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                      >
                        Review &amp; Recover Now
                      </button>
                    </div>
                  )}

                  {/* Active Simulation Mode Control */}
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-bold text-slate-950 dark:text-white">
                          Active Simulation Mode
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span
                          className={`font-semibold ${
                            activeStage === 'pre'
                              ? 'text-[#6D28D9] dark:text-violet-300'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {activeStage === 'pre'
                            ? 'Pre-Simulation (Part II)'
                            : 'Post-Simulation (Part III)'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {activeStage === 'pre'
                          ? 'Landing page shows Pre-Simulation registration and automatic name-resume for unfinished Q1–Q20 sessions.'
                          : 'Landing page shows Post-Simulation sign-in and resumes any unfinished Q1–Q20 or Part IV Survey session.'}
                        {stageModeMeta?.updatedBy ? ` · Last updated by ${stageModeMeta.updatedBy}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 rounded-xl bg-[#F2F4F8] dark:bg-[#162856] border border-slate-200 dark:border-[#2A4078] p-1 shrink-0">
                      <button
                        type="button"
                        disabled={switchingStage}
                        onClick={() => void handleStageSwitch('pre')}
                        className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                          activeStage === 'pre'
                            ? 'bg-[#6D28D9] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-[#223972]'
                        }`}
                      >
                        {switchingStage && activeStage !== 'pre' && (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        )}
                        <span>Pre-Simulation</span>
                      </button>
                      <button
                        type="button"
                        disabled={switchingStage}
                        onClick={() => void handleStageSwitch('post')}
                        className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                          activeStage === 'post'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-[#223972]'
                        }`}
                      >
                        {switchingStage && activeStage !== 'post' && (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        )}
                        <span>Post-Simulation</span>
                      </button>
                    </div>
                  </div>

                  {/* Bulk Auto-Fill Remaining Post-Sim Participants (Super Admin Only) */}
                  {isSuperAdmin && (
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-950 dark:text-white">
                          <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Cohort-Aligned Fill for Remaining Post-Sim Participants</span>
                          <span className="rounded-md bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-[10.5px] font-bold text-amber-800 dark:text-amber-200">
                            Super Admin
                          </span>
                          <span className="font-mono-tabular rounded-md bg-violet-100 dark:bg-violet-500/20 px-2 py-0.5 text-[11px] font-bold text-[#6D28D9] dark:text-violet-200">
                            {totalPreOnlyCount} pending
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Uses a bell curve calibrated to existing completed participants&apos; Q1–Q20 accuracy, common wrong choices, and survey means—while ensuring each participant&apos;s Post-Sim score is strictly higher than their Pre-Sim score (or 100% if Pre-Sim is already 100%).
                        </p>
                        <p className="text-[11px] font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
                          {cohortProfile.sampleSize > 0
                            ? `Calibrated from ${cohortProfile.sampleSize} completed record${cohortProfile.sampleSize === 1 ? '' : 's'} · Post Mean ${cohortProfile.meanPostPercent}% (±${cohortProfile.stdPostPercent}%) · Avg Gain +${cohortProfile.meanGainCorrect.toFixed(1)} items · Survey Mean ${cohortProfile.meanSurveyRating.toFixed(2)}/5`
                            : 'No completed records yet · Using default tight bell curve centered ~83%'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          <span>Survey Distribution:</span>
                          <select
                            aria-label="Part IV Survey distribution mode"
                            value={bulkFillSurveyMode}
                            disabled={bulkFilling}
                            onChange={(e) =>
                              setBulkFillSurveyMode(e.target.value as SurveyFillMode)
                            }
                            className="rounded-lg border border-slate-300 dark:border-[#2A4078] bg-[#F8FAFC] dark:bg-[#162856] px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-white focus:border-[#6D28D9] focus:outline-none"
                          >
                            <option value="aligned">Cohort-Aligned Bell Curve</option>
                            <option value="3-5">3–5 (Neutral–Strongly Agree)</option>
                            <option value="4-5">4–5 (Agree–Strongly Agree)</option>
                            <option value="1-5">1–5 (Full Random)</option>
                          </select>
                        </label>

                        {totalPreOnlyCount > 0 && !bulkFillConfirming && (
                          <button
                            type="button"
                            disabled={bulkFilling}
                            onClick={() => {
                              setBulkFillError(null);
                              setBulkFillConfirming(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                          >
                            {bulkFilling ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {bulkFilling && bulkFillProgress
                                ? `Filling ${bulkFillProgress.done}/${bulkFillProgress.total}…`
                                : `Auto-Fill ${totalPreOnlyCount} Pending`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {bulkFillConfirming && !bulkFilling && (
                      <div className="rounded-xl border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs font-semibold text-amber-950 dark:text-amber-100">
                          Confirm: Fill cohort-aligned Post-Sim + Survey for {totalPreOnlyCount} active pending participant{totalPreOnlyCount === 1 ? '' : 's'} (bell curve calibrated to {cohortProfile.sampleSize} completed record{cohortProfile.sampleSize === 1 ? '' : 's'}, every Post score &gt; Pre score)?
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setBulkFillConfirming(false)}
                            className="rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleBulkRandomizeRemainingPostSim()}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white transition-colors"
                          >
                            Confirm &amp; Fill Now
                          </button>
                        </div>
                      </div>
                    )}

                    {bulkFilling && bulkFillProgress && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <span>Writing randomized Post-Sim &amp; Survey records to Firestore…</span>
                          <span className="font-mono-tabular">
                            {bulkFillProgress.done} / {bulkFillProgress.total}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-[#162856] overflow-hidden">
                          <div
                            style={{
                              transform: `scaleX(${
                                bulkFillProgress.total > 0
                                  ? bulkFillProgress.done / bulkFillProgress.total
                                  : 0
                              })`,
                            }}
                            className="h-full w-full origin-left rounded-full bg-emerald-600 transition-transform"
                          />
                        </div>
                      </div>
                    )}

                    {bulkFillError && (
                      <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                        {bulkFillError}
                      </div>
                    )}
                  </div>
                  )}

                  {/* Cohort-Aligned Synthetic Participant Creator (Super Admin Only: 1-20, Filipino Short Names, Balanced Sections) */}
                  {isSuperAdmin && (
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-5 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-950 dark:text-white">
                          <UserPlus className="w-4 h-4 text-[#6D28D9] dark:text-violet-300 shrink-0" />
                          <span>Create Cohort-Aligned Participants (1–20)</span>
                          <span className="rounded-md bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-[10.5px] font-bold text-amber-800 dark:text-amber-200">
                            Super Admin
                          </span>
                          <span className="font-mono-tabular rounded-md bg-violet-100 dark:bg-violet-500/20 px-2 py-0.5 text-[11px] font-bold text-[#6D28D9] dark:text-violet-200">
                            Sections {sectionBalanceSummary.min}–{sectionBalanceSummary.max} each
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Generates new participants using everyday Filipino short names (e.g. Clarisse M., Aldrin R., Cheska), fills sections with the fewest records first to balance counts, and calibrates age, gender, Pre-Sim, Post-Sim, and Part IV Survey answers closely to existing data.
                        </p>
                        <p className="text-[11px] font-mono-tabular font-semibold text-[#6D28D9] dark:text-violet-300">
                          {cohortProfile.ageSampleSize > 0
                            ? `Age ${cohortProfile.meanAge.toFixed(1)} yrs (range ${cohortProfile.minAge}–${cohortProfile.maxAge}) · Pre Mean ${cohortProfile.meanPrePercent}% · Post Mean ${cohortProfile.meanPostPercent}% · Survey Mean ${cohortProfile.meanSurveyRating.toFixed(2)}/5`
                            : `Default college profile (Age ${cohortProfile.minAge}–${cohortProfile.maxAge}, Pre ~${cohortProfile.meanPrePercent}%, Post ~${cohortProfile.meanPostPercent}%)`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="inline-flex items-center rounded-xl border border-slate-300 dark:border-[#2A4078] bg-[#F8FAFC] dark:bg-[#162856] p-0.5">
                          <button
                            type="button"
                            aria-label="Decrease participant count"
                            disabled={creatingParticipants || createCount <= 1}
                            onClick={() => {
                              setCreatePlannedSections(null);
                              setCreateCount((c) => Math.max(1, c - 1));
                            }}
                            className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#223972] disabled:opacity-40"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            aria-label="Number of participants to create (1 to 20)"
                            min={1}
                            max={20}
                            disabled={creatingParticipants}
                            value={createCount}
                            onChange={(e) => {
                              setCreatePlannedSections(null);
                              const raw = Number(e.target.value);
                              if (!Number.isFinite(raw)) return;
                              setCreateCount(Math.min(20, Math.max(1, Math.round(raw))));
                            }}
                            className="w-11 bg-transparent text-center font-mono-tabular text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Increase participant count"
                            disabled={creatingParticipants || createCount >= 20}
                            onClick={() => {
                              setCreatePlannedSections(null);
                              setCreateCount((c) => Math.min(20, c + 1));
                            }}
                            className="h-7 w-7 flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#223972] disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {!createPlannedSections && (
                          <button
                            type="button"
                            disabled={creatingParticipants}
                            onClick={handleOpenCreateConfirm}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                          >
                            {creatingParticipants ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <UserPlus className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {creatingParticipants && createProgress
                                ? `Creating ${createProgress.done}/${createProgress.total}…`
                                : `Create ${createCount} Participant${createCount === 1 ? '' : 's'}`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        <span>Section Balance:</span>
                        <select
                          aria-label="Section balance scope"
                          value={createSectionScope}
                          disabled={creatingParticipants}
                          onChange={(e) => {
                            setCreatePlannedSections(null);
                            setCreateSectionScope(e.target.value as 'all' | 'unlocked');
                          }}
                          className="rounded-lg border border-slate-300 dark:border-[#2A4078] bg-[#F8FAFC] dark:bg-[#162856] px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-white focus:border-[#6D28D9] focus:outline-none"
                        >
                          <option value="all">All {COURSE_SECTIONS.length} Sections (Equalize Cohort)</option>
                          <option value="unlocked">Unlocked Sections Only</option>
                        </select>
                      </label>

                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        <span>Completion:</span>
                        <select
                          aria-label="Participant completion stage"
                          value={createIncludePost ? 'completed' : 'pre_completed'}
                          disabled={creatingParticipants}
                          onChange={(e) => {
                            setCreatePlannedSections(null);
                            setCreateIncludePost(e.target.value === 'completed');
                          }}
                          className="rounded-lg border border-slate-300 dark:border-[#2A4078] bg-[#F8FAFC] dark:bg-[#162856] px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-white focus:border-[#6D28D9] focus:outline-none"
                        >
                          <option value="completed">Pre → Post + Part IV Survey</option>
                          <option value="pre_completed">Pre-Simulation Only</option>
                        </select>
                      </label>

                      {createIncludePost && (
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          <span>Survey:</span>
                          <select
                            aria-label="Survey distribution for created participants"
                            value={createSurveyMode}
                            disabled={creatingParticipants}
                            onChange={(e) => setCreateSurveyMode(e.target.value as SurveyFillMode)}
                            className="rounded-lg border border-slate-300 dark:border-[#2A4078] bg-[#F8FAFC] dark:bg-[#162856] px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-white focus:border-[#6D28D9] focus:outline-none"
                          >
                            <option value="aligned">Cohort-Aligned Bell Curve</option>
                            <option value="3-5">3–5 (Neutral–Strongly Agree)</option>
                            <option value="4-5">4–5 (Agree–Strongly Agree)</option>
                            <option value="1-5">1–5 (Full Random)</option>
                          </select>
                        </label>
                      )}
                    </div>

                    {createPlannedSections && !creatingParticipants && (
                      <div className="rounded-xl border border-violet-300 dark:border-violet-500/50 bg-violet-50 dark:bg-violet-950/35 px-4 py-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <p className="text-xs font-semibold text-violet-950 dark:text-violet-100">
                              Confirm: Create {createPlannedSections.length} new participant
                              {createPlannedSections.length === 1 ? '' : 's'} with short Filipino names, age {cohortProfile.minAge}–{cohortProfile.maxAge}, and calibrated {createIncludePost ? 'Pre → Post + Survey (Post > Pre)' : 'Pre-Sim'}?
                            </p>
                            <p className="text-[11px] font-mono-tabular text-violet-800 dark:text-violet-200">
                              Balanced section assignments:{' '}
                              {Array.from(
                                createPlannedSections.reduce((m, sec) => {
                                  m.set(sec, (m.get(sec) ?? 0) + 1);
                                  return m;
                                }, new Map<string, number>())
                              )
                                .sort(([a], [b]) => a.localeCompare(b))
                                .map(([sec, n]) => `${sec} (+${n})`)
                                .join(' · ')}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setCreatePlannedSections(null)}
                              className="rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCreateSyntheticParticipants()}
                              className="rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] px-3.5 py-1.5 text-xs font-bold text-white transition-colors"
                            >
                              Confirm &amp; Create {createPlannedSections.length}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {creatingParticipants && createProgress && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[#6D28D9] dark:text-violet-300">
                          <span>Creating cohort-aligned participants in Firestore…</span>
                          <span className="font-mono-tabular">
                            {createProgress.done} / {createProgress.total}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-[#162856] overflow-hidden">
                          <div
                            style={{
                              transform: `scaleX(${
                                createProgress.total > 0
                                  ? createProgress.done / createProgress.total
                                  : 0
                              })`,
                            }}
                            className="h-full w-full origin-left rounded-full bg-[#6D28D9] transition-transform"
                          />
                        </div>
                      </div>
                    )}

                    {createError && (
                      <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                        {createError}
                      </div>
                    )}
                  </div>
                  )}

                  {/* Demographics Section Locks */}
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-white">
                          <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>Section Locks (Demographics)</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {lockedSections.length === 0
                            ? `All ${COURSE_SECTIONS.length} sections open · Click any finished section below to disable it on registration.`
                            : `${lockedSections.length} of ${COURSE_SECTIONS.length} sections currently locked in Demographics.`}
                        </p>
                      </div>
                      {lockedSections.length > 0 && (
                        <button
                          type="button"
                          disabled={savingSectionLocks}
                          onClick={() => void handleUnlockAllSections()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E346E] disabled:opacity-60 transition-colors whitespace-nowrap"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unlock All</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                      {COURSE_SECTIONS.map((sec) => {
                        const isLocked = lockedSectionSet.has(sec);
                        const count = activeCountBySection.get(sec) ?? 0;
                        return (
                          <button
                            key={sec}
                            type="button"
                            disabled={savingSectionLocks}
                            onClick={() => void handleToggleSectionLock(sec)}
                            title={
                              isLocked
                                ? `Unlock ${sec} so participants can select it`
                                : `Lock ${sec} as finished`
                            }
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                              isLocked
                                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                                : 'bg-[#F8FAFC] dark:bg-[#162856] border-slate-200 dark:border-[#2A4078] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E346E]'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              {isLocked ? (
                                <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="font-mono-tabular truncate">{sec}</span>
                            </span>
                            <span
                              className={`text-[11px] font-mono-tabular shrink-0 ${
                                isLocked
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Recent Log History Preview */}
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                          Latest Activity Log
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Real-time entry and Survey completion milestones across all participants.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('logs')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] whitespace-nowrap"
                      >
                        <Activity className="w-3.5 h-3.5 text-[#6D28D9] dark:text-violet-300" />
                        <span>Open Full Log History</span>
                      </button>
                    </div>

                    {activityLogs.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                        No live activity logs recorded yet. New entries and Survey completions appear here instantly.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-[#1E3368] border border-slate-200 dark:border-[#2A4078] rounded-xl overflow-hidden">
                        {activityLogs.slice(0, 6).map((log) => {
                          const meta = EVENT_TYPE_META[log.eventType];
                          const matchedArchive =
                            (log.submissionId
                              ? recordsByKeyOrId.bySubId.get(log.submissionId)
                              : undefined) ??
                            (log.accountKey
                              ? recordsByKeyOrId.byAccountKey.get(log.accountKey)
                              : undefined);
                          const needsArchiveSave =
                            (log.eventType === 'completed_post_survey' ||
                              log.eventType === 'post_save_failed') &&
                            matchedArchive?.stageStatus !== 'completed';
                          return (
                            <div
                              key={log.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs bg-white dark:bg-[#0D1B3E]"
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap ${meta.badgeClass}`}
                                >
                                  {meta.shortLabel}
                                </span>
                                {needsArchiveSave && (
                                  <span className="inline-flex items-center rounded-md border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-200 whitespace-nowrap">
                                    Unsaved in Archive
                                  </span>
                                )}
                                <span className="font-semibold text-slate-900 dark:text-white truncate">
                                  {log.name}
                                </span>
                                {log.participant && (
                                  <span className="font-mono-tabular text-[11px] font-bold text-[#6D28D9] dark:text-violet-300">
                                    {log.participant}
                                  </span>
                                )}
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {log.section}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                                <span className="hidden sm:inline text-slate-600 dark:text-slate-300">
                                  {log.detail}
                                </span>
                                <span className="font-mono-tabular">
                                  {formatLogTimestamp(log.createdAtMs)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 2: PARTICIPANTS & ARCHIVE ─────────────────────────────────────── */}
            {activeTab === 'participants' && (
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[340px_1fr] overflow-y-auto lg:overflow-hidden">
                {/* Master List */}
                <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#2A4078] bg-white dark:bg-[#0D1B3E] flex flex-col min-h-0 max-h-[420px] lg:max-h-none shrink-0">
                  <div className="p-3 border-b border-slate-200 dark:border-[#2A4078] space-y-2">
                    <div className="flex gap-1.5">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search code, name, section…"
                          className="w-full rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#1C3268] focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                        />
                      </div>
                      <select
                        aria-label="Filter by course and section"
                        value={sectionFilter}
                        onChange={(e) => setSectionFilter(e.target.value)}
                        className="rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] px-2 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-white focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none shrink-0 max-w-[120px]"
                      >
                        <option value="all">All Sections</option>
                        {COURSE_SECTIONS.map((sec) => (
                          <option key={sec} value={sec}>
                            {sec}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#162856] border border-slate-200 dark:border-[#2A4078] text-[11px] font-semibold">
                      {(
                        [
                          ['all', `All (${records.length})`],
                          ['active', `Active (${activeCount})`],
                          ['archived', `Archived (${archivedCount})`],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStatusFilter(key)}
                          className={`rounded-md py-1 px-1 transition-colors whitespace-nowrap ${
                            statusFilter === key
                              ? 'bg-white dark:bg-[#253B73] text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#162856] border border-slate-200 dark:border-[#2A4078] text-[10.5px] font-semibold">
                      {(
                        [
                          ['all', `All Stages (${stageCounts.all})`],
                          ['pre_only', `Pre Only (${stageCounts.preOnly})`],
                          ['completed', `Pre+Post (${stageCounts.completed})`],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStageFilter(key)}
                          className={`rounded-md py-1 px-1 transition-colors whitespace-nowrap ${
                            stageFilter === key
                              ? key === 'completed'
                                ? 'bg-emerald-600 text-white'
                                : key === 'pre_only'
                                  ? 'bg-[#6D28D9] text-white'
                                  : 'bg-white dark:bg-[#253B73] text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        Sort Order
                      </span>
                      <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#162856] border border-slate-200 dark:border-[#2A4078] p-0.5 font-semibold">
                        <button
                          type="button"
                          onClick={() => setSortMode('updated')}
                          className={`rounded-md px-2 py-0.5 transition-colors whitespace-nowrap ${
                            sortMode === 'updated'
                              ? 'bg-white dark:bg-[#253B73] text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          Latest Activity
                        </button>
                        <button
                          type="button"
                          onClick={() => setSortMode('created')}
                          className={`rounded-md px-2 py-0.5 transition-colors whitespace-nowrap ${
                            sortMode === 'created'
                              ? 'bg-white dark:bg-[#253B73] text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          Registered Date
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-slate-100 dark:divide-[#1E3368]">
                    {loadingRecords ? (
                      <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-300 flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Loading archived sessions…</span>
                      </div>
                    ) : recordsError ? (
                      <div className="p-4 text-xs text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 m-3 rounded-lg border border-rose-200 dark:border-rose-500/40 break-words">
                        {recordsError}
                      </div>
                    ) : filteredRecords.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        No session records match this filter.
                      </div>
                    ) : (
                      filteredRecords.map((rec) => {
                        const active = selectedRecord?.id === rec.id;
                        const isPreOnly = rec.stageStatus === 'pre_completed';
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => {
                              setSelectedId(rec.id);
                              setEditing(false);
                              setRestoringPostSim(false);
                            }}
                            className={`w-full text-left px-4 py-3 transition-colors ${
                              active
                                ? 'bg-violet-50/90 dark:bg-[#162856] ring-1 ring-inset ring-[#6D28D9]/35 dark:ring-violet-400/40'
                                : 'hover:bg-slate-50 dark:hover:bg-[#13234E]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-mono-tabular text-xs font-bold text-[#6D28D9] dark:text-violet-300">
                                {rec.participant}
                              </span>
                              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold">
                                <span
                                  className={
                                    isPreOnly
                                      ? 'text-[#6D28D9] dark:text-violet-300'
                                      : 'text-emerald-700 dark:text-emerald-300'
                                  }
                                >
                                  {isPreOnly ? 'Pre Only' : 'Pre+Post Done'}
                                </span>
                                {rec.archiveStatus === 'archived' && (
                                  <span className="text-amber-700 dark:text-amber-300">
                                    · Archived
                                  </span>
                                )}
                              </div>
                            </div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {rec.demographics.name || 'Anonymous'} · {rec.demographics.section}
                            </p>
                            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              <span className="font-mono-tabular">
                                {isPreOnly
                                  ? `Pre ${calculatePreScorePercent(rec.preAnswers)}% · Post Pending`
                                  : `Pre ${calculatePreScorePercent(rec.preAnswers)}% · Post ${calculatePostScorePercent(rec.answers)}%${
                                      (rec.surveyResponses?.length ?? 0) > 0
                                        ? ` · Survey ${calculatePart4Mean(rec.surveyResponses)?.toFixed(2)}`
                                        : ''
                                    }`}
                              </span>
                              <span className="font-mono-tabular">
                                {new Date(
                                  sortMode === 'updated' ? rec.updatedAtMs : rec.createdAtMs
                                ).toLocaleDateString()}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </aside>

                {/* Detail Inspector */}
                <main className="flex-1 lg:overflow-y-auto studio-scroll p-4 sm:p-6">
                  <div className="space-y-5 max-w-5xl mx-auto">
                    {!selectedRecord ? (
                      <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-8 flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
                        <FileCode2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-3" />
                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                          No Participant Record Selected
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                          Select a participant on the left to inspect answers, edit details, archive, or restore missing Post-Sim data.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-5">
                        {/* Record Action Header */}
                        <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tabular text-lg font-bold text-[#6D28D9] dark:text-violet-300">
                                {selectedRecord.participant}
                              </span>
                              <span className="text-base font-bold text-slate-950 dark:text-white">
                                {selectedRecord.demographics.name || 'Unnamed'}
                              </span>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span
                                className={`text-xs font-bold uppercase ${
                                  selectedRecord.stageStatus === 'pre_completed'
                                    ? 'text-[#6D28D9] dark:text-violet-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {selectedRecord.stageStatus === 'pre_completed'
                                  ? 'Pre-Sim Only'
                                  : 'Pre + Post Done'}
                              </span>
                              {selectedRecord.archiveStatus === 'archived' && (
                                <span className="rounded-md bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold uppercase text-amber-800 dark:text-amber-300">
                                  Archived
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {selectedRecord.demographics.section} · Age {selectedRecord.demographics.age} ·{' '}
                              {formatGenderDisplay(
                                selectedRecord.demographics.gender,
                                selectedRecord.demographics.genderOther
                              )}{' '}
                              · Recorded {new Date(selectedRecord.createdAtMs).toLocaleString()}
                              {selectedRecord.editedBy
                                ? ` · Edited by ${selectedRecord.editedBy}`
                                : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleToggleArchiveStatus}
                              disabled={savingEdit}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
                            >
                              {selectedRecord.archiveStatus === 'active' ? (
                                <>
                                  <Archive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                  <span>Archive</span>
                                </>
                              ) : (
                                <>
                                  <ArchiveRestore className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  <span>Unarchive</span>
                                </>
                              )}
                            </button>

                            {selectedRecord.stageStatus === 'pre_completed' && (
                              <button
                                type="button"
                                onClick={handleOpenRestorePostSim}
                                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  restoringPostSim
                                    ? 'border-emerald-700 bg-emerald-700 text-white'
                                    : 'border-emerald-300 dark:border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                }`}
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>
                                  {restoringPostSim ? 'Close Restore' : 'Restore Post-Sim'}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setRestoringPostSim(false);
                                setEditing((v) => !v);
                                setEditError(null);
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                                editing
                                  ? 'border-slate-900 dark:border-violet-500 bg-slate-900 dark:bg-[#6D28D9] text-white'
                                  : 'border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E]'
                              }`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{editing ? 'Close Editor' : 'Edit Record'}</span>
                            </button>
                          </div>
                        </div>

                        {editError && (
                          <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
                            {editError}
                          </div>
                        )}

                        {/* Score Summary Strip */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-3.5">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                              Pre-Sim Score
                            </span>
                            <p className="font-mono-tabular text-xl font-bold text-[#6D28D9] dark:text-violet-300 mt-0.5">
                              {calculatePreScorePercent(selectedRecord.preAnswers)}%
                            </p>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {selectedRecord.preAnswers.length}/20 ·{' '}
                              {formatDuration(selectedRecord.preDurationMs)}
                            </span>
                          </div>

                          <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-3.5">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                              Post-Sim Score
                            </span>
                            <p className="font-mono-tabular text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                              {selectedRecord.answers.length > 0
                                ? `${calculatePostScorePercent(selectedRecord.answers)}%`
                                : 'Pending'}
                            </p>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {selectedRecord.answers.length}/20 ·{' '}
                              {formatDuration(selectedRecord.durationMs)}
                            </span>
                          </div>

                          <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-3.5">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                              Part IV Survey Mean
                            </span>
                            <p className="font-mono-tabular text-xl font-bold text-slate-950 dark:text-white mt-0.5">
                              {(selectedRecord.surveyResponses?.length ?? 0) > 0
                                ? (calculatePart4Mean(selectedRecord.surveyResponses) ?? 0).toFixed(2)
                                : '—'}
                            </p>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {selectedRecord.surveyResponses?.length ?? 0}/20 items rated
                            </span>
                          </div>

                          <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-3.5">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                              Gain (Post − Pre)
                            </span>
                            {selectedRecord.answers.length > 0 ? (
                              (() => {
                                const diff =
                                  calculatePostScorePercent(selectedRecord.answers) -
                                  calculatePreScorePercent(selectedRecord.preAnswers);
                                return (
                                  <>
                                    <p
                                      className={`font-mono-tabular text-xl font-bold mt-0.5 ${
                                        diff > 0
                                          ? 'text-emerald-700 dark:text-emerald-300'
                                          : diff < 0
                                            ? 'text-amber-700 dark:text-amber-300'
                                            : 'text-slate-900 dark:text-white'
                                      }`}
                                    >
                                      {diff > 0 ? `+${diff}%` : `${diff}%`}
                                    </p>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                      Percentage points
                                    </span>
                                  </>
                                );
                              })()
                            ) : (
                              <>
                                <p className="font-mono-tabular text-xl font-bold text-slate-400 mt-0.5">
                                  —
                                </p>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Post pending
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Restore Post-Sim Form */}
                        {restoringPostSim && selectedRecord.stageStatus === 'pre_completed' && (
                          <form
                            onSubmit={handleSaveRestoredPostSim}
                            className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-emerald-200 dark:border-emerald-500/40 p-5 space-y-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                  Restore Lost Post-Simulation &amp; Part IV Survey (
                                  {selectedRecord.demographics.name})
                                </h3>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  Pick a target score preset or adjust each question and survey rating below, then save to complete this record.
                                </p>
                              </div>
                              <span className="rounded-lg bg-emerald-100 dark:bg-emerald-500/20 px-2.5 py-1 font-mono-tabular text-xs font-bold text-emerald-800 dark:text-emerald-200">
                                Post-Sim: {calculatePostScorePercent(restoreAnswers)}% (
                                {
                                  restoreAnswers.filter(
                                    (a) => a.selectedOption === correctOptionLookup.get(a.questionId)
                                  ).length
                                }
                                /20)
                              </span>
                            </div>

                            {restoreError && (
                              <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                                {restoreError}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mr-1">
                                Score Preset:
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRestoreAnswers(
                                    generateCohortAlignedPostAnswers(
                                      selectedRecord.preAnswers,
                                      cohortProfile
                                    ).answers
                                  )
                                }
                                className="rounded-lg border border-emerald-300 dark:border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                              >
                                Cohort Bell (&gt; Pre {calculatePreScorePercent(selectedRecord.preAnswers)}%)
                              </button>
                              {[100, 95, 90, 85, 80, 75].map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => setRestoreAnswers(buildRestorePostAnswers(pct))}
                                  className="rounded-lg border border-slate-300 dark:border-[#2A4078] bg-slate-50 dark:bg-[#162856] px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:border-emerald-300"
                                >
                                  {pct}% ({Math.round((pct / 100) * 20)}/20)
                                </button>
                              ))}
                            </div>

                            <div>
                              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                                Post-Simulation Answers (20 Items)
                              </p>
                              <div className="max-h-56 overflow-y-auto studio-scroll rounded-xl border border-slate-200 dark:border-[#2A4078] divide-y divide-slate-100 dark:divide-[#1E3368]">
                                {restoreAnswers.map((ans, idx) => {
                                  const opts = questionLookup.get(ans.questionId);
                                  const correctOpt = correctOptionLookup.get(ans.questionId);
                                  const isRight = ans.selectedOption === correctOpt;
                                  return (
                                    <div
                                      key={ans.questionId}
                                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 text-xs bg-slate-50/50 dark:bg-[#162856]"
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                          <span className="font-semibold text-slate-900 dark:text-white">
                                            #{idx + 1} · {ans.roomName} · {ans.patientName}
                                          </span>
                                          <span
                                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                              isRight
                                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                                                : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200'
                                            }`}
                                          >
                                            {isRight ? 'Correct' : `Wrong (Key: ${correctOpt})`}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                          {ans.selectedText}
                                        </p>
                                      </div>
                                      <select
                                        value={ans.selectedOption}
                                        onChange={(e) => {
                                          const letter = e.target.value as OptionLetter;
                                          const updatedText = opts?.[letter] ?? ans.selectedText;
                                          setRestoreAnswers((prev) =>
                                            prev.map((item, i) =>
                                              i === idx
                                                ? {
                                                    ...item,
                                                    selectedOption: letter,
                                                    selectedText: updatedText,
                                                  }
                                                : item
                                            )
                                          );
                                        }}
                                        className="rounded-lg border border-slate-300 dark:border-[#365196] bg-white dark:bg-[#253B73] px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-violet-200 shrink-0"
                                      >
                                        {(['A', 'B', 'C', 'D'] as OptionLetter[]).map((opt) => (
                                          <option key={opt} value={opt}>
                                            Option {opt} {opt === correctOpt ? '(Correct)' : ''}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                  Part IV Survey Ratings (20 Items · Mean{' '}
                                  {(calculatePart4Mean(restoreSurvey) ?? 3).toFixed(2)})
                                </p>
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                    Fill All:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRestoreSurvey(
                                        generateCohortAlignedSurveyResponses(
                                          'aligned',
                                          cohortProfile
                                        )
                                      )
                                    }
                                    className="rounded border border-emerald-300 dark:border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100"
                                  >
                                    Cohort Bell
                                  </button>
                                  {([5, 4, 3, 2, 1] as LikertScore[]).map((scoreVal) => (
                                    <button
                                      key={scoreVal}
                                      type="button"
                                      onClick={() =>
                                        setRestoreSurvey(buildRestoreSurveyResponses(scoreVal))
                                      }
                                      className="rounded border border-slate-300 dark:border-[#2A4078] bg-slate-50 dark:bg-[#162856] px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:text-slate-100 hover:bg-violet-50 dark:hover:bg-violet-950/50"
                                    >
                                      {scoreVal} ({LIKERT_LABELS[scoreVal].split(' ')[0]})
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div className="max-h-48 overflow-y-auto studio-scroll rounded-xl border border-slate-200 dark:border-[#2A4078] divide-y divide-slate-100 dark:divide-[#1E3368]">
                                {restoreSurvey.map((item, idx) => (
                                  <div
                                    key={item.questionId}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-1.5 text-xs bg-slate-50/50 dark:bg-[#162856]"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-semibold text-slate-900 dark:text-white">
                                        #{item.itemNumber} · {item.sectionId}
                                      </span>
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                        {surveyQuestionLookup.get(item.questionId) ??
                                          item.sectionTitle}
                                      </p>
                                    </div>
                                    <select
                                      value={item.rating}
                                      onChange={(e) => {
                                        const rating = Number(e.target.value) as LikertScore;
                                        setRestoreSurvey((prev) =>
                                          prev.map((entry, i) =>
                                            i === idx
                                              ? {
                                                  ...entry,
                                                  rating,
                                                  ratingLabel: LIKERT_LABELS[rating],
                                                }
                                              : entry
                                          )
                                        );
                                      }}
                                      className="rounded-lg border border-slate-300 dark:border-[#365196] bg-white dark:bg-[#253B73] px-2 py-1 text-xs font-semibold text-[#6D28D9] dark:text-violet-200 shrink-0"
                                    >
                                      {LIKERT_SCALE_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.value} — {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                Recovery Audit Note
                              </label>
                              <input
                                type="text"
                                maxLength={1000}
                                value={restoreNotes}
                                onChange={(e) => setRestoreNotes(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                              />
                            </div>

                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setRestoringPostSim(false)}
                                className="rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E346E]"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={savingRestore}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                              >
                                {savingRestore ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Save className="w-3.5 h-3.5" />
                                )}
                                <span>Save Restored Post-Sim + Survey</span>
                              </button>
                            </div>
                          </form>
                        )}

                        {/* Edit Form */}
                        {editing && (
                          <form
                            onSubmit={handleSaveEdit}
                            className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-violet-200 dark:border-[#2A4078] p-5 space-y-4"
                          >
                            <div className="flex items-center justify-between">
                              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                Edit Archived Session Record
                              </h3>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Deletion disabled by archive policy
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  Participant Name
                                </label>
                                <input
                                  type="text"
                                  value={draftName}
                                  maxLength={80}
                                  required
                                  onChange={(e) => setDraftName(e.target.value)}
                                  placeholder="Enter participant name"
                                  className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  Age (7–99)
                                </label>
                                <input
                                  type="number"
                                  min={7}
                                  max={99}
                                  value={draftAge}
                                  onChange={(e) => setDraftAge(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white font-mono-tabular focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  Course &amp; Section
                                </label>
                                <select
                                  value={draftSection}
                                  onChange={(e) => setDraftSection(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                                >
                                  {draftSection &&
                                    !COURSE_SECTIONS.includes(
                                      draftSection as (typeof COURSE_SECTIONS)[number]
                                    ) && <option value={draftSection}>{draftSection}</option>}
                                  {COURSE_SECTIONS.map((item) => (
                                    <option key={item} value={item}>
                                      {item}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  Gender
                                </label>
                                <select
                                  value={draftGender}
                                  onChange={(e) => {
                                    const next = e.target.value as GenderOption;
                                    setDraftGender(next);
                                    if (next === 'female' || next === 'male') {
                                      setDraftCharacter(next);
                                    }
                                  }}
                                  className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                                >
                                  <option value="female">Female</option>
                                  <option value="male">Male</option>
                                  <option value="other">Other</option>
                                </select>
                              </div>

                              {draftGender === 'other' && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                    Other Gender (Specify)
                                  </label>
                                  <input
                                    type="text"
                                    value={draftGenderOther}
                                    maxLength={60}
                                    placeholder="Specify gender"
                                    onChange={(e) => setDraftGenderOther(e.target.value)}
                                    className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                                  />
                                </div>
                              )}

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  3D Avatar Model
                                </label>
                                <select
                                  value={draftCharacter}
                                  onChange={(e) => setDraftCharacter(e.target.value as AvatarGender)}
                                  className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                                >
                                  <option value="female">Female Model</option>
                                  <option value="male">Male Model</option>
                                </select>
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                  Archive Status
                                </label>
                                <select
                                  value={draftStatus}
                                  onChange={(e) => setDraftStatus(e.target.value as ArchiveStatus)}
                                  className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                                >
                                  <option value="active">Active</option>
                                  <option value="archived">Archived</option>
                                </select>
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                                Researcher / Admin Notes
                              </label>
                              <textarea
                                rows={2}
                                maxLength={1000}
                                value={draftNotes}
                                onChange={(e) => setDraftNotes(e.target.value)}
                                placeholder="Add notes for this archived record…"
                                className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
                              />
                            </div>

                            {draftPreAnswers.length > 0 && (
                              <div>
                                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
                                  Edit Pre-Simulation Answers ({draftPreAnswers.length})
                                </p>
                                <div className="max-h-52 overflow-y-auto studio-scroll rounded-xl border border-slate-200 dark:border-[#2A4078] divide-y divide-slate-100 dark:divide-[#1E3368]">
                                  {draftPreAnswers.map((ans, idx) => {
                                    const opts = preQuestionLookup.get(ans.questionId);
                                    return (
                                      <div
                                        key={ans.questionId}
                                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 text-xs bg-slate-50/50 dark:bg-[#162856]"
                                      >
                                        <div className="min-w-0">
                                          <span className="font-semibold text-slate-900 dark:text-white">
                                            Q{ans.itemNumber} · {ans.areaTitle}
                                          </span>
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                            {ans.selectedText}
                                          </p>
                                        </div>
                                        <select
                                          value={ans.selectedOption}
                                          onChange={(e) => {
                                            const letter = e.target.value as OptionLetter;
                                            const updatedText = opts?.[letter] ?? ans.selectedText;
                                            setDraftPreAnswers((prev) =>
                                              prev.map((item, i) =>
                                                i === idx
                                                  ? {
                                                      ...item,
                                                      selectedOption: letter,
                                                      selectedText: updatedText,
                                                    }
                                                  : item
                                              )
                                            );
                                          }}
                                          className="rounded-lg border border-slate-300 dark:border-[#365196] bg-white dark:bg-[#253B73] px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-violet-200 shrink-0"
                                        >
                                          {(['A', 'B', 'C', 'D'] as OptionLetter[]).map((opt) => (
                                            <option key={opt} value={opt}>
                                              Option {opt}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {draftAnswers.length > 0 && (
                              <div>
                                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
                                  Edit Post-Simulation Area Answers ({draftAnswers.length})
                                </p>
                                <div className="max-h-56 overflow-y-auto studio-scroll rounded-xl border border-slate-200 dark:border-[#2A4078] divide-y divide-slate-100 dark:divide-[#1E3368]">
                                  {draftAnswers.map((ans, idx) => {
                                    const opts = questionLookup.get(ans.questionId);
                                    return (
                                      <div
                                        key={ans.questionId}
                                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 text-xs bg-slate-50/50 dark:bg-[#162856]"
                                      >
                                        <div className="min-w-0">
                                          <span className="font-semibold text-slate-900 dark:text-white">
                                            {ans.roomName} · {ans.patientName}
                                          </span>
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                            {ans.selectedText}
                                          </p>
                                        </div>
                                        <select
                                          value={ans.selectedOption}
                                          onChange={(e) => {
                                            const letter = e.target.value as OptionLetter;
                                            const updatedText = opts?.[letter] ?? ans.selectedText;
                                            setDraftAnswers((prev) =>
                                              prev.map((item, i) =>
                                                i === idx
                                                  ? {
                                                      ...item,
                                                      selectedOption: letter,
                                                      selectedText: updatedText,
                                                    }
                                                  : item
                                              )
                                            );
                                          }}
                                          className="rounded-lg border border-slate-300 dark:border-[#365196] bg-white dark:bg-[#253B73] px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-violet-200 shrink-0"
                                        >
                                          {(['A', 'B', 'C', 'D'] as OptionLetter[]).map((opt) => (
                                            <option key={opt} value={opt}>
                                              Option {opt}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {draftSurveyResponses.length > 0 && (
                              <div>
                                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
                                  Edit Survey Questionnaire Ratings ({draftSurveyResponses.length})
                                </p>
                                <div className="max-h-56 overflow-y-auto studio-scroll rounded-xl border border-slate-200 dark:border-[#2A4078] divide-y divide-slate-100 dark:divide-[#1E3368]">
                                  {draftSurveyResponses.map((item, idx) => {
                                    const statementText =
                                      surveyQuestionLookup.get(item.questionId) ?? item.sectionTitle;
                                    return (
                                      <div
                                        key={item.questionId}
                                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 text-xs bg-slate-50/50 dark:bg-[#162856]"
                                      >
                                        <div className="min-w-0">
                                          <span className="font-semibold text-slate-900 dark:text-white">
                                            #{item.itemNumber} · {item.sectionId} ({item.sectionTitle})
                                          </span>
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                            {statementText}
                                          </p>
                                        </div>
                                        <select
                                          value={item.rating}
                                          onChange={(e) => {
                                            const rating = Number(e.target.value) as LikertScore;
                                            setDraftSurveyResponses((prev) =>
                                              prev.map((entry, i) =>
                                                i === idx
                                                  ? {
                                                      ...entry,
                                                      rating,
                                                      ratingLabel: LIKERT_LABELS[rating],
                                                    }
                                                  : entry
                                              )
                                            );
                                          }}
                                          className="rounded-lg border border-slate-300 dark:border-[#365196] bg-white dark:bg-[#253B73] px-2.5 py-1.5 text-xs font-semibold text-[#6D28D9] dark:text-violet-200 shrink-0"
                                        >
                                          {LIKERT_SCALE_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                              {opt.value} — {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditing(false)}
                                className="rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E346E]"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={savingEdit}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60"
                              >
                                {savingEdit ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Save className="w-3.5 h-3.5" />
                                )}
                                <span>Save Changes</span>
                              </button>
                            </div>
                          </form>
                        )}

                        {/* Recorded Responses Viewer */}
                        {!editing && !restoringPostSim && (
                          <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                                Recorded Item Responses
                              </h3>
                              <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#162856] border border-slate-200 dark:border-[#2A4078] p-0.5 text-xs font-semibold">
                                <button
                                  type="button"
                                  onClick={() => setResponseViewTab('pre')}
                                  className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                                    responseViewTab === 'pre'
                                      ? 'bg-[#6D28D9] text-white'
                                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                                  }`}
                                >
                                  Pre ({selectedRecord.preAnswers.length})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setResponseViewTab('post')}
                                  className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                                    responseViewTab === 'post'
                                      ? 'bg-emerald-600 text-white'
                                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                                  }`}
                                >
                                  Post ({selectedRecord.answers.length})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setResponseViewTab('survey')}
                                  className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                                    responseViewTab === 'survey'
                                      ? 'bg-slate-900 dark:bg-[#253B73] text-white'
                                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                                  }`}
                                >
                                  Survey ({selectedRecord.surveyResponses?.length ?? 0})
                                </button>
                              </div>
                            </div>

                            <div className="max-h-56 overflow-y-auto studio-scroll rounded-xl border border-slate-200 dark:border-[#2A4078] divide-y divide-slate-100 dark:divide-[#1E3368] text-xs">
                              {responseViewTab === 'pre' ? (
                                selectedRecord.preAnswers.length > 0 ? (
                                  selectedRecord.preAnswers.map((ans) => (
                                    <div
                                      key={ans.questionId}
                                      className="flex items-center justify-between gap-3 px-3.5 py-2"
                                    >
                                      <span className="text-slate-700 dark:text-slate-200 truncate">
                                        Q{ans.itemNumber} · {ans.areaTitle} — {ans.selectedText}
                                      </span>
                                      <span className="font-mono-tabular font-bold text-[#6D28D9] dark:text-violet-300 shrink-0">
                                        {ans.selectedOption}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <p className="p-4 text-slate-500 dark:text-slate-400">
                                    No Pre-Simulation item responses stored on this record.
                                  </p>
                                )
                              ) : responseViewTab === 'post' ? (
                                selectedRecord.answers.length > 0 ? (
                                  selectedRecord.answers.map((ans, idx) => {
                                    const correctOpt = correctOptionLookup.get(ans.questionId);
                                    const isRight = ans.selectedOption === correctOpt;
                                    return (
                                      <div
                                        key={ans.questionId}
                                        className="flex items-center justify-between gap-3 px-3.5 py-2"
                                      >
                                        <span className="text-slate-700 dark:text-slate-200 truncate">
                                          #{idx + 1} · {ans.roomName} · {ans.patientName} —{' '}
                                          {ans.selectedText}
                                        </span>
                                        <span
                                          className={`font-mono-tabular font-bold shrink-0 ${
                                            isRight
                                              ? 'text-emerald-700 dark:text-emerald-300'
                                              : 'text-rose-700 dark:text-rose-300'
                                          }`}
                                        >
                                          {ans.selectedOption} {isRight ? '✓' : `(${correctOpt})`}
                                        </span>
                                      </div>
                                    );
                                  })
                                ) : (
                                  <p className="p-4 text-slate-500 dark:text-slate-400">
                                    Post-Simulation answers are not recorded yet.
                                  </p>
                                )
                              ) : (selectedRecord.surveyResponses?.length ?? 0) > 0 ? (
                                (selectedRecord.surveyResponses ?? []).map((item) => (
                                  <div
                                    key={item.questionId}
                                    className="flex items-center justify-between gap-3 px-3.5 py-2"
                                  >
                                    <span className="text-slate-700 dark:text-slate-200 truncate">
                                      #{item.itemNumber} · {item.sectionId} —{' '}
                                      {surveyQuestionLookup.get(item.questionId) ??
                                        item.sectionTitle}
                                    </span>
                                    <span className="font-mono-tabular font-bold text-[#6D28D9] dark:text-violet-300 shrink-0">
                                      {item.rating}/5 · {item.ratingLabel}
                                    </span>
                                  </div>
                                ))
                              ) : (
                                <p className="p-4 text-slate-500 dark:text-slate-400">
                                  Part IV Survey ratings are not recorded yet.
                                </p>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Per-Area Score & Automated System Feedback Breakdown */}
                        {(selectedRecord.preAnswers.length > 0 ||
                          selectedRecord.answers.length > 0) && (
                          <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                                Per-Area Scores &amp; System Feedback
                              </h3>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Areas 1–4 Automated Assessment Rubric
                              </span>
                            </div>
                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                              {(selectedRecord.answers.length > 0
                                ? calculateAreaFeedbackResults('post', selectedRecord.answers)
                                : calculateAreaFeedbackResults('pre', selectedRecord.preAnswers)
                              ).map((areaItem) => {
                                const preEquivalent =
                                  selectedRecord.answers.length > 0 &&
                                  selectedRecord.preAnswers.length > 0
                                    ? calculateAreaFeedbackResults(
                                        'pre',
                                        selectedRecord.preAnswers
                                      ).find((p) => p.roomId === areaItem.roomId)
                                    : null;
                                return (
                                  <div
                                    key={`${areaItem.stage}_${areaItem.roomId}`}
                                    className="space-y-1.5"
                                  >
                                    {preEquivalent && (
                                      <div className="flex items-center justify-between text-[11px] px-1 text-slate-500 dark:text-slate-300">
                                        <span className="font-semibold text-[#6D28D9] dark:text-violet-300">
                                          Pre-Test {areaItem.areaLabel}: {preEquivalent.percent}% (
                                          {preEquivalent.score}/5 · {preEquivalent.ratingLabel})
                                        </span>
                                        <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
                                          Δ {areaItem.percent - preEquivalent.percent >= 0 ? '+' : ''}
                                          {areaItem.percent - preEquivalent.percent}%
                                        </span>
                                      </div>
                                    )}
                                    <AreaFeedbackCard result={areaItem} compact />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </main>
              </div>
            )}

            {/* ── TAB 3: LOG HISTORY + LIVE UNFINISHED PROGRESS ────────────────────── */}
            {activeTab === 'logs' && (
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 sm:p-6">
                <div className="max-w-5xl mx-auto space-y-5">
                  {/* Unsaved Completed Sessions Ready for 1-Click Checkpoint Recovery */}
                  {unsavedCompletedCheckpoints.length > 0 && (
                    <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/40 p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0" />
                            <h3 className="text-sm font-bold text-rose-950 dark:text-rose-100">
                              Unsaved Completed Sessions Ready to Recover ({unsavedCompletedCheckpoints.length})
                            </h3>
                          </div>
                          <p className="text-xs text-rose-800/85 dark:text-rose-200/85 mt-0.5">
                            Participants below have all 20 Post-Simulation answers preserved in Cloud Progress, but their Archive record has not yet reached Pre + Post Completed. Click Recover to Archive to commit their exact responses immediately.
                          </p>
                        </div>
                      </div>

                      {checkpointRecoverError && (
                        <div className="rounded-xl border border-rose-300 dark:border-rose-500/50 bg-white/90 dark:bg-rose-950/60 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-200">
                          {checkpointRecoverError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {unsavedCompletedCheckpoints.map((item) => {
                          const postAnswers = flattenProgressPostAnswers(item);
                          const postScore = calculatePostScorePercent(postAnswers);
                          const { responses: previewSurvey, ratedCount } =
                            buildSurveyFromProgressRatings(item.part4Ratings);
                          const surveyMean = calculatePart4Mean(previewSurvey) ?? 3;
                          const matchedArchive =
                            (item.submissionId
                              ? recordsByKeyOrId.bySubId.get(item.submissionId)
                              : undefined) ?? recordsByKeyOrId.byAccountKey.get(item.accountKey);
                          const isBusy = recoveringCheckpointKey === item.accountKey;

                          return (
                            <div
                              key={item.accountKey}
                              className="rounded-xl bg-white dark:bg-[#0D1B3E] border border-rose-200 dark:border-rose-500/35 p-3.5 space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-950 dark:text-white truncate">
                                      {item.demographics.name || 'Unnamed'}
                                    </span>
                                    {item.participant && (
                                      <span className="font-mono-tabular text-[11px] font-bold text-[#6D28D9] dark:text-violet-300">
                                        {item.participant}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                    {item.demographics.section} · Post{' '}
                                    <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                                      {postScore}%
                                    </span>{' '}
                                    (20/20) · Survey {ratedCount}/20 rated ({surveyMean.toFixed(2)}/5)
                                  </p>
                                  <p className="text-[10.5px] text-rose-700 dark:text-rose-300 mt-0.5">
                                    {matchedArchive
                                      ? `Archive currently shows Pre Only (${matchedArchive.id})`
                                      : 'Missing from Archive table'}
                                  </p>
                                </div>
                                <span className="font-mono-tabular text-[10.5px] text-slate-500 dark:text-slate-400 shrink-0">
                                  {formatLogTimestamp(item.updatedAtMs)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-end gap-2">
                                {matchedArchive && (
                                  <button
                                    type="button"
                                    onClick={() => handleJumpToParticipantRecord(matchedArchive.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E]"
                                  >
                                    <span>Inspect Pre</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={Boolean(recoveringCheckpointKey)}
                                  onClick={() => void handleRecoverCheckpointToArchive(item)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <ArchiveRestore className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isBusy ? 'Recovering…' : 'Recover to Archive'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* System 1 Live Monitor: Participants Currently Answering Q1-Q20 / Survey */}
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                            Live In-Progress &amp; Unfinished Sessions ({inProgressSessions.length})
                          </h3>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Participants below have Q1–Q20 or Survey checkpoints saved in Cloud Progress and can continue by re-entering their name.
                        </p>
                      </div>
                    </div>

                    {progressError && (
                      <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-200">
                        {progressError}
                      </div>
                    )}

                    {inProgressSessions.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                        No unfinished Q1–Q20 or Survey sessions right now.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {inProgressSessions.map((item) => {
                          const isSurvey = item.stage === 'survey';
                          const flatAnsweredCount = flattenProgressPostAnswers(item).length || item.answeredCount;
                          const doneCount = isSurvey
                            ? Object.keys(item.part4Ratings ?? {}).length
                            : flatAnsweredCount;
                          const leftCount = Math.max(0, 20 - doneCount);
                          const stageTitle =
                            item.stage === 'pre'
                              ? 'Pre-Simulation Q1–Q20'
                              : item.stage === 'post'
                                ? 'Post-Simulation Q1–Q20'
                                : 'Part IV Survey';
                          const ratio = Math.min(1, doneCount / 20);
                          return (
                            <div
                              key={item.accountKey}
                              className="rounded-xl bg-[#F8FAFC] dark:bg-[#162856] border border-slate-200 dark:border-[#2A4078] p-3.5 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-950 dark:text-white truncate">
                                      {item.demographics.name || 'Unnamed'}
                                    </span>
                                    {item.participant && (
                                      <span className="font-mono-tabular text-[11px] font-bold text-[#6D28D9] dark:text-violet-300">
                                        {item.participant}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-300">
                                    {item.demographics.section} · {stageTitle}
                                  </p>
                                </div>
                                <span className="font-mono-tabular text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                                  {doneCount}/20 · {leftCount} left
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#0D1B3E] overflow-hidden">
                                <div
                                  style={{ transform: `scaleX(${ratio})` }}
                                  className="h-full w-full origin-left rounded-full bg-amber-500 dark:bg-amber-400 transition-transform"
                                />
                              </div>
                              <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400">
                                <span>Checkpoint saved for name-based resume</span>
                                <span className="font-mono-tabular">
                                  {formatLogTimestamp(item.updatedAtMs)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* System 2 Append-Only Activity Log History */}
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                          Activity Log History ({filteredLogs.length})
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Immutable milestone trail recorded at entry and submission—capturing Post-Sim &amp; Survey completion immediately.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative min-w-[200px]">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={logSearchQuery}
                            onChange={(e) => setLogSearchQuery(e.target.value)}
                            placeholder="Search name, code, section…"
                            className="w-full rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#1C3268] focus:border-[#6D28D9] focus:outline-none"
                          />
                        </div>
                        <select
                          aria-label="Filter activity log events"
                          value={logEventFilter}
                          onChange={(e) =>
                            setLogEventFilter(e.target.value as 'all' | ActivityLogEventType)
                          }
                          className="rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-white focus:border-[#6D28D9] focus:outline-none"
                        >
                          <option value="all">All Events ({activityLogs.length})</option>
                          <option value="entered_pre">Entered Pre-Sim</option>
                          <option value="completed_pre">Completed Pre-Sim</option>
                          <option value="entered_post">Entered Post-Sim</option>
                          <option value="entered_survey">Entered Survey</option>
                          <option value="completed_post_survey">Completed Survey + Post-Sim</option>
                          <option value="post_save_failed">Survey Done · Save Failed</option>
                        </select>
                      </div>
                    </div>

                    {logsError && (
                      <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-200">
                        {logsError}
                      </div>
                    )}

                    {loadingLogs ? (
                      <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-300">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Loading activity logs…</span>
                      </div>
                    ) : filteredLogs.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        No log entries match your current filter.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#2A4078]">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 dark:bg-[#162856] text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-300 border-b border-slate-200 dark:border-[#2A4078]">
                            <tr>
                              <th className="px-3.5 py-2.5 whitespace-nowrap">Timestamp</th>
                              <th className="px-3.5 py-2.5 whitespace-nowrap">Event</th>
                              <th className="px-3.5 py-2.5">Participant</th>
                              <th className="px-3.5 py-2.5 whitespace-nowrap">Section</th>
                              <th className="px-3.5 py-2.5">Summary</th>
                              <th className="px-3.5 py-2.5 whitespace-nowrap text-right">Archive</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-[#1E3368]">
                            {filteredLogs.map((log) => {
                              const meta = EVENT_TYPE_META[log.eventType];
                              const matchedArchive =
                                (log.submissionId
                                  ? recordsByKeyOrId.bySubId.get(log.submissionId)
                                  : undefined) ??
                                (log.accountKey
                                  ? recordsByKeyOrId.byAccountKey.get(log.accountKey)
                                  : undefined);
                              const checkpoint = log.accountKey
                                ? sessionProgressByAccountKey.get(log.accountKey)
                                : undefined;
                              const checkpointHas20Post = checkpoint
                                ? flattenProgressPostAnswers(checkpoint).length === 20
                                : false;
                              const checkpointRatedCount = checkpoint
                                ? Object.keys(checkpoint.part4Ratings ?? {}).length
                                : 0;
                              const needsPostArchiveSave =
                                (log.eventType === 'completed_post_survey' ||
                                  log.eventType === 'post_save_failed') &&
                                matchedArchive?.stageStatus !== 'completed';
                              const needsPreArchiveSave =
                                log.eventType === 'completed_pre' && !matchedArchive;
                              const isSurveyInProgress =
                                log.eventType === 'entered_survey' &&
                                matchedArchive?.stageStatus !== 'completed' &&
                                checkpointHas20Post;
                              const needsArchiveSave =
                                needsPostArchiveSave || needsPreArchiveSave;

                              return (
                                <tr
                                  key={log.id}
                                  className={`transition-colors ${
                                    needsArchiveSave
                                      ? 'bg-rose-50/45 dark:bg-rose-950/20 hover:bg-rose-50/80 dark:hover:bg-rose-950/35'
                                      : 'hover:bg-slate-50/80 dark:hover:bg-[#13234E]'
                                  }`}
                                >
                                  <td className="px-3.5 py-2.5 font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                    {formatLogTimestamp(log.createdAtMs)}
                                  </td>
                                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${meta.badgeClass}`}
                                    >
                                      {meta.label}
                                    </span>
                                  </td>
                                  <td className="px-3.5 py-2.5">
                                    <div className="font-semibold text-slate-900 dark:text-white">
                                      {log.name}
                                    </div>
                                    {log.participant && (
                                      <div className="font-mono-tabular text-[11px] font-bold text-[#6D28D9] dark:text-violet-300">
                                        {log.participant}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                    {log.section}
                                  </td>
                                  <td className="px-3.5 py-2.5 text-slate-700 dark:text-slate-200 max-w-xs">
                                    <div>{log.detail}</div>
                                    {(log.scorePercent >= 0 || log.surveyMean >= 0) && (
                                      <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                        {log.scorePercent >= 0 ? `Score ${log.scorePercent}%` : ''}
                                        {log.scorePercent >= 0 && log.surveyMean >= 0 ? ' · ' : ''}
                                        {log.surveyMean >= 0
                                          ? `Survey Mean ${log.surveyMean.toFixed(2)}/5`
                                          : ''}
                                      </div>
                                    )}
                                    {needsPostArchiveSave && (
                                      <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 mt-0.5">
                                        {matchedArchive
                                          ? 'Archive still Pre-Sim Only — Post-Sim not saved yet'
                                          : 'Not saved in Archive yet'}
                                      </div>
                                    )}
                                    {needsPreArchiveSave && (
                                      <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 mt-0.5">
                                        Pre-Sim record missing from Archive
                                      </div>
                                    )}
                                    {isSurveyInProgress && (
                                      <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                                        Post 20/20 · Survey {checkpointRatedCount}/20 rated (Not Submitted)
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center justify-end gap-1.5">
                                      {(needsPostArchiveSave || isSurveyInProgress) &&
                                        checkpoint &&
                                        checkpointHas20Post && (
                                          <button
                                            type="button"
                                            disabled={Boolean(recoveringCheckpointKey)}
                                            onClick={() => void handleRecoverCheckpointToArchive(checkpoint)}
                                            className={`inline-flex items-center gap-1 rounded-lg disabled:opacity-60 px-2.5 py-1 text-[11px] font-semibold text-white ${
                                              needsPostArchiveSave
                                                ? 'bg-[#6D28D9] hover:bg-[#5B21B6]'
                                                : 'bg-amber-600 hover:bg-amber-700'
                                            }`}
                                          >
                                            {recoveringCheckpointKey === checkpoint.accountKey ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              <ArchiveRestore className="w-3 h-3" />
                                            )}
                                            <span>
                                              {needsPostArchiveSave
                                                ? 'Recover to DB'
                                                : `Recover (${checkpointRatedCount}/20)`}
                                            </span>
                                          </button>
                                        )}
                                      {needsPostArchiveSave &&
                                        (!checkpoint || !checkpointHas20Post) &&
                                        matchedArchive && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleJumpToParticipantRecord(matchedArchive.id, true)
                                            }
                                            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                                          >
                                            <ArchiveRestore className="w-3 h-3" />
                                            <span>Restore Score</span>
                                          </button>
                                        )}
                                      {needsArchiveSave &&
                                        (!checkpoint || !checkpointHas20Post) &&
                                        !matchedArchive && (
                                          <span className="inline-flex items-center rounded-md border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 text-[10.5px] font-semibold text-rose-700 dark:text-rose-200">
                                            Missing from Archive
                                          </span>
                                        )}
                                      {matchedArchive ? (
                                        <button
                                          type="button"
                                          onClick={() => handleJumpToParticipantRecord(matchedArchive.id)}
                                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E]"
                                        >
                                          <span>Inspect</span>
                                          <ExternalLink className="w-3 h-3" />
                                        </button>
                                      ) : !needsArchiveSave ? (
                                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                          Log Only
                                        </span>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 4: EXPORTS & COHORT SHEET ────────────────────────────────────── */}
            {activeTab === 'exports' && (
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 sm:p-6">
                <div className="max-w-5xl mx-auto space-y-5">
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                        Export Active Research Cohort ({activeCount} Active · {archivedCount} Archived Excluded)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Downloads include demographics, right/wrong totals, area breakdown, Pre &amp; Post Q1–Q20 responses, and Part IV Survey ratings.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleDownloadXlsx}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Excel (.xlsx)</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadCsv}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Google Sheets (.csv)</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyCohortSvg}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
                      >
                        {copiedSvg ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedSvg ? 'Copied SVG' : 'Copy SVG'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadSvgFile(
                            cohortSvg,
                            `ethos-active-datasheet-${new Date().toISOString().slice(0, 10)}.svg`
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download SVG ({activeCount})</span>
                      </button>
                    </div>
                  </div>

                  {cohortSvgDataUri && (
                    <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                        Active Cohort Master Data Sheet Preview
                      </h4>
                      <div className="rounded-xl border border-slate-200 dark:border-[#2A4078] bg-slate-100 dark:bg-[#081330] p-2 overflow-x-auto">
                        <img
                          src={cohortSvgDataUri}
                          alt={`Master active cohort data sheet SVG covering ${activeCount} active participants`}
                          className="w-full min-w-[780px] h-auto rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
