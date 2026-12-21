import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MobileBackButton from "@/components/mobile-back-button";

export default async function PlaceholderPage({ title, description }: { title: string; description: string }) {
  await connection();
  const supabase = await createClient();
  if (supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/login");
  }
  return <main className="content"><header className="topbar"><MobileBackButton /><span className="crumb">Overview <span>/</span> {title}</span><div className="top-actions"><span className="date-pill">Dec 2026</span><div className="avatar">JD</div></div></header><section className="page"><div className="welcome"><div><p className="eyebrow">FINTRACK</p><h1>{title}</h1><p className="muted">{description}</p></div></div><div className="panel placeholder-panel"><h2>{title} workspace</h2><p className="muted">This section is ready for future development. No financial data or calculations are shown here.</p></div></section></main>;
}
