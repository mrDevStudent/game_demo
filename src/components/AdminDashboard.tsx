import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  Download,
  Edit3,
  FileCode2,
  FileSpreadsheet,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Unlock,
  WifiOff,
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
  adminRecoverQueuedItem,
  AdminRecoveryResult,
  adminRestorePostSimulationForRecord,
  checkIsAdminUser,
  inspectArchiveRecordIssues,
  markCloudRecoveryResolved,
  reportPendingSyncItemToCloud,
  setActiveSimulationStage,
  setLockedSectionsConfig,
  signInAdminWithGoogle,
  signOutAdmin,
  SimulationModeMeta,
  subscribeArchiveRecords,
  subscribeSyncRecoveryQueue,
  subscribeToAuth,
  syncArchivedParticipantAccounts,
  SyncRecoveryRecord,
  toggleArchiveRecordStatus,
  updateArchiveRecord,
} from '../services/firebaseArchive';
import {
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
  SimulationStage,
} from '../types';
import {
  buildArchiveCohortSvg,
  downloadSvgFile,
} from '../utils/svgReport';
import {
  loadPendingSyncQueue,
  PendingSyncItem,
  removePendingSyncItem,
  updatePendingSyncItemError,
} from '../services/offlineSafetyNet';
import {
  buildArchiveCohortCsv,
  buildArchiveCohortXlsx,
  downloadCsvFile,
  downloadXlsxFile,
} from '../utils/spreadsheetExport';

interface AdminDashboardProps {
  open: boolean;
  activeStage: SimulationStage;
  lockedSections: string[];
  stageModeMeta?: SimulationModeMeta;
  pendingSyncCount?: number;
  onFlushPendingSync?: () => Promise<{
    syncedCount: number;
    remainingCount: number;
    lastError: string | null;
  }>;
  onPendingQueueChanged?: () => void;
  onClose: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  open,
  activeStage,
  lockedSections,
  stageModeMeta,
  pendingSyncCount = 0,
  onPendingQueueChanged,
  onClose,
}) => {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const [records, setRecords] = useState<QuestArchiveRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [recordsError, setRecordsError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ArchiveStatus>('all');
  const [stageFilter, setStageFilter] = useState<'all' | 'pre_only' | 'completed'>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<'updated' | 'created'>('updated');
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
  const [sectionLocksOpen, setSectionLocksOpen] = useState(true);
  const [localQueueItems, setLocalQueueItems] = useState<PendingSyncItem[]>([]);
  const [cloudRecoveryItems, setCloudRecoveryItems] = useState<SyncRecoveryRecord[]>([]);
  const [cloudRecoveryError, setCloudRecoveryError] = useState<string | null>(null);
  const [pushingToCloud, setPushingToCloud] = useState(false);
  const [flushingLocalQueue, setFlushingLocalQueue] = useState(false);
  const [localQueueStatus, setLocalQueueStatus] = useState<string | null>(null);
  const [recentSyncedItems, setRecentSyncedItems] = useState<AdminRecoveryResult[]>([]);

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
        const ok = await checkIsAdminUser(user);
        setIsAdmin(ok);
      } else {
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

  const reportedLocalRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open || !authReady || !isAdmin) return;
    setLocalQueueItems(loadPendingSyncQueue());
  }, [open, authReady, isAdmin, pendingSyncCount]);

  useEffect(() => {
    if (!open || !authReady || !isAdmin || localQueueItems.length === 0) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    let cancelled = false;
    const mirrorAll = async () => {
      for (const qItem of localQueueItems) {
        const sig = `${qItem.id}:${qItem.kind}:${qItem.lastError ?? ''}`;
        if (reportedLocalRef.current.has(sig)) continue;
        reportedLocalRef.current.add(sig);
        const res = await reportPendingSyncItemToCloud(qItem);
        if (!cancelled && !res.ok && res.error && res.error !== 'Device is offline.') {
          reportedLocalRef.current.delete(sig);
          setCloudRecoveryError(`Could not upload ${res.recoveryId} to shared queue: ${res.error}`);
        }
      }
    };
    void mirrorAll();
    return () => {
      cancelled = true;
    };
  }, [open, authReady, isAdmin, localQueueItems]);

  const autoResolvedCloudRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open || !authReady || !isAdmin || loadingRecords || records.length === 0) {
      return;
    }
    if (localQueueItems.length === 0 && cloudRecoveryItems.length === 0) {
      return;
    }

    const recordsById = new Map(records.map((r) => [r.id, r]));
    const confirmedLocal: PendingSyncItem[] = [];
    for (const qItem of localQueueItems) {
      const subId =
        qItem.kind === 'pre'
          ? qItem.payload.submissionId
          : qItem.account.submissionId || qItem.id;
      const match = recordsById.get(subId);
      if (match && (qItem.kind === 'pre' || match.stageStatus === 'completed')) {
        confirmedLocal.push(qItem);
      }
    }

    const confirmedCloud: SyncRecoveryRecord[] = [];
    for (const rec of cloudRecoveryItems) {
      if (autoResolvedCloudRef.current.has(rec.recoveryId)) continue;
      const match = recordsById.get(rec.submissionId);
      if (match && (rec.kind === 'pre' || match.stageStatus === 'completed')) {
        autoResolvedCloudRef.current.add(rec.recoveryId);
        confirmedCloud.push(rec);
      }
    }

    if (confirmedLocal.length === 0 && confirmedCloud.length === 0) return;

    for (const qItem of confirmedLocal) {
      removePendingSyncItem(qItem.id);
      const subId =
        qItem.kind === 'pre'
          ? qItem.payload.submissionId
          : qItem.account.submissionId || qItem.id;
      void markCloudRecoveryResolved(subId, qItem.kind, 'resolved', authUser?.email ?? undefined);
    }
    for (const rec of confirmedCloud) {
      void markCloudRecoveryResolved(
        rec.submissionId,
        rec.kind,
        'resolved',
        authUser?.email ?? undefined
      );
    }

    if (confirmedLocal.length > 0) {
      setLocalQueueItems(loadPendingSyncQueue());
      onPendingQueueChanged?.();
    }

    setRecentSyncedItems((prev) => {
      const seen = new Set(prev.map((r) => `${r.submissionId}:${r.kind}`));
      const additions: AdminRecoveryResult[] = [
        ...confirmedLocal.map((qItem) => ({
          outcome: 'already_saved' as const,
          submissionId:
            qItem.kind === 'pre' ? qItem.payload.submissionId : qItem.account.submissionId,
          participant:
            qItem.kind === 'pre'
              ? qItem.payload.participant
              : qItem.result.participant || qItem.account.participant,
          name:
            qItem.kind === 'pre'
              ? qItem.payload.demographics.name
              : qItem.account.demographics.name,
          kind: qItem.kind,
        })),
        ...confirmedCloud.map((rec) => ({
          outcome: 'already_saved' as const,
          submissionId: rec.submissionId,
          participant: rec.participant,
          name: rec.name,
          kind: rec.kind,
        })),
      ].filter((r) => !seen.has(`${r.submissionId}:${r.kind}`));
      return [...additions, ...prev].slice(0, 12);
    });
  }, [
    authReady,
    authUser?.email,
    cloudRecoveryItems,
    isAdmin,
    loadingRecords,
    localQueueItems,
    onPendingQueueChanged,
    open,
    records,
  ]);

  useEffect(() => {
    if (!open || !authReady || !isAdmin) return;
    setCloudRecoveryError(null);
    return subscribeSyncRecoveryQueue(
      (items) => {
        setCloudRecoveryItems(items);
      },
      (err) => {
        setCloudRecoveryError(err.message);
      }
    );
  }, [open, authReady, isAdmin]);

  useEffect(() => {
    if (!open || !authReady || !isAdmin) {
      return;
    }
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
    setEditError(null);
    setRestoringPostSim(false);
    setRestoreError(null);
  }, [selectedRecord]);

  const activeRecords = useMemo(
    () => records.filter((r) => r.archiveStatus === 'active'),
    [records]
  );

  const cohortSvg = useMemo(
    () => buildArchiveCohortSvg(records),
    [records]
  );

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

  const mergedRecoveryQueue = useMemo(() => {
    type MergedQueueEntry = {
      key: string;
      item: PendingSyncItem;
      localId?: string;
      cloudRecord?: SyncRecoveryRecord;
      hasLocal: boolean;
      hasCloud: boolean;
      sortTimeMs: number;
    };
    const byKey = new Map<string, MergedQueueEntry>();

    for (const qItem of localQueueItems) {
      const subId =
        qItem.kind === 'pre'
          ? qItem.payload.submissionId
          : qItem.account.submissionId || qItem.id;
      const key = `${qItem.kind}:${subId}`;
      byKey.set(key, {
        key,
        item: qItem,
        localId: qItem.id,
        hasLocal: true,
        hasCloud: false,
        sortTimeMs: qItem.lastAttemptAtMs ?? qItem.createdAtMs,
      });
    }

    for (const rec of cloudRecoveryItems) {
      const key = `${rec.kind}:${rec.submissionId}`;
      const existing = byKey.get(key);
      if (existing) {
        const mergedItem: PendingSyncItem = {
          ...existing.item,
          lastError: existing.item.lastError || rec.lastError || undefined,
          lastAttemptAtMs: existing.item.lastAttemptAtMs ?? rec.lastAttemptAtMs,
        };
        byKey.set(key, {
          ...existing,
          item: mergedItem,
          cloudRecord: rec,
          hasCloud: true,
          sortTimeMs: Math.max(existing.sortTimeMs, rec.updatedAtMs),
        });
      } else {
        byKey.set(key, {
          key,
          item: rec.item,
          cloudRecord: rec,
          hasLocal: false,
          hasCloud: true,
          sortTimeMs: rec.updatedAtMs,
        });
      }
    }

    return Array.from(byKey.values()).sort((a, b) => b.sortTimeMs - a.sortTimeMs);
  }, [cloudRecoveryItems, localQueueItems]);

  if (!open) return null;

  const activeCount = activeRecords.length;
  const archivedCount = records.length - activeCount;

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
      const wrongOpt = (['A', 'B', 'C', 'D'] as OptionLetter[]).find(
        (opt) => opt !== q.correctOption
      ) ?? 'A';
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

  const extractReadableError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        return parsed.path ? `${parsed.error} (${parsed.path})` : parsed.error;
      }
    } catch {
      // Not JSON-wrapped
    }
    return raw;
  };

  const appendSyncedResults = (results: AdminRecoveryResult[]) => {
    if (results.length === 0) return;
    setRecentSyncedItems((prev) => {
      const seen = new Set(prev.map((r) => `${r.submissionId}:${r.kind}`));
      const additions = results.filter((r) => !seen.has(`${r.submissionId}:${r.kind}`));
      return [...additions, ...prev].slice(0, 12);
    });
  };

  const handleViewSyncedInArchive = (submissionId: string) => {
    setSearchQuery('');
    setStatusFilter('all');
    setStageFilter('all');
    setSectionFilter('all');
    setSelectedId(submissionId);
  };

  const handleAdminFlushQueue = async () => {
    if (flushingLocalQueue || !authUser?.email) return;
    setFlushingLocalQueue(true);
    setLocalQueueStatus(null);
    try {
      let syncedTotal = 0;
      let failedCount = 0;
      let latestErr: string | null = null;
      const newlySynced: AdminRecoveryResult[] = [];

      for (const entry of mergedRecoveryQueue) {
        try {
          const recovered = await adminRecoverQueuedItem(entry.item, authUser.email);
          if (entry.localId) {
            removePendingSyncItem(entry.localId);
          }
          newlySynced.push(recovered);
          syncedTotal += 1;
        } catch (err) {
          failedCount += 1;
          const msg = extractReadableError(err);
          latestErr = msg;
          if (entry.localId) {
            updatePendingSyncItemError(entry.localId, msg);
          }
          void reportPendingSyncItemToCloud({
            ...entry.item,
            lastError: msg,
            lastAttemptAtMs: Date.now(),
          });
        }
      }

      appendSyncedResults(newlySynced);
      if (newlySynced.length === 1) {
        handleViewSyncedInArchive(newlySynced[0].submissionId);
      }

      const remaining = loadPendingSyncQueue();
      setLocalQueueItems(remaining);
      onPendingQueueChanged?.();
      if (failedCount === 0 && remaining.length === 0) {
        setLocalQueueStatus(
          syncedTotal > 0
            ? `Saved ${syncedTotal} queued submission${syncedTotal > 1 ? 's' : ''} to Cloud Archive.`
            : 'Sync recovery queue is now clear.'
        );
      } else {
        const stillPending = Math.max(remaining.length, failedCount);
        setLocalQueueStatus(
          `${syncedTotal} synced, ${stillPending} still pending${latestErr ? ` · Error: ${latestErr}` : ''}.`
        );
      }
    } finally {
      setFlushingLocalQueue(false);
    }
  };

  const handlePushLocalToSharedCloud = async () => {
    if (pushingToCloud || flushingLocalQueue) return;
    const currentLocal = loadPendingSyncQueue();
    if (currentLocal.length === 0) return;
    setPushingToCloud(true);
    setCloudRecoveryError(null);
    setLocalQueueStatus(null);
    let okCount = 0;
    let firstErr: string | null = null;
    try {
      for (const qItem of currentLocal) {
        const res = await reportPendingSyncItemToCloud(qItem);
        if (res.ok) {
          okCount += 1;
        } else if (!firstErr && res.error) {
          firstErr = res.error;
        }
      }
      if (okCount === currentLocal.length) {
        setLocalQueueStatus(
          `Uploaded ${okCount} unsynced record${okCount > 1 ? 's' : ''} to the shared admin database.`
        );
      } else {
        setCloudRecoveryError(
          `Uploaded ${okCount}/${currentLocal.length} to shared database${firstErr ? ` · ${firstErr}` : ''}.`
        );
      }
    } finally {
      setPushingToCloud(false);
    }
  };

  const handleAdminRecoverSingleEntry = async (entry: {
    item: PendingSyncItem;
    localId?: string;
  }) => {
    if (!authUser?.email || flushingLocalQueue) return;
    setFlushingLocalQueue(true);
    setLocalQueueStatus(null);
    try {
      const recovered = await adminRecoverQueuedItem(entry.item, authUser.email);
      if (entry.localId) {
        removePendingSyncItem(entry.localId);
        setLocalQueueItems(loadPendingSyncQueue());
        onPendingQueueChanged?.();
      }
      appendSyncedResults([recovered]);
      handleViewSyncedInArchive(recovered.submissionId);
      setLocalQueueStatus(
        recovered.outcome === 'already_saved'
          ? `Confirmed ${recovered.participant} · ${recovered.name} is saved in Cloud Archive.`
          : `Saved ${recovered.participant} · ${recovered.name} to Cloud Archive.`
      );
    } catch (err) {
      const msg = extractReadableError(err);
      if (entry.localId) {
        updatePendingSyncItemError(entry.localId, msg);
        setLocalQueueItems(loadPendingSyncQueue());
      }
      void reportPendingSyncItemToCloud({
        ...entry.item,
        lastError: msg,
        lastAttemptAtMs: Date.now(),
      });
      setLocalQueueStatus(`Recovery failed: ${msg}`);
    } finally {
      setFlushingLocalQueue(false);
    }
  };

  const handleDismissQueueEntry = async (entry: {
    localId?: string;
    cloudRecord?: SyncRecoveryRecord;
  }) => {
    if (flushingLocalQueue) return;
    setFlushingLocalQueue(true);
    try {
      if (entry.localId) {
        removePendingSyncItem(entry.localId);
        setLocalQueueItems(loadPendingSyncQueue());
        onPendingQueueChanged?.();
      }
      if (entry.cloudRecord && authUser?.email) {
        await markCloudRecoveryResolved(
          entry.cloudRecord.submissionId,
          entry.cloudRecord.kind,
          'dismissed',
          authUser.email
        );
      }
      setLocalQueueStatus('Dismissed item from the active recovery queue.');
    } finally {
      setFlushingLocalQueue(false);
    }
  };

  const handleDownloadLocalQueueBackup = () => {
    const items = mergedRecoveryQueue.map((e) => e.item);
    if (items.length === 0) return;
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ethos-queued-recovery-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 w-full h-[100dvh] flex flex-col bg-white dark:bg-[#0D1B3E] overflow-hidden text-slate-900 dark:text-slate-100">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-3 border-b border-white/10 dark:border-[#2A4078] bg-[#111318] dark:bg-[#081330] px-4 sm:px-6 py-3 text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#6D28D9] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-display text-sm sm:text-lg font-bold tracking-tight truncate">
                  Admin Data Archive
                </h2>
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 whitespace-nowrap shrink-0">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>No-Delete Policy</span>
                </span>
              </div>
              <p className="text-[11px] text-white/60 truncate">
                {isAdmin && authUser?.email
                  ? authUser.email
                  : 'Authorized Researcher Access Only'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {authUser && (
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                className="min-h-[40px] sm:min-h-[36px] flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/90 hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Exit Admin Panel"
              className="min-h-[42px] sm:min-h-[36px] flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors whitespace-nowrap shrink-0"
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
            <div className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#0D1B3E] border border-slate-200/80 dark:border-[#2A4078] shadow-lg p-7 text-center space-y-4">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-violet-50 dark:bg-[#162856] flex items-center justify-center text-[#6D28D9] dark:text-violet-300">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                  Administrator Sign-In Required
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Only the authorized researcher account can switch Pre/Post simulation mode, inspect archived sessions, edit records, or download SVG reports.
                </p>
              </div>
              {authError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 text-left space-y-2">
                  <p className="font-semibold">{authError}</p>
                  {unauthorizedDomain && (
                    <div className="rounded-lg bg-white dark:bg-[#162856] p-2.5 text-[11px] text-slate-700 dark:text-slate-200 space-y-1.5">
                      <p>
                        External hosting domains (like Vercel) must be allowlisted in{' '}
                        <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>:
                      </p>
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
                className="tactile-tile w-full min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-[#6D28D9] border-b-[3px] border-[#4C1D95] px-4 py-3 text-sm font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60"
              >
                {authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>Sign in with Google</span>
              </button>
            </div>
          </div>
        ) : !isAdmin ? (
          <div className="flex-1 flex items-center justify-center p-6 bg-[#F6F7FB] dark:bg-[#091534]">
            <div className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#0D1B3E] border border-rose-200 dark:border-rose-500/40 shadow-sm p-6 text-center space-y-4">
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
          /* Main Admin Workspace */
          <div className="flex-1 min-h-0 flex flex-col bg-[#F6F7FB] dark:bg-[#091534]">
            {/* Admin-Only Simulation Stage Mode Switcher */}
            <div className="border-b border-slate-200 dark:border-[#2A4078] bg-white dark:bg-[#0D1B3E] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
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
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeStage === 'pre'
                    ? 'Landing page shows Pre-Simulation registration for new participants.'
                    : 'Landing page shows Post-Simulation registered-name sign in for returning participants.'}
                  {stageModeMeta?.updatedBy ? ` · Last updated by ${stageModeMeta.updatedBy}` : ''}
                </p>
                {stageError && (
                  <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 mt-1">{stageError}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 rounded-2xl bg-[#F2F4F8] dark:bg-[#162856] p-1 shrink-0">
                  <button
                    type="button"
                    disabled={switchingStage}
                    onClick={() => void handleStageSwitch('pre')}
                    className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap disabled:opacity-60 ${
                      activeStage === 'pre'
                        ? 'bg-[#6D28D9] text-white shadow-xs'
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
                    className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap disabled:opacity-60 ${
                      activeStage === 'post'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-[#223972]'
                    }`}
                  >
                    {switchingStage && activeStage !== 'post' && (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    )}
                    <span>Post-Simulation</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadXlsx}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Google Sheets (.csv)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyCohortSvg}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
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
                    className="flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>SVG ({activeCount})</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Admin-Only Finished Section Locks (Demographics Course & Section) */}
            <div className="border-b border-slate-200 dark:border-[#2A4078] bg-[#F8FAFC] dark:bg-[#0B1736] px-4 sm:px-5 py-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Section Locks (Demographics)</span>
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-300">
                    {lockedSections.length === 0
                      ? `All ${COURSE_SECTIONS.length} sections open · Click a finished section to lock it`
                      : `${lockedSections.length} of ${COURSE_SECTIONS.length} locked (disabled in Course & Section)`}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {lockedSections.length > 0 && (
                    <button
                      type="button"
                      disabled={savingSectionLocks}
                      onClick={() => void handleUnlockAllSections()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E346E] disabled:opacity-60 transition-colors"
                    >
                      <Unlock className="w-3 h-3" />
                      <span>Unlock All</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSectionLocksOpen((prev) => !prev)}
                    className="rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors"
                  >
                    {sectionLocksOpen ? 'Hide' : 'Manage'}
                  </button>
                </div>
              </div>

              {sectionLocksOpen && (
                <div className="mt-2 flex flex-wrap gap-1.5">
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
                            ? `Unlock ${sec} so participants can select it in Demographics`
                            : `Lock ${sec} as finished in Demographics`
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                          isLocked
                            ? 'bg-amber-100 dark:bg-amber-950/60 border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200 hover:bg-amber-200/70 dark:hover:bg-amber-900/60'
                            : 'bg-white dark:bg-[#162856] border-slate-200 dark:border-[#2A4078] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E346E]'
                        }`}
                      >
                        {isLocked ? (
                          <Lock className="w-3 h-3 text-amber-700 dark:text-amber-300 shrink-0" />
                        ) : (
                          <Unlock className="w-3 h-3 text-slate-400 dark:text-slate-400 shrink-0" />
                        )}
                        <span className="font-mono-tabular">{sec}</span>
                        {count > 0 && (
                          <span
                            className={`text-[10px] font-mono-tabular ${
                              isLocked
                                ? 'text-amber-800/80 dark:text-amber-300/80'
                                : 'text-slate-400 dark:text-slate-400'
                            }`}
                          >
                            ({count})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {recentSyncedItems.length > 0 && (
              <div className="border-b border-emerald-200 dark:border-emerald-500/40 bg-emerald-50/90 dark:bg-emerald-950/35 px-4 sm:px-5 py-2.5 shrink-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      Saved to Cloud Archive ({recentSyncedItems.length} record
                      {recentSyncedItems.length > 1 ? 's' : ''} moved out of local queue)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRecentSyncedItems([])}
                    aria-label="Hide saved confirmation"
                    className="rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-[#162856] px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70"
                  >
                    Hide Notice
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentSyncedItems.map((synced) => (
                    <div
                      key={`${synced.submissionId}:${synced.kind}`}
                      className="inline-flex items-center gap-2 rounded-lg bg-white dark:bg-[#0D1B3E] border border-emerald-200 dark:border-emerald-500/35 px-2.5 py-1 text-[11px] text-slate-800 dark:text-slate-100"
                    >
                      <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                        {synced.participant}
                      </span>
                      <span className="font-semibold">{synced.name}</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-300">
                        ({synced.kind === 'pre' ? 'Pre-Sim' : 'Post-Sim + Survey'})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleViewSyncedInArchive(synced.submissionId)}
                        className="rounded bg-emerald-600 hover:bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white transition-colors"
                      >
                        View Record
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(mergedRecoveryQueue.length > 0 || localQueueStatus || cloudRecoveryError) && (
              <div className="border-b border-amber-200 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/40 px-4 sm:px-5 py-2.5 shrink-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {mergedRecoveryQueue.length > 0
                        ? `Unsynced & Recovery Queue (${mergedRecoveryQueue.length} record${mergedRecoveryQueue.length > 1 ? 's' : ''} visible to all admins)`
                        : 'Unsynced & Recovery Queue'}
                    </span>
                  </div>
                  {mergedRecoveryQueue.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {mergedRecoveryQueue.some((e) => e.hasLocal && !e.hasCloud) && (
                        <button
                          type="button"
                          disabled={pushingToCloud || flushingLocalQueue}
                          onClick={() => void handlePushLocalToSharedCloud()}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-60 transition-colors"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${pushingToCloud ? 'animate-spin' : ''}`}
                          />
                          <span>{pushingToCloud ? 'Sending…' : 'Send Local to Shared DB'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={flushingLocalQueue || pushingToCloud}
                        onClick={() => void handleAdminFlushQueue()}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-60 transition-colors"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${flushingLocalQueue ? 'animate-spin' : ''}`}
                        />
                        <span>{flushingLocalQueue ? 'Syncing…' : 'Force Sync All (Admin)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadLocalQueueBackup}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-500/50 bg-white dark:bg-[#162856] px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/60 transition-colors"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download Queue Backup (.json)</span>
                      </button>
                    </div>
                  )}
                </div>
                {localQueueStatus && (
                  <p className="text-[11px] font-semibold text-amber-950 dark:text-amber-100">
                    {localQueueStatus}
                  </p>
                )}
                {cloudRecoveryError && (
                  <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 break-words">
                    Shared recovery listener notice: {cloudRecoveryError}
                  </p>
                )}
                {mergedRecoveryQueue.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {mergedRecoveryQueue.map((entry) => {
                      const qItem = entry.item;
                      const name =
                        qItem.kind === 'pre'
                          ? qItem.payload.demographics.name
                          : qItem.account.demographics.name;
                      const section =
                        qItem.kind === 'pre'
                          ? qItem.payload.demographics.section
                          : qItem.account.demographics.section;
                      const code =
                        qItem.kind === 'pre'
                          ? qItem.payload.participant
                          : qItem.result.participant || qItem.account.participant;
                      const subId =
                        qItem.kind === 'pre'
                          ? qItem.payload.submissionId
                          : qItem.account.submissionId;
                      const exactServerMatch = records.find((r) => r.id === subId);
                      const exactServerIssue = exactServerMatch
                        ? inspectArchiveRecordIssues(exactServerMatch)
                        : null;
                      const nameServerMatch = !exactServerMatch
                        ? records.find(
                            (r) =>
                              r.demographics.name.trim().toLowerCase() ===
                              name.trim().toLowerCase()
                          )
                        : undefined;
                      const serverHint = exactServerMatch
                        ? exactServerMatch.stageStatus === 'completed'
                          ? 'In Cloud: Pre+Post Done'
                          : 'In Cloud: Pre Only (Post Pending)'
                        : nameServerMatch
                          ? `In Cloud: Name registered (${nameServerMatch.participant})`
                          : 'Not yet in cloud';
                      return (
                        <div
                          key={entry.key}
                          className="rounded-lg bg-white/90 dark:bg-[#0D1B3E] border border-amber-200 dark:border-amber-500/30 px-2.5 py-1.5 text-[11px] text-slate-800 dark:text-slate-100 space-y-1 max-w-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div>
                              <span className="font-mono-tabular font-bold text-[#6D28D9] dark:text-violet-300">
                                {code}
                              </span>{' '}
                              · <span className="font-semibold">{name || 'Participant'}</span> (
                              {qItem.kind === 'pre' ? 'Pre-Sim' : 'Post-Sim + Survey'})
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-300">
                            {section && <span>{section} ·</span>}
                            <span>{serverHint}</span>
                          </div>
                          {exactServerIssue && (
                            <span className="block text-[10px] font-medium text-amber-800 dark:text-amber-200 break-words">
                              Server check: {exactServerIssue}
                            </span>
                          )}
                          <div className="flex flex-wrap items-center gap-1 text-[9.5px] font-semibold">
                            {entry.hasCloud && (
                              <span className="rounded bg-violet-100 dark:bg-violet-500/20 px-1.5 py-0.5 text-violet-800 dark:text-violet-200">
                                Shared · All Admins
                              </span>
                            )}
                            {entry.hasLocal && (
                              <span className="rounded bg-amber-100 dark:bg-amber-500/20 px-1.5 py-0.5 text-amber-800 dark:text-amber-200">
                                This Browser
                              </span>
                            )}
                            {entry.cloudRecord?.reportedDeviceLabel && (
                              <span className="text-slate-400 dark:text-slate-400">
                                · {entry.cloudRecord.reportedDeviceLabel}
                              </span>
                            )}
                          </div>
                          {qItem.lastError && (
                            <span className="block text-[10px] text-rose-700 dark:text-rose-300 break-all">
                              {qItem.lastError}
                            </span>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              disabled={flushingLocalQueue}
                              onClick={() => void handleAdminRecoverSingleEntry(entry)}
                              className="rounded border border-emerald-300 dark:border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 disabled:opacity-60"
                            >
                              Force Sync (Admin)
                            </button>
                            <button
                              type="button"
                              disabled={flushingLocalQueue}
                              onClick={() => void handleDismissQueueEntry(entry)}
                              className="rounded border border-slate-300 dark:border-[#2A4078] bg-slate-50 dark:bg-[#162856] px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 disabled:opacity-60"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[340px_1fr] overflow-y-auto lg:overflow-hidden">
            {/* Left Sidebar: Archive Records List */}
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
                      className="w-full rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#1C3268] focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none"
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
                          ? 'bg-white dark:bg-[#253B73] text-slate-900 dark:text-white shadow-sm'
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
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : key === 'pre_only'
                              ? 'bg-[#6D28D9] text-white shadow-sm'
                              : 'bg-white dark:bg-[#253B73] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Sort Order</span>
                  <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#162856] border border-slate-200 dark:border-[#2A4078] p-0.5 font-semibold">
                    <button
                      type="button"
                      onClick={() => setSortMode('updated')}
                      className={`rounded-md px-2 py-0.5 transition-colors whitespace-nowrap ${
                        sortMode === 'updated'
                          ? 'bg-white dark:bg-[#253B73] text-slate-900 dark:text-white shadow-xs'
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
                          ? 'bg-white dark:bg-[#253B73] text-slate-900 dark:text-white shadow-xs'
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
                        }}
                        className={`w-full text-left px-4 py-3 transition-colors ${
                          active
                            ? 'bg-blue-50 dark:bg-[#162856] border-l-4 border-l-blue-600 dark:border-l-violet-400'
                            : 'hover:bg-slate-50 dark:hover:bg-[#13234E]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-mono-tabular text-xs font-bold text-blue-700 dark:text-violet-300">
                            {rec.participant}
                          </span>
                          <div className="flex items-center gap-1">
                            {isPreOnly ? (
                              <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase bg-blue-100 text-blue-800 dark:bg-violet-500/20 dark:text-violet-200">
                                Pre Only
                              </span>
                            ) : (
                              <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                                Pre+Post Done
                              </span>
                            )}
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                rec.archiveStatus === 'archived'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-[#1E346E] dark:text-slate-200'
                              }`}
                            >
                              {rec.archiveStatus}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {rec.demographics.name || 'Anonymous'} · {rec.demographics.section}
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          <span>
                            {isPreOnly
                              ? `Pre ${calculatePreScorePercent(rec.preAnswers)}% · Post Pending`
                              : `${formatDuration(rec.durationMs)} · Pre ${calculatePreScorePercent(rec.preAnswers)}% · Post ${calculatePostScorePercent(rec.answers)}%${
                                  (rec.surveyResponses?.length ?? 0) > 0
                                    ? ` · Survey ${calculatePart4Mean(rec.surveyResponses)?.toFixed(2)}`
                                    : ''
                                }`}
                          </span>
                          <span>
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

            {/* Right Pane: Inspector, Edit Form & SVG Download */}
            <main className="flex-1 lg:overflow-y-auto studio-scroll p-4 sm:p-6">
              <div className="space-y-5 max-w-5xl mx-auto">
              {!selectedRecord ? (
                <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-8 flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
                  <FileCode2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-3" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No Participant Record Selected</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                    Completed simulator sessions appear here automatically for archiving, editing, and SVG export.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Action Header */}
                  <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-lg font-bold text-blue-700 dark:text-violet-300">
                          {selectedRecord.participant}
                        </span>
                        {selectedRecord.stageStatus === 'pre_completed' ? (
                          <span className="rounded-md px-2 py-0.5 text-[11px] font-bold uppercase bg-blue-100 text-blue-800 dark:bg-violet-500/20 dark:text-violet-200">
                            Pre-Sim Only · Post Pending
                          </span>
                        ) : (
                          <span className="rounded-md px-2 py-0.5 text-[11px] font-bold uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                            Pre + Post Done
                          </span>
                        )}
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                            selectedRecord.archiveStatus === 'archived'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                          }`}
                        >
                          {selectedRecord.archiveStatus}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Recorded {new Date(selectedRecord.createdAtMs).toLocaleString()}
                        {selectedRecord.editedBy ? ` · Last edited by ${selectedRecord.editedBy}` : ''}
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
                          <span>{restoringPostSim ? 'Close Restore' : 'Restore Post-Sim'}</span>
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

                  {saveFeedback && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                      {saveFeedback}
                    </div>
                  )}

                  {editError && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
                      {editError}
                    </div>
                  )}

                  {restoringPostSim && selectedRecord.stageStatus === 'pre_completed' && (
                    <form
                      onSubmit={handleSaveRestoredPostSim}
                      className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-emerald-200 dark:border-emerald-500/40 p-5 shadow-sm space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Restore Lost Post-Simulation &amp; Part IV Survey ({selectedRecord.demographics.name})
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Pick a target score preset or adjust each question and survey rating below, then save to complete this record.
                          </p>
                        </div>
                        <span className="rounded-lg bg-emerald-100 dark:bg-emerald-500/20 px-2.5 py-1 font-mono-tabular text-xs font-bold text-emerald-800 dark:text-emerald-200">
                          Post-Sim: {calculatePostScorePercent(restoreAnswers)}% (
                          {restoreAnswers.filter((a) => a.selectedOption === correctOptionLookup.get(a.questionId)).length}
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
                            {([5, 4, 3, 2, 1] as LikertScore[]).map((scoreVal) => (
                              <button
                                key={scoreVal}
                                type="button"
                                onClick={() => setRestoreSurvey(buildRestoreSurveyResponses(scoreVal))}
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
                                  {surveyQuestionLookup.get(item.questionId) ?? item.sectionTitle}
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
                      className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-blue-200 dark:border-[#2A4078] p-5 shadow-sm space-y-4"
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
                            className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 dark:focus:border-violet-400 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white font-mono-tabular focus:border-blue-600 dark:focus:border-violet-400 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Course &amp; Section
                          </label>
                          <select
                            value={draftSection}
                            onChange={(e) => setDraftSection(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 dark:focus:border-violet-400 focus:outline-none"
                          >
                            {draftSection &&
                              !COURSE_SECTIONS.includes(
                                draftSection as (typeof COURSE_SECTIONS)[number]
                              ) && (
                                <option value={draftSection}>{draftSection}</option>
                              )}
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
                            className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 dark:focus:border-violet-400 focus:outline-none"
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
                              className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 dark:focus:border-violet-400 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 dark:focus:border-violet-400 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 dark:focus:border-violet-400 focus:outline-none"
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
                          className="w-full rounded-lg border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 dark:focus:border-violet-400 focus:outline-none"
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
                          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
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

                  {/* Per-Area Score & Automated System Feedback Breakdown */}
                  {(selectedRecord.preAnswers.length > 0 || selectedRecord.answers.length > 0) && (
                    <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4 shadow-sm space-y-3">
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
                            selectedRecord.answers.length > 0 && selectedRecord.preAnswers.length > 0
                              ? calculateAreaFeedbackResults('pre', selectedRecord.preAnswers).find(
                                  (p) => p.roomId === areaItem.roomId
                                )
                              : null;
                          return (
                            <div key={`${areaItem.stage}_${areaItem.roomId}`} className="space-y-1.5">
                              {preEquivalent && (
                                <div className="flex items-center justify-between text-[11px] px-1 text-slate-500 dark:text-slate-300">
                                  <span className="font-semibold text-[#6D28D9] dark:text-violet-300">
                                    Pre-Test {areaItem.areaLabel}: {preEquivalent.percent}% ({preEquivalent.score}/5 ·{' '}
                                    {preEquivalent.ratingLabel})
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

                  {/* Whole Active Cohort Master Data Sheet SVG Preview (Always shown even if 0 accounts) */}
                  {cohortSvgDataUri && (
                    <div className="rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200 dark:border-[#2A4078] p-4 shadow-sm space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                            Active Cohort Master Data Sheet SVG ({activeCount} Active · {archivedCount} Archived Excluded)
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Includes demographics, right/wrong totals, area breakdown, Pre &amp; Post Q1–Q20 multiple-choice answers, and Survey ratings.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleDownloadXlsx}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Excel (.xlsx)</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleDownloadCsv}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Google Sheets (.csv)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadSvgFile(
                                cohortSvg,
                                `ethos-active-datasheet-${new Date().toISOString().slice(0, 10)}.svg`
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download SVG ({activeCount})</span>
                          </button>
                        </div>
                      </div>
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
            </main>
            </div>
          </div>
        )}
    </div>
  );
};
