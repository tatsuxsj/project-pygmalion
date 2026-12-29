import Link from "next/link";
import { redirect } from "next/navigation";
import { authRequired, currentUser } from "@/auth/session";
import { signIn, signupOpen } from "../auth-actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid: "That email and password do not match.",
  slow: "Too many attempts. Wait fifteen minutes and try again.",
  closed: "Registration is closed on this install. Ask the owner for an account.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const sp = await searchParams;
  if (!authRequired() || (await currentUser())) redirect("/");
  const open = await signupOpen();
  return (
    <div className="page auth">
      <form className="card form" action={signIn}>
        <div className="authhead"><i aria-hidden="true" /><h1>Sign in</h1><p className="lead">Your scans, events and photos are private to your account.</p></div>
        {sp.error && <div className="banner warn" role="alert">{ERRORS[sp.error] ?? sp.error}</div>}
        <input type="hidden" name="next" value={sp.next ?? "/"} />
        <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="username" required autoFocus /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
        <div className="actions">
          <button className="btn" type="submit">Sign in</button>
          {open && <Link className="btn ghost" href="/sign-up">Create an account</Link>}
        </div>
      </form>
    </div>
  );
}
