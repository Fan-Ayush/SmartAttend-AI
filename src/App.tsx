import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  CircleUserRound,
  ClipboardList,
  CalendarDays,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  Search,
  Settings,
  Square,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  OWNER_EMAIL,
  connectWorkbook,
  getAccount,
  getCurrentUser,
  getStudentForUser,
  getWorkbookState,
  listAttendanceForStudent,
  listPendingRequests,
  resetPassword,
  restoreWorkbook,
  reviewRequest,
  signIn,
  signOut,
  signUp,
  subscribeWorkbook,
  type AccountRequest,
  type AttendanceRecord,
  type LocalAccount,
  type LocalUser,
  type PortalRole,
  type StudentRecord,
  type WorkbookState,
} from './lib/localAuth';
import './App.css';

type Page = 'dashboard' | 'students' | 'kiosk' | 'records' | 'classes' | 'analytics' | 'reports' | 'settings' | 'approvals';

type AttendanceTrendPoint = {
  date: string;
  attendance: number;
};

type NavItem = {
  id: Page;
  label: string;
  icon: typeof LayoutDashboard;
};

const navItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'students', label: 'Student management', icon: Users },
  { id: 'kiosk', label: 'Attendance kiosk', icon: Camera },
  { id: 'records', label: 'Attendance records', icon: ClipboardList },
  { id: 'classes', label: 'Classes & subjects', icon: BookOpen },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const emptyMessages: Record<Exclude<Page, 'dashboard' | 'kiosk' | 'settings' | 'approvals'>, { title: string; description: string; icon: typeof Users }> = {
  students: { title: 'No students registered yet', description: 'Students added through the local backend will appear here.', icon: Users },
  records: { title: 'No attendance records available', description: 'Attendance records will appear after the backend returns real data.', icon: ClipboardList },
  classes: { title: 'No classes have been created', description: 'Create classes and subjects in the connected backend to manage them here.', icon: BookOpen },
  analytics: { title: 'No analytics available yet', description: 'Attendance trends will appear once the system has real records to analyze.', icon: BarChart3 },
  reports: { title: 'No reports available yet', description: 'Reports will be available when real attendance data is connected.', icon: FileText },
};

function useWorkbookState() {
  const [state, setState] = useState<WorkbookState>(() => getWorkbookState());
  useEffect(() => subscribeWorkbook(setState), []);
  return state;
}

function App() {
  const [activePage, setActivePage] = useState<Page>('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [account, setAccount] = useState<LocalAccount | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMessage, setAuthMessage] = useState('');
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [lastNotified, setLastNotified] = useState<boolean | null>(null);

  const refreshSession = () => {
    const current = getCurrentUser();
    setAccount(current ? getAccount(current.id) : null);
  };

  useEffect(() => {
    void restoreWorkbook();
    const current = getCurrentUser();
    setAccount(current ? getAccount(current.id) : null);
    setAuthLoading(false);
  }, []);

  const navigate = (page: Page) => {
    setActivePage(page);
    setIsSidebarOpen(false);
  };

  const handleSignOut = () => {
    signOut();
    setAccount(null);
    setAuthMessage('');
    setActivePage('dashboard');
  };

  if (authLoading) return <div className="auth-loading"><img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" /><span>Checking your session…</span></div>;
  if (resetEmail !== null) return <ResetPasswordScreen email={resetEmail} onDone={() => setResetEmail(null)} />;
  if (!account) return <AuthScreen message={authMessage} onMessage={setAuthMessage} onForgotPassword={setResetEmail} onSignedIn={(notified) => { setLastNotified(notified); refreshSession(); }} />;
  if (account.approval_status !== 'approved') {
    return <ApprovalPendingScreen account={account} notified={lastNotified} onSignOut={handleSignOut} />;
  }
  if (account.role === 'student') {
    return <StudentPortal user={{ id: account.user_id, email: account.email }} onSignOut={handleSignOut} />;
  }

  const isOwner = account.email.toLowerCase() === OWNER_EMAIL;
  const visibleNavItems = isOwner
    ? [...navItems, { id: 'approvals' as const, label: 'Account approvals', icon: CheckCircle2 }]
    : navItems;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${isSidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" className="brand-logo" />
          <div className="brand-copy">
            <strong>SmartAttend AI</strong>
            <span>Recognize · Mark · Manage</span>
          </div>
        </div>

        <div className="sidebar-label">Workspace</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-item ${activePage === item.id ? 'active' : ''}`}
                onClick={() => navigate(item.id)}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{item.label}</span>
                {activePage === item.id && <ChevronRight className="nav-arrow" size={15} />}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="connection-card">
            <div className="connection-icon"><FileSpreadsheet size={16} /></div>
            <div>
              <strong>Local accounts</strong>
              <span>Sign-ins are stored on this computer and saved to your Excel file.</span>
            </div>
          </div>
          <button className="logout-button" onClick={handleSignOut}>
            <ArrowRight size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {isSidebarOpen && <button className="sidebar-overlay" aria-label="Close menu" onClick={() => setIsSidebarOpen(false)} />}

      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu" aria-label="Open navigation" onClick={() => setIsSidebarOpen(true)}><Menu size={22} /></button>
          <div className="breadcrumb"><span>Admin portal</span><ChevronRight size={14} /><strong>{visibleNavItems.find((item) => item.id === activePage)?.label}</strong></div>
          <div className="topbar-actions">
            <button className="help-button" aria-label="Help"><CircleHelp size={19} /></button>
            <span className="account-email">{account.email}</span>
            <div className="admin-avatar" aria-label="Account"><CircleUserRound size={17} /></div>
          </div>
        </header>

        <div className="page-content">
          {activePage === 'dashboard' && <Dashboard onNavigate={navigate} />}
          {activePage === 'kiosk' && <Kiosk />}
          {activePage === 'settings' && <SettingsPage />}
          {activePage === 'approvals' && isOwner && <AccountApprovals />}
          {activePage !== 'dashboard' && activePage !== 'kiosk' && activePage !== 'settings' && activePage !== 'approvals' && <EmptyPage page={activePage} onNavigate={navigate} />}
        </div>
      </main>
    </div>
  );
}

function StudentPortal({ user, onSignOut }: { user: LocalUser; onSignOut: () => void }) {
  const [{ student, attendance }] = useState<{ student: StudentRecord | null; attendance: AttendanceRecord[] }>(() => {
    const record = getStudentForUser(user.id);
    return { student: record, attendance: record ? listAttendanceForStudent(record.id) : [] };
  });
  const error = student ? '' : 'Your student profile is not available yet. Ask an administrator to register your email address.';

  const trendData = Object.values(
    attendance.reduce<Record<string, { date: string; attended: number; total: number }>>((days, record) => {
      const date = record.marked_at.slice(0, 10);
      const day = days[date] ?? { date, attended: 0, total: 0 };
      day.total += 1;
      if (record.status === 'present' || record.status === 'late') day.attended += 1;
      days[date] = day;
      return days;
    }, {})
  )
    .sort((left, right) => left.date.localeCompare(right.date))
    .map((day) => ({
      date: new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      attendance: Math.round((day.attended / day.total) * 100),
    }));

  return (
    <main className="student-page">
      <header className="student-topbar">
        <div className="auth-brand"><img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" /><div><strong>SmartAttend AI</strong><span>Student portal</span></div></div>
        <div className="student-account"><span>{user.email}</span><button className="secondary-button" onClick={onSignOut}><LogOut size={15} /> Sign out</button></div>
      </header>
      <div className="student-content">
        <div className="student-heading">
          <div><p className="eyebrow">Student portal</p><h1>Your attendance</h1><p>View your attendance history and trends. Only administrators can change attendance records.</p></div>
          <div className="student-shield"><CheckCircle2 size={19} /> Read-only view</div>
        </div>
        {error ? <div className="student-empty panel"><WifiOff size={26} /><strong>{error}</strong></div> : (
          <>
            <section className="student-summary">
              <div className="student-profile panel">
                <div className="student-profile-icon"><CircleUserRound size={22} /></div>
                <div>
                  <span className="eyebrow">Student profile</span>
                  <h2>{student ? `${student.first_name} ${student.last_name}` : 'Profile unavailable'}</h2>
                  <p>{student?.student_id ?? '—'}{student?.branch ? ` · ${student.branch}` : ''}{student?.class_name ? ` · ${student.class_name}` : ''}</p>
                  {student?.phone && <p>{student.phone}</p>}
                </div>
              </div>
              <div className="student-stat panel"><span>Attendance records</span><strong>{attendance.length}</strong><small>Real records only</small></div>
            </section>
            <section className="panel student-trend">
              <div className="panel-heading"><div><h2>Attendance trend</h2><p>Daily attendance rate from your records.</p></div><Activity size={19} /></div>
              {trendData.length === 0 ? <div className="student-empty"><BarChart3 size={26} /><strong>No trend data yet</strong><span>Your chart will appear after attendance is recorded.</span></div> : (
                <AttendanceTrendChart data={trendData} />
              )}
            </section>
            <section className="panel student-attendance">
              <div className="panel-heading"><div><h2>Attendance history</h2><p>Your latest attendance records.</p></div><CalendarDays size={19} /></div>
              {attendance.length === 0 ? <div className="student-empty"><ClipboardList size={26} /><strong>No attendance records available</strong><span>Your attendance will appear here when it is recorded.</span></div> : (
                <div className="attendance-list">{attendance.map((record) => (
                  <div className="attendance-row" key={record.id}>
                    <div className="attendance-date"><strong>{new Date(record.marked_at).toLocaleDateString()}</strong><span>{new Date(record.marked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
                    <span className={`attendance-badge ${record.status}`}>{record.status}</span>
                    <span className="attendance-method">{record.verification_method ?? 'Not specified'}</span>
                  </div>
                ))}</div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function AttendanceTrendChart({ data }: { data: AttendanceTrendPoint[] }) {
  const width = 640;
  const height = 240;
  const left = 44;
  const right = 18;
  const top = 14;
  const bottom = 38;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const points = data.map((item, index) => ({
    ...item,
    x: data.length === 1 ? left + plotWidth / 2 : left + (index / (data.length - 1)) * plotWidth,
    y: top + ((100 - item.attendance) / 100) * plotHeight,
  }));
  const linePoints = points.map((point) => `${point.x},${point.y}`).join(' ');

  return (
    <div className="student-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily attendance rate chart">
        {[0, 25, 50, 75, 100].map((rate) => {
          const y = top + ((100 - rate) / 100) * plotHeight;
          return (
            <g key={rate}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="chart-gridline" />
              <text x={left - 8} y={y + 4} textAnchor="end" className="chart-axis-label">{rate}%</text>
            </g>
          );
        })}
        <polyline points={linePoints} className="chart-trend-line" />
        {points.map((point) => (
          <g key={`${point.date}-${point.x}`}>
            <circle cx={point.x} cy={point.y} r="4" className="chart-trend-point">
              <title>{`${point.date}: ${point.attendance}% attendance`}</title>
            </circle>
            <text x={point.x} y={height - 12} textAnchor="middle" className="chart-axis-label">{point.date}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function ApprovalPendingScreen({ account, notified, onSignOut }: { account: LocalAccount; notified: boolean | null; onSignOut: () => void }) {
  const rejected = account.approval_status === 'rejected';

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand"><img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" /><div><strong>SmartAttend AI</strong><span>Account request</span></div></div>
        <div className="auth-heading">
          <p className="eyebrow">{rejected ? 'Request declined' : 'Approval pending'}</p>
          <h1>{rejected ? 'Account not approved' : 'We’re reviewing your request'}</h1>
          <p>{rejected ? 'The owner did not approve this account. Contact SmartAttend AI support if you think this is a mistake.' : `Your account for ${account.email} is saved on this computer. Access will be enabled after the owner approves your request.`}</p>
        </div>
        {!rejected && (
          <div className={`auth-feedback ${notified === false ? 'error' : ''}`}>
            {notified
              ? 'An approval email with your details was sent to the owner. You’ll get access once they approve.'
              : notified === false
                ? '⚠️ The approval email could not be sent because the local email relay is not running. Your account was still saved — start the email relay (npm run relay) so the owner gets notified.'
                : 'Waiting for the owner to approve your account.'}
          </div>
        )}
        <button className="secondary-button auth-submit" onClick={onSignOut}><LogOut size={15} /> Sign out</button>
      </section>
    </main>
  );
}

function AccountApprovals() {
  const [requests, setRequests] = useState<AccountRequest[]>(() => listPendingRequests());
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const review = (request: AccountRequest, decision: 'approved' | 'rejected') => {
    setError('');
    setMessage('');
    const { error: reviewError } = reviewRequest(request.id, decision);
    if (reviewError) {
      setError(`Could not ${decision === 'approved' ? 'approve' : 'reject'} this account: ${reviewError}`);
      return;
    }
    setRequests((current) => current.filter((item) => item.id !== request.id));
    setMessage(`${request.email} was ${decision}.`);
  };

  return (
    <>
      <PageHeading eyebrow="Owner controls" title="Account approvals" description="Review pending admin and student account requests. Student access remains read-only." />
      {error && <p className="auth-feedback error">{error}</p>}
      {message && <p className="auth-feedback">{message}</p>}
      {requests.length === 0 ? (
        <div className="empty-page panel"><div className="large-empty-icon"><CheckCircle2 size={27} /></div><h2>No pending requests</h2><p>New account requests will appear here after they are created.</p></div>
      ) : (
        <div className="approval-list">
          {requests.map((request) => (
            <section className="panel approval-card" key={request.id}>
              <div>
                <p className="eyebrow">{request.requested_role} request</p>
                <h2>{request.full_name || request.email}</h2>
                <p>{request.email}</p>
                {request.branch && <p>Branch: {request.branch}</p>}
                {request.phone && <p>Phone: {request.phone}</p>}
                <small>Submitted {new Date(request.created_at).toLocaleString()}</small>
              </div>
              <div className="approval-actions">
                <button className="primary-button" onClick={() => review(request, 'approved')}>
                  <CheckCircle2 size={15} /> Approve
                </button>
                <button className="secondary-button" onClick={() => review(request, 'rejected')}>
                  <X size={15} /> Reject
                </button>
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function AuthScreen({ message, onMessage, onForgotPassword, onSignedIn }: {
  message: string;
  onMessage: (value: string) => void;
  onForgotPassword: (email: string) => void;
  onSignedIn: (notified: boolean) => void;
}) {
  const workbook = useWorkbookState();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [portalMode, setPortalMode] = useState<PortalRole>('admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [branch, setBranch] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    onMessage('');
    try {
      if (mode === 'signin') {
        const { error: signInError } = await signIn(email, password);
        if (signInError) {
          setError(signInError);
          return;
        }
        onSignedIn(true);
        return;
      }

      const { error: signUpError, notified } = await signUp({
        email,
        password,
        requestedRole: portalMode,
        fullName,
        branch,
        phone,
      });
      if (signUpError) {
        setError(signUpError);
        return;
      }
      onSignedIn(notified);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'The request could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const requestReset = () => {
    setError('');
    onMessage('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your email address above, then choose "Forgot password".');
      return;
    }
    onForgotPassword(trimmedEmail);
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand"><img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" /><div><strong>SmartAttend AI</strong><span>{portalMode === 'admin' ? 'Admin portal' : 'Student portal'}</span></div></div>
        <div className="auth-heading">
          <p className="eyebrow">Secure access</p>
          <h1>{mode === 'signin' ? `Sign in to the ${portalMode} portal` : 'Request an account'}</h1>
          <p>{portalMode === 'admin' ? 'Admin access requires owner approval.' : 'Student accounts are read-only and require owner approval.'}</p>
        </div>

        <div className="auth-workbook">
          <div className="auth-workbook-head"><FileSpreadsheet size={15} /><strong>Local Excel database</strong></div>
          <p>{workbook.message || (workbook.supported ? 'Accounts are stored on this computer. Connect an Excel file to keep them in a spreadsheet.' : 'This browser cannot save Excel files directly. Open the app in Chrome or Edge to use an Excel file.')}</p>
          <button type="button" className="secondary-button" onClick={() => void connectWorkbook()} disabled={!workbook.supported}>
            <FileSpreadsheet size={15} /> {workbook.connected ? `Connected: ${workbook.fileName}` : 'Connect Excel file'}
          </button>
        </div>

        <div className="portal-tabs">
          <button type="button" className={portalMode === 'admin' ? 'selected' : ''} onClick={() => { setPortalMode('admin'); setBranch(''); setError(''); }}>Admin</button>
          <button type="button" className={portalMode === 'student' ? 'selected' : ''} onClick={() => { setPortalMode('student'); setError(''); }}>Student</button>
        </div>
        <div className="auth-tabs">
          <button type="button" className={mode === 'signin' ? 'selected' : ''} onClick={() => { setMode('signin'); setError(''); onMessage(''); }}>Sign in</button>
          <button type="button" className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setError(''); onMessage(''); }}>Create account</button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required placeholder="you@example.com" /></label>
          <label>Password<div className="password-field"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={6} required placeholder="At least 6 characters" /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>
          {mode === 'signup' && <>
            <label>Full name<input type="text" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" required placeholder="Your full name" /></label>
            {portalMode === 'student' && <label>Branch<input type="text" value={branch} onChange={(event) => setBranch(event.target.value)} required placeholder="Your branch" /></label>}
            <label>Phone number<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" required placeholder="Your phone number" /></label>
            <p className="auth-hint">Your account is stored on this computer and needs owner approval. An approval email with these details is sent to the owner.</p>
          </>}
          {error && <p className="auth-feedback error">{error}</p>}
          {message && <p className="auth-feedback">{message}</p>}
          <button className="primary-button auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Submit account request'} <ArrowRight size={16} /></button>
          {mode === 'signin' && <button type="button" className="auth-forgot" onClick={requestReset} disabled={busy}>Forgot password?</button>}
        </form>
        <p className="auth-footnote">Students can view attendance history and trends only. Attendance records can only be changed by an approved admin.</p>
      </section>
    </main>
  );
}

function ResetPasswordScreen({ email, onDone }: { email: string; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const { error: resetError } = await resetPassword(email, password);
      if (resetError) {
        setError(resetError);
        return;
      }
      setDone(true);
      window.setTimeout(onDone, 1400);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'The password could not be updated.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand"><img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" /><div><strong>SmartAttend AI</strong><span>Password reset</span></div></div>
        <div className="auth-heading">
          <p className="eyebrow">Account recovery</p>
          <h1>Set a new password</h1>
          <p>Choose a new local password for {email}.</p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <label>New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={6} required placeholder="At least 6 characters" /></label>
          <label>Confirm new password<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={6} required placeholder="Re-enter the new password" /></label>
          {error && <p className="auth-feedback error">{error}</p>}
          {done && <p className="auth-feedback">Password updated. Taking you back to sign in…</p>}
          <button className="primary-button auth-submit" disabled={busy || done}>{busy ? 'Updating…' : 'Update password'} <ArrowRight size={16} /></button>
          <button type="button" className="auth-forgot" onClick={onDone} disabled={busy}>Back to sign in</button>
        </form>
      </section>
    </main>
  );
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-description">{description}</p>
      </div>
      {action}
    </div>
  );
}

function Dashboard({ onNavigate }: { onNavigate: (page: Page) => void }) {
  return (
    <>
      <PageHeading eyebrow="Overview" title="Good morning" description="Here’s an honest view of what is available in your attendance system." action={<button className="secondary-button" onClick={() => onNavigate('settings')}><Settings size={16} /> Settings</button>} />
      <div className="server-alert"><WifiOff size={18} /><div><strong>Unable to connect to SmartAttend AI server</strong><span>Please make sure your local backend is running at <code>localhost:8000</code>.</span></div></div>

      <section className="metric-grid" aria-label="Attendance overview">
        {['Total students', 'Present today', 'Absent today', 'Attendance percentage'].map((label) => (
          <div className="metric-card" key={label}>
            <span>{label}</span>
            <strong>—</strong>
            <small>Waiting for real data</small>
          </div>
        ))}
      </section>

      <section className="dashboard-grid">
        <div className="panel chart-panel">
          <div className="panel-heading"><div><h2>Attendance overview</h2><p>Daily attendance trends will appear here.</p></div><Activity size={19} /></div>
          <EmptyChart />
        </div>
        <div className="panel summary-panel">
          <div className="panel-heading"><div><h2>Today’s summary</h2><p>Real-time attendance status.</p></div><ClipboardList size={19} /></div>
          <div className="summary-empty"><ClipboardList size={27} /><strong>Today’s summary unavailable</strong><span>Connect the backend to load attendance data.</span></div>
        </div>
      </section>

      <section className="quick-actions">
        <div><p className="eyebrow">Get started</p><h2>Choose an action</h2></div>
        <div className="action-grid">
          <button className="action-card" onClick={() => onNavigate('kiosk')}><span className="action-icon blue"><Camera size={19} /></span><span><strong>Open attendance kiosk</strong><small>Use your laptop camera</small></span><ArrowRight size={17} /></button>
          <button className="action-card" onClick={() => onNavigate('students')}><span className="action-icon teal"><Users size={19} /></span><span><strong>Manage students</strong><small>View registered students</small></span><ArrowRight size={17} /></button>
        </div>
      </section>
    </>
  );
}

function EmptyChart() {
  return <div className="empty-chart"><div className="chart-line"><span /><span /><span /></div><BarChart3 size={26} /><strong>Connect your backend to see trends</strong><span>Charts use attendance data returned by your server.</span></div>;
}

function EmptyPage({ page, onNavigate }: { page: Exclude<Page, 'dashboard' | 'kiosk' | 'settings' | 'approvals'>; onNavigate: (page: Page) => void }) {
  const content = emptyMessages[page];
  const Icon = content.icon;
  return <><PageHeading eyebrow="Workspace" title={content.title} description={content.description} />
    <div className="empty-page panel"><div className="large-empty-icon"><Icon size={27} /></div><h2>{content.title}</h2><p>{content.description}</p><button className="primary-button" onClick={() => onNavigate('settings')}>View connection settings <ArrowRight size={16} /></button></div>
  </>;
}

function SettingsPage() {
  const workbook = useWorkbookState();
  return <><PageHeading eyebrow="Configuration" title="Settings" description="Review how SmartAttend AI stores accounts and connects to your local services." />
    <div className="settings-grid">
      <section className="panel settings-card">
        <div className="settings-icon"><Activity size={19} /></div>
        <div><h2>Local accounts</h2><p>Accounts and hashed passwords are stored only in this browser.</p><code>Browser local storage</code></div>
        <span className="status-pill online"><span /> Ready</span>
      </section>
      <section className="panel settings-card">
        <div className="settings-icon teal"><FileSpreadsheet size={19} /></div>
        <div>
          <h2>Excel database</h2>
          <p>Every sign-in and sign-up is mirrored to an Excel workbook on this PC.</p>
          <button className="secondary-button" type="button" onClick={() => void connectWorkbook()} disabled={!workbook.supported}>
            <FileSpreadsheet size={15} /> {workbook.connected ? `Connected: ${workbook.fileName}` : 'Connect Excel file'}
          </button>
          <span className={`workbook-status ${workbook.connected ? 'online' : 'offline'}`}>
            {workbook.message || (workbook.supported ? 'Connect once and account changes are saved automatically.' : 'Direct Excel saving needs Chrome or Edge.')}
          </span>
        </div>
      </section>
      <section className="panel settings-card">
        <div className="settings-icon cyan"><Camera size={19} /></div>
        <div><h2>Camera access</h2><p>Webcam permission is requested only from the kiosk.</p><span className="settings-note"><CheckCircle2 size={15} /> Ready to request access</span></div>
      </section>
    </div>
  </>;
}

function Kiosk() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'ready' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const stopCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraState('idle');
  };

  const startCamera = async () => {
    setCameraState('starting');
    setErrorMessage('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setErrorMessage('Camera access requires a supported browser and localhost or HTTPS.');
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      video.srcObject = stream;
      await video.play();
      setCameraState('ready');
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current?.srcObject === stream) videoRef.current.srcObject = null;
      setCameraState('error');
      if (error instanceof DOMException && error.name === 'NotAllowedError') setErrorMessage('Camera permission was denied. Allow access in your browser to use the kiosk.');
      else if (error instanceof DOMException && error.name === 'NotFoundError') setErrorMessage('No camera was found on this device.');
      else if (error instanceof DOMException && error.name === 'NotReadableError') setErrorMessage('The camera is already in use by another application.');
      else setErrorMessage('The camera could not be started. It may be in use by another application.');
    }
  };

  useEffect(() => () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  return <><PageHeading eyebrow="Attendance kiosk" title="Mark attendance" description="Use the connected camera for a genuine verification flow. No recognition or attendance is simulated here." />
    <div className="kiosk-layout"><section className="panel camera-panel"><div className="camera-header"><div><h2>Camera</h2><p>{cameraState === 'ready' ? 'Camera ready' : 'Camera is off'}</p></div><span className={`camera-status ${cameraState}`}><span />{cameraState === 'ready' ? 'Ready' : cameraState === 'starting' ? 'Starting' : cameraState === 'error' ? 'Unavailable' : 'Not started'}</span></div>
      <div className={`video-frame ${cameraState === 'ready' ? 'has-video' : ''}`}><video ref={videoRef} className={cameraState === 'ready' ? 'camera-live' : 'camera-hidden'} autoPlay playsInline muted />{cameraState !== 'ready' && <div className="camera-placeholder"><Camera size={34} /><strong>{cameraState === 'starting' ? 'Starting camera…' : 'Camera preview'}</strong><span>Start the camera to show your live preview.</span></div>}{cameraState === 'error' && <div className="camera-error"><X size={16} />{errorMessage}</div>}</div>
      <div className="camera-controls">{cameraState === 'ready' ? <button className="secondary-button" onClick={stopCamera}><Square size={15} /> Stop camera</button> : <button className="primary-button" onClick={startCamera} disabled={cameraState === 'starting'}><Play size={15} /> {cameraState === 'starting' ? 'Starting…' : 'Start camera'}</button>}<span className="camera-note">Camera access requires localhost or HTTPS.</span></div>
    </section>
      <section className="panel kiosk-status-panel"><div className="panel-heading"><div><h2>Verification</h2><p>Recognition status</p></div><CheckCircle2 size={19} /></div><div className="verification-state"><div className="verification-ring"><Search size={24} /></div><strong>Waiting for student</strong><span>A real recognition response from the local AI backend will appear here.</span></div><div className="verification-divider" /><div className="not-available"><WifiOff size={16} /><span>Attendance marking is unavailable until the backend is connected.</span></div></section></div>
  </>;
}

export default App;
