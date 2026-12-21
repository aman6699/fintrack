"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import MobileBackButton from "@/components/mobile-back-button";

type AccountType = "checking" | "savings" | "cash" | "credit_card" | "investment" | "other";
type Account = { id: string; name: string; account_type: AccountType; currency_code: string; is_active: boolean };
const types: { value: AccountType; label: string }[] = [
  { value: "checking", label: "Bank account" }, { value: "savings", label: "Savings account" },
  { value: "cash", label: "Cash" }, { value: "credit_card", label: "Credit card" },
  { value: "investment", label: "Investment" }, { value: "other", label: "Other" },
];

export default function AccountsManager() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Account | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true); setError("");
    const { data, error: queryError } = await createClient().from("financial_accounts")
      .select("id,name,account_type,currency_code,is_active").order("created_at", { ascending: false });
    if (queryError) setError(queryError.message);
    else setAccounts((data ?? []) as Account[]);
    setLoading(false);
  }, []);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    const form = new FormData(event.currentTarget);
    const values = { name: String(form.get("name")).trim(), account_type: String(form.get("account_type")) as AccountType };
    const client = createClient();
    let result;
    if (editing) {
      result = await client.from("financial_accounts").update(values).eq("id", editing.id);
    } else {
      const { data: { user }, error: authError } = await client.auth.getUser();
      if (authError || !user) {
        setSaving(false);
        setError(authError?.message ?? "Your session has expired. Sign in again to create an account.");
        return;
      }
      // The ID comes from Supabase's validated session, not form input. RLS
      // independently requires this value to equal auth.uid().
      result = await client.from("financial_accounts").insert({
        ...values,
        user_id: user.id,
        currency_code: "INR",
      });
    }
    setSaving(false);
    if (result.error) { setError(result.error.message); return; }
    setFormOpen(false); setEditing(null); await loadAccounts();
  }

  async function archive(account: Account) {
    if (!window.confirm(`Archive ${account.name}?`)) return;
    const { error: updateError } = await createClient().from("financial_accounts").update({ is_active: false }).eq("id", account.id);
    if (updateError) setError(updateError.message); else await loadAccounts();
  }

  function beginEdit(account: Account) { setEditing(account); setFormOpen(true); setError(""); }
  function beginAdd() { setEditing(null); setFormOpen(true); setError(""); }

  return <main className="content"><header className="topbar"><MobileBackButton/><span className="crumb">Overview <span>/</span> Accounts</span><div className="top-actions"><span className="date-pill">FinTrack</span></div></header><section className="page"><div className="welcome"><div><p className="eyebrow">YOUR FINANCES</p><h1>Accounts</h1><p className="muted">Manage the accounts you use to organise your finances.</p></div><button className="primary" onClick={beginAdd}>Add account</button></div><div className="sample-banner">Account balances are not entered or shown here. Balances will be calculated from transactions in a later phase.</div>
    {error && !formOpen && <p className="error" role="alert">{error}</p>}
    {loading ? <div className="panel" role="status">Loading accounts…</div> : error && accounts.length === 0 ? <div className="panel" role="alert">Could not load accounts. {error}<button className="select" onClick={()=>void loadAccounts()}>Retry</button></div> : accounts.length === 0 ? <div className="panel empty-state"><div className="account-icon">＋</div><h2>No accounts yet</h2><p className="muted">Add an account to start organising your finances.</p><button className="primary" onClick={beginAdd}>Add your first account</button></div> : <div className="account-list">{accounts.map(account=><article className="panel account-card" key={account.id}><div className="account-icon">{account.account_type === "cash" ? "₹" : "◈"}</div><div className="account-info"><h2>{account.name}</h2><p className="muted">{types.find(type=>type.value===account.account_type)?.label ?? account.account_type}</p></div><span className={account.is_active?"status active-status":"status archived-status"}>{account.is_active?"Active":"Archived"}</span><div className="account-actions">{account.is_active && <><button className="select" onClick={()=>beginEdit(account)}>Edit</button><button className="select" onClick={()=>void archive(account)}>Archive</button></>}</div></article>)}</div>}
    {formOpen && <div className="modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget){setFormOpen(false);setEditing(null);}}}><section className="account-modal" role="dialog" aria-modal="true" aria-labelledby="account-form-title"><div className="panel-head"><h2 id="account-form-title">{editing?"Edit account":"Add account"}</h2><button className="icon-button" type="button" aria-label="Close" onClick={()=>{setFormOpen(false);setEditing(null);}}>×</button></div><form onSubmit={save}><label>Account name<input name="name" required maxLength={120} defaultValue={editing?.name ?? ""} autoFocus /></label><label>Account type<select name="account_type" defaultValue={editing?.account_type ?? "checking"}>{types.map(type=><option key={type.value} value={type.value}>{type.label}</option>)}</select></label><p className="muted">Institution and wallet details are not supported by the current database schema.</p>{formOpen && error && <p className="error" role="alert">{error}</p>}<div className="form-actions"><button type="button" className="select" onClick={()=>{setFormOpen(false);setEditing(null);}}>Cancel</button><button className="primary" disabled={saving}>{saving?"Saving…":editing?"Save changes":"Create account"}</button></div></form></section></div>}
  </section></main>;
}
