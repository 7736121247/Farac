/**
 * Farac Change Studio - Google Apps Script Web App Backend
 * ---------------------------------------------------------
 * Sheet tabs managed automatically:
 *   1. Orders   - Custom garment orders (women & kids)
 *   2. Accounts - Bank feed, budgets, ledger accounts, journals, members, settings
 *   3. Logs     - Append-only sync audit log & idempotency guard (opId)
 *
 * Optional Edit PIN Protection:
 *   Project Settings -> Script Properties -> Add property:
 *     Key:   FARAC_EDIT_PIN
 *     Value: (your chosen 4-8 digit PIN, e.g. 2468)
 *   Leave unset to allow editing without a PIN.
 *
 * Deploy Instructions:
 *   1. Create a new Google Sheet (e.g., "Farac Change Studio Data").
 *   2. Open Extensions -> Apps Script and paste this file into Code.gs.
 *   3. Click Deploy -> New deployment -> Web app.
 *   4. Execute as: Me | Who has access: Anyone.
 *   5. Copy the Web App URL (ends in /exec) into VITE_SHEET_API_URL
 *      or paste it inside the app's Sync Settings dialog on each phone.
 */

const SHEET_ORDERS = 'Orders';
const SHEET_ACCOUNTS = 'Accounts';
const SHEET_LOGS = 'Logs';
const STRUCTURAL_IDS = ['acc-cash', 'acc-bank', 'acc-capital', 'acc-retained'];

const ORDERS_HEADERS = [
  'id',
  'orderCode',
  'clientName',
  'clientPhone',
  'category',
  'garmentType',
  'fabricNotes',
  'measurements',
  'stage',
  'orderDate',
  'deliveryDate',
  'totalAmount',
  'paidAmount',
  'assignedArtisan',
  'paymentsJson',
  'updatedAt',
];

const ACCOUNTS_HEADERS = [
  'type',
  'id',
  'code',
  'name',
  'date',
  'amount',
  'status',
  'category',
  'payloadJson',
  'updatedAt',
];

const LOGS_HEADERS = [
  'timestamp',
  'opId',
  'actor',
  'action',
  'summary',
  'status',
  'details',
];

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'getAll';
    ensureSheets_();
    const state = readAllState_();
    const props = PropertiesService.getScriptProperties();
    const updatedAt = props.getProperty('FARAC_LAST_UPDATED') || new Date().toISOString();
    const version = Number(props.getProperty('FARAC_VERSION') || '1');
    const pinRequired = Boolean(getEditPin_());

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        studio: state.studioName,
        version: version,
        updatedAt: updatedAt,
        pinRequired: pinRequired,
      });
    }

    return jsonOut_({
      ok: true,
      version: version,
      updatedAt: updatedAt,
      pinRequired: pinRequired,
      data: state,
    });
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    ensureSheets_();

    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);
    const action = String(payload.action || '');
    const opId = String(payload.opId || '').trim();
    const actor = String(payload.actor || 'Studio User').trim();
    const summary = String(payload.summary || action).trim();
    const data = payload.data || {};
    const nowIso = new Date().toISOString();

    // Verify PIN action (always permitted so devices can unlock)
    if (action === 'verifyPin') {
      const requiredPin = getEditPin_();
      if (!requiredPin) {
        return jsonOut_({ ok: true, pinRequired: false, verified: true });
      }
      const valid = safeEquals_(String(payload.pin || ''), requiredPin);
      return jsonOut_({
        ok: valid,
        pinRequired: true,
        verified: valid,
        code: valid ? undefined : 'INVALID_PIN',
        error: valid ? undefined : 'Incorrect edit PIN.',
      });
    }

    // Enforce optional server-side Edit PIN on every write
    const requiredPin = getEditPin_();
    if (requiredPin && !safeEquals_(String(payload.pin || ''), requiredPin)) {
      appendLog_(nowIso, opId, actor, action, summary, 'denied', 'Invalid or missing edit PIN');
      return jsonOut_({
        ok: false,
        code: 'INVALID_PIN',
        pinRequired: true,
        error: 'Edit PIN required or incorrect. Unlock this device to save changes.',
      });
    }

    // Idempotency check: skip already-applied offline queue retries
    if (opId && hasProcessedOpId_(opId)) {
      const props = PropertiesService.getScriptProperties();
      return jsonOut_({
        ok: true,
        duplicate: true,
        version: Number(props.getProperty('FARAC_VERSION') || '1'),
        updatedAt: props.getProperty('FARAC_LAST_UPDATED') || nowIso,
        pinRequired: Boolean(requiredPin),
        data: readAllState_(),
      });
    }

    const db = readAllState_();
    const nextDb = applyMutation_(db, action, data, actor, payload.timestamp || nowIso);
    writeAllState_(nextDb, nowIso);

    const props = PropertiesService.getScriptProperties();
    const nextVersion = Number(props.getProperty('FARAC_VERSION') || '0') + 1;
    props.setProperty('FARAC_VERSION', String(nextVersion));
    props.setProperty('FARAC_LAST_UPDATED', nowIso);

    appendLog_(nowIso, opId, actor, action, summary, 'applied', 'v' + nextVersion);

    return jsonOut_({
      ok: true,
      version: nextVersion,
      updatedAt: nowIso,
      pinRequired: Boolean(requiredPin),
      data: nextDb,
    });
  } catch (err) {
    try {
      appendLog_(
        new Date().toISOString(),
        '',
        'System',
        'error',
        'doPost failure',
        'error',
        err && err.message ? err.message : String(err)
      );
    } catch (_) {
      // Ignore secondary logging error
    }
    return jsonOut_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {
      // Lock may not have been acquired
    }
  }
}

function getEditPin_() {
  const val = PropertiesService.getScriptProperties().getProperty('FARAC_EDIT_PIN');
  return val ? String(val).trim() : '';
}

function safeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function safeCellText_(val) {
  const s = val === null || val === undefined ? '' : String(val);
  // Prevent spreadsheet formula evaluation on user-entered text
  if (/^[=@\t\r]/.test(s)) return "'" + s;
  return s;
}

function ensureSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let ordersSheet = ss.getSheetByName(SHEET_ORDERS);
  if (!ordersSheet) {
    ordersSheet = ss.insertSheet(SHEET_ORDERS);
  }
  if (ordersSheet.getLastRow() === 0) {
    ordersSheet.appendRow(ORDERS_HEADERS);
    ordersSheet.getRange(1, 1, 1, ORDERS_HEADERS.length).setFontWeight('bold');
    ordersSheet.setFrozenRows(1);
    ordersSheet.getRange('D:D').setNumberFormat('@');
  }

  let accountsSheet = ss.getSheetByName(SHEET_ACCOUNTS);
  if (!accountsSheet) {
    accountsSheet = ss.insertSheet(SHEET_ACCOUNTS);
  }
  if (accountsSheet.getLastRow() === 0) {
    accountsSheet.appendRow(ACCOUNTS_HEADERS);
    accountsSheet.getRange(1, 1, 1, ACCOUNTS_HEADERS.length).setFontWeight('bold');
    accountsSheet.setFrozenRows(1);
    writeAllState_(createDefaultState_(), new Date().toISOString());
  }

  let logsSheet = ss.getSheetByName(SHEET_LOGS);
  if (!logsSheet) {
    logsSheet = ss.insertSheet(SHEET_LOGS);
  }
  if (logsSheet.getLastRow() === 0) {
    logsSheet.appendRow(LOGS_HEADERS);
    logsSheet.getRange(1, 1, 1, LOGS_HEADERS.length).setFontWeight('bold');
    logsSheet.setFrozenRows(1);
  }
}

function hasProcessedOpId_(opId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const logsSheet = ss.getSheetByName(SHEET_LOGS);
  if (!logsSheet) return false;
  const lastRow = logsSheet.getLastRow();
  if (lastRow <= 1) return false;
  const startRow = Math.max(2, lastRow - 499);
  const values = logsSheet.getRange(startRow, 2, lastRow - startRow + 1, 5).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    if (String(values[i][0]) === opId && String(values[i][4]) === 'applied') {
      return true;
    }
  }
  return false;
}

function appendLog_(timestamp, opId, actor, action, summary, status, details) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const logsSheet = ss.getSheetByName(SHEET_LOGS);
  if (!logsSheet) return;
  logsSheet.appendRow([
    timestamp,
    safeCellText_(opId),
    safeCellText_(actor),
    safeCellText_(action),
    safeCellText_(summary),
    safeCellText_(status),
    safeCellText_(details),
  ]);
}

function createDefaultState_() {
  return {
    studioName: 'Farac Change',
    location: 'Kozhikode, Kerala',
    period: 'November 2026',
    members: [{ id: 'mem-1', name: 'Aysha Fareedha', role: 'Founder & Lead Designer' }],
    orders: [],
    budgets: [
      { id: 'bdg-fabrics', name: 'Fabrics & Silks', group: 'cogs', allocated: 65000, directSpent: 0, owner: 'Aysha Fareedha', description: 'Kuthampully handloom, Banarasi georgette, organza, and organic kids mulmul.', comments: [] },
      { id: 'bdg-embroidery', name: 'Embroidery, Zari & Trims', group: 'cogs', allocated: 28000, directSpent: 0, owner: 'Aysha Fareedha', description: 'Aari work, zardozi threads, pearls, laces, and boutique buttons.', comments: [] },
      { id: 'bdg-tailoring', name: 'Tailoring & Artisan Wages', group: 'cogs', allocated: 45000, directSpent: 0, owner: 'Aysha Fareedha', description: 'Master cutter, karigars, embroidery piece-rate wages, and finishing.', comments: [] },
      { id: 'bdg-rent', name: 'Studio Rent & Utilities', group: 'opex', allocated: 24000, directSpent: 0, owner: 'Aysha Fareedha', description: 'Mavoor Road boutique showroom rent, KSEB electricity, and fiber internet.', comments: [] },
      { id: 'bdg-packaging', name: 'Packaging & Boutique Display', group: 'opex', allocated: 12000, directSpent: 0, owner: 'Aysha Fareedha', description: 'Custom muslin garment bags, woven Farac Change labels, and gift boxes.', comments: [] },
      { id: 'bdg-marketing', name: 'Bridal Lookbook & Local Ads', group: 'opex', allocated: 15000, directSpent: 0, owner: 'Aysha Fareedha', description: 'Kozhikode bridal showcase reel, studio photography, and Instagram boosts.', comments: [] },
    ],
    bankFeed: [],
    openingAccounts: [
      { id: 'acc-cash', code: '1010', name: 'Cash in Hand (Studio Till)', section: 'asset', openingBalance: 0, editable: true },
      { id: 'acc-bank', code: '1020', name: 'Federal Bank Kozhikode Current A/C', section: 'asset', openingBalance: 0, editable: true },
      { id: 'acc-inventory', code: '1200', name: 'Fabric, Silk & Zari Inventory', section: 'asset', openingBalance: 0, editable: true },
      { id: 'acc-equipment', code: '1500', name: 'Sewing Machines & Studio Fixtures', section: 'asset', openingBalance: 0, editable: true },
      { id: 'acc-payables', code: '2010', name: 'Artisan & Vendor Payables', section: 'liability', openingBalance: 0, editable: true },
      { id: 'acc-gst', code: '2100', name: 'GST Payable (Net)', section: 'liability', openingBalance: 0, editable: true },
      { id: 'acc-capital', code: '3010', name: "Owner's Capital (Aysha Fareedha)", section: 'equity', openingBalance: 0, editable: true },
      { id: 'acc-retained', code: '3020', name: 'Retained Earnings (Prior Periods)', section: 'equity', openingBalance: 0, editable: true },
    ],
    journalEntries: [],
  };
}

function readAllState_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const defaults = createDefaultState_();
  const state = {
    studioName: defaults.studioName,
    location: defaults.location,
    period: defaults.period,
    members: [],
    orders: [],
    budgets: [],
    bankFeed: [],
    openingAccounts: [],
    journalEntries: [],
  };

  // Read Orders tab
  const ordersSheet = ss.getSheetByName(SHEET_ORDERS);
  if (ordersSheet && ordersSheet.getLastRow() > 1) {
    const rows = ordersSheet.getRange(2, 1, ordersSheet.getLastRow() - 1, ORDERS_HEADERS.length).getValues();
    rows.forEach(function (r) {
      if (!r[0]) return;
      let payments = [];
      try {
        payments = r[14] ? JSON.parse(String(r[14])) : [];
      } catch (_) {
        payments = [];
      }
      state.orders.push({
        id: String(r[0]),
        orderCode: String(r[1]),
        clientName: String(r[2]),
        clientPhone: String(r[3]),
        category: String(r[4]) === 'Kids' ? 'Kids' : 'Women',
        garmentType: String(r[5]),
        fabricNotes: String(r[6]),
        measurements: String(r[7]),
        stage: String(r[8]) || 'Measurement',
        orderDate: formatDate_(r[9]),
        deliveryDate: formatDate_(r[10]),
        totalAmount: Number(r[11]) || 0,
        paidAmount: Number(r[12]) || 0,
        assignedArtisan: String(r[13]),
        payments: Array.isArray(payments) ? payments : [],
      });
    });
  }

  // Read Accounts tab
  const accountsSheet = ss.getSheetByName(SHEET_ACCOUNTS);
  if (accountsSheet && accountsSheet.getLastRow() > 1) {
    const rows = accountsSheet.getRange(2, 1, accountsSheet.getLastRow() - 1, ACCOUNTS_HEADERS.length).getValues();
    rows.forEach(function (r) {
      const type = String(r[0] || '');
      const rawJson = String(r[8] || '');
      if (!type || !rawJson) return;
      try {
        const obj = JSON.parse(rawJson);
        if (type === 'setting') {
          if (obj.studioName) state.studioName = obj.studioName;
          if (obj.location) state.location = obj.location;
          if (obj.period) state.period = obj.period;
        } else if (type === 'member') {
          state.members.push(obj);
        } else if (type === 'budget') {
          state.budgets.push(obj);
        } else if (type === 'bankFeed') {
          state.bankFeed.push(obj);
        } else if (type === 'account') {
          state.openingAccounts.push(obj);
        } else if (type === 'journal') {
          state.journalEntries.push(obj);
        }
      } catch (_) {
        // Skip malformed row
      }
    });
  }

  if (state.members.length === 0) state.members = defaults.members;
  if (state.budgets.length === 0) state.budgets = defaults.budgets;
  if (state.openingAccounts.length === 0) state.openingAccounts = defaults.openingAccounts;
  return state;
}

function writeAllState_(state, nowIso) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // Write Orders tab
  const ordersSheet = ss.getSheetByName(SHEET_ORDERS);
  const orderRows = (state.orders || []).map(function (o) {
    return [
      o.id,
      o.orderCode,
      safeCellText_(o.clientName),
      safeCellText_(o.clientPhone),
      o.category,
      safeCellText_(o.garmentType),
      safeCellText_(o.fabricNotes),
      safeCellText_(o.measurements),
      o.stage,
      o.orderDate,
      o.deliveryDate,
      Number(o.totalAmount) || 0,
      Number(o.paidAmount) || 0,
      safeCellText_(o.assignedArtisan),
      JSON.stringify(o.payments || []),
      nowIso,
    ];
  });
  ordersSheet.clearContents();
  ordersSheet.getRange(1, 1, 1, ORDERS_HEADERS.length).setValues([ORDERS_HEADERS]).setFontWeight('bold');
  if (orderRows.length > 0) {
    ordersSheet.getRange(2, 4, orderRows.length, 1).setNumberFormat('@');
    ordersSheet.getRange(2, 10, orderRows.length, 2).setNumberFormat('@');
    ordersSheet.getRange(2, 1, orderRows.length, ORDERS_HEADERS.length).setValues(orderRows);
  }

  // Write Accounts tab
  const accountsSheet = ss.getSheetByName(SHEET_ACCOUNTS);
  const accountRows = [
    [
      'setting',
      'studio-meta',
      '',
      safeCellText_(state.studioName || 'Farac Change'),
      '',
      0,
      'active',
      'studio',
      JSON.stringify({
        studioName: state.studioName || 'Farac Change',
        location: String(state.location || 'Kozhikode, Kerala').replace(/^Mavoor Road,\s*/i, '').trim() || 'Kozhikode, Kerala',
        period: state.period || 'November 2026',
      }),
      nowIso,
    ],
  ];

  (state.members || []).forEach(function (m) {
    accountRows.push(['member', m.id, '', safeCellText_(m.name), '', 0, 'active', safeCellText_(m.role), JSON.stringify(m), nowIso]);
  });
  (state.openingAccounts || []).forEach(function (a) {
    accountRows.push(['account', a.id, safeCellText_(a.code), safeCellText_(a.name), '', Number(a.openingBalance) || 0, a.editable === false ? 'locked' : 'editable', a.section, JSON.stringify(a), nowIso]);
  });
  (state.budgets || []).forEach(function (b) {
    accountRows.push(['budget', b.id, '', safeCellText_(b.name), '', Number(b.allocated) || 0, 'active', b.group, JSON.stringify(b), nowIso]);
  });
  (state.bankFeed || []).forEach(function (tx) {
    accountRows.push(['bankFeed', tx.id, safeCellText_(tx.reference), safeCellText_(tx.narration), tx.date, Number(tx.amount) || 0, tx.status, tx.direction, JSON.stringify(tx), nowIso]);
  });
  (state.journalEntries || []).forEach(function (j) {
    accountRows.push(['journal', j.id, '', safeCellText_(j.memo), j.date, Number(j.amount) || 0, 'posted', 'journal', JSON.stringify(j), nowIso]);
  });

  accountsSheet.clearContents();
  accountsSheet.getRange(1, 1, 1, ACCOUNTS_HEADERS.length).setValues([ACCOUNTS_HEADERS]).setFontWeight('bold');
  if (accountRows.length > 0) {
    accountsSheet.getRange(2, 3, accountRows.length, 1).setNumberFormat('@');
    accountsSheet.getRange(2, 5, accountRows.length, 1).setNumberFormat('@');
    accountsSheet.getRange(2, 1, accountRows.length, ACCOUNTS_HEADERS.length).setValues(accountRows);
  }
}

function formatDate_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) {
    return Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
  }
  return String(v);
}

function isDebitNormal_(section) {
  return section === 'asset' || section === 'expense';
}

function applyMutation_(db, action, data, actor, timestamp) {
  if (action === 'createOrder') {
    const order = data.order;
    if (order && !db.orders.some(function (o) { return o.id === order.id; })) {
      db.orders.unshift(order);
    }
  } else if (action === 'updateOrder') {
    const order = db.orders.find(function (o) { return o.id === data.orderId; });
    const patch = data.patch || {};
    if (order) {
      if (patch.stage) order.stage = patch.stage;
      if (typeof patch.measurements === 'string') order.measurements = patch.measurements;
      if (typeof patch.fabricNotes === 'string') order.fabricNotes = patch.fabricNotes;
      if (typeof patch.deliveryDate === 'string') order.deliveryDate = patch.deliveryDate;
      if (typeof patch.assignedArtisan === 'string') order.assignedArtisan = patch.assignedArtisan;
      if (patch.payment && Number(patch.payment.amount) > 0) {
        if (!order.payments.some(function (p) { return p.id === patch.payment.id; })) {
          order.payments.push(patch.payment);
          order.paidAmount = (Number(order.paidAmount) || 0) + Number(patch.payment.amount);
        }
      }
    }
  } else if (action === 'deleteOrder') {
    const orderId = String(data.orderId || '');
    db.orders = db.orders.filter(function (o) { return o.id !== orderId; });
    db.bankFeed.forEach(function (tx) {
      if (tx.matchedTargetType === 'order' && tx.matchedTargetId === orderId) {
        tx.status = 'unmatched';
        delete tx.matchedTargetType;
        delete tx.matchedTargetId;
        delete tx.matchedLabel;
        delete tx.reconciledBy;
        delete tx.reconciledAt;
      }
    });
  } else if (action === 'createBudget') {
    const budget = data.budget;
    if (budget && !db.budgets.some(function (b) { return b.id === budget.id; })) {
      db.budgets.push(budget);
    }
  } else if (action === 'updateBudget') {
    const budget = db.budgets.find(function (b) { return b.id === data.budgetId; });
    const patch = data.patch || {};
    if (budget) {
      if (typeof patch.allocated === 'number' && patch.allocated >= 0) budget.allocated = patch.allocated;
      if (typeof patch.addDirectExpense === 'number' && patch.addDirectExpense > 0) {
        budget.directSpent = (Number(budget.directSpent) || 0) + patch.addDirectExpense;
      }
      if (typeof patch.owner === 'string' && patch.owner.trim()) budget.owner = patch.owner.trim();
      if (typeof patch.description === 'string') budget.description = patch.description.trim();
    }
  } else if (action === 'addBudgetComment') {
    const budget = db.budgets.find(function (b) { return b.id === data.budgetId; });
    const comment = data.comment;
    if (budget && comment) {
      if (!Array.isArray(budget.comments)) budget.comments = [];
      if (!budget.comments.some(function (c) { return c.id === comment.id; })) {
        budget.comments.push(comment);
      }
    }
  } else if (action === 'importBankRows') {
    const rows = Array.isArray(data.rows) ? data.rows : [];
    const seen = {};
    db.bankFeed.forEach(function (t) { seen[t.id] = true; });
    const fresh = rows.filter(function (r) { return r && r.id && !seen[r.id]; });
    db.bankFeed = fresh.concat(db.bankFeed);
  } else if (action === 'reconcileBankTx') {
    const tx = db.bankFeed.find(function (t) { return t.id === data.txId; });
    if (tx) {
      if (tx.status === 'matched' && tx.matchedTargetType === 'order' && tx.matchedTargetId) {
        const prevOrder = db.orders.find(function (o) { return o.id === tx.matchedTargetId; });
        if (prevOrder) {
          const idx = prevOrder.payments.findIndex(function (p) { return p.bankTransactionId === tx.id; });
          if (idx !== -1) {
            const removed = prevOrder.payments.splice(idx, 1)[0];
            prevOrder.paidAmount = Math.max(0, (Number(prevOrder.paidAmount) || 0) - (Number(removed.amount) || 0));
          }
        }
      }
      if (data.action === 'unmatch') {
        tx.status = 'unmatched';
        delete tx.matchedTargetType;
        delete tx.matchedTargetId;
        delete tx.matchedLabel;
        delete tx.reconciledBy;
        delete tx.reconciledAt;
      } else if (data.action === 'exclude') {
        tx.status = 'excluded';
        tx.matchedLabel = 'Excluded duplicate / memo';
        tx.reconciledBy = data.reconciledBy || actor;
        tx.reconciledAt = timestamp;
        delete tx.matchedTargetType;
        delete tx.matchedTargetId;
      } else if (data.action === 'match' && data.targetType && data.targetId) {
        let label = '';
        if (data.targetType === 'order') {
          const ord = db.orders.find(function (o) { return o.id === data.targetId; });
          if (ord && tx.direction === 'credit') {
            ord.payments.push({
              id: data.paymentId || 'pay-' + tx.id,
              date: tx.date,
              amount: Number(tx.amount) || 0,
              method: String(tx.reference || '').indexOf('UPI') === 0 ? 'UPI' : 'Bank Transfer',
              reference: tx.reference,
              recordedBy: data.reconciledBy || actor,
              bankTransactionId: tx.id,
            });
            ord.paidAmount = (Number(ord.paidAmount) || 0) + (Number(tx.amount) || 0);
            label = ord.orderCode + ' · ' + ord.clientName;
          }
        } else if (data.targetType === 'budget') {
          const bdg = db.budgets.find(function (b) { return b.id === data.targetId; });
          if (bdg) label = bdg.name;
        } else if (data.targetType === 'account') {
          if (data.targetId === 'rev-other') {
            label = 'Alterations, Styling & Misc Revenue';
          } else {
            const acc = db.openingAccounts.find(function (a) { return a.id === data.targetId; });
            if (acc) label = acc.name;
          }
        }
        if (label) {
          tx.status = 'matched';
          tx.matchedTargetType = data.targetType;
          tx.matchedTargetId = data.targetId;
          tx.matchedLabel = label;
          tx.reconciledBy = data.reconciledBy || actor;
          tx.reconciledAt = timestamp;
        }
      }
    }
  } else if (action === 'createAccount') {
    const account = data.account;
    if (account && !db.openingAccounts.some(function (a) { return a.id === account.id; })) {
      db.openingAccounts.push(account);
      const bal = Number(account.openingBalance) || 0;
      if (bal !== 0) {
        const cap = db.openingAccounts.find(function (a) { return a.id === 'acc-capital'; });
        if (cap) cap.openingBalance = (Number(cap.openingBalance) || 0) + (isDebitNormal_(account.section) ? bal : -bal);
      }
    }
  } else if (action === 'updateAccount') {
    const acc = db.openingAccounts.find(function (a) { return a.id === data.accountId; });
    const patch = data.patch || {};
    if (acc && acc.editable !== false) {
      const prevSection = acc.section;
      const prevVal = Number(acc.openingBalance) || 0;
      if (patch.code !== undefined && String(patch.code).trim()) acc.code = String(patch.code).trim();
      if (patch.name !== undefined && String(patch.name).trim()) acc.name = String(patch.name).trim();
      if (patch.section !== undefined && STRUCTURAL_IDS.indexOf(acc.id) === -1) acc.section = patch.section;
      if (patch.openingBalance !== undefined && isFinite(Number(patch.openingBalance))) {
        acc.openingBalance = Number(patch.openingBalance);
      }
      if (acc.id !== 'acc-capital') {
        const cap = db.openingAccounts.find(function (a) { return a.id === 'acc-capital'; });
        if (cap) {
          const prevSigned = isDebitNormal_(prevSection) ? prevVal : -prevVal;
          const nextSigned = isDebitNormal_(acc.section) ? acc.openingBalance : -acc.openingBalance;
          cap.openingBalance = (Number(cap.openingBalance) || 0) + (nextSigned - prevSigned);
        }
      } else {
        const ret = db.openingAccounts.find(function (a) { return a.id === 'acc-retained'; });
        if (ret) ret.openingBalance = (Number(ret.openingBalance) || 0) - (acc.openingBalance - prevVal);
      }
      db.bankFeed.forEach(function (tx) {
        if (tx.status === 'matched' && tx.matchedTargetType === 'account' && tx.matchedTargetId === acc.id) {
          tx.matchedLabel = acc.name;
        }
      });
    }
  } else if (action === 'deleteAccount') {
    const accountId = String(data.accountId || '');
    if (STRUCTURAL_IDS.indexOf(accountId) === -1) {
      const idx = db.openingAccounts.findIndex(function (a) { return a.id === accountId; });
      if (idx !== -1) {
        const acc = db.openingAccounts[idx];
        const bal = Number(acc.openingBalance) || 0;
        if (bal !== 0) {
          const cap = db.openingAccounts.find(function (a) { return a.id === 'acc-capital'; });
          if (cap) cap.openingBalance = (Number(cap.openingBalance) || 0) - (isDebitNormal_(acc.section) ? bal : -bal);
        }
        db.openingAccounts.splice(idx, 1);
      }
    }
  } else if (action === 'postJournal') {
    const entry = data.entry;
    if (entry && !db.journalEntries.some(function (j) { return j.id === entry.id; })) {
      db.journalEntries.unshift(entry);
    }
  } else if (action === 'addMember') {
    const member = data.member;
    if (member && !db.members.some(function (m) { return m.id === member.id; })) {
      db.members.push(member);
    }
  } else if (action === 'deleteMember') {
    if (db.members.length > 1) {
      const idx = db.members.findIndex(function (m) { return m.id === data.memberId; });
      if (idx !== -1) {
        const removed = db.members.splice(idx, 1)[0];
        const fallback = db.members[0] ? db.members[0].name : 'Aysha Fareedha';
        db.budgets.forEach(function (b) {
          if (b.owner === removed.name) b.owner = fallback;
        });
      }
    }
  } else if (action === 'clearEntries') {
    const defaults = createDefaultState_();
    db.orders = [];
    db.bankFeed = [];
    db.journalEntries = [];
    db.budgets = (db.budgets.length ? db.budgets : defaults.budgets).map(function (b) {
      return Object.assign({}, b, { directSpent: 0, comments: [] });
    });
    db.openingAccounts = (db.openingAccounts.length ? db.openingAccounts : defaults.openingAccounts).map(function (a) {
      return Object.assign({}, a, { openingBalance: 0 });
    });
  } else if (action === 'replaceAll' && data.database) {
    const incoming = data.database;
    return {
      studioName: incoming.studioName || db.studioName,
      location: incoming.location || db.location,
      period: incoming.period || db.period,
      members: Array.isArray(incoming.members) && incoming.members.length ? incoming.members : db.members,
      orders: Array.isArray(incoming.orders) ? incoming.orders : [],
      budgets: Array.isArray(incoming.budgets) && incoming.budgets.length ? incoming.budgets : db.budgets,
      bankFeed: Array.isArray(incoming.bankFeed) ? incoming.bankFeed : [],
      openingAccounts: Array.isArray(incoming.openingAccounts) && incoming.openingAccounts.length ? incoming.openingAccounts : db.openingAccounts,
      journalEntries: Array.isArray(incoming.journalEntries) ? incoming.journalEntries : [],
    };
  }
  return db;
}
