"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import MobileBackButton from "@/components/mobile-back-button";
import GmailConnection from "@/components/gmail-connection";

type Category = { id: string; name: string; kind: "income" | "expense"; is_active: boolean };
export default function CategoriesManager() {
  const [categories,setCategories]=useState<Category[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(""); const [editing,setEditing]=useState<Category|null>(null); const [open,setOpen]=useState(false); const [saving,setSaving]=useState(false);
  const load=useCallback(async()=>{setLoading(true);setError("");const {data,error:e}=await createClient().from("categories").select("id,name,kind,is_active").order("kind").order("name");if(e)setError(e.message);else setCategories((data??[]) as Category[]);setLoading(false);},[]);
  useEffect(()=>{void load();},[load]);
  async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();setSaving(true);setError("");const form=new FormData(event.currentTarget);const name=String(form.get("name")).trim();const kind=String(form.get("kind")) as Category["kind"];const db=createClient();let result;
    if(editing&&kind!==editing.kind){const {count,error:e}=await db.from("transactions").select("id",{count:"exact",head:true}).eq("category_id",editing.id);if(e){setError(e.message);setSaving(false);return;}if((count??0)>0){setError("This category is already used by transactions, so its type cannot be changed. Rename it or create a new category with the other type.");setSaving(false);return;}}
    if(editing){result=await db.from("categories").update({name,kind}).eq("id",editing.id);}else{
      const {data:{user},error:authError}=await db.auth.getUser();
      if(authError||!user){setSaving(false);setError(authError?.message??"Your session has expired. Sign in again to create a category.");return;}
      // Use the validated session identity; RLS independently checks auth.uid() = user_id.
      result=await db.from("categories").insert({user_id:user.id,name,kind});
    }
    setSaving(false);if(result.error){setError(result.error.code==="23505"?"An active category with this name and type already exists.":result.error.message);return;}setOpen(false);setEditing(null);await load();
  }
  async function archive(category:Category){if(!window.confirm(`Archive ${category.name}? Existing transactions will keep their category history.`))return;const {error:e}=await createClient().from("categories").update({is_active:false}).eq("id",category.id);if(e)setError(e.message);else await load();}
  const active=categories.filter(c=>c.is_active);const archived=categories.filter(c=>!c.is_active);
  function list(title:string,items:Category[],archivedList=false){return <section className="category-section"><h2>{title}</h2>{items.length===0?<p className="muted">No {title.toLowerCase()} categories.</p>:items.map(c=><article className="panel category-row" key={c.id}><div><b>{c.name}</b><small>{c.kind==="expense"?"Expense":"Income"}</small></div><span className={c.kind==="expense"?"status archived-status":"status active-status"}>{c.kind}</span>{!archivedList&&<div className="account-actions"><button className="select" onClick={()=>{setEditing(c);setOpen(true);setError("");}}>Edit</button><button className="select" onClick={()=>void archive(c)}>Archive</button></div>}</article>)}</section>;}
  return <main className="content"><header className="topbar"><MobileBackButton/><span className="crumb">Overview <span>/</span> Settings</span></header><section className="page"><div className="welcome"><div><p className="eyebrow">SETTINGS</p><h1>Settings</h1><p className="muted">Manage your account connections and categories.</p></div></div><GmailConnection/><div className="welcome categories-heading"><div><h2>Categories</h2><p className="muted">Create and organise your income and expense categories.</p></div><button className="primary" onClick={()=>{setEditing(null);setOpen(true);setError("");}}>Add category</button></div>{error&&!open&&<p className="error" role="alert">{error}</p>}{loading?<div className="panel" role="status">Loading categories…</div>:<>{list("Active categories",active)}{list("Archived categories",archived,true)}</>}{open&&<div className="modal-backdrop"><section className="account-modal" role="dialog" aria-modal="true" aria-labelledby="category-title"><div className="panel-head"><h2 id="category-title">{editing?"Edit category":"Add category"}</h2><button className="icon-button" aria-label="Close" onClick={()=>{setOpen(false);setEditing(null);}}>×</button></div><form onSubmit={save}><label>Category name<input name="name" required maxLength={80} defaultValue={editing?.name??""} autoFocus/></label><label>Type<select name="kind" defaultValue={editing?.kind??"expense"}><option value="expense">Expense</option><option value="income">Income</option></select></label>{error&&<p className="error" role="alert">{error}</p>}<div className="form-actions"><button type="button" className="select" onClick={()=>{setOpen(false);setEditing(null);}}>Cancel</button><button className="primary" disabled={saving}>{saving?"Saving…":editing?"Save changes":"Create category"}</button></div></form></section></div>}</section></main>;
}
