"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useSharedRoom,type SharedTranslation} from "./shared-room";
import {RoomQr} from "./room-qr";
import {uiText,type UiKey} from "./i18n";
import {getSupabaseBrowserClient} from "../lib/supabase-browser";
import {ProfilePanel} from "./profile-panel";
import {VoiceSettings} from "./voice-settings";
import {readVoicePreference} from "../lib/voice-preferences";
import type {User} from "@supabase/supabase-js";

type Language={code:string;label:string;flag:string;recognition:string;tts:string};
const LANGUAGES:Language[]=[
{code:"es-US",label:"Español (Latinoamérica)",flag:"🇨🇴",recognition:"es-US",tts:"es-US"},
{code:"es-ES",label:"Español (España)",flag:"🇪🇸",recognition:"es-ES",tts:"es-ES"},
{code:"fr",label:"Français",flag:"🇫🇷",recognition:"fr-FR",tts:"fr-FR"},
{code:"en",label:"English",flag:"🇬🇧",recognition:"en-US",tts:"en-US"},
{code:"cs",label:"Čeština",flag:"🇨🇿",recognition:"cs-CZ",tts:"cs-CZ"},
{code:"da",label:"Dansk",flag:"🇩🇰",recognition:"da-DK",tts:"da-DK"},
{code:"de",label:"Deutsch",flag:"🇩🇪",recognition:"de-DE",tts:"de-DE"},
{code:"el",label:"Ελληνικά",flag:"🇬🇷",recognition:"el-GR",tts:"el-GR"},
{code:"fi",label:"Suomi",flag:"🇫🇮",recognition:"fi-FI",tts:"fi-FI"},
{code:"hu",label:"Magyar",flag:"🇭🇺",recognition:"hu-HU",tts:"hu-HU"},
{code:"it",label:"Italiano",flag:"🇮🇹",recognition:"it-IT",tts:"it-IT"},
{code:"lt",label:"Lietuvių",flag:"🇱🇹",recognition:"lt-LT",tts:"lt-LT"},
{code:"lv",label:"Latviešu",flag:"🇱🇻",recognition:"lv-LV",tts:"lv-LV"},
{code:"nl",label:"Nederlands",flag:"🇳🇱",recognition:"nl-NL",tts:"nl-NL"},
{code:"no",label:"Norsk",flag:"🇳🇴",recognition:"no-NO",tts:"no-NO"},
{code:"pl",label:"Polski",flag:"🇵🇱",recognition:"pl-PL",tts:"pl-PL"},
{code:"pt-PT",label:"Português (Portugal)",flag:"🇵🇹",recognition:"pt-PT",tts:"pt-PT"},
{code:"pt-BR",label:"Português (Brasil)",flag:"🇧🇷",recognition:"pt-BR",tts:"pt-BR"},
{code:"ro",label:"Română",flag:"🇷🇴",recognition:"ro-RO",tts:"ro-RO"},
{code:"ru",label:"Русский",flag:"🇷🇺",recognition:"ru-RU",tts:"ru-RU"},
{code:"sk",label:"Slovenčina",flag:"🇸🇰",recognition:"sk-SK",tts:"sk-SK"},
{code:"sv",label:"Svenska",flag:"🇸🇪",recognition:"sv-SE",tts:"sv-SE"},
{code:"zh-CN",label:"中文（简体）",flag:"🇨🇳",recognition:"zh-CN",tts:"zh-CN"},
{code:"zh-TW",label:"中文（繁體）",flag:"🇹🇼",recognition:"zh-TW",tts:"zh-TW"},
{code:"ja",label:"日本語",flag:"🇯🇵",recognition:"ja-JP",tts:"ja-JP"},
{code:"hi",label:"हिन्दी",flag:"🇮🇳",recognition:"hi-IN",tts:"hi-IN"},
{code:"ko",label:"한국어",flag:"🇰🇷",recognition:"ko-KR",tts:"ko-KR"},
{code:"et",label:"Eesti",flag:"🇪🇪",recognition:"et-EE",tts:"et-EE"},
{code:"sl",label:"Slovenščina",flag:"🇸🇮",recognition:"sl-SI",tts:"sl-SI"},
{code:"bg",label:"Български",flag:"🇧🇬",recognition:"bg-BG",tts:"bg-BG"},
{code:"uk",label:"Українська",flag:"🇺🇦",recognition:"uk-UA",tts:"uk-UA"},
{code:"hr",label:"Hrvatski",flag:"🇭🇷",recognition:"hr-HR",tts:"hr-HR"},
{code:"ar",label:"العربية",flag:"🇸🇦",recognition:"ar-SA",tts:"ar-SA"},
{code:"vi",label:"Tiếng Việt",flag:"🇻🇳",recognition:"vi-VN",tts:"vi-VN"},
{code:"tr",label:"Türkçe",flag:"🇹🇷",recognition:"tr-TR",tts:"tr-TR"},
{code:"id",label:"Bahasa Indonesia",flag:"🇮🇩",recognition:"id-ID",tts:"id-ID"},
{code:"th",label:"ไทย",flag:"🇹🇭",recognition:"th-TH",tts:"th-TH"}
];
function language(code:string){return LANGUAGES.find(item=>item.code===code)||LANGUAGES[0]}

type Rec={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:any)=>void)|null;onerror:((e:any)=>void)|null;onend:(()=>void)|null;onstart:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type Win=Window&{SpeechRecognition?:new()=>Rec;webkitSpeechRecognition?:new()=>Rec};
export default function Home(){
 const [sourceLanguage,setSourceLanguage]=useState("es-US"),[targetLanguage,setTargetLanguage]=useState("fr"),[translationModel,setTranslationModel]=useState("riva-1.6b"),[phase,setPhase]=useState("idle"),[src,setSrc]=useState(""),[partial,setPartial]=useState(""),[dst,setDst]=useState(""),[error,setError]=useState(""),[rate,setRate]=useState(1),[silence,setSilence]=useState(950),[auto,setAuto]=useState(true),[voice,setVoice]=useState("");
 useEffect(()=>{try{const saved=localStorage.getItem("vozbridge-translation-model");if(saved==="riva-4b")setTranslationModel(saved)}catch{}},[]);\n const rec=useRef<Rec|null>(null),active=useRef(false),resumeAfterRemote=useRef(false),finalizing=useRef(false),source=useRef(""),interim=useRef(""),timer=useRef<any>(null),translationTimer=useRef<any>(null),typedTranslationTimer=useRef<any>(null),req=useRef<AbortController|null>(null),seq=useRef(0),voices=useRef<SpeechSynthesisVoice[]>([]),audioRef=useRef<HTMLAudioElement|null>(null),lastTranslation=useRef<{text:string;translation:string}|null>(null),inFlight=useRef<{text:string;promise:Promise<string>}|null>(null),translationCache=useRef(new Map<string,string>()),speechSeq=useRef(0),lastPartialText=useRef(""),lastPartialAt=useRef(0),partialRequestedWords=useRef(0);
 const [typedMode,setTypedMode]=useState(false),[remoteTurnView,setRemoteTurnView]=useState(false);
 const [analysis,setAnalysis]=useState<{checks:string[];ambiguities:string[];status:"ok"|"review"}|null>(null),[analysisLoading,setAnalysisLoading]=useState(false);
 const latencyEwma=useRef(420);
 const tForAnalysisError=()=>uiText("es-US","integrityError");
 const [latency,setLatency]=useState<number|null>(null),[requestCount,setRequestCount]=useState(0),[sharedMessages,setSharedMessages]=useState<SharedTranslation[]>([]),[incomingPreview,setIncomingPreview]=useState(""),[roomOpen,setRoomOpen]=useState(false),[localizedUi,setLocalizedUi]=useState<Partial<Record<UiKey,string>>>({}),[voiceStatus,setVoiceStatus]=useState("");
 const [localizedUiLocale,setLocalizedUiLocale]=useState("es-US"),[localeLoadError,setLocaleLoadError]=useState(false),[localeRetry,setLocaleRetry]=useState(0);
 const [user,setUser]=useState<User|null>(null),[displayName,setDisplayName]=useState("Usuario"),[authError,setAuthError]=useState(""),[conversationId,setConversationId]=useState("");
 const persistMessageRef=useRef<(message:SharedTranslation)=>void>(()=>{});
 const localizedCache=useRef(new Map<string,Partial<Record<UiKey,string>>>());
 useEffect(()=>{
  let cancelled=false;
  const initialize=async()=>{
   try{
    const client=getSupabaseBrowserClient();
    let {data:{session},error}=await client.auth.getSession();
    if(error)throw error;
    if(!session){
     const result=await client.auth.signInAnonymously();
     if(result.error)throw result.error;
     session=result.data.session;
    }
    if(!session?.user)throw new Error("No se pudo crear la identidad automática.");
    const currentUser=session.user;
    if(cancelled)return;
    setUser(currentUser);
    const profile=await client.from("profiles").select("display_name").eq("id",currentUser.id).maybeSingle();
    if(!cancelled&&profile.data?.display_name)setDisplayName(profile.data.display_name);
    const storageKey="vozbridge-active-conversation:"+currentUser.id;
    let activeId="";
    try{activeId=localStorage.getItem(storageKey)||""}catch{}
    if(activeId){
     const existing=await client.from("conversations").select("id").eq("id",activeId).maybeSingle();
     if(existing.error||!existing.data)activeId="";
    }
    if(!activeId){
     const created=await client.rpc("create_my_conversation",{p_title:"Conversación "+new Date().toLocaleDateString(),p_conversation_type:"private",p_source_language:sourceLanguage,p_target_language:targetLanguage});
     if(created.error)throw new Error("No se pudo crear la conversación del perfil: "+created.error.message);
     if(typeof created.data!=="string"||!created.data)throw new Error("Supabase no devolvió el identificador de la conversación.");
     activeId=created.data;
     try{localStorage.setItem(storageKey,activeId)}catch{}
    }
    if(!cancelled)setConversationId(activeId);
   }catch(e){
    if(!cancelled)setAuthError(e instanceof Error?e.message:"No se pudo iniciar el perfil.");
   }
  };
  void initialize();
  const clientUrl=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clientKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let subscription:{unsubscribe:()=>void}|null=null;
  if(clientUrl&&clientKey){
   try{subscription=getSupabaseBrowserClient().auth.onAuthStateChange((_event,session)=>{if(session?.user&&!cancelled)setUser(session.user)}).data.subscription}catch{}
  }
  return()=>{cancelled=true;subscription?.unsubscribe()};
 },[]);

 const remoteSpeakRef=useRef<(text:string,lang:string)=>void>(()=>{});
 const onSharedTranslation=useCallback((message:SharedTranslation)=>{setIncomingPreview(message.original);setDst(message.translated);setPartial("");if(!message.final)return;setSharedMessages(items=>[...items.slice(-19),message]);persistMessageRef.current(message);if(auto)remoteSpeakRef.current(message.translated,message.target)},[auto]);
 const handleRemoteTurn=useCallback((remoteActive:boolean)=>{if(remoteActive){setRemoteTurnView(true);if(active.current){resumeAfterRemote.current=true;active.current=false;if(timer.current)clearTimeout(timer.current);if(translationTimer.current)clearTimeout(translationTimer.current);rec.current?.stop();setPhase("idle");setError(localizedUi.roomPriority||uiText(sourceLanguage,"roomPriority"));}}else{setError("");if(resumeAfterRemote.current&&rec.current){resumeAfterRemote.current=false;active.current=true;setPhase("listening");try{rec.current.start()}catch{active.current=false;setPhase("idle")}}}},[sourceLanguage,localizedUi.roomPriority]);
 const room=useSharedRoom(onSharedTranslation,handleRemoteTurn);
 const autoJoinHandled=useRef(false);
 useEffect(()=>{const code=new URLSearchParams(window.location.search).get("room");if(!autoJoinHandled.current&&code&&/^\d{4}$/.test(code)){autoJoinHandled.current=true;room.setJoinCode(code);room.joinRoom(code)}},[room.joinRoom,room.setJoinCode]);
 useEffect(()=>{
  if(sourceLanguage==="es-US"||sourceLanguage==="es-ES"){setLocalizedUi({});setLocalizedUiLocale(sourceLanguage);setLocaleLoadError(false);return;}
  const storageKey="vozbridge-ui-package-v4:"+sourceLanguage;
  const cached=localizedCache.current.get(sourceLanguage);
  if(cached){setLocalizedUi(cached);setLocalizedUiLocale(sourceLanguage);setLocaleLoadError(false);return;}
  try{
   const stored=localStorage.getItem(storageKey);
   if(stored){
    const parsed=JSON.parse(stored) as Partial<Record<UiKey,string>>;
    if(Object.keys(parsed).length>=60&&Object.values(parsed).every(value=>typeof value==="string"&&value.trim())){
     localizedCache.current.set(sourceLanguage,parsed);setLocalizedUi(parsed);setLocalizedUiLocale(sourceLanguage);setLocaleLoadError(false);return;
    }
    localStorage.removeItem(storageKey);
   }
  }catch{}
  const controller=new AbortController();setLocaleLoadError(false);
  void fetch("/api/localize",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({target:sourceLanguage}),signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"Localization failed");const translations=data.translations as Partial<Record<UiKey,string>>;if(!translations||Object.keys(translations).length<60||Object.values(translations).some(value=>typeof value!=="string"||!value.trim()))throw new Error("Incomplete language package");return translations;}).then(translations=>{localizedCache.current.set(sourceLanguage,translations);try{localStorage.setItem(storageKey,JSON.stringify(translations))}catch{}setLocalizedUi(translations);setLocalizedUiLocale(sourceLanguage);setLocaleLoadError(false);}).catch(error=>{if(error?.name!=="AbortError")setLocaleLoadError(true)});
  return()=>controller.abort();
 },[sourceLanguage,localeRetry]);
 const localeReady=sourceLanguage==="es-US"||sourceLanguage==="es-ES"||localizedUiLocale===sourceLanguage;
 const t=(key:UiKey)=>sourceLanguage==="es-US"||sourceLanguage==="es-ES"?uiText(sourceLanguage,key):(localizedUiLocale===sourceLanguage?localizedUi[key]||"": "");
 const persistMessage=useCallback(async(message:SharedTranslation)=>{
  if(!message.final||!user||!conversationId)return;
  const client=getSupabaseBrowserClient();
  const localKey="vozbridge-local-history:"+user.id;
  let rowId=message.id;
  try{
   const mapKey="vozbridge-message-ids:"+user.id;
   const idMap=JSON.parse(localStorage.getItem(mapKey)||"{}") as Record<string,string>;
   if(!idMap[message.id]){idMap[message.id]=crypto.randomUUID();localStorage.setItem(mapKey,JSON.stringify(idMap))}
   rowId=idMap[message.id];
   const current=JSON.parse(localStorage.getItem(localKey)||"[]") as SharedTranslation[];
   if(!current.some(item=>item.id===message.id)){current.push(message);localStorage.setItem(localKey,JSON.stringify(current.slice(-500)))}
  }catch{rowId=crypto.randomUUID()}
  const {error:messageError}=await client.from("messages").upsert({
   id:rowId,conversation_id:conversationId,sender_id:user.id,
   original_text:message.original,translated_text:message.translated,
   source_language:message.source,target_language:message.target,is_final:true,
   created_at:new Date(message.sentAt).toISOString()
  },{onConflict:"id",ignoreDuplicates:true});
  if(messageError){
   try{const queue=JSON.parse(localStorage.getItem("vozbridge-sync-queue:"+user.id)||"[]");if(!queue.some((item:any)=>item.message?.id===message.id)){queue.push({message,rowId});localStorage.setItem("vozbridge-sync-queue:"+user.id,JSON.stringify(queue.slice(-500)))}}catch{}
   return;
  }
  await client.from("learning_items").upsert({
   id:rowId,user_id:user.id,conversation_id:conversationId,
   original_text:message.original,translated_text:message.translated,
   source_language:message.source,target_language:message.target,review_state:"new"
  },{onConflict:"id",ignoreDuplicates:true});
 },[user,conversationId]);
 useEffect(()=>{persistMessageRef.current=(message)=>{void persistMessage(message)}},[persistMessage]);
 useEffect(()=>{
  if(!user||!conversationId)return;
  const key="vozbridge-sync-queue:"+user.id;
  const flush=async()=>{
   let queue:{message:SharedTranslation;rowId:string}[]=[];
   try{queue=JSON.parse(localStorage.getItem(key)||"[]")}catch{return}
   if(!queue.length)return;
   const client=getSupabaseBrowserClient();
   const rows=queue.map(({message,rowId})=>({id:rowId,conversation_id:conversationId,sender_id:user.id,original_text:message.original,translated_text:message.translated,source_language:message.source,target_language:message.target,is_final:true,created_at:new Date(message.sentAt).toISOString()}));
   const result=await client.from("messages").upsert(rows,{onConflict:"id",ignoreDuplicates:true});
   if(!result.error){
    const learning=queue.map(({message,rowId})=>({id:rowId,user_id:user.id,conversation_id:conversationId,original_text:message.original,translated_text:message.translated,source_language:message.source,target_language:message.target,review_state:"new"}));
    await client.from("learning_items").upsert(learning,{onConflict:"id",ignoreDuplicates:true});
    try{localStorage.removeItem(key)}catch{}
   }
  };
  void flush();window.addEventListener("online",flush);
  return()=>window.removeEventListener("online",flush);
 },[user,conversationId]);
 const localizedRoomError=room.roomError?(room.roomError.includes("Supabase")?t("supabaseSetupError"):room.roomError.includes("4 dígitos")?t("invalidRoomCode"):room.roomError.includes("conectar a la sala")?t("roomConnectError"):room.roomError):"";
 const from=sourceLanguage,to=targetLanguage,sourceLang=language(sourceLanguage).recognition,targetLang=language(targetLanguage).tts;
 const [browserVoiceList,setBrowserVoiceList]=useState<SpeechSynthesisVoice[]>([]);
 useEffect(()=>{const load=()=>{const available=window.speechSynthesis?.getVoices()||[];voices.current=available;setBrowserVoiceList(available)};load();window.speechSynthesis?.addEventListener("voiceschanged",load);return()=>window.speechSynthesis?.removeEventListener("voiceschanged",load)},[]);
 const translate=useCallback((text:string):Promise<string>=>{
  const normalized=text.trim().replace(/\\s+/g," ").toLocaleLowerCase();
  if(!normalized)return Promise.resolve("");
  const cacheKey=translationModel+"\\u0000"+from+"\\u0000"+to+"\\u0000"+normalized;
  const cached=translationCache.current.get(cacheKey);
  if(cached){setDst(cached);setPhase(active.current?"listening":"idle");return Promise.resolve(cached)}
  if(lastTranslation.current?.text===text)return Promise.resolve(lastTranslation.current.translation);
  if(inFlight.current?.text===text)return inFlight.current.promise;
  const n=++seq.current;req.current?.abort();const c=new AbortController();req.current=c;const startedAt=performance.now();setRequestCount(count=>count+1);setPhase("translating");
  const promise=(async()=>{try{const r=await fetch("/api/translate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text,source:from,target:to,model:translationModel}),signal:c.signal});const d=await r.json();if(!r.ok)throw new Error(d.error||"Error de traducción");if(n!==seq.current)return "";lastTranslation.current={text,translation:d.translation};const elapsed=performance.now()-startedAt;latencyEwma.current=latencyEwma.current*0.65+elapsed*0.35;setLatency(Math.round(elapsed));setDst(d.translation);setPhase(active.current?"listening":"idle");return d.translation as string}catch(e:any){if(e.name!=="AbortError"&&n===seq.current){setError(e.message);setPhase("error")}return ""}})();
  inFlight.current={text,promise};
  void promise.finally(()=>{if(inFlight.current?.promise===promise)inFlight.current=null;});
  return promise;
 },[from,to,translationModel]);
 const speak=useCallback(async(text:string,languageCode:string=to)=>{
  if(!text)return;
  const speechId=++speechSeq.current;
  setPhase("speaking");
  const resumeListening=active.current;
  if(resumeListening){
   active.current=false;
   if(timer.current)clearTimeout(timer.current);
   rec.current?.stop();
  }
  window.speechSynthesis.cancel();
  audioRef.current?.pause();
  audioRef.current=null;
  const preference=readVoicePreference(user?.id,languageCode);
  const localVoiceName=preference.localVoiceName||(languageCode===to?voice:"");
  const finishSpeech=()=>{
   if(speechId!==speechSeq.current)return;
   room.sendTurnState(false);
   audioRef.current=null;
   if(resumeListening&&rec.current){
    active.current=true;
    setPhase("listening");
    try{rec.current.start()}catch{setPhase("idle");active.current=false}
   }else setPhase("idle");
  };
  const playLocal=()=>{
   if(speechId!==speechSeq.current)return;
   const utterance=new SpeechSynthesisUtterance(text);
   utterance.lang=language(languageCode).tts;
   utterance.rate=rate;
   const prefix=language(languageCode).tts.toLowerCase().split("-")[0];
   const selected=localVoiceName?voices.current.find(item=>item.name===localVoiceName):undefined;
   const fallback=voices.current.find(item=>item.lang.toLowerCase().startsWith(prefix));
   const chosen=selected||fallback;
   if(chosen)utterance.voice=chosen;
   utterance.onstart=()=>setPhase("speaking");
   utterance.onend=finishSpeech;
   utterance.onerror=finishSpeech;
   window.speechSynthesis.speak(utterance);
  };
  if(preference.engine==="neural"&&preference.neuralVoiceName){
   try{
    const {data:{session}}=await getSupabaseBrowserClient().auth.getSession();if(!session?.access_token)throw new Error("No hay una sesión activa de VozBridge.");const response=await fetch("/api/tts",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token},body:JSON.stringify({text,languageCode:language(languageCode).tts,voiceName:preference.neuralVoiceName,speakingRate:rate})});
    const data=await response.json();
    if(!response.ok||typeof data.audioContent!=="string")throw new Error(data.error||"La voz neuronal no está disponible.");
    if(speechId!==speechSeq.current)return;
    const audio=new Audio("data:audio/wav;base64,"+data.audioContent);
    audioRef.current=audio;
    audio.onplay=()=>{if(speechId===speechSeq.current){setPhase("speaking");setVoiceStatus("Voz neuronal activa")}};
    audio.onended=finishSpeech;
    audio.onerror=()=>{if(speechId===speechSeq.current){audioRef.current=null;setVoiceStatus("La voz neuronal falló; se usa la voz local.");playLocal()}};
    try{await audio.play()}catch(error){audio.onended=null;audio.onerror=null;if(speechId===speechSeq.current){setVoiceStatus("El audio neuronal no pudo reproducirse; se usa la voz local.");playLocal()}}
    return;
   }catch(error){
    if(speechId!==speechSeq.current)return;
    setVoiceStatus("Voz neuronal no disponible; respaldo local activado.");
   }
  }
  if(preference.engine==="local")setVoiceStatus("Voz local del dispositivo");
  playLocal();
 },[rate,voice,to,room.sendTurnState,user?.id]);
 useEffect(()=>{remoteSpeakRef.current=(text,lang)=>speak(text,lang)},[speak]);
 const finish=useCallback(async()=>{if(finalizing.current||!source.current.trim()&&!interim.current.trim())return;finalizing.current=true;active.current=false;if(timer.current)clearTimeout(timer.current);if(translationTimer.current)clearTimeout(translationTimer.current);rec.current?.stop();const all=(source.current+" "+interim.current).trim();const cached=lastTranslation.current?.text===all?lastTranslation.current.translation:"";const t=cached||await translate(all);if(t){const cacheKey=from+"\\u0000"+to+"\\u0000"+all.trim().replace(/\\s+/g," ").toLocaleLowerCase();translationCache.current.set(cacheKey,t);if(translationCache.current.size>60){const oldest=translationCache.current.keys().next().value;if(oldest)translationCache.current.delete(oldest)}const message:SharedTranslation={id:crypto.randomUUID(),senderId:"local",original:all,translated:t,source:from,target:to,final:true,sentAt:Date.now()};room.sendTranslation({id:message.id,original:all,translated:t,source:from,target:to,final:true});setSharedMessages(items=>[...items.slice(-19),message]);persistMessageRef.current(message);setAnalysis(null);setAnalysisLoading(true);void fetch("/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({original:all,translation:t,source:from,target:to})}).then(async response=>{if(!response.ok)throw new Error("analysis");return response.json()}).then(result=>setAnalysis({checks:result.checks||[],ambiguities:result.ambiguities||[],status:result.status==="review"?"review":"ok"})).catch(()=>setAnalysis({checks:[tForAnalysisError()],ambiguities:[],status:"review"})).finally(()=>setAnalysisLoading(false));if(auto)speak(t);else room.sendTurnState(false)}else room.sendTurnState(false);finalizing.current=false},[translate,auto,speak,room.sendTranslation,room.sendTurnState,from,to]);
 const pronounceTypedText=useCallback(async()=>{
  const original=src.trim();
  if(!original||room.remoteSpeaking)return;
  setError("");
  const translated=lastTranslation.current?.text===original?lastTranslation.current.translation:await translate(original);
  if(!translated){setError("La traducción todavía no está disponible. Espera un momento e inténtalo nuevamente.");return}
  const message:SharedTranslation={id:crypto.randomUUID(),senderId:"local",original,translated,source:from,target:to,final:true,sentAt:Date.now()};
  room.sendTranslation({id:message.id,original,translated,source:from,target:to,final:true});
  setSharedMessages(items=>[...items.slice(-19),message]);
  persistMessageRef.current(message);
  setTypedMode(false);
  speak(translated);
 },[src,room.remoteSpeaking,translate,from,to,room.sendTranslation,speak]);
 const schedule=()=>{if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>void finish(),silence)};
 function start(){setRemoteTurnView(false);setIncomingPreview("");setTypedMode(false);if(typedTranslationTimer.current)clearTimeout(typedTranslationTimer.current);const w=window as Win,C=w.SpeechRecognition||w.webkitSpeechRecognition;if(!C){setError(localizedUi.browserError||uiText(sourceLanguage,"browserError"));return}speechSeq.current++;window.speechSynthesis.cancel();audioRef.current?.pause();audioRef.current=null;req.current?.abort();lastTranslation.current=null;inFlight.current=null;lastPartialText.current="";lastPartialAt.current=0;partialRequestedWords.current=0;setLatency(null);setAnalysis(null);setAnalysisLoading(false);setRequestCount(0);source.current="";interim.current="";if(translationTimer.current)clearTimeout(translationTimer.current);setSrc("");setPartial("");setDst("");setError("");finalizing.current=false;const r=new C();r.lang=sourceLang;r.continuous=true;r.interimResults=true;r.onstart=()=>{active.current=true;room.sendTurnState(true);setPhase("listening")};r.onresult=e=>{let f="",p="";for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal)f+=e.results[i][0].transcript+" ";else p+=e.results[i][0].transcript}if(f){source.current=(source.current+" "+f).trim();setSrc(source.current)}interim.current=p;setPartial(p);const all=(source.current+" "+p).trim();const words=all?all.split(/\s+/).length:0;const previousWords=lastPartialText.current?lastPartialText.current.split(/\s+/).length:0;const grewBy=words-Math.max(previousWords,partialRequestedWords.current);const hasBoundary=/[,.!?;:]$/.test(all);const firstUsefulSnapshot=!lastPartialText.current&&words>=2;if(all.length>2&&(firstUsefulSnapshot||grewBy>=1||hasBoundary)&&all!==lastPartialText.current){lastPartialText.current=all;if(translationTimer.current)clearTimeout(translationTimer.current);const adaptiveInterval=latency===null?400:Math.max(300,Math.min(650,Math.round(latency*0.45)));const wait=Math.max(0,adaptiveInterval-(Date.now()-lastPartialAt.current));translationTimer.current=setTimeout(()=>{const snapshot=(source.current+" "+interim.current).trim();if(snapshot===lastPartialText.current&&snapshot!==lastTranslation.current?.text){lastPartialAt.current=Date.now();partialRequestedWords.current=snapshot.split(/\s+/).length;void translate(snapshot).then(translated=>{if(translated)room.sendTranslation({id:crypto.randomUUID(),original:snapshot,translated,source:from,target:to,final:false})})}},wait)}schedule()};r.onerror=e=>{if(e.error!=="no-speech"&&e.error!=="aborted"){setError((localizedUi.micError||uiText(sourceLanguage,"micError"))+": "+e.error);setPhase("error");active.current=false}};r.onend=()=>{if(active.current&&!finalizing.current){try{r.start()}catch{}}};rec.current=r;try{r.start()}catch{setError(localizedUi.startMicError||uiText(sourceLanguage,"startMicError"))}}
 function reset(){setTypedMode(false);if(typedTranslationTimer.current)clearTimeout(typedTranslationTimer.current);speechSeq.current++;active.current=false;resumeAfterRemote.current=false;audioRef.current?.pause();audioRef.current=null;room.sendTurnState(false);if(timer.current)clearTimeout(timer.current);if(translationTimer.current)clearTimeout(translationTimer.current);lastTranslation.current=null;inFlight.current=null;translationCache.current.clear();lastPartialText.current="";lastPartialAt.current=0;partialRequestedWords.current=0;setLatency(null);latencyEwma.current=420;setAnalysis(null);setAnalysisLoading(false);setRequestCount(0);req.current?.abort();rec.current?.abort();window.speechSynthesis.cancel();source.current="";interim.current="";setSrc("");setPartial("");setDst("");setError("");setPhase("idle");setSharedMessages([]);setIncomingPreview("")}
 useEffect(()=>{if(room.status==="connected"&&conversationId&&user){void getSupabaseBrowserClient().from("conversations").update({conversation_type:"shared",title:"Conversación compartida"}).eq("id",conversationId).eq("owner_id",user.id)}},[room.status,conversationId,user]);
 const sourceInfo=language(sourceLanguage),targetInfo=language(targetLanguage);
 if(!localeReady){
  return <main className="wrap locale-package-screen" aria-live="polite"><div className="locale-package-card"><span className="locale-package-spinner"/><strong>{language(sourceLanguage).flag} {language(sourceLanguage).label}</strong>{localeLoadError?<button type="button" className="locale-package-retry" onClick={()=>setLocaleRetry(value=>value+1)} aria-label="Retry language package">↻</button>:null}</div></main>;
 }
 return <main className="wrap"><header><a className="logo" href="#"><b>V</b> voz<span>bridge</span></a><button type="button" className="status live-trigger" onClick={()=>setRoomOpen(true)} aria-label={t("openRoom")}><i className="on"/>LIVE</button></header>
 <section className="hero"><small>{t("interpreter")} · {sourceInfo.label} ↔ {targetInfo.label}</small><h1>{t("headline")}<br/><em>{t("headlineEnd")}.</em></h1><p>{t("hero")}</p></section>
 {roomOpen&&<div className="room-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setRoomOpen(false)}}><div className="room-modal-dialog" role="dialog" aria-modal="true" aria-label={t("sharedRoom")}><section className="room-panel"><div className="room-modal-heading"><div className="room-modal-title"><small>{t("sharedRoom")}</small><b>{room.status==="connected"?t("connected"):room.status==="connecting"?t("connecting"):t("roomDefault")}</b><span>{room.status==="connected"?`${room.peerCount} ${t("participants")} · ${room.remoteSpeaking?t("peerTalking"):t("yourTurn")} · ${t("roomCode")} ${room.code}`:t("roomIntro")}</span></div><button type="button" className="room-modal-close" onClick={()=>setRoomOpen(false)} aria-label={t("closeRoom")}>×</button></div><div className="room-modal-actions">{room.status==="connected"?<button className="room-leave" onClick={()=>void room.leave()}>{t("leaveRoom")}</button>:<button className="room-create" disabled={room.status==="connecting"} onClick={room.createRoom}>＋ {t("createCode")}</button>}</div>{room.status!=="connected"&&<div className="room-join"><input aria-label={t("roomCode")} maxLength={4} inputMode="numeric" pattern="[0-9]{4}" value={room.joinCode} onChange={e=>room.setJoinCode(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder={t("roomCode")}/><button disabled={room.status==="connecting"||room.joinCode.length!==4} onClick={()=>room.joinRoom()}>{t("join")}</button></div>}{room.status==="connected"&&<><div className="room-code"><span>{t("shareCode")}</span><strong>{room.code}</strong><button onClick={()=>void navigator.clipboard.writeText(room.code)}>{t("copy")}</button></div><RoomQr code={room.code} onScan={code=>room.joinRoom(code)} locale={sourceLanguage} translate={t} /></>}{room.status!=="connected"&&<RoomQr onScan={code=>{room.setJoinCode(code);room.joinRoom(code)}} locale={sourceLanguage} translate={t} /> }{localizedRoomError&&<p className="room-error">{localizedRoomError}</p>}</section></div></div>}
 <section className="translator"><div className="langs"><label className="language-picker"><b>{sourceInfo.flag}</b><span><small>{t("speakingIn")}</small><select aria-label={t("speakingIn")} value={sourceLanguage} onChange={e=>{reset();setSourceLanguage(e.target.value)}}>{LANGUAGES.filter(item=>item.code!==targetLanguage).map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select></span></label><button aria-label={t("swapLanguages")} title={t("swapLanguages")} onClick={()=>{reset();setSourceLanguage(targetLanguage);setTargetLanguage(sourceLanguage)}}>⇄</button><label className="language-picker right"><span><small>{t("translatedTo")}</small><select aria-label={t("translatedTo")} value={targetLanguage} onChange={e=>{reset();setTargetLanguage(e.target.value)}}>{LANGUAGES.filter(item=>item.code!==sourceLanguage).map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select></span><b>{targetInfo.flag}</b></label></div>
 <div className="panels live-subtitles">{remoteTurnView?<><article className="translated subtitle-target"><small>02 / {t("translation")} · {sourceInfo.label.toUpperCase()}</small><p aria-live="off">{dst||<label>{t("translationPlaceholder")}</label>}</p><footer><span>{t("translation")}</span><button disabled={!dst} onClick={()=>speak(dst,sourceLanguage)}>▶ {t("listen")}</button></footer></article><article className="subtitle-source"><small><span className="subtitle-live-dot"/>01 / {t("original")} · {targetInfo.label}</small><textarea className="source-editor" aria-label={t("original")} aria-live="off" value={incomingPreview} readOnly placeholder={t("waiting")}/><footer><span>{t("incoming")}</span><span>{incomingPreview.length} caracteres</span></footer></article></>:<><article className="subtitle-source"><small><span className="subtitle-live-dot"/>01 / {t("original")}</small><textarea className="source-editor" aria-label={t("original")} aria-live="off" value={src+(partial?((src?" ":"")+partial):"")} onChange={event=>{const value=event.target.value;setSrc(value);source.current=value;interim.current="";setPartial("");setTypedMode(Boolean(value.trim()));setError("");if(typedTranslationTimer.current)clearTimeout(typedTranslationTimer.current);if(value.trim()){const snapshot=value.trim();typedTranslationTimer.current=setTimeout(()=>{void translate(snapshot);},650);}else{req.current?.abort();seq.current++;lastTranslation.current=null;inFlight.current=null;setDst("");setPhase("idle");}}} onKeyDown={event=>{if(event.key==="Enter"&&(event.ctrlKey||event.metaKey)){event.preventDefault();void pronounceTypedText()}}} placeholder={`${t("voiceAppears")} · ${sourceInfo.label}`} disabled={phase==="listening"||phase==="speaking"||room.remoteSpeaking}/><footer><span>{t("liveTranscript")}</span><span>{src.length} caracteres</span></footer></article><article className="translated subtitle-target"><small>02 / {t("translation")} · {targetInfo.label.toUpperCase()}</small><p aria-live="off">{dst||<label>{t("translationPlaceholder")}</label>}</p><footer><span>{phase==="translating"?t("updating"):t("translation")}</span><button disabled={!dst} onClick={()=>speak(dst)}>▶ {t("listen")}</button></footer></article></>}</div>
 <div className="action"><div><small>{t("conversation")}</small><b>{phase==="listening"?t("listening"):phase==="speaking"?t("playing"):t("startConversation")}</b><span>{t("pauseHint")}</span></div>{phase==="listening"?<button className="stop" onClick={()=>void finish()}>■ {t("finish")}</button>:<button disabled={phase==="translating"||phase==="speaking"||room.remoteSpeaking||(typedMode&&!dst)} onClick={()=>typedMode?void pronounceTypedText():start()}>{typedMode?"▶ Pronunciar":"● "+t("speak")}</button>}</div>
 {error&&<div className="error">{error}</div>}<section className="integrity-panel" aria-live="polite"><div className="integrity-heading"><small>{t("integrityTitle")}</small><span>{analysisLoading?t("integrityChecking"):analysis?.status==="review"?"⚠":analysis?"✓":"—"}</span></div>{analysisLoading&&<p>{t("integrityChecking")}</p>}{analysis&&<><p>{analysis.status==="ok"?t("integritySafe"):t("integrityWarning")}</p>{analysis.checks.length>0&&<ul>{analysis.checks.map((item,index)=><li key={index}>{item}</li>)}</ul>}{analysis.ambiguities.length>0&&<div className="ambiguity-block"><b>{t("ambiguityTitle")}</b><p>{t("ambiguityHint")}</p><ul>{analysis.ambiguities.map((item,index)=><li key={index}>{item}</li>)}</ul></div>}{analysis.ambiguities.length===0&&<small>{t("ambiguityNo")}</small>}</>}</section><div className="note">✓ {t("note")}</div>{room.status==="connected"&&<div className="remote-preview"><small>{t("incoming")}</small><p>{incomingPreview||t("waiting")}</p></div>}</section>
 {sharedMessages.length>0&&<section className="shared-history"><div className="history-heading"><small>{t("historyTitle")}</small><span>{sharedMessages.length} / 20</span></div>{sharedMessages.map(message=><article key={message.id}><span>{message.senderId==="local"?t("you"):t("other")} · {language(message.source).label} → {language(message.target).label} · {new Date(message.sentAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span><p>{message.original}</p><strong>{message.translated}</strong><div className="history-actions"><button type="button" onClick={()=>void navigator.clipboard.writeText(message.original)}>{t("copyOriginal")}</button><button type="button" onClick={()=>void navigator.clipboard.writeText(message.translated)}>{t("copyTranslation")}</button><button type="button" onClick={()=>speak(message.translated,message.target)}>▶ {t("replayTranslation")}</button></div></article>)}</section>}
 <section className="settings"><small>{t("quickSettings")}</small><VoiceSettings languageCode={targetLanguage} ttsLocale={targetInfo.tts} userId={user?.id||null} browserVoices={browserVoiceList} selectedLocalVoice={voice} onLocalVoiceChange={setVoice} rate={rate}/><div className="setting-grid"><label>{t("speed")} · {rate.toFixed(1)}×<input type="range" min=".7" max="1.2" step=".1" value={rate} onChange={e=>setRate(+e.target.value)}/></label><label>{t("silence")} · {silence} ms<input type="range" min="600" max="1800" step="50" value={silence} onChange={e=>setSilence(+e.target.value)}/></label><label className="check">{t("autoPlayback")}<input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/></label></div><label className="translation-model-picker"><span>Modelo de traducción</span><select value={translationModel} onChange={event=>{const value=event.target.value;setTranslationModel(value);try{localStorage.setItem("vozbridge-translation-model",value)}catch{};req.current?.abort();seq.current++;lastTranslation.current=null;inFlight.current=null;translationCache.current.clear();setDst("");setError("");if(!active.current)setPhase("idle")}}><option value="riva-1.6b">NVIDIA Riva Translate 1.6B · Predeterminado</option><option value="riva-4b">NVIDIA Riva Translate 4B Instruct v2 · Experimental</option></select><small>El modelo 4B usa inglés como idioma puente para pares que no incluyen inglés y puede tardar más. La selección se aplica realmente en el servidor.</small></label></section>
 <section className="diag"><small>{t("diagnostics")}</small><div>{t("recognition")} · {t("translationEngine")} · {t("deviceVoice")}</div><div>{t("lastRequest")}: {latency===null?"—":latency+" ms"} · {t("requests")}: {requestCount}</div><div>{t("optimization")}</div><div>Motor de voz: {voiceStatus||"Local inmediata"} · Neural TTS: NVIDIA Magpie</div></section><footer className="bottom"><span>vozbridge · {t("tagline")}</span><button onClick={reset}>{t("clear")} ↗</button></footer><ProfilePanel user={user} displayName={displayName} onDisplayNameChange={setDisplayName} sourceLanguage={sourceLanguage} targetLanguage={targetLanguage}/>{authError&&<div className="auth-error">{authError}</div>}</main>
}