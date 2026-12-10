import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const NEGATIONS: Record<string, string[]> = {
  es: ["no","nunca","jamás","tampoco","ningún","ninguna","ninguno","sin"],
  fr: ["ne","n'","pas","jamais","aucun","aucune","ni","sans"],
  en: ["not","never","no","none","neither","without"],
  de: ["nicht","nie","kein","keine","ohne"],
  it: ["non","mai","nessuno","nessuna","senza"],
  pt: ["não","nunca","nenhum","nenhuma","sem"],
};
const AMBIGUOUS: Record<string, Array<[string,string]>> = {
  es: [
    ["banco","puede referirse a una entidad financiera o a un asiento"],
    ["vino","puede ser una bebida o una forma del verbo venir"],
    ["cura","puede referirse a un tratamiento o a una persona religiosa"],
    ["capital","puede referirse a dinero, una ciudad principal o una letra mayúscula"],
    ["llama","puede ser un animal o una forma del verbo llamar"],
    ["sobre","puede ser un envoltorio o una preposición"],
    ["mañana","puede referirse al día siguiente o a la parte del día"],
    [" gato ","puede referirse al animal o a una herramienta mecánica"],
  ],
  fr: [
    [" avocat ","puede significar abogado o aguacate"],
    [" livre ","puede significar libro o una unidad de peso"],
    [" avocat","puede significar abogado o aguacate"],
    [" vol ","puede significar vuelo o robo"],
    [" grève ","puede significar huelga o ribera"],
    [" souris ","puede significar ratón animal o dispositivo informático"],
    [" tour ","puede significar torre, vuelta o recorrido"],
  ],
  en: [
    [" bank ","can mean a financial institution or a river bank"],
    [" bat ","can mean an animal or sports equipment"],
    [" light ","can mean illumination or something not heavy"],
    [" date ","can mean a calendar date or a social meeting"],
    [" match ","can mean a contest, a compatible pair or a small fire-lighting stick"],
    [" right ","can mean correct, a direction or an entitlement"],
  ],
};
function base(code: string) { return code.toLowerCase().split("-")[0]; }
function norm(s: string) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase(); }
function tokens(s: string) { return s.match(/[\p{L}\p{N}]+(?:[.,:/-][\p{L}\p{N}]+)*/gu) || []; }
function criticalNumbers(s: string) {
  return s.match(/\b\d+(?:[.,]\d+)?(?:%|\s?(?:€|\$|£|eur|usd|gbp))?\b/gi) || [];
}
function negationCount(s: string, lang: string) {
  const words = tokens(norm(s));
  const terms = NEGATIONS[base(lang)] || [];
  return words.filter(word => terms.includes(word)).length;
}
function properCandidates(s: string) {
  return (s.match(/(?<!^)(?<![.!?]\s)\b[A-ZÁÉÍÓÚÜÑ][\p{L}'’-]{2,}\b/gu) || []).filter(w=>!["The","This","That","Je","Le","La","Les","Un","Une","El","Ella","Los","Las","Una","Bonjour","Hola"].includes(w));
}
function analyze(original: string, translation: string, source: string, target: string) {
  const checks: string[] = [];
  const srcNumbers = criticalNumbers(original);
  const dstNumbers = criticalNumbers(translation);
  const normNumbers = (a: string[]) => a.map(x=>x.replace(/\s/g,"").replace(/,/g,".").toLowerCase()).sort();
  if (JSON.stringify(normNumbers(srcNumbers)) !== JSON.stringify(normNumbers(dstNumbers))) checks.push("Los números, porcentajes o importes no coinciden exactamente entre ambos textos.");
  const srcNeg = negationCount(original, source);
  const dstNeg = negationCount(translation, target);
  if ((srcNeg === 0) !== (dstNeg === 0) || Math.abs(srcNeg-dstNeg)>1) checks.push("La presencia o cantidad de negaciones parece diferente; comprueba que no se haya invertido el sentido.");
  const names = properCandidates(original);
  const missingNames = names.filter(name => !norm(translation).includes(norm(name)));
  if (missingNames.length) checks.push("Algunos posibles nombres propios no aparecen literalmente en la traducción: "+missingNames.slice(0,5).join(", ")+". Verifica si se conservaron o transliteraron correctamente.");
  const ambiguities: string[] = [];
  const lexicon = AMBIGUOUS[base(source)] || [];
  const originalNorm = " "+norm(original)+" ";
  for (const [term, explanation] of lexicon) {
    if (originalNorm.includes(norm(term))) ambiguities.push('"'+term.trim()+'": '+explanation+".");
  }
  return {checks,ambiguities,status:checks.length||ambiguities.length?"review":"ok"};
}
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {original,translation,source,target}=body||{};
    if(typeof original!=="string"||typeof translation!=="string"||!original.trim()||!translation.trim()||original.length>5000||translation.length>10000||typeof source!=="string"||typeof target!=="string") return NextResponse.json({error:"Datos de análisis no válidos."},{status:400});
    return NextResponse.json(analyze(original,translation,source,target));
  } catch {
    return NextResponse.json({error:"No se pudo analizar la fidelidad del texto."},{status:400});
  }
}
