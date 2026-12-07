# VozBridge

Traductor bidireccional de voz español ↔ francés, construido con Next.js 15.

## Cómo funciona actualmente

- Reconocimiento de voz mediante Web Speech API del navegador.
- Transcripción parcial mientras la persona habla.
- Envío incremental del texto al endpoint servidor de Next.js, con control de frecuencia para evitar solicitudes redundantes.
- Las traducciones preliminares se solicitan cuando hay un avance de al menos tres palabras (o un límite de frase) y con una espera adaptativa de 650 ms.
- Al terminar la intervención se traduce la frase completa; la reproducción automática utiliza esa traducción final, no una versión parcial.
- Traducción mediante NVIDIA Riva Translate (NVCF), usando el modelo `megatronnmt_any_any_1b`.
- Reproducción de la traducción mediante SpeechSynthesis del dispositivo.
- Direcciones español → francés y francés → español.
- Detección de pausas para traducir la intervención final.
- Selector de voz, velocidad y duración de silencio.
- El micrófono se pausa durante la reproducción manual de voz y se reanuda al terminar si la conversación seguía activa.
- La clave de NVIDIA se mantiene en el servidor.

## Requisitos

- Node.js 20.9 o posterior.
- Una clave NVIDIA API con acceso al endpoint NVCF configurado.

## Desarrollo local

```bash
npm install
cp .env.example .env.local
```

Añade la variable siguiente a `.env.local`:

```env
NVIDIA_API_KEY=tu_clave
```

Inicia el servidor:

```bash
npm run dev
```

Abre http://localhost:3000.

## Variables de entorno

- `NVIDIA_API_KEY`: requerida por `app/api/translate/route.ts`.

La aplicación no lee actualmente `NVIDIA_MODEL` ni `NVIDIA_BASE_URL`; el identificador de función y el modelo están configurados en el endpoint servidor.

## Despliegue en Vercel

Configura `NVIDIA_API_KEY` en Project Settings → Environment Variables y despliega la rama `main`.

## Limitaciones actuales

Esta versión no es todavía streaming de audio de extremo a extremo. El navegador reconoce fragmentos de voz y envía texto parcial al servidor; NVIDIA devuelve traducciones de texto mediante solicitudes gRPC individuales. La voz traducida se genera localmente con SpeechSynthesis.

El reconocimiento y las voces disponibles dependen del navegador, el dispositivo, los idiomas instalados y la conexión. Para el mejor soporte de reconocimiento, utiliza una versión actualizada de Chrome o Edge y mantén la pestaña visible en móvil.

La futura integración de streaming real necesitará un servicio de voz que acepte audio en streaming en español y francés. No requiere cambiar el objetivo ni eliminar esta implementación: el flujo actual puede conservarse como alternativa.
