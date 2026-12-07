"use client";
import {useCallback,useEffect,useRef,useState} from "react";
type Rec={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:any)=>void)|null;onerror:((e:any)=>void)|null;onend:(()=>void)|null;onstart:(()=>void)|null;start:()=>void;stop:()=>void;abort:()=>void};
type Win=Window&{SpeechRecognition?:new()=>Rec;webkitSpeechRecognition?:new()=>Rec};
export default function Home(){
 const [dir,setDir]=useState<"es-fr"|"fr-es">("es-fr"),[phase,setPhase]=useState("idle"),[src,setSrc]=useState(""),[partial,setPartial]=useState(""),[dst,setDst]=useState(""),[error,setError]=useState(""),[rate,setRate]=useState(1),[silence,setSilence]=useState(950),[auto,setAuto]=useState(true),[voice,setVoice]=useState("");
 const rec=useRef<Rec|null>(null),active=useRef(false),finalizing=useRef(false),source=useRef(""),interim=useRef(""),timer=useRef<any>(null),translationTimer=useRef<any>(null),req=useRef<AbortController|null>(null),seq=useRef(0),voices=useRef<SpeechSynthesisVoice[]>([]),lastTranslation=useRef<{text:string;translation:string}|null>(null),inFlight=useRef<{text:string;promise:Promise<string>}|null>(null),speechSeq=useRef(0),lastPartialText=useRef(""),lastPartialAt=useRef(0),partialRequestedWords=useRef(0);
 const [latency,setLatency]=useState<number|null>(null),[requestCount,setRequestCount]=useState(0);
 const from=dir==="es-fr"?"es":"fr",to=dir==="es-fr"?"fr":"es",sourceLang=from==="es"?"es-ES":"fr-FR",targetLang=to==="fr"?"fr-FR":"es-ES";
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
 const speak=useCallback((text:string)=>{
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
  u.lang=targetLang;
  u.rate=rate;
  const v=voices.current.find(x=>x.name===voice)||voices.current.find(x=>x.lang.toLowerCase().startsWith(to));
  if(v)u.voice=v;
  const finishSpeech=()=>{
   if(speechId!==speechSeq.current)return;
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
 },[targetLang,rate,voice,to]);
 const finish=useCallback(async()=>{if(finalizing.current||!source.current.trim()&&!interim.current.trim())return;finalizing.current=true;active.current=false;if(timer.current)clearTimeout(timer.current);if(translationTimer.current)clearTimeout(translationTimer.current);rec.current?.stop();const all=(source.current+" "+interim.current).trim();const cached=lastTranslation.current?.text===all?lastTranslation.current.translation:"";const t=cached||await translate(all);if(t&&auto)speak(t);finalizing.current=false},[translate,auto,speak]);
 const schedule=()=>{if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>void finish(),silence)};
 function start(){const w=window as Win,C=w.SpeechRecognition||w.webkitSpeechRecognition;if(!C){setError("Usa Chrome o Edge actualizado: este navegador no admite reconocimiento de voz.");return}speechSeq.current++;window.speechSynthesis.cancel();req.current?.abort();lastTranslation.current=null;inFlight.current=null;lastPartialText.current="";lastPartialAt.current=0;partialRequestedWords.current=0;setLatency(null);setRequestCount(0);source.current="";interim.current="";if(translationTimer.current)clearTimeout(translationTimer.current);setSrc("");setPartial("");setDst("");setError("");finalizing.current=false;const r=new C();r.lang=sourceLang;r.continuous=true;r.interimResults=true;r.onstart=()=>{active.current=true;setPhase("listening")};r.onresult=e=>{let f="",p="";for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal)f+=e.results[i][0].transcript+" ";else p+=e.results[i][0].transcript}if(f){source.current=(source.current+" "+f).trim();setSrc(source.current)}interim.current=p;setPartial(p);const all=(source.current+" "+p).trim();const words=all?all.split(/\\s+/).length:0;const previousWords=lastPartialText.current?lastPartialText.current.split(/\\s+/).length:0;const grewBy=words-Math.max(previousWords,partialRequestedWords.current);const hasBoundary=/[,.!?;:]$/.test(all);const firstUsefulSnapshot=!lastPartialText.current&&words>=4;if(all.length>2&&(firstUsefulSnapshot||grewBy>=3||hasBoundary)&&all!==lastPartialText.current){lastPartialText.current=all;if(translationTimer.current)clearTimeout(translationTimer.current);const wait=Math.max(0,850-(Date.now()-lastPartialAt.current));translationTimer.current=setTimeout(()=>{const snapshot=(source.current+" "+interim.current).trim();if(snapshot===lastPartialText.current&&snapshot!==lastTranslation.current?.text){lastPartialAt.current=Date.now();partialRequestedWords.current=snapshot.split(/\\s+/).length;void translate(snapshot)}},wait)}schedule()};r.onerror=e=>{if(e.error!=="no-speech"&&e.error!=="aborted"){setError("Error de micrófono: "+e.error);setPhase("error");active.current=false}};r.onend=()=>{if(active.current&&!finalizing.current){try{r.start()}catch{}}};rec.current=r;try{r.start()}catch{setError("No se pudo iniciar el micrófono")}}
 function reset(){speechSeq.current++;active.current=false;if(timer.current)clearTimeout(timer.current);if(translationTimer.current)clearTimeout(translationTimer.current);lastTranslation.current=null;inFlight.current=null;lastPartialText.current="";lastPartialAt.current=0;partialRequestedWords.current=0;setLatency(null);setRequestCount(0);req.current?.abort();rec.current?.abort();window.speechSynthesis.cancel();source.current="";interim.current="";setSrc("");setPartial("");setDst("");setError("");setPhase("idle")}
 const list=voices.current.filter(v=>v.lang.toLowerCase().startsWith(to));
 return <main className="wrap"><header><a className="logo" href="#"><b>V</b> voz<span>bridge</span></a><div className="status"><i className={phase==="listening"?"on":""}/>{phase==="listening"?"ESCUCHANDO":phase==="translating"?"TRADUCIENDO":phase==="speaking"?"REPRODUCIENDO":"LISTO"}</div></header>
 <section className="hero"><small>INTÉRPRETE PERSONAL · ES ↔ FR</small><h1>Las palabras cruzan<br/><em>fronteras.</em></h1><p>Habla con naturalidad. La traducción aparece mientras hablas y la voz responde cuando terminas.</p></section>
 <section className="translator"><div className="langs"><div><b>{from==="es"?"🇪🇸":"🇫🇷"}</b><span><small>HABLAS EN</small>{from==="es"?"Español":"Français"}</span></div><button onClick={()=>{reset();setDir(d=>d==="es-fr"?"fr-es":"es-fr");setVoice("")}}>⇄</button><div className="right"><b>{to==="fr"?"🇫🇷":"🇪🇸"}</b><span><small>SE TRADUCE A</small>{to==="fr"?"Français":"Español"}</span></div></div>
 <div className="panels"><article><small>01 / ORIGINAL</small><p>{src} <i>{partial}</i>{!src&&!partial&&<label>Tu voz aparecerá aquí mientras hablas…</label>}</p><footer>TRANSCRIPCIÓN EN DIRECTO</footer></article><article className="translated"><small>02 / TRADUCCIÓN AL {to==="fr"?"FRANCÉS":"ESPAÑOL"}</small><p>{dst||<label>La traducción aparecerá aquí…</label>}</p><footer><span>{phase==="translating"?"ACTUALIZANDO…":"TRADUCCIÓN"}</span><button disabled={!dst} onClick={()=>speak(dst)}>▶ Escuchar</button></footer></article></div>
 <div className="action"><div><small>CONVERSACIÓN</small><b>{phase==="listening"?"Te estamos escuchando":phase==="speaking"?"Reproduciendo traducción":"Inicia una conversación"}</b><span>Detectaremos tu pausa para reproducir la traducción.</span></div>{phase==="listening"?<button className="stop" onClick={()=>void finish()}>■ Terminar</button>:<button disabled={phase==="translating"||phase==="speaking"} onClick={start}>● Hablar</button>}</div>
 {error&&<div className="error">{error}</div>}<div className="note">✓ La voz traducida se reproduce automáticamente al finalizar tu intervención.</div></section>
 <section className="settings"><small>AJUSTES RÁPIDOS</small><div className="setting-grid"><label>Voz de destino<select value={voice} onChange={e=>setVoice(e.target.value)}><option value="">Automática</option>{list.map(v=><option key={v.name}>{v.name}</option>)}</select></label><label>Velocidad · {rate.toFixed(1)}×<input type="range" min=".7" max="1.2" step=".1" value={rate} onChange={e=>setRate(+e.target.value)}/></label><label>Silencio · {silence} ms<input type="range" min="600" max="1800" step="50" value={silence} onChange={e=>setSilence(+e.target.value)}/></label><label className="check">Reproducción automática<input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/></label></div></section>
 <section className="diag"><small>DIAGNÓSTICO DE SESIÓN</small><div>Reconocimiento: navegador · Traducción: NVIDIA Riva gRPC · Voz: dispositivo</div><div>Última solicitud: {latency===null?"sin medición":latency+" ms"} · Solicitudes de esta sesión: {requestCount}</div><div>Optimización: espera adaptativa de 850 ms, avance mínimo de 3 palabras y traducción final completa.</div></section><footer className="bottom"><span>vozbridge · Una conversación. Dos idiomas.</span><button onClick={reset}>Limpiar conversación ↗</button></footer></main>
}