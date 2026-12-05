# VozBridge

Traductor bidireccional de voz español ↔ francés, construido desde cero con Next.js 15.

## Funciones
- Reconocimiento de voz del navegador con resultados parciales (Web Speech API).
- Traducción incremental mediante endpoint servidor.
- Detección de silencio y traducción final antes de reproducir voz.
- Voz automática con SpeechSynthesis del dispositivo.
- Selector de dirección, voz, velocidad y diagnóstico básico.
- La clave NVIDIA permanece en el servidor.

## Desarrollo
Requiere Node.js 20.9+ y una clave NVIDIA API.

```bash
npm install
cp .env.example .env.local
# Configura NVIDIA_API_KEY en .env.local
npm run dev
```

Abre http://localhost:3000.

## Variables
- NVIDIA_API_KEY (requerida)
- NVIDIA_MODEL (opcional; por defecto meta/llama-3.1-70b-instruct)
- NVIDIA_BASE_URL (opcional)

## Vercel
Importa este repositorio en Vercel, añade NVIDIA_API_KEY en Project Settings → Environment Variables y despliega.

## Limitaciones MVP
Web Speech API y SpeechSynthesis dependen del navegador, dispositivo y voces instaladas. La traducción incremental realiza peticiones HTTP de texto actualizado; no es todavía un pipeline de voz en streaming de extremo a extremo. La latencia varía según red y proveedor. Mantén la pestaña visible en móvil.

## Próximos pasos
Migrar STT a streaming dedicado, optimizar traducción incremental por fragmentos, añadir WebSocket/SSE y pruebas automatizadas de latencia.