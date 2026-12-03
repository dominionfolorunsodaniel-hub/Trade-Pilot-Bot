import Link from "next/link";
import { PublicShell } from "../../components/PublicShell";
import { JsonForm } from "../../components/Form";

export const metadata = { title: "Create account" };

export default function Register() {
  return (
    <PublicShell>
      <div className="auth-card"><div className="panel">
        <h1 style={{ font: "700 22px Manrope" }}>Create your account</h1>
        <JsonForm endpoint="/api/auth/register" submit="Create account" redirect="/dashboard" fields={[
          { name: "name", label: "Your name", required: false },
          { name: "email", label: "Email", type: "email" },
          { name: "password", label: "Password", type: "password", help: "At least 10 characters, with letters and a number." }]} />
        <p className="muted small">By creating an account you agree to the <Link href="/legal/terms"><u>Terms</u></Link>, <Link href="/legal/privacy"><u>Privacy Policy</u></Link> and <Link href="/legal/risk"><u>Risk Disclosure</u></Link>.</p>
      </div></div>
    </PublicShell>
  );
}
