import { redirect } from "next/navigation";
import { currentUser } from "./http";

export async function pageUser() {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

export async function pageAdmin() {
  const u = await pageUser();
  if (u.role !== "admin") redirect("/dashboard");
  return u;
}

export const naira = (kobo: number | string) => `₦${(Number(kobo) / 100).toLocaleString("en-NG")}`;
export const when = (d: string | Date | null) => (d ? new Date(d).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }) : "—");
