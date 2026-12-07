"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {useSharedRoom,type SharedTranslation} from "./shared-room";
import {RoomQr} from "./room-qr";

type Language={code:string;label:string;flag:string;recognition:string;tts:string};
const LANGUAGES:Language[]=[
{code:"es-US",label:"Español (Latinoamérica)",flag:"🇨🇴",recognition:"es-US",tts:"es-ES"},\n{code:"es-ES",label:"Español (España)",flag:"🇪🇸",recognition:"es-ES",tts:"es-ES"},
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
\ntype Rec={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:any)=>void)|null;onerror:((e:any)=>void)|null;onend:(()=>void)|null;onstart:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type Win=Window&{SpeechRecognition?:new()=>Rec;webkitSpeechRecognition?:new()=>Rec};
export default function Home(){
 const [sourceLanguage,setSourceLanguage]=useState("es-US"),[targetLanguage,setTargetLanguage]=useState("fr"),[phase,setPhase]=useState("idle"),[src,setSrc]=useState(""),[partial,setPartial]=useState(""),[dst,setDst]=useState(""),[error,setError]=useState(""),[rate,setRate]=useState(1),[silence,setSilence]=useState(950),[auto,setAuto]=useState(true),[voice,setVoice]=useState("");
 const rec=useRef<Rec|null>(null),active=useRef(false),finalizing=useRef(false),source=useRef(""),interim=useRef(""),timer=useRef<any>(null),translationTimer=useRef<any>(null),req=useRef<AbortController|null>(null),seq=useRef(0),voices=useRef<SpeechSynthesisVoice[]>([]),lastTranslation=useRef<{text:string;translation:string}|null>(null),inFlight=useRef<{text:string;promise:Promise<string>}|null>(null),speechSeq=useRef(0),lastPartialText=useRef(""),lastPartialAt=useRef(0),partialRequestedWords=useRef(0);
 const [latency,setLatency]=useState<number|null>(null),[requestCount,setRequestCount]=useState(0),[sharedMessages,setSharedMessages]=useState<SharedTranslation[]>([]),[incomingPreview,setIncomingPreview]=useState(""),[roomOpen,setRoomOpen]=useState(false);
 const remoteSpeakRef=useRef<(text:string,lang:string)=>void>(()=>{});
 const onSharedTranslation=useCallback((message:SharedTranslation)=>{if(!message.final){setIncomingPreview(message.translated);return;}setIncomingPreview("");setSharedMessages(items=>[...items.slice(-19),message]);if(auto)remoteSpeakRef.current(message.translated,message.target)},[auto]);
 const handleRemoteTurn=useCallback((remoteActive:boolean)=>{if(remoteActive&&active.current){active.current=false;if(timer.current)clearTimeout(timer.current);if(translationTimer.current)clearTimeout(translationTimer.current);rec.current?.stop();setPhase("idle");setError("La otra persona tiene prioridad de conversación. Cuando termine, pulsa Hablar para continuar.");}else if(!remoteActive){setError("");}},[]);
 const room=useSharedRoom(onSharedTranslation,handleRemoteTurn);
 const autoJoinHandled=useRef(false);
 useEffect(()=>{const code=new URLSearchParams(window.location.search).get("room");if(!autoJoinHandled.current&&code&&/^\d{4}$/.test(code)){autoJoinHandled.current=true;room.setJoinCode(code);room.joinRoom(code)}},[room.joinRoom,room.setJoinCode]);
 const from=sourceLanguage,to=targetLanguage,sourceLang=language(sourceLanguage).recognition,targetLang=language(targetLanguage).tts;
 useEffect(()=>{const load=()=>voices.current=window.speechSynthesis?.getVoices()||[];load();window.speechSynthesis?.addEventListener("voiceschanged",load);return()=>window.speechSynthesis?.removeEventListener("voiceschanged",load)},[]);
 const translate=useCallback((text:string):Promise<string>=>{
  if(!text.trim())return Promise.resolve("");
  if(lastTranslation.current?.text===text)return Promise.resolve(lastTranslation.current.translation);
  if(inFlight.current?.text===text)return inFlight.current.promise;
  const n=++seq.current;req.current?.abort();const c=new AbortController();req.current=c;const startedAt=performance.now();setRequestCount(count=>count+1);setPhase("translating");
  const promise=(async()=>{try{const r=await fetch("/api/translate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text,source:from,target:to}),signal:c.signal});const d=await r.json();if(!r.ok)throw new Error(d.error||"Error de traducción");if(n!==seq.current)return "";lastTranslation.current={text,translation:d.translation};setLatency(Math.round(performance.now()-startedAt));setDst(d.translation);setPhase(active.current?"listening":"idle");return d.translation as string}catch(e:any){if(e.name!=="AbortError"&&n===seq.current){setError(e.message);setPhase("error")}return ""}})();
  inFlight.current={text,promise};
  void promise.finally(()=>{if(inFlight.current?.promise===promise)inFlight.current=null;});
  return promise;
 },[from,to]);
 const speak=useCallback((text:string,languageCode:string=to)=>{
  if(!text)return;
  const speechId=++speechSeq.current;
  const resumeListening=active.current;
  if(resumeListening){
   active.current=false;
   if(timer.current)clearTimeout(timer.current);
   rec.current?.stop();
  }
  window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);
  u.lang=language(languageCode).tts;
  u.rate=rate;
  const voicePrefix=language(languageCode).tts.toLowerCase().split("-")[0];\n  const v=(languageCode===to?voices.current.find(x=>x.name===voice):undefined)||voices.current.find(x=>x.lang.toLowerCase().startsWith(voicePrefix));
  if(v)u.voice=v;
  const finishSpeech=()=>{
   if(speechId!==speechSeq.current)return;
   room.sendTurnState(false);
   if(resumeListening&&rec.current){
    active.current=true;
    setPhase("listening");
    try{rec.current.start()}catch{setPhase("idle");active.current=false}
   }else setPhase("idle");
  };
  u.onstart=()=>setPhase("speaking");
  u.onend=finishSpeech;
  u.onerror=finishSpeech;
  window.speechSynthesis.speak(u)
 },[rate,voice,to,room.sendTurnState]);
 useEffect(()=>{remoteSpeakRef.current=(text,lang)=>speak(text,lang)},[speak]);
 const finish=useCallback(async()=>{if(finalizing.current||!source.current.trim()&&!interim.current.trim())return;finalizing.current=true;active.current=false;if(timer.current)clearTimeout(timer.current);if(translationTimer.current)clearTimeout(translationTimer.current);rec.current?.stop();const all=(source.current+" "+interim.current).trim();const cached=lastTranslation.current?.text===all?lastTranslation.current.translation:"";const t=cached||await translate(all);if(t){const message:SharedTranslation={id:crypto.randomUUID(),senderId:"local",original:all,translated:t,source:from,target:to,final:true,sentAt:Date.now()};room.sendTranslation({id:message.id,original:all,translated:t,source:from,target:to,final:true});setSharedMessages(items=>[...items.slice(-19),message]);setIncomingPreview("");if(auto)speak(t);else room.sendTurnState(false)}else room.sendTurnState(false);finalizing.current=false},[translate,auto,speak,room.sendTranslation,room.sendTurnState,from,to]);
 const schedule=()=>{if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>void finish(),silence)};
 function start(){const w=window as Win,C=w.SpeechRecognition||w.webkitSpeechRecognition;if(!C){setError("Usa Chrome o Edge actualizado: este navegador no admite reconocimiento de voz.");return}speechSeq.current++;window.speechSynthesis.cancel();req.current?.abort();lastTranslation.current=null;inFlight.current=null;lastPartialText.current="";lastPartialAt.current=0;partialRequestedWords.current=0;setLatency(null);setRequestCount(0);source.current="";interim.current="";if(translationTimer.current)clearTimeout(translationTimer.current);setSrc("");setPartial("");setDst("");setError("");finalizing.current=false;const r=new C();r.lang=sourceLang;r.continuous=true;r.interimResults=true;r.onstart=()=>{active.current=true;room.sendTurnState(true);setPhase("listening")};r.onresult=e=>{let f="",p="";for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal)f+=e.results[i][0].transcript+" ";else p+=e.results[i][0].transcript}if(f){source.current=(source.current+" "+f).trim();setSrc(source.current)}interim.current=p;setPartial(p);const all=(source.current+" "+p).trim();const words=all?all.split(/\s+/).length:0;const previousWords=lastPartialText.current?lastPartialText.current.split(/\s+/).length:0;const grewBy=words-Math.max(previousWords,partialRequestedWords.current);const hasBoundary=/[,.!?;:]$/.test(all);const firstUsefulSnapshot=!lastPartialText.current&&words>=4;if(all.length>2&&(firstUsefulSnapshot||grewBy>=3||hasBoundary)&&all!==lastPartialText.current){lastPartialText.current=all;if(translationTimer.current)clearTimeout(translationTimer.current);const wait=Math.max(0,650-(Date.now()-lastPartialAt.current));translationTimer.current=setTimeout(()=>{const snapshot=(source.current+" "+interim.current).trim();if(snapshot===lastPartialText.current&&snapshot!==lastTranslation.current?.text){lastPartialAt.current=Date.now();partialRequestedWords.current=snapshot.split(/\s+/).length;void translate(snapshot).then(translated=>{if(translated)room.sendTranslation({id:crypto.randomUUID(),original:snapshot,translated,source:from,target:to,final:false})})}},wait)}schedule()};r.onerror=e=>{if(e.error!=="no-speech"&&e.error!=="aborted"){setError("Error de micrófono: "+e.error);setPhase("error");active.current=false}};r.onend=()=>{if(active.current&&!finalizing.current){try{r.start()}catch{}}};rec.current=r;try{r.start()}catch{setError("No se pudo iniciar el micrófono")}}
 function reset(){speechSeq.current++;active.current=false;if(timer.current)clearTimeout(timer.current);if(translationTimer.current)clearTimeout(translationTimer.current);lastTranslation.current=null;inFlight.current=null;lastPartialText.current="";lastPartialAt.current=0;partialRequestedWords.current=0;setLatency(null);setRequestCount(0);req.current?.abort();rec.current?.abort();window.speechSynthesis.cancel();source.current="";interim.current="";setSrc("");setPartial("");setDst("");setError("");setPhase("idle");setSharedMessages([]);setIncomingPreview("")}
 const list=voices.current.filter(v=>v.lang.toLowerCase().startsWith(language(targetLanguage).tts.toLowerCase().split("-")[0]));\n const sourceInfo=language(sourceLanguage),targetInfo=language(targetLanguage);
 return <main className="wrap"><header><a className="logo" href="#"><b>V</b> voz<span>bridge</span></a><button type="button" className="status live-trigger" onClick={()=>setRoomOpen(true)} aria-label="Abrir sala compartida"><i className="on"/>LIVE</button></header>
 <section className="hero"><small>INTÉRPRETE PERSONAL · ES ↔ FR</small><h1>Las palabras cruzan<br/><em>fronteras.</em></h1><p>Habla con naturalidad. La traducción aparece mientras hablas y la voz responde cuando terminas.</p></section>
 {roomOpen&&<div className="room-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setRoomOpen(false)}}><div className="room-modal-dialog" role="dialog" aria-modal="true" aria-label="Sala compartida"><section className="room-panel"><div className="room-modal-heading"><div className="room-modal-title"><small>SALA COMPARTIDA</small><b>{room.status==="connected"?"Conectado en tiempo real":room.status==="connecting"?"Conectando…":"Conversa con otra persona"}</b><span>{room.status==="connected"?`${room.peerCount} participante(s) conectados · ${room.remoteSpeaking?"La otra persona está hablando":"Tu turno cuando quieras"} · Código ${room.code}`:"Genera un código o introduce el que te compartieron."}</span></div><button type="button" className="room-modal-close" onClick={()=>setRoomOpen(false)} aria-label="Cerrar sala compartida">×</button></div><div className="room-modal-actions">{room.status==="connected"?<button className="room-leave" onClick={()=>void room.leave()}>Salir de la sala</button>:<button className="room-create" disabled={room.status==="connecting"} onClick={room.createRoom}>＋ Crear código</button>}</div>{room.status!=="connected"&&<div className="room-join"><input aria-label="Código de sala" maxLength={4} inputMode="numeric" pattern="[0-9]{4}" value={room.joinCode} onChange={e=>room.setJoinCode(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="CÓDIGO DE 4 DÍGITOS"/><button disabled={room.status==="connecting"||room.joinCode.length!==4} onClick={()=>room.joinRoom()}>Unirme</button></div>}{room.status==="connected"&&<><div className="room-code"><span>Comparte este código</span><strong>{room.code}</strong><button onClick={()=>void navigator.clipboard.writeText(room.code)}>Copiar</button></div><RoomQr code={room.code} onScan={code=>room.joinRoom(code)} /></>}{room.status!=="connected"&&<RoomQr onScan={code=>{room.setJoinCode(code);room.joinRoom(code)}} /> }{room.roomError&&<p className="room-error">{room.roomError}</p>}</section></div></div>}
 <section className="translator"><div className="langs"><label className="language-picker"><b>{sourceInfo.flag}</b><span><small>HABLAS EN</small><select aria-label="Idioma de origen" value={sourceLanguage} onChange={e=>{reset();setSourceLanguage(e.target.value);setVoice("")}}>{LANGUAGES.filter(item=>item.code!==targetLanguage).map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select></span></label><button aria-label="Intercambiar idiomas" title="Intercambiar idiomas" onClick={()=>{reset();setSourceLanguage(targetLanguage);setTargetLanguage(sourceLanguage);setVoice("")}}>⇄</button><label className="language-picker right"><span><small>SE TRADUCE A</small><select aria-label="Idioma de destino" value={targetLanguage} onChange={e=>{reset();setTargetLanguage(e.target.value);setVoice("")}}>{LANGUAGES.filter(item=>item.code!==sourceLanguage).map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select></span><b>{targetInfo.flag}</b></label></div>
 <div className="panels"><article><small>01 / ORIGINAL</small><p>{src} <i>{partial}</i>{!src&&!partial&&<label>Tu voz aparecerá aquí mientras hablas…</label>}</p><footer>TRANSCRIPCIÓN EN DIRECTO</footer></article><article className="translated"><small>02 / TRADUCCIÓN AL {targetInfo.label.toUpperCase()}</small><p>{dst||<label>La traducción aparecerá aquí…</label>}</p><footer><span>{phase==="translating"?"ACTUALIZANDO…":"TRADUCCIÓN"}</span><button disabled={!dst} onClick={()=>speak(dst)}>▶ Escuchar</button></footer></article></div>
 <div className="action"><div><small>CONVERSACIÓN</small><b>{phase==="listening"?"Te estamos escuchando":phase==="speaking"?"Reproduciendo traducción":"Inicia una conversación"}</b><span>Detectaremos tu pausa para reproducir la traducción.</span></div>{phase==="listening"?<button className="stop" onClick={()=>void finish()}>■ Terminar</button>:<button disabled={phase==="translating"||phase==="speaking"||room.remoteSpeaking} onClick={start}>● Hablar</button>}</div>
 {error&&<div className="error">{error}</div>}<div className="note">✓ La voz traducida se reproduce al terminar. En una sala compartida, los turnos se coordinan automáticamente; si la otra persona tiene prioridad, espera y pulsa Hablar cuando termine.</div>{room.status==="connected"&&<div className="remote-preview"><small>MENSAJE ENTRANTE</small><p>{incomingPreview||"Esperando a que la otra persona hable…"}</p></div>}</section>
 {sharedMessages.length>0&&<section className="shared-history"><small>CONVERSACIÓN COMPARTIDA</small>{sharedMessages.map(message=><article key={message.id}><span>{message.senderId==="local"?"Tú":"Otra persona"} · {language(message.source).label} → {language(message.target).label}</span><p>{message.original}</p><strong>{message.translated}</strong></article>)}</section>}
 <section className="settings"><small>AJUSTES RÁPIDOS</small><div className="setting-grid"><label>Voz de destino<select value={voice} onChange={e=>setVoice(e.target.value)}><option value="">Automática</option>{list.map(v=><option key={v.name}>{v.name}</option>)}</select></label><label>Velocidad · {rate.toFixed(1)}×<input type="range" min=".7" max="1.2" step=".1" value={rate} onChange={e=>setRate(+e.target.value)}/></label><label>Silencio · {silence} ms<input type="range" min="600" max="1800" step="50" value={silence} onChange={e=>setSilence(+e.target.value)}/></label><label className="check">Reproducción automática<input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/></label></div></section>
 <section className="diag"><small>DIAGNÓSTICO DE SESIÓN</small><div>Reconocimiento: navegador · Traducción: NVIDIA Riva gRPC · Voz: dispositivo</div><div>Última solicitud: {latency===null?"sin medición":latency+" ms"} · Solicitudes de esta sesión: {requestCount}</div><div>Optimización: espera adaptativa de 650 ms, avance mínimo de 3 palabras y traducción final completa.</div></section><footer className="bottom"><span>vozbridge · Una conversación. Dos idiomas.</span><button onClick={reset}>Limpiar conversación ↗</button></footer></main>
}