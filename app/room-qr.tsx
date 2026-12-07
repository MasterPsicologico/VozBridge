"use client";
import {useEffect,useId,useRef,useState} from "react";
import {QRCodeSVG} from "qrcode.react";
import type {Html5Qrcode} from "html5-qrcode";
import {uiText,type UiKey} from "./i18n";

export function RoomQr({code,onScan,locale="es-US",translate}:{code?:string;onScan:(code:string)=>void;locale?:string;translate?:(key:UiKey)=>string}){
 const t=translate||((key:UiKey)=>uiText(locale,key));
 const rawId=useId();const scannerId="vozbridge-scanner-"+rawId.replace(/[^a-zA-Z0-9_-]/g,"");
 const [qrValue,setQrValue]=useState("");const [scanning,setScanning]=useState(false);const [cameraError,setCameraError]=useState("");
 const scanCallback=useRef(onScan);useEffect(()=>{scanCallback.current=onScan},[onScan]);
 useEffect(()=>{if(!code){setQrValue("");return}const url=new URL(window.location.href);url.searchParams.set("room",code);url.hash="";setQrValue(url.toString())},[code]);
 useEffect(()=>{if(!scanning)return;let scanner:Html5Qrcode|null=null;let cancelled=false;setCameraError("");
  void (async()=>{try{const {Html5Qrcode:BrowserQrScanner}=await import("html5-qrcode");if(cancelled)return;scanner=new BrowserQrScanner(scannerId);await scanner.start({facingMode:"environment"},{fps:10,qrbox:{width:220,height:220}},async decoded=>{const parsed=(()=>{try{return new URL(decoded).searchParams.get("room")||decoded}catch{return decoded}})();const found=parsed.replace(/\D/g,"").slice(0,4);if(/^\d{4}$/.test(found)){setScanning(false);scanCallback.current(found);if(scanner?.isScanning)await scanner.stop()}} ,()=>{});if(cancelled&&scanner.isScanning)await scanner.stop()}catch(e){if(!cancelled){setCameraError(e instanceof Error?e.message:t("cameraError"));setScanning(false)}}})();
  return()=>{cancelled=true;if(scanner?.isScanning)void scanner.stop().catch(()=>{});};
 },[scanning,scannerId]);
 return <div>{code&&qrValue&&<div className="room-qr"><div className="room-qr-code"><QRCodeSVG value={qrValue} size={138} level="M" includeMargin /></div><div className="room-qr-info"><strong>{t("qrTitle")}</strong><span>{t("qrDescription")}</span><p>{t("qrHint")}</p></div></div>}{!code&&<div className="room-scanner"><button className="room-scan-toggle" onClick={()=>setScanning(value=>!value)}>{scanning?t("closeScanner"):"▦ "+t("scanQr")}</button>{scanning&&<><div id={scannerId} style={{width:"100%",maxWidth:360,marginTop:12}}/><p className="room-qr-info">{t("pointCamera")}</p></>}{cameraError&&<p className="room-scanner-error">{cameraError} {t("cameraPermission")}</p>}</div>}</div>
}
