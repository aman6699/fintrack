import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Dashboard from "@/components/dashboard";

// Parse PostgreSQL numeric rupees into integer paise without floating-point math.
function rupeesToPaise(value: string | number) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return 0;
  return Number(BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? "").padEnd(2, "0") || "0"));
}

// This private dashboard depends on the current request's Supabase session.
export const instant = false;

export default async function Home() {
  // Auth depends on request cookies and must be evaluated for each request.
  await connection();
  const supabase = await createClient();
  if (!supabase) return <Dashboard data={{accounts:[],transactions:[],error:"Supabase is not configured."}} />;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [accountsResult, transactionsResult] = await Promise.all([
    supabase.from("financial_accounts").select("id,name,account_type,currency_code,opening_balance,is_active").eq("is_active",true).order("name"),
    supabase.from("transactions").select("id,transaction_type,account_id,destination_account_id,amount_paise,transaction_date,description,categories(name)").order("transaction_date",{ascending:false}),
  ]);
  const error = accountsResult.error?.message ?? transactionsResult.error?.message ?? null;
  const accounts = error ? [] : (accountsResult.data ?? []).map(account => {
    const start = rupeesToPaise(account.opening_balance);
    const balance = (transactionsResult.data ?? []).reduce((total, tx) => {
      if(tx.account_id===account.id) return total + (tx.transaction_type==="income"?Number(tx.amount_paise):tx.transaction_type==="expense"||tx.transaction_type==="transfer"?-Number(tx.amount_paise):0);
      if(tx.transaction_type==="transfer"&&tx.destination_account_id===account.id) return total+Number(tx.amount_paise);
      return total;
    }, start);
    return {id:account.id,name:account.name,balance_paise:balance,currency_code:account.currency_code};
  });
  const now=new Date(); const month=now.toISOString().slice(0,7);
  const current=(error?[]:(transactionsResult.data??[])).filter(tx=>tx.transaction_date.startsWith(month));
  const income=current.filter(tx=>tx.transaction_type==="income").reduce((n,tx)=>n+Number(tx.amount_paise),0);
  const expenses=current.filter(tx=>tx.transaction_type==="expense").reduce((n,tx)=>n+Number(tx.amount_paise),0);
  const transactions=(error?[]:(transactionsResult.data??[])).slice(0,5).map(tx=>({id:tx.id,kind:tx.transaction_type,date:tx.transaction_date,amount_paise:Number(tx.amount_paise),account_name:accounts.find(a=>a.id===tx.account_id)?.name??"Account",description:tx.description??tx.categories?.[0]?.name??tx.transaction_type}));
  return <Dashboard data={{accounts,transactions,income_paise:income,expenses_paise:expenses,error}} />;
}
