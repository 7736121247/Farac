import 'dotenv/config';
import express, { type Request } from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  getPinAuthStatus,
  isServerPinValid,
  issueEditToken,
  setupInitialServerPin,
  updateOrRemoveServerPin,
  verifyEditBearerHeader,
} from './server/auth.ts';
import {
  computeStudioState,
  createClearedDatabase,
  createSeedDatabase,
  isDebitNormalSection,
  nextOrderCode,
  readDatabase,
  STRUCTURAL_ACCOUNT_IDS,
  writeDatabase,
} from './server/store.ts';
import {
  applyStudioMutation,
  type StudioMutationOp,
} from './src/lib/studioCompute.ts';
import type {
  AccountSection,
  ActiveCollaborator,
  BankTransaction,
  BudgetCategory,
  CustomOrder,
  OpeningAccount,
  OrderCategory,
  OrderStage,
  PaymentMethod,
  StudioDatabase,
  StudioMember,
  StudioStateResponse,
} from './src/types/studio.ts';

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '4mb' }));

  const studioWss = new WebSocketServer({ noServer: true });
  const activeSessions = new Map<WebSocket, ActiveCollaborator>();
  let studioRevision = 1;

  const broadcastJson = (payload: unknown) => {
    const encoded = JSON.stringify(payload);
    for (const client of studioWss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  };

  const broadcastPresence = () => {
    broadcastJson({
      type: 'presence:update',
      users: Array.from(activeSessions.values()),
    });
  };

  const actorFromReq = (req: Request, fallback = 'Studio User'): string => {
    const raw = req.header('x-studio-actor');
    return raw && raw.trim() ? raw.trim() : fallback;
  };

  const commitAndBroadcast = (
    db: StudioDatabase,
    actorName: string,
    summary: string
  ): StudioStateResponse => {
    writeDatabase(db);
    studioRevision += 1;
    const state = computeStudioState(db);
    broadcastJson({
      type: 'studio:state',
      revision: studioRevision,
      actorName,
      summary,
      state,
    });
    return state;
  };

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (url.pathname === '/ws/studio') {
        studioWss.handleUpgrade(request, socket, head, (ws) => {
          studioWss.emit('connection', ws, request);
        });
      }
    } catch {
      // Ignore malformed upgrade URLs
    }
  });

  studioWss.on('connection', (ws) => {
    const defaultSession: ActiveCollaborator = {
      sessionId: uid('sess'),
      memberId: 'mem-1',
      memberName: 'Aysha Fareedha',
      memberRole: 'Founder & Lead Designer',
      activeTab: 'overview',
      connectedAt: new Date().toISOString(),
    };
    activeSessions.set(ws, defaultSession);

    const db = readDatabase();
    ws.send(
      JSON.stringify({
        type: 'studio:init',
        revision: studioRevision,
        state: computeStudioState(db),
        users: Array.from(activeSessions.values()),
      })
    );
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          sessionId?: string;
          memberId?: string;
          memberName?: string;
          memberRole?: string;
          activeTab?: string;
        };
        if (msg.type === 'presence:hello' || msg.type === 'presence:update') {
          const prev = activeSessions.get(ws) ?? defaultSession;
          activeSessions.set(ws, {
            sessionId: msg.sessionId?.trim() || prev.sessionId,
            memberId: msg.memberId?.trim() || prev.memberId,
            memberName: msg.memberName?.trim() || prev.memberName,
            memberRole: msg.memberRole?.trim() || prev.memberRole,
            activeTab: msg.activeTab?.trim() || prev.activeTab,
            connectedAt: prev.connectedAt,
          });
          broadcastPresence();
        } else if (msg.type === 'studio:sync') {
          const currentDb = readDatabase();
          ws.send(
            JSON.stringify({
              type: 'studio:state',
              revision: studioRevision,
              actorName: '',
              summary: '',
              state: computeStudioState(currentDb),
            })
          );
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    ws.on('close', () => {
      activeSessions.delete(ws);
      broadcastPresence();
    });
  });

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, studio: 'Farac Change', activeUsers: activeSessions.size });
  });

  // Optional Edit PIN status & session verification
  app.get('/api/auth/status', (_req, res) => {
    res.json(getPinAuthStatus());
  });

  app.post('/api/auth/verify-pin', (req, res) => {
    const body = req.body as { pin?: string };
    const { pinRequired } = getPinAuthStatus();
    if (!pinRequired) {
      res.json({ ok: true, pinRequired: false, token: null });
      return;
    }
    const pin = String(body.pin ?? '');
    if (!isServerPinValid(pin)) {
      res.status(401).json({ ok: false, error: 'Incorrect edit PIN.' });
      return;
    }
    res.json({ ok: true, pinRequired: true, token: issueEditToken() });
  });

  app.post('/api/auth/setup-pin', (req, res) => {
    const body = req.body as { pin?: string };
    const result = setupInitialServerPin(String(body.pin ?? ''));
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({ ok: true, pinRequired: true, token: result.token });
  });

  app.post('/api/auth/update-pin', (req, res) => {
    const body = req.body as { currentPin?: string; newPin?: string };
    const result = updateOrRemoveServerPin(
      String(body.currentPin ?? ''),
      String(body.newPin ?? '')
    );
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      pinRequired: getPinAuthStatus().pinRequired,
      token: result.token ?? null,
    });
  });

  // Enforce edit PIN on mutating API routes when configured
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    if (req.path.startsWith('/auth/')) {
      next();
      return;
    }
    if (!verifyEditBearerHeader(req.header('authorization'), req.header('x-studio-pin'))) {
      res.status(401).json({
        error: 'Edit PIN required. Unlock this device to save changes.',
        code: 'INVALID_PIN',
      });
      return;
    }
    next();
  });

  // Full studio snapshot with computed P&L and Balance Sheet
  app.get('/api/studio', (_req, res) => {
    const db = readDatabase();
    res.json(computeStudioState(db));
  });

  // Deterministic mutation endpoint matching Google Apps Script op format
  app.post('/api/studio/apply', (req, res) => {
    const op = req.body as Partial<StudioMutationOp>;
    if (!op || typeof op.action !== 'string' || typeof op.opId !== 'string') {
      res.status(400).json({ error: 'Valid studio mutation operation required.' });
      return;
    }
    const db = readDatabase();
    const nextDb = applyStudioMutation(db, {
      opId: op.opId,
      action: op.action,
      actor: actorFromReq(req, typeof op.actor === 'string' ? op.actor : 'Studio User'),
      summary: typeof op.summary === 'string' ? op.summary : op.action,
      timestamp: typeof op.timestamp === 'string' ? op.timestamp : new Date().toISOString(),
      data: op.data && typeof op.data === 'object' ? op.data : {},
    });
    res.json(
      commitAndBroadcast(
        nextDb,
        actorFromReq(req, typeof op.actor === 'string' ? op.actor : 'Studio User'),
        typeof op.summary === 'string' ? op.summary : op.action
      )
    );
  });

  // Reset to clean seed data
  app.post('/api/studio/reset', (req, res) => {
    const seed = createSeedDatabase();
    res.json(commitAndBroadcast(seed, actorFromReq(req), 'Reset studio sample records'));
  });

  // Delete all entries (orders, bank feed, journal entries, cash expenses, notes, opening balances)
  app.post('/api/studio/clear', (req, res) => {
    const current = readDatabase();
    const cleared = createClearedDatabase(current);
    res.json(commitAndBroadcast(cleared, actorFromReq(req), 'Deleted all studio entries'));
  });

  // Restore/mirror studio snapshot from Google Sheets sync
  app.post('/api/studio/restore', (req, res) => {
    const payload = req.body as Partial<StudioDatabase>;
    if (
      !payload ||
      !Array.isArray(payload.orders) ||
      !Array.isArray(payload.budgets) ||
      !Array.isArray(payload.bankFeed) ||
      !Array.isArray(payload.openingAccounts) ||
      !Array.isArray(payload.journalEntries) ||
      !Array.isArray(payload.members)
    ) {
      res.status(400).json({ error: 'Invalid Farac Change studio snapshot format.' });
      return;
    }
    const seed = createSeedDatabase();
    const restored: StudioDatabase = {
      studioName: typeof payload.studioName === 'string' && payload.studioName.trim() ? payload.studioName : seed.studioName,
      location: typeof payload.location === 'string' && payload.location.trim() ? payload.location : seed.location,
      period: typeof payload.period === 'string' && payload.period.trim() ? payload.period : seed.period,
      members: payload.members.length > 0 ? payload.members : seed.members,
      orders: payload.orders,
      budgets: payload.budgets,
      bankFeed: payload.bankFeed,
      openingAccounts: payload.openingAccounts,
      journalEntries: payload.journalEntries,
    };
    res.json(commitAndBroadcast(restored, actorFromReq(req), 'Synced studio records'));
  });

  // Add studio collaborator
  app.post('/api/members', (req, res) => {
    const db = readDatabase();
    const body = req.body as { name?: string; role?: string };
    const name = String(body.name ?? '').trim();
    const role = String(body.role ?? '').trim() || 'Studio Team';
    if (!name) {
      res.status(400).json({ error: 'Collaborator name is required.' });
      return;
    }
    if (db.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      res.status(400).json({ error: `Team member "${name}" already exists.` });
      return;
    }
    const newMember: StudioMember = {
      id: uid('mem'),
      name,
      role,
    };
    db.members.push(newMember);
    const state = commitAndBroadcast(db, actorFromReq(req, name), `Added team user ${name}`);
    res.status(201).json({ ...state, createdMemberId: newMember.id });
  });

  // Delete studio collaborator (keeps at least 1 worker)
  app.delete('/api/members/:id', (req, res) => {
    const db = readDatabase();
    if (db.members.length <= 1) {
      res.status(400).json({ error: 'At least one studio worker must remain active.' });
      return;
    }
    const idx = db.members.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Worker not found.' });
      return;
    }
    const [removed] = db.members.splice(idx, 1);
    const fallbackOwner = db.members[0]?.name ?? 'Aysha Fareedha';
    for (const budget of db.budgets) {
      if (budget.owner === removed.name) {
        budget.owner = fallbackOwner;
      }
    }
    res.json(commitAndBroadcast(db, actorFromReq(req), `Removed worker ${removed.name}`));
  });

  // Create custom garment order
  app.post('/api/orders', (req, res) => {
    const db = readDatabase();
    const body = req.body as {
      clientName?: string;
      clientPhone?: string;
      category?: OrderCategory;
      garmentType?: string;
      fabricNotes?: string;
      measurements?: string;
      deliveryDate?: string;
      totalAmount?: number;
      advanceAmount?: number;
      advanceMethod?: PaymentMethod;
      assignedArtisan?: string;
      recordedBy?: string;
    };

    const clientName = String(body.clientName ?? '').trim();
    const garmentType = String(body.garmentType ?? '').trim();
    const totalAmount = Number(body.totalAmount ?? 0);
    const advanceAmount = Math.max(0, Number(body.advanceAmount ?? 0));

    if (!clientName || !garmentType || !Number.isFinite(totalAmount) || totalAmount <= 0) {
      res.status(400).json({ error: 'Client name, garment style, and positive total amount are required.' });
      return;
    }

    const orderId = uid('ord');
    const orderCode = nextOrderCode(db.orders);
    const today = new Date().toISOString().slice(0, 10);
    const payments =
      advanceAmount > 0
        ? [
            {
              id: uid('pay'),
              date: today,
              amount: Math.min(advanceAmount, totalAmount),
              method: body.advanceMethod ?? 'UPI',
              reference: `ADV/${orderCode}`,
              recordedBy: body.recordedBy ?? 'Aysha Fareedha',
            },
          ]
        : [];

    const newOrder: CustomOrder = {
      id: orderId,
      orderCode,
      clientName,
      clientPhone: String(body.clientPhone ?? '').trim() || '—',
      category: body.category === 'Kids' ? 'Kids' : 'Women',
      garmentType,
      fabricNotes: String(body.fabricNotes ?? '').trim() || 'Custom studio selection',
      measurements: String(body.measurements ?? '').trim() || 'Standard fitting chart pending',
      stage: 'Measurement',
      orderDate: today,
      deliveryDate: String(body.deliveryDate ?? '').trim() || today,
      totalAmount,
      paidAmount: Math.min(advanceAmount, totalAmount),
      assignedArtisan: String(body.assignedArtisan ?? '').trim() || 'Aysha Fareedha',
      payments,
    };

    db.orders.unshift(newOrder);
    res.status(201).json(
      commitAndBroadcast(db, actorFromReq(req, newOrder.payments[0]?.recordedBy), `Created order ${orderCode}`)
    );
  });

  // Update order stage, details, or record a payment
  app.patch('/api/orders/:id', (req, res) => {
    const db = readDatabase();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const body = req.body as {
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
    };

    if (body.stage) order.stage = body.stage;
    if (typeof body.measurements === 'string') order.measurements = body.measurements;
    if (typeof body.fabricNotes === 'string') order.fabricNotes = body.fabricNotes;
    if (typeof body.deliveryDate === 'string') order.deliveryDate = body.deliveryDate;
    if (typeof body.assignedArtisan === 'string') order.assignedArtisan = body.assignedArtisan;

    if (body.payment && Number(body.payment.amount) > 0) {
      const amount = Number(body.payment.amount);
      const today = new Date().toISOString().slice(0, 10);
      order.payments.push({
        id: uid('pay'),
        date: today,
        amount,
        method: body.payment.method ?? 'UPI',
        reference: body.payment.reference?.trim() || `RCPT/${order.orderCode}`,
        recordedBy: body.payment.recordedBy ?? 'Aysha Fareedha',
      });
      order.paidAmount += amount;
    }

    res.json(commitAndBroadcast(db, actorFromReq(req, body.payment?.recordedBy), `Updated order ${order.orderCode}`));
  });

  // Delete order
  app.delete('/api/orders/:id', (req, res) => {
    const db = readDatabase();
    const index = db.orders.findIndex((o) => o.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const [removed] = db.orders.splice(index, 1);
    // Unmatch any bank feed transactions linked to this order so accounting remains consistent
    for (const tx of db.bankFeed) {
      if (tx.matchedTargetType === 'order' && tx.matchedTargetId === removed.id) {
        tx.status = 'unmatched';
        delete tx.matchedTargetType;
        delete tx.matchedTargetId;
        delete tx.matchedLabel;
        delete tx.reconciledBy;
        delete tx.reconciledAt;
      }
    }
    res.json(commitAndBroadcast(db, actorFromReq(req), `Deleted order ${removed.orderCode}`));
  });

  // Create budget category
  app.post('/api/budgets', (req, res) => {
    const db = readDatabase();
    const body = req.body as {
      name?: string;
      group?: 'cogs' | 'opex';
      allocated?: number;
      owner?: string;
      description?: string;
    };

    const name = String(body.name ?? '').trim();
    const allocated = Number(body.allocated ?? 0);
    if (!name || !Number.isFinite(allocated) || allocated < 0) {
      res.status(400).json({ error: 'Valid budget name and allocated amount required.' });
      return;
    }

    const budget: BudgetCategory = {
      id: uid('bdg'),
      name,
      group: body.group === 'cogs' ? 'cogs' : 'opex',
      allocated,
      directSpent: 0,
      owner: String(body.owner ?? '').trim() || 'Aysha Fareedha',
      description: String(body.description ?? '').trim() || 'Studio operating budget line',
      comments: [],
    };
    db.budgets.push(budget);
    res.status(201).json(commitAndBroadcast(db, actorFromReq(req, budget.owner), `Created budget ${name}`));
  });

  // Update budget allocation or add direct cash expense
  app.patch('/api/budgets/:id', (req, res) => {
    const db = readDatabase();
    const budget = db.budgets.find((b) => b.id === req.params.id);
    if (!budget) {
      res.status(404).json({ error: 'Budget category not found' });
      return;
    }

    const body = req.body as {
      allocated?: number;
      addDirectExpense?: number;
      owner?: string;
      description?: string;
    };

    if (typeof body.allocated === 'number' && body.allocated >= 0) {
      budget.allocated = body.allocated;
    }
    if (typeof body.addDirectExpense === 'number' && body.addDirectExpense > 0) {
      budget.directSpent += body.addDirectExpense;
    }
    if (typeof body.owner === 'string' && body.owner.trim()) {
      budget.owner = body.owner.trim();
    }
    if (typeof body.description === 'string') {
      budget.description = body.description.trim();
    }

    res.json(commitAndBroadcast(db, actorFromReq(req), `Updated budget ${budget.name}`));
  });

  // Add collaborative comment to a budget
  app.post('/api/budgets/:id/comments', (req, res) => {
    const db = readDatabase();
    const budget = db.budgets.find((b) => b.id === req.params.id);
    if (!budget) {
      res.status(404).json({ error: 'Budget category not found' });
      return;
    }

    const body = req.body as { author?: string; role?: string; text?: string };
    const text = String(body.text ?? '').trim();
    if (!text) {
      res.status(400).json({ error: 'Comment text is required.' });
      return;
    }

    budget.comments.push({
      id: uid('cmt'),
      author: String(body.author ?? 'Aysha Fareedha'),
      role: String(body.role ?? 'Studio Team'),
      text,
      createdAt: new Date().toISOString(),
    });

    res.status(201).json(commitAndBroadcast(db, actorFromReq(req, body.author), `Commented on ${budget.name}`));
  });

  // Import bank feed entries (CSV rows or manual entry)
  app.post('/api/bank-feed/import', (req, res) => {
    const db = readDatabase();
    const body = req.body as {
      rows?: Array<{
        date: string;
        accountName?: string;
        reference?: string;
        narration: string;
        direction: 'credit' | 'debit';
        amount: number;
      }>;
    };

    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'At least one valid bank transaction row is required.' });
      return;
    }

    const added: BankTransaction[] = [];
    rows.forEach((row, idx) => {
      const amount = Number(row.amount);
      if (!row.narration?.trim() || !Number.isFinite(amount) || amount <= 0) return;
      added.push({
        id: uid(`bnk-${idx}`),
        date: row.date || new Date().toISOString().slice(0, 10),
        accountName: row.accountName?.trim() || 'Federal Bank Kozhikode CA',
        reference: row.reference?.trim() || `TXN/${Date.now().toString().slice(-6)}${idx}`,
        narration: row.narration.trim(),
        direction: row.direction === 'credit' ? 'credit' : 'debit',
        amount,
        status: 'unmatched',
      });
    });

    if (added.length === 0) {
      res.status(400).json({ error: 'No valid rows found in import payload.' });
      return;
    }

    db.bankFeed = [...added, ...db.bankFeed];
    res.status(201).json(
      commitAndBroadcast(db, actorFromReq(req), `Imported ${added.length} bank feed item(s)`)
    );
  });

  // Reconcile / Unmatch / Exclude bank transaction
  app.patch('/api/bank-feed/:id/reconcile', (req, res) => {
    const db = readDatabase();
    const tx = db.bankFeed.find((t) => t.id === req.params.id);
    if (!tx) {
      res.status(404).json({ error: 'Bank transaction not found' });
      return;
    }

    const body = req.body as {
      action: 'match' | 'unmatch' | 'exclude';
      targetType?: 'order' | 'budget' | 'account';
      targetId?: string;
      reconciledBy?: string;
    };

    // If previously matched to an order, remove the linked payment from that order first
    if (tx.status === 'matched' && tx.matchedTargetType === 'order' && tx.matchedTargetId) {
      const prevOrder = db.orders.find((o) => o.id === tx.matchedTargetId);
      if (prevOrder) {
        const payIdx = prevOrder.payments.findIndex((p) => p.bankTransactionId === tx.id);
        if (payIdx !== -1) {
          const [removedPay] = prevOrder.payments.splice(payIdx, 1);
          prevOrder.paidAmount = Math.max(0, prevOrder.paidAmount - removedPay.amount);
        }
      }
    }

    if (body.action === 'unmatch') {
      tx.status = 'unmatched';
      delete tx.matchedTargetType;
      delete tx.matchedTargetId;
      delete tx.matchedLabel;
      delete tx.reconciledBy;
      delete tx.reconciledAt;
      res.json(commitAndBroadcast(db, actorFromReq(req), 'Unmatched bank transaction'));
      return;
    }

    if (body.action === 'exclude') {
      tx.status = 'excluded';
      tx.matchedLabel = 'Excluded duplicate / memo';
      tx.reconciledBy = body.reconciledBy ?? 'Aysha Fareedha';
      tx.reconciledAt = new Date().toISOString();
      delete tx.matchedTargetType;
      delete tx.matchedTargetId;
      res.json(commitAndBroadcast(db, actorFromReq(req, body.reconciledBy), 'Excluded bank transaction'));
      return;
    }

    // Match action
    if (!body.targetType || !body.targetId) {
      res.status(400).json({ error: 'targetType and targetId are required to match a transaction.' });
      return;
    }

    let matchedLabel = '';

    if (body.targetType === 'order') {
      const order = db.orders.find((o) => o.id === body.targetId);
      if (!order) {
        res.status(404).json({ error: 'Target order not found' });
        return;
      }
      if (tx.direction !== 'credit') {
        res.status(400).json({ error: 'Only credit deposits can be matched to customer orders.' });
        return;
      }
      order.payments.push({
        id: uid('pay'),
        date: tx.date,
        amount: tx.amount,
        method: tx.reference.startsWith('UPI') ? 'UPI' : 'Bank Transfer',
        reference: tx.reference,
        recordedBy: body.reconciledBy ?? 'Aysha Fareedha',
        bankTransactionId: tx.id,
      });
      order.paidAmount += tx.amount;
      matchedLabel = `${order.orderCode} · ${order.clientName}`;
    } else if (body.targetType === 'budget') {
      const budget = db.budgets.find((b) => b.id === body.targetId);
      if (!budget) {
        res.status(404).json({ error: 'Target budget category not found' });
        return;
      }
      matchedLabel = budget.name;
    } else if (body.targetType === 'account') {
      if (body.targetId === 'rev-other') {
        matchedLabel = 'Alterations, Styling & Misc Revenue';
      } else {
        const acc = db.openingAccounts.find((a) => a.id === body.targetId);
        if (!acc) {
          res.status(404).json({ error: 'Target ledger account not found' });
          return;
        }
        matchedLabel = acc.name;
      }
    }

    tx.status = 'matched';
    tx.matchedTargetType = body.targetType;
    tx.matchedTargetId = body.targetId;
    tx.matchedLabel = matchedLabel;
    tx.reconciledBy = body.reconciledBy ?? 'Aysha Fareedha';
    tx.reconciledAt = new Date().toISOString();

    res.json(
      commitAndBroadcast(db, actorFromReq(req, body.reconciledBy), `Reconciled bank entry to ${matchedLabel}`)
    );
  });

  const VALID_SECTIONS: AccountSection[] = ['asset', 'liability', 'equity', 'revenue', 'expense'];

  // Create a new ledger account (can be added on the fly during a new entry)
  app.post('/api/ledger/accounts', (req, res) => {
    const db = readDatabase();
    const body = req.body as {
      code?: string;
      name?: string;
      section?: AccountSection;
      openingBalance?: number;
    };

    const code = String(body.code ?? '').trim();
    const name = String(body.name ?? '').trim();
    const section = body.section;
    const openingBalance = body.openingBalance === undefined ? 0 : Number(body.openingBalance);

    if (!code || !name || !section || !VALID_SECTIONS.includes(section)) {
      res.status(400).json({ error: 'Ledger code, name, and valid accounting section are required.' });
      return;
    }
    if (!Number.isFinite(openingBalance)) {
      res.status(400).json({ error: 'Opening balance must be a valid number.' });
      return;
    }
    if (db.openingAccounts.some((a) => a.code.toLowerCase() === code.toLowerCase())) {
      res.status(400).json({ error: `Ledger code "${code}" already exists.` });
      return;
    }
    if (db.openingAccounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
      res.status(400).json({ error: `Ledger "${name}" already exists.` });
      return;
    }

    const newAccount: OpeningAccount = {
      id: uid('acc'),
      code,
      name,
      section,
      openingBalance,
      editable: true,
    };

    db.openingAccounts.push(newAccount);

    if (openingBalance !== 0) {
      const capital = db.openingAccounts.find((a) => a.id === 'acc-capital');
      if (capital) {
        capital.openingBalance += isDebitNormalSection(section) ? openingBalance : -openingBalance;
      }
    }

    const state = commitAndBroadcast(db, actorFromReq(req), `Added ledger ${code} · ${name}`);
    res.status(201).json({
      ...state,
      createdAccountId: newAccount.id,
    });
  });

  // Alter an existing ledger account (code, name, section, and/or opening balance)
  app.patch('/api/ledger/accounts/:id', (req, res) => {
    const db = readDatabase();
    const acc = db.openingAccounts.find((a) => a.id === req.params.id);
    if (!acc || !acc.editable) {
      res.status(404).json({ error: 'Editable ledger account not found' });
      return;
    }

    const body = req.body as {
      code?: string;
      name?: string;
      section?: AccountSection;
      openingBalance?: number;
    };

    const nextCode = body.code !== undefined ? String(body.code).trim() : acc.code;
    const nextName = body.name !== undefined ? String(body.name).trim() : acc.name;
    const nextSection = body.section !== undefined ? body.section : acc.section;
    const nextVal =
      body.openingBalance !== undefined ? Number(body.openingBalance) : acc.openingBalance;

    if (!nextCode || !nextName) {
      res.status(400).json({ error: 'Ledger code and name cannot be empty.' });
      return;
    }
    if (!VALID_SECTIONS.includes(nextSection)) {
      res.status(400).json({ error: 'Invalid ledger section.' });
      return;
    }
    if (STRUCTURAL_ACCOUNT_IDS.has(acc.id) && nextSection !== acc.section) {
      res.status(400).json({
        error: 'Core Cash, Bank, Capital, and Retained Earnings ledgers cannot change section.',
      });
      return;
    }
    if (!Number.isFinite(nextVal)) {
      res.status(400).json({ error: 'Invalid opening balance number.' });
      return;
    }
    if (
      db.openingAccounts.some(
        (a) => a.id !== acc.id && a.code.toLowerCase() === nextCode.toLowerCase()
      )
    ) {
      res.status(400).json({ error: `Ledger code "${nextCode}" is already used by another ledger.` });
      return;
    }
    if (
      db.openingAccounts.some(
        (a) => a.id !== acc.id && a.name.toLowerCase() === nextName.toLowerCase()
      )
    ) {
      res.status(400).json({ error: `Ledger name "${nextName}" is already used by another ledger.` });
      return;
    }

    const prevSection = acc.section;
    const prevVal = acc.openingBalance;

    acc.code = nextCode;
    acc.name = nextName;
    acc.section = nextSection;
    acc.openingBalance = nextVal;

    // Symmetrically update Owner's Capital (or Retained Earnings when editing Capital) to preserve Balance Sheet identity
    if (acc.id !== 'acc-capital') {
      const capital = db.openingAccounts.find((a) => a.id === 'acc-capital');
      if (capital) {
        const prevSigned = isDebitNormalSection(prevSection) ? prevVal : -prevVal;
        const nextSigned = isDebitNormalSection(nextSection) ? nextVal : -nextVal;
        capital.openingBalance += nextSigned - prevSigned;
      }
    } else {
      const retained = db.openingAccounts.find((a) => a.id === 'acc-retained');
      if (retained) {
        retained.openingBalance -= nextVal - prevVal;
      }
    }

    // Keep reconciled bank feed labels in sync if the ledger name was altered
    for (const tx of db.bankFeed) {
      if (tx.status === 'matched' && tx.matchedTargetType === 'account' && tx.matchedTargetId === acc.id) {
        tx.matchedLabel = acc.name;
      }
    }

    res.json(commitAndBroadcast(db, actorFromReq(req), `Altered ledger ${acc.code} · ${acc.name}`));
  });

  // Delete an unused custom ledger account
  app.delete('/api/ledger/accounts/:id', (req, res) => {
    const db = readDatabase();
    const idx = db.openingAccounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ledger account not found.' });
      return;
    }
    const acc = db.openingAccounts[idx];
    if (STRUCTURAL_ACCOUNT_IDS.has(acc.id)) {
      res.status(400).json({ error: 'Core studio cash, bank, and equity ledgers cannot be deleted.' });
      return;
    }
    const usedInJournal = db.journalEntries.some(
      (j) => j.debitAccountId === acc.id || j.creditAccountId === acc.id
    );
    if (usedInJournal) {
      res.status(400).json({
        error: 'Cannot delete a ledger referenced by posted journal entries. You can alter its name or code instead.',
      });
      return;
    }
    const usedInBank = db.bankFeed.some(
      (tx) => tx.status === 'matched' && tx.matchedTargetType === 'account' && tx.matchedTargetId === acc.id
    );
    if (usedInBank) {
      res.status(400).json({
        error: 'Cannot delete a ledger matched to bank feed entries. Unmatch those rows or alter the ledger instead.',
      });
      return;
    }

    if (acc.openingBalance !== 0) {
      const capital = db.openingAccounts.find((a) => a.id === 'acc-capital');
      if (capital) {
        capital.openingBalance -= isDebitNormalSection(acc.section)
          ? acc.openingBalance
          : -acc.openingBalance;
      }
    }

    db.openingAccounts.splice(idx, 1);
    res.json(commitAndBroadcast(db, actorFromReq(req), `Removed ledger ${acc.code} · ${acc.name}`));
  });

  // Record a double-entry studio journal entry (e.g. inventory purchase with cash, vendor settlement, owner withdrawal)
  app.post('/api/ledger/journal', (req, res) => {
    const db = readDatabase();
    const body = req.body as {
      date?: string;
      memo?: string;
      debitAccountId?: string;
      creditAccountId?: string;
      amount?: number;
      createdBy?: string;
    };
    const amount = Number(body.amount ?? 0);
    if (
      !body.memo?.trim() ||
      !body.debitAccountId ||
      !body.creditAccountId ||
      body.debitAccountId === body.creditAccountId ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      res.status(400).json({ error: 'Distinct debit/credit accounts, memo, and positive amount are required.' });
      return;
    }

    db.journalEntries.unshift({
      id: uid('jrn'),
      date: body.date || new Date().toISOString().slice(0, 10),
      memo: body.memo.trim(),
      debitAccountId: body.debitAccountId,
      creditAccountId: body.creditAccountId,
      amount,
      createdBy: body.createdBy ?? 'Aysha Fareedha',
    });

    res.status(201).json(
      commitAndBroadcast(db, actorFromReq(req, body.createdBy), `Posted journal: ${body.memo.trim()}`)
    );
  });

  // Vite dev middleware or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !disableHmr,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Farac Change studio server running on http://localhost:${PORT}`);
  });
}

startServer();
