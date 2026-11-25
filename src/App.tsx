import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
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
import { supabase } from './lib/supabase';
import './App.css';

type Page = 'dashboard' | 'students' | 'kiosk' | 'records' | 'classes' | 'analytics' | 'reports' | 'settings' | 'approvals';
type PortalRole = 'admin' | 'student';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';

type StudentRecord = {
  id: string;
  student_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  class_name: string | null;
  section: string | null;
  branch: string | null;
  phone: string | null;
};

type AttendanceRecord = {
  id: string;
  status: 'present' | 'absent' | 'late' | 'excused';
  marked_at: string;
  verification_method: string | null;
};

type AccountRequest = {
  id: string;
  email: string;
  requested_role: PortalRole;
  full_name: string | null;
  branch: string | null;
  phone: string | null;
  created_at: string;
};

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

function App() {
  const [activePage, setActivePage] = useState<Page>('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMessage, setAuthMessage] = useState('');
  const [portalRole, setPortalRole] = useState<PortalRole | null>(null);
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    const resolveSession = async (sessionUser: User | null) => {
      if (!sessionUser) {
        if (mounted) {
          setUser(null);
          setPortalRole(null);
          setApprovalStatus(null);
          setAuthLoading(false);
        }
        return;
      }

      const { data: profile, error } = await client
        .from('profiles')
        .select('role, approval_status')
        .eq('id', sessionUser.id)
        .maybeSingle();

      if (!mounted) return;
      if (
        error ||
        (profile?.role !== 'admin' && profile?.role !== 'student') ||
        (profile.approval_status !== 'pending' &&
          profile.approval_status !== 'approved' &&
          profile.approval_status !== 'rejected')
      ) {
        await client.auth.signOut();
        setUser(null);
        setPortalRole(null);
        setApprovalStatus(null);
        setAuthMessage('This account could not be matched to a SmartAttend AI portal.');
      } else {
        setUser(sessionUser);
        setPortalRole(profile.role as PortalRole);
        setApprovalStatus(profile.approval_status as ApprovalStatus);
      }
      setAuthLoading(false);
    };

    client.auth.getSession().then(({ data }) => resolveSession(data.session?.user ?? null));
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      (async () => resolveSession(session?.user ?? null))();
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const navigate = (page: Page) => {
    setActivePage(page);
    setIsSidebarOpen(false);
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setPortalRole(null);
    setApprovalStatus(null);
  };

  if (!supabase) return <SupabaseSetup />;
  if (authLoading) return <div className="auth-loading"><img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" /><span>Checking your session…</span></div>;
  if (!user) return <AuthScreen supabase={supabase} message={authMessage} onMessage={setAuthMessage} />;
  if (approvalStatus !== 'approved') {
    return <ApprovalPendingScreen status={approvalStatus ?? 'pending'} user={user} onSignOut={signOut} />;
  }
  if (portalRole === 'student') return <StudentPortal supabase={supabase} user={user} onSignOut={signOut} />;
  const isOwner = user.email?.toLowerCase() === 'smartattendai1006@gmail.com';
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
            <div className="connection-icon"><WifiOff size={16} /></div>
            <div>
              <strong>Backend not connected</strong>
              <span>Connect your local server to load data.</span>
            </div>
          </div>
          <button className="logout-button" onClick={signOut}>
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
            <span className="account-email">{user.email}</span>
            <div className="admin-avatar" aria-label="Account"><CircleUserRound size={17} /></div>
          </div>
        </header>

        <div className="page-content">
          {activePage === 'dashboard' && <Dashboard onNavigate={navigate} />}
          {activePage === 'kiosk' && <Kiosk />}
          {activePage === 'settings' && <SettingsPage />}
          {activePage === 'approvals' && isOwner && <AccountApprovals supabase={supabase} />}
          {activePage !== 'dashboard' && activePage !== 'kiosk' && activePage !== 'settings' && activePage !== 'approvals' && <EmptyPage page={activePage} onNavigate={navigate} />}
        </div>
      </main>
    </div>
  );
}

function StudentPortal({ supabase, user, onSignOut }: { supabase: SupabaseClient; user: User; onSignOut: () => Promise<void> }) {
  const [student, setStudent] = useState<StudentRecord | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    const loadAttendance = async () => {
      const { data: studentData, error: studentError } = await supabase
        .from('students')
        .select('id, student_id, first_name, last_name, email, class_name, section, branch, phone')
        .eq('auth_user_id', user.id)
        .maybeSingle();

      if (studentError || !studentData) {
        if (mounted) {
          setError('Your student profile is not available yet. Ask an administrator to register your email address.');
          setLoading(false);
        }
        return;
      }

      const { data: attendanceData, error: attendanceError } = await supabase
        .from('attendance_records')
        .select('id, status, marked_at, verification_method')
        .eq('student_id', studentData.id)
        .order('marked_at', { ascending: false });

      if (!mounted) return;
      if (attendanceError) setError('Your attendance could not be loaded right now.');
      setStudent(studentData as StudentRecord);
      setAttendance((attendanceData ?? []) as AttendanceRecord[]);
      setLoading(false);
    };
    loadAttendance();
    return () => { mounted = false; };
  }, [supabase, user.id]);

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
        {loading ? <div className="student-empty panel"><span>Loading your attendance…</span></div> : error ? <div className="student-empty panel"><WifiOff size={26} /><strong>{error}</strong></div> : (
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

function SupabaseSetup() {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" />
          <div><strong>SmartAttend AI</strong><span>Local development setup</span></div>
        </div>
        <div className="auth-heading">
          <p className="eyebrow">Setup required</p>
          <h1>Connect Supabase</h1>
          <p>The app is running, but authentication needs your Supabase project settings.</p>
        </div>
        <ol className="setup-steps">
          <li>Copy <code>.env.example</code> to <code>.env</code> in the project root.</li>
          <li>Fill in the Supabase project URL and anon key from Project Settings → API.</li>
          <li>Restart the development server so Vite loads the new settings.</li>
        </ol>
        <p className="auth-feedback">In VS Code, run <code>npm run dev</code> in the project terminal, then open the local URL it prints.</p>
      </section>
    </main>
  );
}

function ApprovalPendingScreen({ status, user, onSignOut }: { status: ApprovalStatus; user: User; onSignOut: () => Promise<void> }) {
  const rejected = status === 'rejected';

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand"><img src="/SmartAttend_AI_Logo.png" alt="SmartAttend AI" /><div><strong>SmartAttend AI</strong><span>Account request</span></div></div>
        <div className="auth-heading">
          <p className="eyebrow">{rejected ? 'Request declined' : 'Approval pending'}</p>
          <h1>{rejected ? 'Account not approved' : 'We’re reviewing your request'}</h1>
          <p>{rejected ? 'The owner did not approve this account. Contact SmartAttend AI support if you think this is a mistake.' : `Your email is verified for ${user.email ?? 'this account'}. Access will be enabled after the owner approves your request.`}</p>
        </div>
        <button className="secondary-button auth-submit" onClick={onSignOut}><LogOut size={15} /> Sign out</button>
      </section>
    </main>
  );
}

function AccountApprovals({ supabase }: { supabase: SupabaseClient }) {
  const [requests, setRequests] = useState<AccountRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let mounted = true;
    const loadRequests = async () => {
      setLoading(true);
      const { data, error: loadError } = await supabase
        .from('account_requests')
        .select('id, email, requested_role, full_name, branch, phone, created_at')
        .eq('status', 'pending')
        .order('created_at', { ascending: true });

      if (!mounted) return;
      if (loadError) setError(`Could not load account requests: ${loadError.message}`);
      else setRequests((data ?? []) as AccountRequest[]);
      setLoading(false);
    };

    loadRequests();
    return () => { mounted = false; };
  }, [supabase]);

  const review = async (request: AccountRequest, decision: 'approved' | 'rejected') => {
    setBusyId(request.id);
    setError('');
    setMessage('');
    const { error: reviewError } = await supabase.functions.invoke('review-account-request', {
      body: { requestId: request.id, decision },
    });

    if (reviewError) {
      setError(`Could not ${decision === 'approved' ? 'approve' : 'reject'} this account: ${reviewError.message}`);
    } else {
      setRequests((current) => current.filter((item) => item.id !== request.id));
      setMessage(`${request.email} was ${decision}.`);
    }
    setBusyId(null);
  };

  return (
    <>
      <PageHeading eyebrow="Owner controls" title="Account approvals" description="Review pending admin and student account requests. Student access remains read-only." />
      {error && <p className="auth-feedback error">{error}</p>}
      {message && <p className="auth-feedback">{message}</p>}
      {loading ? <div className="student-empty panel"><span>Loading account requests…</span></div> : requests.length === 0 ? (
        <div className="empty-page panel"><div className="large-empty-icon"><CheckCircle2 size={27} /></div><h2>No pending requests</h2><p>New account requests will appear here after email verification.</p></div>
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
                <button className="primary-button" disabled={busyId !== null} onClick={() => review(request, 'approved')}>
                  <CheckCircle2 size={15} /> {busyId === request.id ? 'Saving…' : 'Approve'}
                </button>
                <button className="secondary-button" disabled={busyId !== null} onClick={() => review(request, 'rejected')}>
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

function AuthScreen({ supabase, message, onMessage }: { supabase: SupabaseClient; message: string; onMessage: (value: string) => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [portalMode, setPortalMode] = useState<PortalRole>('admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [branch, setBranch] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    onMessage('');
    try {
      if (mode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) setError('The email, password, or account approval could not be verified.');
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            requested_role: portalMode,
            full_name: fullName.trim(),
            branch: branch.trim(),
            phone: phone.trim(),
          },
          emailRedirectTo: window.location.origin,
        },
      });

      if (signUpError) {
        setError(`The account request could not be created: ${signUpError.message}`);
        return;
      }

      if (email.toLowerCase() !== 'smartattendai1006@gmail.com' && data.user) {
        const { error: notificationError } = await supabase.functions.invoke('notify-account-request', {
          body: { userId: data.user.id },
        });
        if (notificationError) {
          setError(`Your request was saved, but the owner could not be notified: ${notificationError.message}`);
        }
      }

      onMessage('Check your email to verify your address. The owner must also approve your account before you can sign in.');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'The request could not be completed.');
    } finally {
      setBusy(false);
    }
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
        <div className="portal-tabs">
          <button type="button" className={portalMode === 'admin' ? 'selected' : ''} onClick={() => { setPortalMode('admin'); setError(''); }}>Admin</button>
          <button type="button" className={portalMode === 'student' ? 'selected' : ''} onClick={() => { setPortalMode('student'); setError(''); }}>Student</button>
        </div>
        <div className="auth-tabs">
          <button type="button" className={mode === 'signin' ? 'selected' : ''} onClick={() => { setMode('signin'); setError(''); onMessage(''); }}>Sign in</button>
          <button type="button" className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setError(''); onMessage(''); }}>Create account</button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required placeholder="you@example.com" /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={6} required placeholder="At least 6 characters" /></label>
          {mode === 'signup' && <>
            <label>Full name<input type="text" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" required={portalMode === 'student'} placeholder="Your full name" /></label>
            {portalMode === 'student' && <>
              <label>Branch<input type="text" value={branch} onChange={(event) => setBranch(event.target.value)} required placeholder="Your branch" /></label>
              <label>Phone number<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" required placeholder="Your phone number" /></label>
            </>}
            <p className="auth-hint">You must verify your email and wait for owner approval before accessing the portal.</p>
          </>}
          {error && <p className="auth-feedback error">{error}</p>}
          {message && <p className="auth-feedback">{message}</p>}
          <button className="primary-button auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Submit account request'} <ArrowRight size={16} /></button>
        </form>
        <p className="auth-footnote">Students can view attendance history and trends only. Attendance records can only be changed by an approved admin.</p>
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
  return <><PageHeading eyebrow="Configuration" title="Settings" description="Review how SmartAttend AI connects to your local services." />
    <div className="settings-grid"><section className="panel settings-card"><div className="settings-icon"><Activity size={19} /></div><div><h2>Local backend</h2><p>API base URL</p><code>http://localhost:8000/api/v1</code></div><span className="status-pill offline"><span /> Not connected</span></section><section className="panel settings-card"><div className="settings-icon cyan"><Camera size={19} /></div><div><h2>Camera access</h2><p>Webcam permission is requested only from the kiosk.</p><span className="settings-note"><CheckCircle2 size={15} /> Ready to request access</span></div></section></div>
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
