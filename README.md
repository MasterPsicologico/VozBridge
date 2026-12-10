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


## Sala compartida en tiempo real

La sala compartida permite que dos personas entren con un código de 4 dígitos o escaneen un código QR y reciban las traducciones del otro participante por Supabase Realtime (Broadcast por WebSocket). Cada navegador conserva el reconocimiento, la traducción NVIDIA Riva y la síntesis de voz locales. Se envían únicamente texto y metadatos de idioma; no se transmite el audio del micrófono.

### Configuración necesaria

1. Crea un proyecto Supabase y copia el Project URL y la Publishable key desde el panel del proyecto.
2. En Supabase → Realtime → Settings, permite canales públicos (Allow public access). La sala usa un código aleatorio de 4 dígitos y un QR que abre la misma sala. El escáner integrado requiere permiso de cámara y HTTPS. Un código de 4 dígitos tiene solo 10.000 combinaciones: sirve para conversaciones casuales, no para información confidencial; comparte el QR/código solo con la persona prevista.
3. En Vercel → Project → Settings → Environment Variables, añade:
   - `NEXT_PUBLIC_SUPABASE_URL`: URL del proyecto Supabase.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: clave publicable del proyecto.
4. Vuelve a desplegar la aplicación para que Next.js incorpore las variables públicas.

No introduzcas nunca una Supabase secret/service-role key en variables `NEXT_PUBLIC_*`. La sala es temporal y depende de que ambos usuarios permanezcan conectados; al salir o cerrar la pestaña se desconecta la presencia. El código es un secreto de acceso: compártelo solo con la persona prevista.

### Comportamiento

- El anfitrión genera un código de 4 dígitos y un QR. El invitado puede introducir el código, escanearlo desde VozBridge o abrir el enlace QR con la cámara del teléfono; la sala se identifica automáticamente.
- Los textos traducidos parciales se comparten para mostrar avances; el audio solo se reproduce al recibir una intervención final.
- Cada usuario mantiene su propio sentido de traducción (español → francés o francés → español).
- La voz remota usa el idioma destino del mensaje y pausa el micrófono local durante la reproducción para evitar realimentación.
- La conversación compartida se conserva en pantalla mientras la página permanezca abierta; no se almacena como historial permanente.

## Tutor de idiomas con IA

La pestaña **Aprendizaje** del perfil incorpora un tutor que usa las últimas 12 frases guardadas del idioma destino para preparar microlecciones con una explicación gramatical, ejemplos, pronunciación aproximada y ejercicios interactivos. La revisión de respuestas acepta variantes naturales mediante una segunda evaluación del modelo.

### Configuración

- Reutiliza `NVIDIA_API_KEY` y la sesión autenticada de Supabase.
- El modelo de tutor se configura con `NVIDIA_TUTOR_MODEL`; por defecto se usa `nvidia/nemotron-3.5-lightning-30b-a3b`.
- El endpoint `/api/tutor` valida la sesión con Supabase, limita el tamaño del historial y aplica un límite básico de solicitudes por usuario.
- Las lecciones y respuestas de práctica se guardan localmente en el dispositivo. Las frases de aprendizaje continúan en la tabla `learning_items` de Supabase.
- El reconocimiento de voz en ejercicios depende del navegador. La transcripción reconocida permite revisar las palabras, pero no equivale a una medición fonética precisa del acento.

El contenido gramatical es generado por IA y debe tratarse como material didáctico revisable, no como una gramática académica infalible. Para un uso avanzado, conviene contrastar reglas y excepciones con referencias lingüísticas fiables.

