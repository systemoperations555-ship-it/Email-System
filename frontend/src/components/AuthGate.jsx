/*
  Team sign-in in front of the whole app, when the shared Supabase store is configured.
  The database enforces access (row-level security on app_store needs a signed-in team member);
  this screen just lets people sign in. Accounts are created by an admin in Supabase
  (Authentication -> Users -> Add user) and their email added to public.app_members.
  Without Supabase settings the app runs in this-browser-only mode and shows no sign-in.
*/
import React from "react";
import { Loader as LoaderIcon, LockKeyhole as LockIcon, LogOut as LogOutIcon } from "lucide-react";
import { clearLiveCache } from "../lib/outreachLive.js";
import { supabaseAuth } from "../lib/supabaseStore.js";

const AuthContext = React.createContext({ user: null, signOut: null });
export const useAuth = () => React.useContext(AuthContext);

function Centered({ children }) {
  return <div className="min-h-dvh grid place-items-center bg-bg p-6"><div className="card w-full max-w-[380px] p-6">{children}</div></div>;
}

function SignIn() {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await supabaseAuth.signIn(email.trim(), password);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Centered>
      <div className="flex items-center gap-2.5 mb-1">
        <span className="h-9 w-9 rounded-[10px] bg-accent/10 text-accent inline-flex items-center justify-center"><LockIcon size={16} /></span>
        <h1 className="font-display text-lg font-semibold">Sign in</h1>
      </div>
      <p className="text-sm text-sub mb-5">F&amp;F Cold Email System. Use the team account an admin created for you.</p>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Email</span>
          <input className="input w-full" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Password</span>
          <input className="input w-full" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        <button type="submit" className="btn-primary justify-center mt-1" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </Centered>
  );
}

function NotMember({ email }) {
  return (
    <Centered>
      <h1 className="font-display text-lg font-semibold mb-1">No access yet</h1>
      <p className="text-sm text-sub mb-4">You're signed in as <b className="text-ink break-all">{email}</b>, but this email isn't on the team list. Ask an admin to add it to <code>app_members</code> in Supabase.</p>
      <button type="button" className="btn" onClick={() => supabaseAuth.signOut()}><LogOutIcon size={14} />Sign out</button>
    </Centered>
  );
}

export function AuthGate({ children }) {
  const [state, setState] = React.useState({ loading: !!supabaseAuth, session: null, member: null, error: null });

  React.useEffect(() => {
    if (!supabaseAuth) return undefined;
    let alive = true;
    const check = async (session) => {
      if (!session) { alive && setState({ loading: false, session: null, member: null, error: null }); return; }
      try {
        const member = await supabaseAuth.isMember(session.user.email);
        alive && setState({ loading: false, session, member, error: null });
      } catch (e) {
        alive && setState({ loading: false, session, member: null, error: e.message });
      }
    };
    supabaseAuth.getSession().then(check);
    const sub = supabaseAuth.onChange((session) => {
      if (!session) clearLiveCache(); // signed out: drop the saved Inbox copy from this browser
      setState((s) => (s.session?.user?.id === session?.user?.id ? { ...s, session } : { ...s, loading: true }));
      check(session);
    });
    return () => { alive = false; sub.unsubscribe(); };
  }, []);

  if (!supabaseAuth) return <AuthContext.Provider value={{ user: null, signOut: null }}>{children}</AuthContext.Provider>;
  if (state.loading) return <div className="min-h-dvh grid place-items-center text-sub"><LoaderIcon size={18} className="animate-spin" aria-label="Loading" /></div>;
  if (!state.session) return <SignIn />;
  if (state.error) {
    return (
      <Centered>
        <h1 className="font-display text-lg font-semibold mb-1">Can't check your access</h1>
        <p className="text-sm text-sub mb-4">{state.error}</p>
        <button type="button" className="btn" onClick={() => supabaseAuth.signOut()}><LogOutIcon size={14} />Sign out</button>
      </Centered>
    );
  }
  if (!state.member) return <NotMember email={state.session.user.email} />;
  return <AuthContext.Provider value={{ user: state.session.user, signOut: supabaseAuth.signOut }}>{children}</AuthContext.Provider>;
}

export default AuthGate;
