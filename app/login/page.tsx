'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { isMembershipForUser } from '@/lib/business-membership';

type Mode = 'login' | 'register' | 'verify';

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verificationState, setVerificationState] = useState<'waiting' | 'verified' | 'expired'>('waiting');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  async function finishVerifiedSignup(autoSignIn = true) {
    setVerificationState('verified');
    if (pollRef.current) clearInterval(pollRef.current);

    // The original signup tab has the password and can finish automatically.
    // A verification link opened on another device cannot know the password,
    // so that device should simply return to sign-in.
    if (!autoSignIn || !email || !password) {
      setMode('login');
      setMessage('Your email is verified. Sign in with your password to continue.');
      return;
    }

    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setMode('login');
      setMessage('Your email is verified. Sign in once to continue.');
      return;
    }
    window.location.assign('/onboarding');
  }

  function startPolling(token: string, autoSignIn = true) {
    if (pollRef.current) clearInterval(pollRef.current);
    const poll = async () => {
      try {
        const response = await fetch('/api/auth/verification-status?token=' + encodeURIComponent(token), { cache: 'no-store' });
        if (response.status === 410 || response.status === 404 || response.status === 400) {
          setVerificationState('expired');
          if (pollRef.current) clearInterval(pollRef.current);
          return;
        }
        const result = await response.json().catch(() => null);
        if (result?.verified) await finishVerifiedSignup(autoSignIn);
      } catch {
        // Temporary network failures are retried on the next interval.
      }
    };
    void poll();
    pollRef.current = setInterval(() => void poll(), 2500);
  }

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('verify')?.trim();
    if (!token) return;

    setMode('verify');
    setVerificationState('waiting');
    setMessage('');
    startPolling(token, false);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
    // Runs once on mount to resume a verification link; startPolling is
    // intentionally not a dependency so polling is not restarted on re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await authenticate();
    } catch {
      setMessage('We could not reach DetailFlow. Check your connection and try again.');
      setBusy(false);
    }
  }

  async function authenticate() {
    if (mode === 'register' && !fullName.trim()) {
      setMessage('Enter your name to create the account.');
      return;
    }

    setBusy(true);
    setMessage('');
    const supabase = createSupabaseBrowserClient();

    if (mode === 'register') {
      const intentResponse = await fetch('/api/auth/verification-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const intent = await intentResponse.json().catch(() => null);
      if (!intentResponse.ok || !intent?.token) {
        setMessage(intent?.error || 'Unable to start email verification. Please try again.');
        setBusy(false);
        return;
      }

      const result = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login?verify=${encodeURIComponent(intent.token)}`,
          data: { full_name: fullName.trim() },
        },
      });

      if (result.error) {
        setMessage(result.error.message);
        setBusy(false);
        return;
      }

      if (result.data.session) {
        window.location.assign('/onboarding');
        return;
      }

      if (!result.data.user) {
        setMessage('We could not start your account verification. Please try again.');
        setBusy(false);
        return;
      }

      // With email confirmations enabled, Supabase intentionally returns an
      // obfuscated/fake user when signUp() is called for an existing confirmed
      // account. Those users are not present in auth.users, so never attach
      // that id to our verification intent.
      if (result.data.user.identities?.length === 0) {
        setMessage('An account with this email already exists. Please sign in instead.');
        setMode('login');
        setBusy(false);
        return;
      }

      const attachResponse = await fetch('/api/auth/verification-intent/attach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: intent.token, userId: result.data.user.id, email }),
      });
      const attachResult = await attachResponse.json().catch(() => null);
      if (!attachResponse.ok) {
        setMessage(attachResult?.error || 'We could not prepare your verification session.');
        setBusy(false);
        return;
      }

      setVerificationState('waiting');
      setMode('verify');
      startPolling(intent.token);
      setBusy(false);
      return;
    }

    const result = await supabase.auth.signInWithPassword({ email, password });
    if (result.error) {
      setMessage(result.error.message);
    } else {
      const userId = result.data.user?.id ?? (await supabase.auth.getUser()).data.user?.id;
      const { data: membership, error: businessError } = await supabase
        .from('business_members')
        .select('business_id, user_id')
        .eq('user_id', userId ?? '')
        .limit(1)
        .maybeSingle();

      if (businessError) {
        console.error('Workspace lookup failed:', businessError.code);
        setMessage('You are signed in, but we could not load your workspace. Please try again in a moment.');
      } else {
        window.location.assign(isMembershipForUser(membership, userId ?? null) ? '/dashboard' : '/onboarding');
      }
    }
    setBusy(false);
  }

  if (mode === 'verify') {
    return <main className="auth-page">
      <div className="auth-panel auth-panel-verification">
        <Link className="brand" href="/"><span className="brand-mark">DF</span> detailflow</Link>
        <div className="verification-icon"><Mail size={23}/></div>
        <div className="kicker"><span /> email verification</div>
        <h1>Check your inbox.</h1>
        <p className="auth-copy">{email ? <>We sent a verification link to <strong>{email}</strong>. You can open it on your phone, another browser, or any device. This page will detect the verification automatically and continue here.</> : 'We are confirming your email address. This only takes a moment.'}</p>
        <div className="verification-status" role="status" aria-live="polite">
          {verificationState === 'expired' ? <><Mail size={18}/><div><strong>This link has expired</strong><span>Start again to receive a new one.</span></div></> : verificationState === 'waiting' ? <><Loader2 className="spin" size={18}/><div><strong>Waiting for verification</strong><span>This window is still connected to your signup.</span></div></> : <><CheckCircle2 size={18}/><div><strong>Email verified</strong><span>Signing you in and opening your workspace…</span></div></>}
        </div>
        <div className="verification-note"><ShieldCheck size={16}/><span>For security, the verification session expires after 30 minutes.</span></div>
        {verificationState === 'expired' && <button className="button-primary" type="button" onClick={() => { setMode('register'); setMessage('Start a new signup to receive another verification link.'); }}>Start again <ArrowRight size={15}/></button>}
        <button className="auth-switch" type="button" onClick={() => { if (pollRef.current) clearInterval(pollRef.current); setMode('login'); setMessage(''); }}>Back to sign in</button>
      </div>
    </main>;
  }

  return <main className="auth-page">
    <div className="auth-panel">
      <Link className="brand" href="/"><span className="brand-mark">DF</span> detailflow</Link>
      <div className="kicker"><span /> business access</div>
      <h1>{mode === 'register' ? <>Create your<br/>workspace.</> : 'Welcome back.'}</h1>
      <p className="auth-copy">{mode === 'register' ? 'Create your account, verify your email, and set up your detailing business.' : 'Sign in to manage leads, quotes, customers, and payments.'}</p>
      <form onSubmit={submit}>
        {mode === 'register' && <div className="field"><label htmlFor="fullName">Your name</label><input id="fullName" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Your full name" required minLength={2} /></div>}
        <div className="field"><label htmlFor="email">Email</label><input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></div>
        {mode === 'login' && <Link className="auth-switch" style={{ marginTop: 0 }} href="/reset-password">Forgot your password?</Link>}
        {message && <p role="alert" className="auth-message">{message}</p>}
        <button className="button-primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? <>Create account <ArrowRight size={15}/></> : <>Sign in <ArrowRight size={15}/></>}</button>
      </form>
      <button className="auth-switch" type="button" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setMessage(''); }}>{mode === 'register' ? <><ArrowLeft size={13}/> Already have an account? Sign in</> : 'New to DetailFlow? Create an account'}</button>
      {mode === 'register' && <p className="field-help" style={{marginTop:20}}>Customers use your unique business link to send requests. They never choose a business inside DetailFlow.</p>}
    </div>
  </main>;
}