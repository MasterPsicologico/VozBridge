import type { Metadata, Viewport } from "next";
import "./globals.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title:"VozBridge — Traducción de voz en directo", description:"Traductor bidireccional español y francés." };
export const viewport: Viewport = { width:"device-width", initialScale:1, themeColor:"#090d18" };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="es"><body>{children}</body></html>; }