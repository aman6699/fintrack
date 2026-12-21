import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AccountsManager from "@/components/accounts-manager";

export const instant = false;

export default async function AccountsPage() {
  await connection();
  const supabase = await createClient();
  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/login");
  }
  return <AccountsManager />;
}
