"use server";
import {NextRequest,NextResponse} from "next/server";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import path from "node:path";
import {UI_TEXTS_ES} from "../../i18n";

export const runtime="nodejs";
const FUNCTION_ID="0778f2eb-b64d-45e7-acae-7dd9b9b35b4d";
const MODEL="megatronnmt_any_any_1b";
const SUPPORTED=new Set(["en","cs","da","de","el","es-US","es-ES","fi","fr","hu","it","lt","lv","nl","no","pl","pt-PT","pt-BR","ro","ru","sk","sv","zh-CN","zh-TW","ja","hi","ko","et","sl","bg","uk","hr","ar","vi","tr","id","th"]);
let client:any;
function getClient(){
 if(client)return client;
 const protoPath=path.join(process.cwd(),"app","api","translate","riva-nmt.proto");
 const definition=protoLoader.loadSync(protoPath,{keepCase:false,longs:String,enums:String,defaults:true,oneofs:true});
 const loaded=grpc.loadPackageDefinition(definition) as any;
 client=new loaded.nvidia.riva.nmt.RivaTranslation("grpc.nvcf.nvidia.com:443",grpc.credentials.createSsl());
 return client;
}
export async function POST(req:NextRequest){
 try{
  const {target}=await req.json();
  if(typeof target!=="string"||!SUPPORTED.has(target)||target==="es-US"||target==="es-ES"){
   if(target==="es-US"||target==="es-ES")return NextResponse.json({translations:UI_TEXTS_ES});
   return NextResponse.json({error:"Idioma de interfaz no válido."},{status:400});
  }
  const key=process.env.NVIDIA_API_KEY;
  if(!key)return NextResponse.json({error:"Falta la configuración del proveedor de traducción."},{status:503});
  const entries=Object.entries(UI_TEXTS_ES);
  const metadata=new grpc.Metadata();
  metadata.add("function-id",FUNCTION_ID);
  metadata.add("authorization","Bearer "+key);
  const targetLanguage=target;
  const translations=await new Promise<string[]>((resolve,reject)=>{
   getClient().TranslateText({texts:entries.map(([,value])=>value),model:MODEL,sourceLanguage:"es-US",targetLanguage},metadata,{deadline:new Date(Date.now()+15000)},(error:grpc.ServiceError|null,response:any)=>{
    if(error){reject(new Error(error.details||error.message));return;}
    const result=response?.translations?.map((item:any)=>item?.text?.trim());
    if(!result||result.length!==entries.length||result.some((item:string)=>!item)){reject(new Error("La traducción de la interfaz llegó incompleta."));return;}
    resolve(result);
   });
  });
  const result=Object.fromEntries(entries.map(([name],index)=>[name,translations[index]]));
  return NextResponse.json({translations:result,target,provider:"NVIDIA Riva"});
 }catch(error){
  const message=error instanceof Error?error.message:"No se pudo traducir la interfaz.";
  console.error("UI localization error:",message);
  return NextResponse.json({error:message},{status:502});
 }
}
