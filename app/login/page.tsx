import Link from "next/link";
import { PublicShell } from "../../components/PublicShell";
import { JsonForm } from "../../components/Form";

export const metadata = { title: "Sign in" };

export default function Login() {
  return (
    <PublicShell>
      <div className="auth-card"><div className="panel">
        <h1 style={{ font: "700 22px Manrope" }}>Sign in</h1>
        <JsonForm endpoint="/api/auth/login" submit="Sign in" redirect="/dashboard" fields={[{ name: "email", label: "Email", type: "email" }, { name: "password", label: "Password", type: "password" }, { name: "code", label: "2-step code (only if you turned it on)", required: false }]} />
        <p className="muted small"><Link href="/forgot"><u>Forgot password?</u></Link> · <Link href="/register"><u>Create account</u></Link></p>
      </div></div>
    </PublicShell>
  );
}
