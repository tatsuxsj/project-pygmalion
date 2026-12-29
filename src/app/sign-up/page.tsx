import Link from "next/link";
import { redirect } from "next/navigation";
import { authRequired, currentUser } from "@/auth/session";
import { countUsers } from "@/db/repo";
import { signUp, signupOpen } from "../auth-actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  email: "Enter a valid email address.",
  name: "Enter a name.",
  exists: "An account with that email already exists. Sign in instead.",
  slow: "Too many accounts from this address. Try again later.",
};

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  if (!authRequired() || (await currentUser())) redirect("/");
  if (!(await signupOpen())) redirect("/sign-in?error=closed");
  const first = (await countUsers()) === 0;
  return (
    <div className="page auth">
      <form className="card form" action={signUp}>
        <div className="authhead"><i aria-hidden="true" /><h1>{first ? "Create the owner account" : "Create an account"}</h1>
          <p className="lead">{first ? "This is the first account on this install. It becomes the owner and takes over any profiles already in the database. Registration closes after this unless PYG_SIGNUP=open." : "One account can hold several profiles: a household, or a coach's roster."}</p></div>
        {sp.error && <div className="banner warn" role="alert">{ERRORS[sp.error] ?? sp.error}</div>}
        <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" autoComplete="name" required maxLength={60} autoFocus /></div>
        <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="username" required /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required /><span className="hint">At least 10 characters. A few words you will remember beat symbols you will not.</span></div>
        <div className="actions">
          <button className="btn" type="submit">Create account</button>
          <Link className="btn ghost" href="/sign-in">I have an account</Link>
        </div>
      </form>
    </div>
  );
}
