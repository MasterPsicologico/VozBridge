"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "../lib/supabase-browser";
import { LearningTutor } from "./learning-tutor";

type ConversationRow = {
  id: string;
  title: string;
  conversation_type: string;
  started_at: string;
  messages: { id:string; original_text:string; translated_text:string; source_language:string; target_language:string; created_at:string }[];
};

type LearningRow = { id:string; original_text:string; translated_text:string; source_language:string; target_language:string; review_state:string; created_at:string };

export function ProfilePanel({ user, displayName, onDisplayNameChange, sourceLanguage, targetLanguage, }: {
  user: User | null;
  displayName: string;
  onDisplayNameChange: (value:string)=>void;
  sourceLanguage: string;
  targetLanguage: string;
}) {
  const [open,setOpen]=useState(false);
  const [name,setName]=useState(displayName);
  const [conversations,setConversations]=useState<ConversationRow[]>([]);
  const [learning,setLearning]=useState<LearningRow[]>([]);
  const [tab,setTab]=useState<"history"|"learning">("history");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");

  useEffect(()=>setName(displayName),[displayName]);
  useEffect(()=>{
    if(!open||!user)return;
    let cancelled=false;
    setLoading(true);setError("");
    const client=getSupabaseBrowserClient();
    void Promise.all([
      client.from("conversations").select("id,title,conversation_type,started_at,messages(id,original_text,translated_text,source_language,target_language,created_at)").eq("owner_id",user.id).order("started_at",{ascending:false}).limit(30),
      client.from("learning_items").select("id,original_text,translated_text,source_language,target_language,review_state,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(100)
    ]).then(([history,items])=>{
      if(cancelled)return;
      if(history.error||items.error){setError(history.error?.message||items.error?.message||"No se pudo cargar el perfil.");return;}
      setConversations((history.data||[]) as ConversationRow[]);
      setLearning((items.data||[]) as LearningRow[]);
    }).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:"Error al cargar el perfil.")}).finally(()=>{if(!cancelled)setLoading(false)});
    return()=>{cancelled=true};
  },[open,user?.id]);

  const saveName=async()=>{
    if(!user)return;
    const clean=name.trim().slice(0,40)||"Usuario";
    const client=getSupabaseBrowserClient();
    const {error:profileError}=await client.from("profiles").update({display_name:clean,updated_at:new Date().toISOString()}).eq("id",user.id);
    if(profileError){setError(profileError.message);return;}
    onDisplayNameChange(clean);
  };

  const languageName=(code:string)=>({ "es-US":"Español","es-ES":"Español","fr":"Francés","en":"Inglés" } as Record<string,string>)[code]||code.toUpperCase();
  return <>
    <button className="profile-tab" type="button" onClick={()=>setOpen(true)} aria-label="Abrir perfil">
      <span className="profile-avatar">{(displayName.trim()[0]||"U").toUpperCase()}</span><span>Perfil</span>
    </button>
    {open&&<div className="profile-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false)}} role="presentation">
      <section className="profile-dialog" role="dialog" aria-modal="true" aria-label="Perfil de usuario">
        <header className="profile-dialog-head"><div><small>VOZBRIDGE · PERFIL</small><h2>Tu espacio personal</h2><p>Tu identidad e historial quedan guardados en esta cuenta.</p></div><button type="button" onClick={()=>setOpen(false)} aria-label="Cerrar perfil">×</button></header>
        <div className="profile-user"><div className="profile-avatar large">{(displayName.trim()[0]||"U").toUpperCase()}</div><div><strong>{displayName||"Usuario"}</strong><small>Perfil automático · {user?.is_anonymous?"Anónimo":"Cuenta vinculada"}</small></div></div>
        <label className="profile-name">Nombre visible<input value={name} maxLength={40} onChange={e=>setName(e.target.value)} placeholder="Tu nombre"/></label>
        <button className="profile-save" onClick={()=>void saveName()}>Guardar nombre</button>
        <nav className="profile-tabs"><button className={tab==="history"?"active":""} onClick={()=>setTab("history")}>Conversaciones</button><button className={tab==="learning"?"active":""} onClick={()=>setTab("learning")}>Aprendizaje</button></nav>
        {loading?<p className="profile-empty">Cargando tus datos…</p>:error?<p className="profile-error">{error}</p>:tab==="history"?<div className="profile-list">{conversations.length===0?<p className="profile-empty">Todavía no tienes conversaciones guardadas.</p>:conversations.map(c=><article className="profile-entry" key={c.id}><div className="profile-entry-top"><strong>{c.title||"Conversación"}</strong><small>{new Date(c.started_at).toLocaleDateString()}</small></div><small>{c.conversation_type==="shared"?"Conversación compartida":"Conversación personal"} · {c.messages?.length||0} mensajes</small>{(c.messages||[]).slice(-3).map(m=><div className="profile-message" key={m.id}><p>{m.original_text}</p><b>{m.translated_text}</b><small>{languageName(m.source_language)} → {languageName(m.target_language)}</small></div>)}</article>)}</div>:<><LearningTutor userId={user?.id||null} sourceLanguage={sourceLanguage} targetLanguage={targetLanguage} items={learning}/><div className="profile-list">{learning.length===0?<p className="profile-empty">Tus frases traducidas aparecerán aquí automáticamente.</p>:learning.map(item=><article className="profile-entry" key={item.id}><p>{item.original_text}</p><b>{item.translated_text}</b><small>{languageName(item.source_language)} → {languageName(item.target_language)} · {item.review_state==="known"?"Aprendida":item.review_state==="learning"?"En aprendizaje":"Nueva"}</small></article>)}</div></>}
        <footer className="profile-foot">ID de perfil: {user?.id.slice(0,8)||"—"}…</footer>
      </section>
    </div>}
  </>;
}
