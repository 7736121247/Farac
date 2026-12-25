/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Lock } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BankFeedView } from './components/BankFeedView';
import { BudgetsView } from './components/BudgetsView';
import { NewOrderModal } from './components/NewOrderModal';
import { OrdersView } from './components/OrdersView';
import { OverviewView } from './components/OverviewView';
import { PinPromptModal } from './components/PinPromptModal';
import { StatementsView } from './components/StatementsView';
import { SyncSettingsModal } from './components/SyncSettingsModal';
import { TopBar, type ActiveTab } from './components/TopBar';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import {
  fetchSheetState,
  getEffectiveSheetApiUrl,
  loadLastSyncedAt,
  loadPendingQueue,
  loadStudioCache,
  postSheetOperation,
  saveLastSyncedAt,
  savePendingQueue,
  saveStudioCache,
  setOverrideSheetApiUrl,
  verifySheetPin,
  type PendingSyncItem,
} from './lib/sheetSync';
import {
  applyStudioMutation,
  clientUid,
  computeStudioState,
  extractPureStudioDatabase,
  nextOrderCode,
  normalizeStudioDatabase,
  studioDatabaseFingerprint,
  type StudioMutationOp,
} from './lib/studioCompute';
import { useStudioSync, type StudioSyncNotice } from './lib/useStudioSync';
import type {
  AccountSection,
  BankMatchTargetType,
  BankTransaction,
  BudgetCategory,
  CustomOrder,
  FinancialGroup,
  OpeningAccount,
  OrderCategory,
  OrderStage,
  PaymentMethod,
  StudioDatabase,
  StudioMember,
  StudioStateResponse,
} from './types/studio';

class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiJson<T>(
  url: string,
  init?: RequestInit,
  options?: { actorName?: string; authToken?: string | null }
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.actorName) {
    headers['X-Studio-Actor'] = options.actorName;
  }
  if (options?.authToken) {
    headers.Authorization = `Bearer ${options.authToken}`;
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      ...headers,
      ...((init?.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  const data = (await res.json()) as T & { error?: string; code?: string };
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data.code);
  }
  return data;
}

export default function App() {
  const [cachedInit] = useState(() => loadStudioCache());
  const [studio, setStudio] = useState<StudioStateResponse | null>(() =>
    cachedInit ? computeStudioState(cachedInit.db) : null
  );
  const [loading, setLoading] = useState(() => cachedInit === null);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [activeMember, setActiveMember] = useState<StudioMember>(() => {
    const members = cachedInit?.db.members ?? [];
    try {
      const savedId = localStorage.getItem('fc_active_member_id');
      if (savedId) {
        const found = members.find((m) => m.id === savedId);
        if (found) return found;
      }
    } catch {
      // Ignore storage read errors
    }
    return members[0] ?? { id: 'mem-1', name: 'Aysha Fareedha', role: 'Founder & Lead Designer' };
  });
  const [isDark, setIsDark] = useState(false);
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [ordersViewMode, setOrdersViewMode] = useState<'table' | 'calendar'>('table');
  const [pendingReconcileTxId, setPendingReconcileTxId] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  // Sync & connectivity state
  const [activeSheetUrl, setActiveSheetUrl] = useState<string | null>(() =>
    getEffectiveSheetApiUrl()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadLastSyncedAt());
  const [, setTick] = useState(0);
  const [pendingQueue, setPendingQueue] = useState<PendingSyncItem[]>(() => loadPendingQueue());
  const [syncNotice, setSyncNotice] = useState<StudioSyncNotice | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncModalSection, setSyncModalSection] = useState<'sync' | 'pin' | 'script'>('sync');

  // Optional Edit PIN state (verified credentials kept strictly in JS memory)
  const [pinRequired, setPinRequired] = useState(false);
  const [pinConfiguredByEnv, setPinConfiguredByEnv] = useState(false);
  const [sessionPin, setSessionPin] = useState<string | null>(null);
  const [serverAuthToken, setServerAuthToken] = useState<string | null>(null);
  const [isPinPromptOpen, setIsPinPromptOpen] = useState(false);

  const pinUnlocked = !pinRequired || Boolean(activeSheetUrl ? sessionPin : serverAuthToken);

  const studioRef = useRef<StudioStateResponse | null>(null);
  studioRef.current = studio;
  const pendingQueueRef = useRef<PendingSyncItem[]>(pendingQueue);
  pendingQueueRef.current = pendingQueue;
  const syncInFlightRef = useRef(false);
  const activeSheetUrlRef = useRef(activeSheetUrl);
  activeSheetUrlRef.current = activeSheetUrl;
  const sessionPinRef = useRef(sessionPin);
  sessionPinRef.current = sessionPin;
  const serverAuthTokenRef = useRef(serverAuthToken);
  serverAuthTokenRef.current = serverAuthToken;

  // Periodic UI tick so "Just now" / "1m ago" stays fresh
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 30000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  const selectPreferredMember = useCallback(
    (members: StudioMember[], prev: StudioMember): StudioMember => {
      if (members.length === 0) return prev;
      let savedId: string | null = null;
      try {
        savedId = localStorage.getItem('fc_active_member_id');
      } catch {
        savedId = null;
      }
      return (
        members.find((m) => m.id === prev.id) ??
        (savedId ? members.find((m) => m.id === savedId) : undefined) ??
        members[0]
      );
    },
    []
  );

  const handleChangeMember = useCallback((member: StudioMember) => {
    setActiveMember(member);
    try {
      localStorage.setItem('fc_active_member_id', member.id);
    } catch {
      // Ignore storage preference errors
    }
  }, []);

  const updateQueueState = useCallback((next: PendingSyncItem[]) => {
    pendingQueueRef.current = next;
    setPendingQueue(next);
    savePendingQueue(next);
  }, []);

  const applyStudioDb = useCallback(
    (db: StudioDatabase, updatedAt?: string, version?: number) => {
      const computed = computeStudioState(db);
      studioRef.current = computed;
      setStudio(computed);
      setLoading(false);
      setError(null);
      saveStudioCache(db, updatedAt, version);
      if (db.members.length > 0) {
        setActiveMember((prev) => selectPreferredMember(db.members, prev));
      }
      return computed;
    },
    [selectPreferredMember]
  );

  const markSyncedNow = useCallback((iso?: string) => {
    const ts = iso ?? new Date().toISOString();
    setLastSyncedAt(ts);
    saveLastSyncedAt(ts);
  }, []);

  const checkServerPinStatus = useCallback(async () => {
    if (activeSheetUrlRef.current) return;
    try {
      const status = await apiJson<{ pinRequired: boolean; configuredByEnv: boolean }>(
        '/api/auth/status'
      );
      setPinRequired(status.pinRequired);
      setPinConfiguredByEnv(status.configuredByEnv);
    } catch {
      // Ignore if offline or static host
    }
  }, []);

  const flushPendingQueue = useCallback(async (): Promise<{
    remaining: PendingSyncItem[];
    authFailed: boolean;
  }> => {
    const sheetUrl = activeSheetUrlRef.current;
    const queue = [...pendingQueueRef.current];
    if (queue.length === 0) {
      return { remaining: [], authFailed: false };
    }
    if (!navigator.onLine) {
      return { remaining: queue, authFailed: false };
    }

    const remaining: PendingSyncItem[] = [];
    let authFailed = false;
    let lastErrorMessage: string | null = null;

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        if (sheetUrl) {
          const res = await postSheetOperation(
            sheetUrl,
            item.op,
            sessionPinRef.current ?? undefined
          );
          if (!res.ok) {
            if (res.code === 'INVALID_PIN') {
              setPinRequired(true);
              setSessionPin(null);
              authFailed = true;
              lastErrorMessage = res.error || 'Edit PIN required to sync pending changes.';
              remaining.push({ ...item, lastError: lastErrorMessage });
              remaining.push(...queue.slice(i + 1));
              break;
            }
            throw new Error(res.error || 'Apps Script rejected this update.');
          }
          if (res.pinRequired !== undefined) setPinRequired(res.pinRequired);
          markSyncedNow(res.updatedAt);
          // Best-effort mirror to local Express server so local tabs stay warm
          void apiJson(
            '/api/studio/apply',
            { method: 'POST', body: JSON.stringify(item.op) },
            { actorName: item.op.actor, authToken: serverAuthTokenRef.current }
          ).catch(() => {});
        } else {
          await apiJson<StudioStateResponse>(
            '/api/studio/apply',
            { method: 'POST', body: JSON.stringify(item.op) },
            { actorName: item.op.actor, authToken: serverAuthTokenRef.current }
          );
          markSyncedNow();
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setPinRequired(true);
          setServerAuthToken(null);
          authFailed = true;
          lastErrorMessage = err.message;
          remaining.push({ ...item, lastError: lastErrorMessage });
          remaining.push(...queue.slice(i + 1));
          break;
        }
        const msg = err instanceof Error ? err.message : 'Network error — will retry automatically.';
        lastErrorMessage = msg;
        remaining.push({
          ...item,
          attempts: item.attempts + 1,
          lastError: msg,
        });
        remaining.push(...queue.slice(i + 1));
        break;
      }
    }

    updateQueueState(remaining);
    if (lastErrorMessage) {
      setSyncError(lastErrorMessage);
    } else if (remaining.length === 0) {
      setSyncError(null);
    }
    return { remaining, authFailed };
  }, [markSyncedNow, updateQueueState]);

  const syncWithRemote = useCallback(
    async (options?: { silent?: boolean }) => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setIsSyncing(true);
      if (!options?.silent) setSyncError(null);

      try {
        const sheetUrl = activeSheetUrlRef.current;

        // 1. Push any queued offline edits first (FIFO)
        const { remaining, authFailed } = await flushPendingQueue();
        if (authFailed) {
          setIsPinPromptOpen(true);
          return;
        }

        // 2. Pull fresh state from Google Sheets Web App (or local Express fallback)
        if (sheetUrl) {
          const res = await fetchSheetState(sheetUrl);
          if (!res.ok) {
            throw new Error(res.error || 'Unable to load records from Google Sheets.');
          }
          if (res.pinRequired !== undefined) {
            setPinRequired(res.pinRequired);
          }
          const remoteDb = normalizeStudioDatabase(res.data);
          if (remoteDb) {
            // Re-apply any still-pending local edits on top so nothing disappears mid-sync
            let mergedDb = remoteDb;
            for (const item of remaining) {
              mergedDb = applyStudioMutation(mergedDb, item.op);
            }
            const prevFingerprint = studioRef.current
              ? studioDatabaseFingerprint(extractPureStudioDatabase(studioRef.current))
              : null;
            const nextFingerprint = studioDatabaseFingerprint(mergedDb);

            applyStudioDb(mergedDb, res.updatedAt, res.version);
            markSyncedNow(res.updatedAt);
            setSyncError(null);

            if (prevFingerprint && nextFingerprint !== prevFingerprint && options?.silent) {
              setSyncNotice({
                actorName: 'Google Sheets',
                summary: 'Updated with latest records from another device',
                at: Date.now(),
              });
            }

            // Mirror remote state to local Express backend silently when available
            if (remaining.length === 0) {
              void apiJson('/api/studio/restore', {
                method: 'POST',
                body: JSON.stringify(remoteDb),
              }).catch(() => {});
            }
          }
        } else {
          await checkServerPinStatus();
          const remoteState = await apiJson<StudioStateResponse>('/api/studio');
          const remoteDb = extractPureStudioDatabase(remoteState);
          let mergedDb = remoteDb;
          for (const item of remaining) {
            mergedDb = applyStudioMutation(mergedDb, item.op);
          }
          applyStudioDb(mergedDb, new Date().toISOString());
          markSyncedNow();
          setSyncError(null);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to sync studio records.';
        setSyncError(msg);
        if (!studioRef.current) {
          setError(msg);
        }
      } finally {
        syncInFlightRef.current = false;
        setLoading(false);
        setIsSyncing(false);
      }
    },
    [applyStudioDb, checkServerPinStatus, flushPendingQueue, markSyncedNow]
  );

  // Initial load on startup (cache already rendered instantaneously!)
  useEffect(() => {
    void syncWithRemote({ silent: true });
  }, [syncWithRemote]);

  // Network online/offline listeners + auto-retry pending queue
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncWithRemote({ silent: true });
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void syncWithRemote({ silent: true });
      }
    };
    const handleFocus = () => {
      if (navigator.onLine) {
        void syncWithRemote({ silent: true });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    // Continuous background sync so both phones stay up to date
    const pollTimer = window.setInterval(() => {
      if (navigator.onLine && document.visibilityState === 'visible') {
        void syncWithRemote({ silent: true });
      }
    }, 20000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(pollTimer);
    };
  }, [syncWithRemote]);

  // Keep local WebSocket sync active for instant updates on shared local server instances
  const handleRemoteStudioState = useCallback(
    (remoteState: StudioStateResponse, notice: StudioSyncNotice | null) => {
      // When Apps Script is the primary source and there are queued offline edits, avoid clobbering
      if (pendingQueueRef.current.length > 0) return;
      if (activeSheetUrlRef.current && !notice) return;
      const remoteDb = extractPureStudioDatabase(remoteState);
      applyStudioDb(remoteDb);
      if (notice) {
        setSyncNotice(notice);
        markSyncedNow();
      }
    },
    [applyStudioDb, markSyncedNow]
  );

  const { activeUsers } = useStudioSync(activeMember, activeTab, handleRemoteStudioState);

  useEffect(() => {
    if (!syncNotice) return;
    const t = window.setTimeout(() => setSyncNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [syncNotice]);

  const ensureCanEdit = useCallback((): boolean => {
    if (pinRequired && !pinUnlocked) {
      setIsPinPromptOpen(true);
      return false;
    }
    return true;
  }, [pinRequired, pinUnlocked]);

  const dispatchMutation = useCallback(
    async (
      action: StudioMutationOp['action'],
      summary: string,
      data: Record<string, unknown>,
      options?: { actorOverride?: string }
    ): Promise<void> => {
      if (!ensureCanEdit()) {
        throw new Error('Unlock this device with the edit PIN to save changes.');
      }

      const currentStudio = studioRef.current;
      if (!currentStudio) return;

      const op: StudioMutationOp = {
        opId: clientUid('op'),
        action,
        actor: options?.actorOverride ?? activeMember.name,
        summary,
        timestamp: new Date().toISOString(),
        data,
      };

      // 1. Optimistically update UI & localStorage cache immediately
      const nextDb = applyStudioMutation(extractPureStudioDatabase(currentStudio), op);
      applyStudioDb(nextDb);

      // 2. Enqueue in Pending Sync list so offline/failed edits never get lost
      const queued: PendingSyncItem[] = [
        ...pendingQueueRef.current,
        { op, attempts: 0 },
      ];
      updateQueueState(queued);

      // 3. Flush immediately if online
      if (navigator.onLine) {
        if (!syncInFlightRef.current) {
          syncInFlightRef.current = true;
          setIsSyncing(true);
          try {
            const { authFailed } = await flushPendingQueue();
            if (authFailed) {
              setIsPinPromptOpen(true);
            }
          } finally {
            syncInFlightRef.current = false;
            setIsSyncing(false);
          }
        }
      } else {
        setSyncNotice({
          actorName: 'Offline',
          summary: `Queued "${summary}" for auto-sync when online`,
          at: Date.now(),
        });
      }
    },
    [activeMember.name, applyStudioDb, ensureCanEdit, flushPendingQueue, updateQueueState]
  );

  // Handlers
  const handleResetDemo = async () => {
    if (!ensureCanEdit()) return;
    setIsResetting(true);
    try {
      const sheetUrl = activeSheetUrlRef.current;
      if (!sheetUrl) {
        const data = await apiJson<StudioStateResponse>(
          '/api/studio/reset',
          { method: 'POST' },
          { actorName: activeMember.name, authToken: serverAuthTokenRef.current }
        );
        applyStudioDb(extractPureStudioDatabase(data), new Date().toISOString());
        markSyncedNow();
      } else {
        const seedRes = await apiJson<StudioStateResponse>(
          '/api/studio/reset',
          { method: 'POST' },
          { actorName: activeMember.name, authToken: serverAuthTokenRef.current }
        );
        await dispatchMutation('replaceAll', 'Reset studio sample records', {
          database: extractPureStudioDatabase(seedRes),
        });
      }
      setSelectedOrderId(null);
      setPendingReconcileTxId(null);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to reset studio records.');
    } finally {
      setIsResetting(false);
    }
  };

  const handleClearEntries = async () => {
    if (!ensureCanEdit()) return;
    setIsClearing(true);
    try {
      await dispatchMutation('clearEntries', 'Deleted all studio entries', {});
      setSelectedOrderId(null);
      setPendingReconcileTxId(null);
    } finally {
      setIsClearing(false);
    }
  };

  const handleAddMember = async (name: string, role: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const member: StudioMember = {
      id: clientUid('mem'),
      name: trimmed,
      role: role.trim() || 'Studio Collaborator',
    };
    await dispatchMutation('addMember', `Added team user ${trimmed}`, { member }, { actorOverride: trimmed });
    handleChangeMember(member);
  };

  const handleDeleteMember = async (memberId: string) => {
    const current = studioRef.current;
    if (!current || current.members.length <= 1) return;
    const target = current.members.find((m) => m.id === memberId);
    await dispatchMutation('deleteMember', `Removed worker ${target?.name ?? 'member'}`, { memberId });
  };

  const handleCreateOrder = async (payload: {
    clientName: string;
    clientPhone: string;
    category: OrderCategory;
    garmentType: string;
    fabricNotes: string;
    measurements: string;
    deliveryDate: string;
    totalAmount: number;
    advanceAmount: number;
    advanceMethod: PaymentMethod;
    assignedArtisan: string;
    recordedBy: string;
  }) => {
    const current = studioRef.current;
    const orderCode = nextOrderCode(current?.orders ?? []);
    const today = new Date().toISOString().slice(0, 10);
    const totalAmount = Number(payload.totalAmount);
    const advanceAmount = Math.min(Math.max(0, Number(payload.advanceAmount || 0)), totalAmount);
    const order: CustomOrder = {
      id: clientUid('ord'),
      orderCode,
      clientName: payload.clientName.trim(),
      clientPhone: payload.clientPhone.trim() || '—',
      category: payload.category === 'Kids' ? 'Kids' : 'Women',
      garmentType: payload.garmentType.trim(),
      fabricNotes: payload.fabricNotes.trim() || 'Custom studio selection',
      measurements: payload.measurements.trim() || 'Standard fitting chart pending',
      stage: 'Measurement',
      orderDate: today,
      deliveryDate: payload.deliveryDate.trim() || today,
      totalAmount,
      paidAmount: advanceAmount,
      assignedArtisan: payload.assignedArtisan.trim() || 'Aysha Fareedha',
      payments:
        advanceAmount > 0
          ? [
              {
                id: clientUid('pay'),
                date: today,
                amount: advanceAmount,
                method: payload.advanceMethod,
                reference: `ADV/${orderCode}`,
                recordedBy: payload.recordedBy || activeMember.name,
              },
            ]
          : [],
    };
    await dispatchMutation('createOrder', `Created order ${orderCode}`, { order }, { actorOverride: payload.recordedBy || activeMember.name });
  };

  const handleUpdateOrder = async (
    orderId: string,
    payload: {
      stage?: OrderStage;
      measurements?: string;
      fabricNotes?: string;
      deliveryDate?: string;
      assignedArtisan?: string;
      payment?: {
        amount: number;
        method: PaymentMethod;
        reference?: string;
        recordedBy?: string;
      };
    }
  ) => {
    const existing = studioRef.current?.orders.find((o) => o.id === orderId);
    const today = new Date().toISOString().slice(0, 10);
    const patch = {
      stage: payload.stage,
      measurements: payload.measurements,
      fabricNotes: payload.fabricNotes,
      deliveryDate: payload.deliveryDate,
      assignedArtisan: payload.assignedArtisan,
      payment:
        payload.payment && Number(payload.payment.amount) > 0
          ? {
              id: clientUid('pay'),
              date: today,
              amount: Number(payload.payment.amount),
              method: payload.payment.method,
              reference:
                payload.payment.reference?.trim() || `RCPT/${existing?.orderCode ?? 'ORDER'}`,
              recordedBy: payload.payment.recordedBy || activeMember.name,
            }
          : undefined,
    };
    await dispatchMutation(
      'updateOrder',
      `Updated order ${existing?.orderCode ?? orderId}`,
      { orderId, patch },
      { actorOverride: payload.payment?.recordedBy || activeMember.name }
    );
  };

  const handleDeleteOrder = async (orderId: string) => {
    const existing = studioRef.current?.orders.find((o) => o.id === orderId);
    await dispatchMutation('deleteOrder', `Deleted order ${existing?.orderCode ?? orderId}`, {
      orderId,
    });
  };

  const handleCreateBudget = async (payload: {
    name: string;
    group: FinancialGroup;
    allocated: number;
    owner: string;
    description: string;
  }) => {
    const budget: BudgetCategory = {
      id: clientUid('bdg'),
      name: payload.name.trim(),
      group: payload.group === 'cogs' ? 'cogs' : 'opex',
      allocated: Number(payload.allocated),
      directSpent: 0,
      owner: payload.owner.trim() || activeMember.name,
      description: payload.description.trim() || 'Studio operating budget line',
      comments: [],
    };
    await dispatchMutation('createBudget', `Created budget ${budget.name}`, { budget });
  };

  const handleUpdateBudget = async (
    budgetId: string,
    payload: { allocated?: number; addDirectExpense?: number }
  ) => {
    const existing = studioRef.current?.budgets.find((b) => b.id === budgetId);
    await dispatchMutation('updateBudget', `Updated budget ${existing?.name ?? budgetId}`, {
      budgetId,
      patch: payload,
    });
  };

  const handleAddBudgetComment = async (
    budgetId: string,
    payload: { author: string; role: string; text: string }
  ) => {
    const existing = studioRef.current?.budgets.find((b) => b.id === budgetId);
    const comment = {
      id: clientUid('cmt'),
      author: payload.author,
      role: payload.role,
      text: payload.text.trim(),
      createdAt: new Date().toISOString(),
    };
    await dispatchMutation('addBudgetComment', `Commented on ${existing?.name ?? 'budget'}`, {
      budgetId,
      comment,
    });
  };

  const handleImportBankRows = async (
    rows: Array<{
      date: string;
      accountName?: string;
      reference?: string;
      narration: string;
      direction: 'credit' | 'debit';
      amount: number;
    }>
  ) => {
    const now = Date.now();
    const mapped: BankTransaction[] = rows
      .filter((r) => r.narration?.trim() && Number.isFinite(Number(r.amount)) && Number(r.amount) > 0)
      .map((row, idx) => ({
        id: clientUid(`bnk-${idx}`),
        date: row.date || new Date().toISOString().slice(0, 10),
        accountName: row.accountName?.trim() || 'Federal Bank Kozhikode CA',
        reference: row.reference?.trim() || `TXN/${String(now).slice(-6)}${idx}`,
        narration: row.narration.trim(),
        direction: row.direction === 'credit' ? 'credit' : 'debit',
        amount: Number(row.amount),
        status: 'unmatched',
      }));
    if (mapped.length === 0) return;
    await dispatchMutation('importBankRows', `Imported ${mapped.length} bank feed item(s)`, {
      rows: mapped,
    });
  };

  const handleReconcileBankTx = async (
    txId: string,
    payload: {
      action: 'match' | 'unmatch' | 'exclude';
      targetType?: BankMatchTargetType;
      targetId?: string;
      reconciledBy?: string;
    }
  ) => {
    const label =
      payload.action === 'unmatch'
        ? 'Unmatched bank entry'
        : payload.action === 'exclude'
          ? 'Excluded bank entry'
          : 'Reconciled bank entry';
    await dispatchMutation(
      'reconcileBankTx',
      label,
      {
        txId,
        action: payload.action,
        targetType: payload.targetType,
        targetId: payload.targetId,
        reconciledBy: payload.reconciledBy ?? activeMember.name,
        paymentId: payload.action === 'match' && payload.targetType === 'order' ? clientUid('pay') : undefined,
      },
      { actorOverride: payload.reconciledBy ?? activeMember.name }
    );
  };

  const handleCreateLedgerAccount = async (payload: {
    code: string;
    name: string;
    section: AccountSection;
    openingBalance: number;
  }): Promise<string | undefined> => {
    const account: OpeningAccount = {
      id: clientUid('acc'),
      code: payload.code.trim(),
      name: payload.name.trim(),
      section: payload.section,
      openingBalance: Number(payload.openingBalance) || 0,
      editable: true,
    };
    await dispatchMutation('createAccount', `Added ledger ${account.code} · ${account.name}`, {
      account,
    });
    return account.id;
  };

  const handleUpdateLedgerAccount = async (
    accountId: string,
    payload: {
      code?: string;
      name?: string;
      section?: AccountSection;
      openingBalance?: number;
    }
  ) => {
    const existing = studioRef.current?.openingAccounts.find((a) => a.id === accountId);
    await dispatchMutation('updateAccount', `Altered ledger ${existing?.code ?? ''} ${payload.name ?? existing?.name ?? ''}`.trim(), {
      accountId,
      patch: payload,
    });
  };

  const handleDeleteLedgerAccount = async (accountId: string) => {
    const existing = studioRef.current?.openingAccounts.find((a) => a.id === accountId);
    await dispatchMutation('deleteAccount', `Removed ledger ${existing?.code ?? accountId}`, {
      accountId,
    });
  };

  const handlePostJournal = async (payload: {
    date: string;
    memo: string;
    debitAccountId: string;
    creditAccountId: string;
    amount: number;
    createdBy: string;
  }) => {
    const entry = {
      id: clientUid('jrn'),
      date: payload.date || new Date().toISOString().slice(0, 10),
      memo: payload.memo.trim(),
      debitAccountId: payload.debitAccountId,
      creditAccountId: payload.creditAccountId,
      amount: Number(payload.amount),
      createdBy: payload.createdBy || activeMember.name,
    };
    await dispatchMutation('postJournal', `Posted journal: ${entry.memo}`, { entry });
  };

  const handleSaveSheetUrl = (rawUrl: string): { ok: boolean; error?: string } => {
    const result = setOverrideSheetApiUrl(rawUrl);
    if (!result.ok) return { ok: false, error: result.error };
    const effective = getEffectiveSheetApiUrl();
    setActiveSheetUrl(effective);
    activeSheetUrlRef.current = effective;
    setSessionPin(null);
    setSyncError(null);
    void syncWithRemote({ silent: false });
    return { ok: true };
  };

  const handlePushFullSnapshot = async () => {
    if (!studioRef.current || !activeSheetUrlRef.current) return;
    await dispatchMutation('replaceAll', 'Pushed full studio snapshot to Google Sheets', {
      database: extractPureStudioDatabase(studioRef.current),
    });
  };

  const handleVerifyPin = async (pin: string): Promise<{ ok: boolean; error?: string }> => {
    const sheetUrl = activeSheetUrlRef.current;
    if (sheetUrl) {
      const res = await verifySheetPin(sheetUrl, pin);
      if (!res.ok) {
        return { ok: false, error: res.error || 'Incorrect edit PIN.' };
      }
      setSessionPin(pin);
      sessionPinRef.current = pin;
      setSyncError(null);
      if (pendingQueueRef.current.length > 0) {
        void syncWithRemote({ silent: true });
      }
      return { ok: true };
    }

    const res = await fetch('/api/auth/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = (await res.json()) as { ok?: boolean; token?: string | null; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Incorrect edit PIN.' };
    }
    setServerAuthToken(data.token ?? null);
    serverAuthTokenRef.current = data.token ?? null;
    setSyncError(null);
    if (pendingQueueRef.current.length > 0) {
      void syncWithRemote({ silent: true });
    }
    return { ok: true };
  };

  const handleLockDevice = () => {
    setSessionPin(null);
    sessionPinRef.current = null;
    setServerAuthToken(null);
    serverAuthTokenRef.current = null;
  };

  const handleSetupServerPin = async (pin: string): Promise<{ ok: boolean; error?: string }> => {
    const res = await fetch('/api/auth/setup-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = (await res.json()) as { ok?: boolean; token?: string; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Unable to set PIN.' };
    }
    setPinRequired(true);
    setServerAuthToken(data.token ?? null);
    serverAuthTokenRef.current = data.token ?? null;
    return { ok: true };
  };

  const handleUpdateServerPin = async (
    currentPin: string,
    newPin: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await fetch('/api/auth/update-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPin, newPin }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      pinRequired?: boolean;
      token?: string | null;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Unable to update PIN.' };
    }
    setPinRequired(Boolean(data.pinRequired));
    setServerAuthToken(data.token ?? null);
    serverAuthTokenRef.current = data.token ?? null;
    return { ok: true };
  };

  const handleRemovePendingItem = (opId: string) => {
    updateQueueState(pendingQueueRef.current.filter((item) => item.op.opId !== opId));
  };

  const handleClearPendingQueue = () => {
    updateQueueState([]);
    setSyncError(null);
  };

  const liveBankBalance =
    studio?.balanceSheet.assets.find((a) => a.id === 'acc-bank')?.amount ?? 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#FBFBFA] dark:bg-stone-950 text-stone-900 dark:text-stone-100">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewOrder={() => {
          if (ensureCanEdit()) setIsNewOrderOpen(true);
        }}
        isSyncing={isSyncing}
        isOnline={isOnline}
        lastSyncedAt={lastSyncedAt}
        pendingCount={pendingQueue.length}
        onSyncNow={() => void syncWithRemote({ silent: false })}
        onOpenSyncModal={() => {
          setSyncModalSection('sync');
          setSyncModalOpen(true);
        }}
        pinRequired={pinRequired}
        pinUnlocked={pinUnlocked}
        onTogglePinLock={() => {
          if (pinUnlocked) {
            handleLockDevice();
          } else {
            setIsPinPromptOpen(true);
          }
        }}
      />

      {studio && (
        <WorkspaceToolbar
          activeTab={activeTab}
          location={studio.location}
          period={studio.period}
          members={studio.members}
          activeMember={activeMember}
          activeUsers={activeUsers}
          onChangeMember={handleChangeMember}
          onAddMember={handleAddMember}
          onDeleteMember={handleDeleteMember}
          onOpenSyncSettings={(section = 'sync') => {
            setSyncModalSection(section);
            setSyncModalOpen(true);
          }}
          pendingCount={pendingQueue.length}
          sheetConnected={Boolean(activeSheetUrl)}
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
          onResetDemo={handleResetDemo}
          isResetting={isResetting}
          onClearEntries={handleClearEntries}
          isClearing={isClearing}
        />
      )}

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4">
        {pinRequired && !pinUnlocked && (
          <div className="mb-3 px-3.5 py-2 border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              Read-only mode active. Enter the studio edit PIN to create or modify entries.
            </span>
            <button
              type="button"
              onClick={() => setIsPinPromptOpen(true)}
              className="px-2.5 py-1 text-[11px] font-medium text-white bg-stone-900 dark:bg-amber-600 rounded-md cursor-pointer"
            >
              Unlock to Edit
            </button>
          </div>
        )}

        {syncNotice && (
          <div className="mb-3 px-3.5 py-2 border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 rounded-lg flex items-center justify-between text-xs text-stone-700 dark:text-stone-300">
            <span>
              <strong className="font-medium text-stone-900 dark:text-stone-100">
                {syncNotice.actorName}
              </strong>{' '}
              · {syncNotice.summary}
            </span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-24 bg-stone-200/70 dark:bg-stone-800/70 rounded-xl" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 h-72 bg-stone-200/70 dark:bg-stone-800/70 rounded-xl" />
              <div className="lg:col-span-5 h-72 bg-stone-200/70 dark:bg-stone-800/70 rounded-xl" />
            </div>
          </div>
        ) : error || !studio ? (
          <div className="border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 rounded-xl p-6 max-w-lg mx-auto text-center">
            <p className="text-sm font-medium text-red-800 dark:text-red-300">
              {error ?? 'Studio database unavailable.'}
            </p>
            <button
              type="button"
              onClick={() => void syncWithRemote({ silent: false })}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-stone-900 dark:bg-amber-600 rounded-lg cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewView
                studio={studio}
                onOpenOrder={(orderId) => {
                  setSelectedOrderId(orderId);
                  setActiveTab('orders');
                }}
                onNewOrder={() => {
                  if (ensureCanEdit()) setIsNewOrderOpen(true);
                }}
                onUpdateOrderStage={async (orderId, stage) => {
                  await handleUpdateOrder(orderId, { stage });
                }}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersView
                orders={studio.orders}
                activeMember={activeMember}
                selectedOrderId={selectedOrderId}
                viewMode={ordersViewMode}
                onChangeViewMode={setOrdersViewMode}
                onSelectOrder={setSelectedOrderId}
                onOpenNewOrder={() => {
                  if (ensureCanEdit()) setIsNewOrderOpen(true);
                }}
                onUpdateOrder={handleUpdateOrder}
                onDeleteOrder={handleDeleteOrder}
              />
            )}

            {activeTab === 'bank' && (
              <BankFeedView
                bankFeed={studio.bankFeed}
                orders={studio.orders}
                budgets={studio.budgets}
                openingAccounts={studio.openingAccounts}
                liveBankBalance={liveBankBalance}
                activeMember={activeMember}
                initialTxId={pendingReconcileTxId}
                onClearInitialTx={() => setPendingReconcileTxId(null)}
                onImportRows={handleImportBankRows}
                onReconcile={handleReconcileBankTx}
                onCreateLedger={handleCreateLedgerAccount}
                onUpdateLedger={handleUpdateLedgerAccount}
                onDeleteLedger={handleDeleteLedgerAccount}
              />
            )}

            {activeTab === 'budgets' && (
              <BudgetsView
                budgets={studio.budgetsWithActuals}
                activeMember={activeMember}
                onCreateBudget={handleCreateBudget}
                onUpdateBudget={handleUpdateBudget}
                onAddComment={handleAddBudgetComment}
              />
            )}

            {activeTab === 'statements' && (
              <StatementsView
                studio={studio}
                activeMember={activeMember}
                onCreateLedger={handleCreateLedgerAccount}
                onUpdateLedger={handleUpdateLedgerAccount}
                onDeleteLedger={handleDeleteLedgerAccount}
                onPostJournal={handlePostJournal}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-stone-200 dark:border-stone-800 py-3 px-4 sm:px-6 text-xs text-stone-500 dark:text-stone-400">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Farac Change · Kids &amp; Women Customized Clothing Studio</span>
          <span>Kozhikode, Kerala</span>
        </div>
      </footer>

      <NewOrderModal
        isOpen={isNewOrderOpen}
        onClose={() => setIsNewOrderOpen(false)}
        activeMember={activeMember}
        onSubmit={handleCreateOrder}
      />

      <SyncSettingsModal
        isOpen={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        initialSection={syncModalSection}
        activeSheetUrl={activeSheetUrl}
        isOnline={isOnline}
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        syncError={syncError}
        pendingQueue={pendingQueue}
        onSyncNow={() => syncWithRemote({ silent: false })}
        onPushFullSnapshot={handlePushFullSnapshot}
        onSaveSheetUrl={handleSaveSheetUrl}
        onRemovePendingItem={handleRemovePendingItem}
        onClearPendingQueue={handleClearPendingQueue}
        pinRequired={pinRequired}
        pinUnlocked={pinUnlocked}
        pinConfiguredByEnv={pinConfiguredByEnv}
        onOpenPinPrompt={() => setIsPinPromptOpen(true)}
        onLockDevice={handleLockDevice}
        onSetupServerPin={handleSetupServerPin}
        onUpdateServerPin={handleUpdateServerPin}
      />

      <PinPromptModal
        isOpen={isPinPromptOpen}
        onClose={() => setIsPinPromptOpen(false)}
        onVerify={handleVerifyPin}
      />
    </div>
  );
}
