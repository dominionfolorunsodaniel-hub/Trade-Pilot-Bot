import { PublicShell } from "../../components/PublicShell";
import { JsonForm } from "../../components/Form";

export const metadata = { title: "Reset password" };

export default function Forgot() {
  return (
    <PublicShell>
      <div className="auth-card"><div className="panel">
        <h1 style={{ font: "700 22px Manrope" }}>Reset your password</h1>
        <JsonForm endpoint="/api/auth/forgot" submit="Send reset link" fields={[{ name: "email", label: "Email", type: "email" }]} />
      </div></div>
    </PublicShell>
  );
}
