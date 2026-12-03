import { PublicShell } from "../../components/PublicShell";
import { JsonForm } from "../../components/Form";

export const metadata = { title: "Choose a new password" };

export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <PublicShell>
      <div className="auth-card"><div className="panel">
        <h1 style={{ font: "700 22px Manrope" }}>Choose a new password</h1>
        {token ? <JsonForm endpoint="/api/auth/reset" submit="Update password" redirect="/login" extra={{ token }} fields={[{ name: "password", label: "New password", type: "password", help: "At least 10 characters, with letters and a number." }]} />
          : <p className="msg err">This link is missing its token. Request a new reset email.</p>}
      </div></div>
    </PublicShell>
  );
}
