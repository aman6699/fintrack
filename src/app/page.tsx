import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Dashboard from "@/components/dashboard";

// This private dashboard depends on the current request's Supabase session.
export const instant = false;

export default async function Home() {
  // Auth depends on request cookies and must be evaluated for each request.
  await connection();
  const supabase = await createClient();
  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/login");
  }
  return <Dashboard />;
}
