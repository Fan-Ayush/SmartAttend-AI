import writeXlsxFile from 'write-excel-file/browser';
import { readSheet } from 'read-excel-file/browser';

export type PortalRole = 'admin' | 'student';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type LocalUser = {
  id: string;
  email: string;
};

export type LocalAccount = {
  user_id: string;
  email: string;
  full_name: string;
  branch: string;
  phone: string;
  role: PortalRole;
  approval_status: ApprovalStatus;
  password_hash: string;
  password_salt: string;
  created_at: string;
  last_sign_in_at: string;
};

export type AccountRequest = {
  id: string;
  email: string;
  requested_role: PortalRole;
  full_name: string;
  branch: string;
  phone: string;
  created_at: string;
};

export type StudentRecord = {
  id: string;
  auth_user_id: string;
  student_id: string;
  first_name: string;
  last_name: string;
  email: string;
  class_name: string;
  section: string;
  branch: string;
  phone: string;
};

export type AttendanceRecord = {
  id: string;
  status: 'present' | 'absent' | 'late' | 'excused';
  marked_at: string;
  verification_method: string;
};

export type SignUpInput = {
  email: string;
  password: string;
  requestedRole: PortalRole;
  fullName: string;
  branch: string;
  phone: string;
};

export type AuthEventType = 'sign-up' | 'sign-in';
export type AuthEventResult = 'success' | 'failed';

export type AuthEvent = {
  timestamp: string;
  event: AuthEventType;
  email: string;
  role: PortalRole | '';
  result: AuthEventResult;
  approval_status: ApprovalStatus | '';
  detail: string;
};

export const OWNER_EMAIL = 'smartattendai1006@gmail.com';

const ACCOUNTS_KEY = 'smartattend.accounts.v1';
const SESSION_KEY = 'smartattend.session.v1';
const RECORDS_KEY = 'smartattend.records.v1';
const AUTH_LOG_KEY = 'smartattend.authlog.v1';
const WORKBOOK_SHEET = 'Accounts';
const LOG_SHEET = 'Login log';
const WORKBOOK_FILE = 'SmartAttend-Accounts.xlsx';
const HANDLE_DB = 'smartattend-backend';
const HANDLE_STORE = 'file-handles';
const HANDLE_KEY = 'accounts-workbook';
const RELAY_URL = 'http://localhost:8787/notify-account-request';

const ACCOUNT_COLUMNS = [
  'Email',
  'Full name',
  'Role',
  'Approval status',
  'Branch',
  'Phone',
  'Password hash',
  'Password salt',
  'Created at',
  'Last sign-in',
];

const LOG_COLUMNS = [
  'Timestamp',
  'Event',
  'Email',
  'Role',
  'Result',
  'Approval status',
  'Detail',
];

type FsWritableStream = {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
};

type FsFileHandle = {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<FsWritableStream>;
  queryPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
};

type PickerWindow = Window & {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }) => Promise<FsFileHandle>;
};

export type WorkbookState = {
  supported: boolean;
  connected: boolean;
  fileName: string;
  message: string;
};

// ---------------------------------------------------------------- utilities

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function newSalt() {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
}

async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: base64ToBytes(salt), iterations: 100000, hash: 'SHA-256' },
    key,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

function createEmptyAccount(email: string, role: PortalRole, approval: ApprovalStatus, input: Partial<SignUpInput>): LocalAccount {
  const now = new Date().toISOString();
  return {
    user_id: crypto.randomUUID(),
    email: normalizeEmail(email),
    full_name: input.fullName?.trim() ?? '',
    branch: input.branch?.trim() ?? '',
    phone: input.phone?.trim() ?? '',
    role,
    approval_status: approval,
    password_hash: '',
    password_salt: '',
    created_at: now,
    last_sign_in_at: '',
  };
}

// ------------------------------------------------------------ local storage

function readAccounts(): LocalAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalAccount[]) : [];
  } catch {
    return [];
  }
}

function saveAccounts(accounts: LocalAccount[]) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function writeAccounts(accounts: LocalAccount[]) {
  saveAccounts(accounts);
  void syncWorkbook();
}

function readAuthLog(): AuthEvent[] {
  try {
    const raw = localStorage.getItem(AUTH_LOG_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuthEvent[]) : [];
  } catch {
    return [];
  }
}

function saveAuthLog(events: AuthEvent[]) {
  localStorage.setItem(AUTH_LOG_KEY, JSON.stringify(events));
}

// Appends one sign-in/sign-up event to the local log. Does not touch the
// workbook on its own — callers persist accounts and then call syncWorkbook().
function recordAuthEvent(event: AuthEvent) {
  const events = readAuthLog();
  events.push(event);
  saveAuthLog(events);
}

function findAccount(accounts: LocalAccount[], email: string) {
  const target = normalizeEmail(email);
  return accounts.find((account) => normalizeEmail(account.email) === target) ?? null;
}

function toLocalUser(account: LocalAccount): LocalUser {
  return { id: account.user_id, email: account.email };
}

// ------------------------------------------------------------- excel workbook

let workbookHandle: FsFileHandle | null = null;
let workbookState: WorkbookState = {
  supported: typeof window !== 'undefined' && typeof (window as PickerWindow).showSaveFilePicker === 'function',
  connected: false,
  fileName: '',
  message: '',
};
const workbookListeners = new Set<(state: WorkbookState) => void>();

function setWorkbookState(next: Partial<WorkbookState>) {
  workbookState = { ...workbookState, ...next };
  workbookListeners.forEach((listener) => listener(workbookState));
}

export function getWorkbookState() {
  return workbookState;
}

export function subscribeWorkbook(listener: (state: WorkbookState) => void) {
  workbookListeners.add(listener);
  return () => { workbookListeners.delete(listener); };
}

function accountsToRows(accounts: LocalAccount[]) {
  return [
    ACCOUNT_COLUMNS,
    ...accounts.map((account) => [
      account.email,
      account.full_name,
      account.role,
      account.approval_status,
      account.branch,
      account.phone,
      account.password_hash,
      account.password_salt,
      account.created_at,
      account.last_sign_in_at,
    ]),
  ];
}

function rowsToAccounts(rows: (string | number | boolean | Date | null)[][]): LocalAccount[] {
  if (rows.length === 0) return [];
  const header = rows[0].map((cell) => String(cell ?? '').trim().toLowerCase());
  const columnIndex = (title: string) => header.indexOf(title.toLowerCase());
  const emailIndex = columnIndex('Email');
  if (emailIndex < 0) throw new Error('The "Accounts" sheet is missing an "Email" column.');

  const text = (row: (string | number | boolean | Date | null)[], title: string) => {
    const index = columnIndex(title);
    if (index < 0) return '';
    return String(row[index] ?? '').trim();
  };

  return rows.slice(1).flatMap((row) => {
    const email = text(row, 'Email');
    if (!email) return [];
    const role = text(row, 'Role') === 'student' ? 'student' : 'admin';
    const approval = ['pending', 'approved', 'rejected'].includes(text(row, 'Approval status'))
      ? (text(row, 'Approval status') as ApprovalStatus)
      : 'pending';
    return [{
      user_id: email,
      email,
      full_name: text(row, 'Full name'),
      branch: text(row, 'Branch'),
      phone: text(row, 'Phone'),
      role,
      approval_status: approval,
      password_hash: text(row, 'Password hash'),
      password_salt: text(row, 'Password salt'),
      created_at: text(row, 'Created at'),
      last_sign_in_at: text(row, 'Last sign-in'),
    } satisfies LocalAccount];
  });
}

async function buildWorkbookBlob() {
  return writeXlsxFile([
    { data: accountsToRows(readAccounts()), sheet: WORKBOOK_SHEET },
    { data: authLogToRows(readAuthLog()), sheet: LOG_SHEET },
  ]).toBlob();
}

function authLogToRows(events: AuthEvent[]) {
  return [
    LOG_COLUMNS,
    ...events.map((event) => [
      event.timestamp,
      event.event,
      event.email,
      event.role,
      event.result,
      event.approval_status,
      event.detail,
    ]),
  ];
}

function rowsToAuthLog(rows: (string | number | boolean | Date | null)[][]): AuthEvent[] {
  if (rows.length === 0) return [];
  const header = rows[0].map((cell) => String(cell ?? '').trim().toLowerCase());
  const columnIndex = (title: string) => header.indexOf(title.toLowerCase());
  const text = (row: (string | number | boolean | Date | null)[], title: string) => {
    const index = columnIndex(title);
    if (index < 0) return '';
    return String(row[index] ?? '').trim();
  };

  return rows.slice(1).flatMap((row) => {
    const email = text(row, 'Email');
    const timestamp = text(row, 'Timestamp');
    if (!email || !timestamp) return [];
    const eventText = text(row, 'Event');
    const roleText = text(row, 'Role');
    const resultText = text(row, 'Result');
    const approvalText = text(row, 'Approval status');
    return [{
      timestamp,
      event: eventText === 'sign-up' ? 'sign-up' : 'sign-in',
      email,
      role: roleText === 'student' ? 'student' : roleText === 'admin' ? 'admin' : '',
      result: resultText === 'success' ? 'success' : 'failed',
      approval_status: ['pending', 'approved', 'rejected'].includes(approvalText) ? (approvalText as ApprovalStatus) : '',
      detail: text(row, 'Detail'),
    } satisfies AuthEvent];
  });
}

async function writeWorkbookToHandle(handle: FsFileHandle) {
  const blob = await buildWorkbookBlob();
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

async function readWorkbook(handle: FsFileHandle) {
  const file = await handle.getFile();
  if (file.size === 0) return null;
  const accounts = rowsToAccounts(await readSheet(file, WORKBOOK_SHEET) as (string | number | boolean | Date | null)[][]);
  let events: AuthEvent[] = [];
  try {
    events = rowsToAuthLog(await readSheet(file, LOG_SHEET) as (string | number | boolean | Date | null)[][]);
  } catch {
    events = [];
  }
  return { accounts, events };
}

let workbookSyncQueue: Promise<unknown> = Promise.resolve();

// Serialises writes so two sign-ins never write the file at the same time.
function syncWorkbook() {
  if (!workbookHandle || !workbookState.connected) return workbookSyncQueue;
  const handle = workbookHandle;
  workbookSyncQueue = workbookSyncQueue.then(async () => {
    try {
      await writeWorkbookToHandle(handle);
      setWorkbookState({ message: `Saved to ${handle.name}` });
    } catch (error) {
      setWorkbookState({ message: error instanceof Error ? `Excel sync failed: ${error.message}` : 'Excel sync failed.' });
    }
  });
  return workbookSyncQueue;
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(HANDLE_STORE)) request.result.createObjectStore(HANDLE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveWorkbookHandle(handle: FsFileHandle) {
  const db = await openHandleDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(HANDLE_STORE, 'readwrite');
    transaction.objectStore(HANDLE_STORE).put(handle, HANDLE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

async function loadWorkbookHandle() {
  const db = await openHandleDb();
  const handle = await new Promise<FsFileHandle | null>((resolve, reject) => {
    const transaction = db.transaction(HANDLE_STORE, 'readonly');
    const request = transaction.objectStore(HANDLE_STORE).get(HANDLE_KEY);
    request.onsuccess = () => resolve((request.result as FsFileHandle | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return handle;
}

export function isWorkbookSupported() {
  return workbookState.supported;
}

export async function connectWorkbook() {
  const picker = (window as PickerWindow).showSaveFilePicker;
  if (!picker) {
    setWorkbookState({ message: 'This browser cannot save Excel files directly. Open the app in Chrome or Edge.' });
    return;
  }
  try {
    const handle = await picker({
      suggestedName: WORKBOOK_FILE,
      types: [{
        description: 'Excel workbook',
        accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] },
      }],
    });

    const existing = await readWorkbook(handle);
    workbookHandle = handle;
    await saveWorkbookHandle(handle);

    if (existing && existing.accounts.length > 0) {
      saveAccounts(existing.accounts);
      saveAuthLog(existing.events);
      setWorkbookState({ connected: true, fileName: handle.name, message: `Loaded ${existing.accounts.length} account(s) from ${handle.name}` });
    } else {
      const accounts = readAccounts();
      await writeWorkbookToHandle(handle);
      setWorkbookState({ connected: true, fileName: handle.name, message: `Saving accounts to ${handle.name}` });
      if (accounts.length === 0) setWorkbookState({ message: `${handle.name} is connected. New accounts will be written here.` });
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    setWorkbookState({ message: error instanceof Error ? `Could not open the workbook: ${error.message}` : 'Could not open the workbook.' });
  }
}

export async function restoreWorkbook() {
  if (!workbookState.supported) return;
  try {
    const handle = await loadWorkbookHandle();
    if (!handle) return;
    const permission = (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'prompt';
    if (permission !== 'granted') {
      setWorkbookState({ fileName: handle.name, message: `Reconnect ${handle.name} to resume saving sign-ins.` });
      return;
    }
    const data = await readWorkbook(handle);
    workbookHandle = handle;
    if (data && data.accounts.length > 0) {
      saveAccounts(data.accounts);
      saveAuthLog(data.events);
    }
    setWorkbookState({ connected: true, fileName: handle.name, message: `Saving accounts to ${handle.name}` });
  } catch {
    setWorkbookState({ message: 'The saved Excel connection could not be restored.' });
  }
}

// ------------------------------------------------------------------- accounts

export function getCurrentUser(): LocalUser | null {
  const id = localStorage.getItem(SESSION_KEY);
  if (!id) return null;
  const account = readAccounts().find((item) => item.user_id === id);
  return account ? toLocalUser(account) : null;
}

export function getAccount(userId: string) {
  return readAccounts().find((item) => item.user_id === userId) ?? null;
}

function setSession(account: LocalAccount | null) {
  if (account) localStorage.setItem(SESSION_KEY, account.user_id);
  else localStorage.removeItem(SESSION_KEY);
}

// Sends an approval-request email to the owner via the local email relay.
// Runs only when an account is created (signUp), never on sign-in.
// Returns true if the relay accepted the request, false otherwise.
async function notifyOwner(account: LocalAccount): Promise<boolean> {
  try {
    const response = await fetch(RELAY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: account.email,
        fullName: account.full_name,
        role: account.role,
        branch: account.branch,
        phone: account.phone,
        createdAt: account.created_at,
        appUrl: typeof window !== 'undefined' ? window.location.origin : '',
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function signUp(input: SignUpInput) {
  const email = normalizeEmail(input.email);
  const accounts = readAccounts();
  if (findAccount(accounts, email)) {
    recordAuthEvent({
      timestamp: new Date().toISOString(),
      event: 'sign-up',
      email,
      role: input.requestedRole,
      result: 'failed',
      approval_status: '',
      detail: 'An account with this email already exists',
    });
    void syncWorkbook();
    return { user: null as LocalUser | null, error: 'An account with this email already exists. Try signing in instead.', notified: false };
  }

  const isOwner = email === OWNER_EMAIL;
  const account = createEmptyAccount(
    email,
    isOwner ? 'admin' : input.requestedRole,
    isOwner ? 'approved' : 'pending',
    input,
  );
  account.password_salt = newSalt();
  account.password_hash = await hashPassword(input.password, account.password_salt);

  accounts.push(account);
  saveAccounts(accounts);
  setSession(account);

  recordAuthEvent({
    timestamp: account.created_at,
    event: 'sign-up',
    email: account.email,
    role: account.role,
    result: 'success',
    approval_status: account.approval_status,
    detail: isOwner ? 'Owner account created' : 'Awaiting owner approval',
  });
  void syncWorkbook();

  let notified = false;
  if (!isOwner) {
    notified = await notifyOwner(account);
  }

  return { user: toLocalUser(account), error: null as string | null, notified };
}

export async function signIn(email: string, password: string) {
  const accounts = readAccounts();
  const account = findAccount(accounts, email);
  if (!account) {
    recordAuthEvent({
      timestamp: new Date().toISOString(),
      event: 'sign-in',
      email: normalizeEmail(email),
      role: '',
      result: 'failed',
      approval_status: '',
      detail: 'No local account for this email',
    });
    void syncWorkbook();
    return { user: null as LocalUser | null, error: 'No local account exists for this email. Create an account first.' };
  }
  const hash = await hashPassword(password, account.password_salt);
  if (hash !== account.password_hash) {
    recordAuthEvent({
      timestamp: new Date().toISOString(),
      event: 'sign-in',
      email: account.email,
      role: account.role,
      result: 'failed',
      approval_status: account.approval_status,
      detail: 'Incorrect password',
    });
    void syncWorkbook();
    return { user: null as LocalUser | null, error: 'The email or password is incorrect.' };
  }

  account.last_sign_in_at = new Date().toISOString();
  saveAccounts(accounts);
  setSession(account);

  recordAuthEvent({
    timestamp: account.last_sign_in_at,
    event: 'sign-in',
    email: account.email,
    role: account.role,
    result: 'success',
    approval_status: account.approval_status,
    detail: '',
  });
  void syncWorkbook();

  return { user: toLocalUser(account), error: null as string | null };
}

export function signOut() {
  setSession(null);
}

export async function resetPassword(email: string, newPassword: string) {
  const accounts = readAccounts();
  const account = findAccount(accounts, email);
  if (!account) return { error: 'No local account exists for this email.' };
  account.password_salt = newSalt();
  account.password_hash = await hashPassword(newPassword, account.password_salt);
  writeAccounts(accounts);
  return { error: null as string | null };
}

export function listPendingRequests(): AccountRequest[] {
  return readAccounts()
    .filter((account) => account.approval_status === 'pending')
    .sort((left, right) => left.created_at.localeCompare(right.created_at))
    .map((account) => ({
      id: account.user_id,
      email: account.email,
      requested_role: account.role,
      full_name: account.full_name,
      branch: account.branch,
      phone: account.phone,
      created_at: account.created_at,
    }));
}

export function reviewRequest(requestId: string, decision: 'approved' | 'rejected') {
  const current = getCurrentUser();
  if (!current || normalizeEmail(current.email) !== OWNER_EMAIL) {
    return { error: 'Only the owner account can review account requests.' };
  }
  const accounts = readAccounts();
  const account = accounts.find((item) => item.user_id === requestId);
  if (!account) return { error: 'This account request could no longer be found.' };
  account.approval_status = decision;
  writeAccounts(accounts);
  return { error: null as string | null };
}

// -------------------------------------------------- local student/attendance

type LocalRecords = {
  students: StudentRecord[];
  attendance: AttendanceRecord[];
};

function readRecords(): LocalRecords {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return { students: [], attendance: [] };
    const parsed = JSON.parse(raw) as Partial<LocalRecords>;
    return { students: parsed.students ?? [], attendance: parsed.attendance ?? [] };
  } catch {
    return { students: [], attendance: [] };
  }
}

export function getStudentForUser(userId: string) {
  return readRecords().students.find((student) => student.auth_user_id === userId) ?? null;
}

export function listAttendanceForStudent(studentId: string) {
  return readRecords()
    .attendance
    .filter((record) => record.id.startsWith(studentId))
    .sort((left, right) => right.marked_at.localeCompare(left.marked_at));
}
