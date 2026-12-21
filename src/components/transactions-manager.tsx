"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import TransactionForm, { type EditableTransaction } from "@/components/transaction-form";
import MobileBackButton from "@/components/mobile-back-button";

type Kind = "income" | "expense" | "transfer";
type Account = { id: string; name: string; is_active: boolean };
type Category = { id: string; name: string; kind: "income" | "expense" };
type Tx = EditableTransaction & { financial_accounts: { name: string } | null; categories: { name: string } | null };
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);

export default function TransactionsManager() {
  const [rows, setRows] = useState<Tx[]>([]); const [accounts, setAccounts] = useState<Account[]>([]); const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [open, setOpen] = useState(false); const [editing, setEditing] = useState<Tx | null>(null); const [saving, setSaving] = useState(false);
  const [kindFilter, setKindFilter] = useState(""); const [accountFilter, setAccountFilter] = useState(""); const [categoryFilter, setCategoryFilter] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError(""); const db = createClient();
    const [tx, ac, cat] = await Promise.all([
      db.from("transactions").select("id,transaction_type,account_id,destination_account_id,category_id,amount_paise,transaction_date,description,financial_accounts!transactions_account_owner_fk(name),categories!transactions_category_owner_fk(name)").order("transaction_date", { ascending: false }),
      db.from("financial_accounts").select("id,name,is_active").eq("is_active",true).order("name"),
      db.from("categories").select("id,name,kind").eq("is_active",true).order("name"),
    ]);
    if (tx.error || ac.error || cat.error) setError(tx.error?.message ?? ac.error?.message ?? cat.error?.message ?? "Unable to load transactions.");
    else { setRows((tx.data ?? []) as unknown as Tx[]); setAccounts(ac.data ?? []); setCategories(cat.data ?? []); }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); const refresh=()=>void load(); window.addEventListener("focus",refresh); return ()=>window.removeEventListener("focus",refresh); }, [load]);
  async function remove(tx:Tx) { if (!window.confirm("Delete this transaction?")) return; const {error:e}=await createClient().from("transactions").delete().eq("id",tx.id); if(e)setError(e.message); else await load(); }
  function edit(tx:Tx) { setEditing(tx); setOpen(true); setError(""); }
  let visible=rows.filter(tx=>(!kindFilter||tx.transaction_type===kindFilter)&&(!accountFilter||tx.account_id===accountFilter||tx.destination_account_id===accountFilter)&&(!categoryFilter||tx.category_id===categoryFilter)&&(!from||tx.transaction_date>=from)&&(!to||tx.transaction_date<=to));
  return <main className="content"><header className="topbar"><MobileBackButton/><span className="crumb">Overview <span>/</span> Transactions</span></header><section className="page"><div className="welcome"><div><p className="eyebrow">YOUR FINANCES</p><h1>Transactions</h1><p className="muted">Record income, expenses and transfers between your accounts.</p></div><button className="primary" onClick={()=>{setEditing(null);setOpen(true);setError("");}}>Add transaction</button></div>
    {error&&!open&&<p className="error" role="alert">{error}</p>}
    <div className="panel filters"><label>Type<select value={kindFilter} onChange={e=>setKindFilter(e.target.value)}><option value="">All types</option><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option></select></label><label>Account<select value={accountFilter} onChange={e=>setAccountFilter(e.target.value)}><option value="">All accounts</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>Category<select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="">All categories</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
    {loading?<div className="panel" role="status">Loading transactions…</div>:error&&rows.length===0?<div className="panel" role="alert">Could not load transactions. {error}<button className="select" onClick={()=>void load()}>Retry</button></div>:visible.length===0?<div className="panel empty-state"><h2>{rows.length?"No matching transactions":"No transactions yet"}</h2><p className="muted">{rows.length?"Change the filters to see other transactions.":"Add income, an expense, or an account transfer to get started."}</p></div>:<div className="transaction-list">{visible.map(tx=><article className="panel transaction-row" key={tx.id}><div className={`tx-mark ${tx.transaction_type}`}>{tx.transaction_type==="income"?"+":tx.transaction_type==="expense"?"−":"↔"}</div><div className="tx-info"><b>{tx.description||tx.categories?.name||tx.transaction_type}</b><small>{tx.transaction_date} · {tx.transaction_type==="transfer"?`${tx.financial_accounts?.name??"Account"} → ${accounts.find(a=>a.id===tx.destination_account_id)?.name??"Account"}`:tx.financial_accounts?.name}{tx.categories?.name?` · ${tx.categories.name}`:""}</small></div><strong>{money(tx.amount_paise)}</strong><div className="tx-actions"><button className="select" onClick={()=>edit(tx)}>Edit</button><button className="select" onClick={()=>void remove(tx)}>Delete</button></div></article>)}</div>}
    {open&&<TransactionForm editing={editing} onCancel={()=>{setOpen(false);setEditing(null);}} onSaved={()=>{setOpen(false);setEditing(null);void load();}}/>}
  </section></main>;
}
