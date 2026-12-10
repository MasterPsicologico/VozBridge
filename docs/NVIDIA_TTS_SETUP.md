# Configuración de voces neuronales NVIDIA Magpie en VozBridge

VozBridge conserva dos motores de voz:

- **Local inmediata:** usa las voces instaladas en el navegador o dispositivo. No necesita una clave externa y sigue disponible aunque NVIDIA no responda.
- **Neuronal NVIDIA Magpie:** consulta el catálogo real de NVIDIA y genera audio WAV desde el servidor de VozBridge.

## 1. Variable de entorno

La integración reutiliza la variable que ya utiliza el traductor:

`NVIDIA_API_KEY`

No es necesario crear una segunda variable para TTS. En Vercel, comprueba que la variable esté disponible en el entorno **Preview** usado por la rama `feature/automatic-profile-history`. Si ya está configurada para All Environments, no la dupliques.

La clave se utiliza exclusivamente en las rutas de servidor de Next.js. No debe tener prefijo `NEXT_PUBLIC_`, ni incluirse en el código del navegador, GitHub o capturas.

## 2. Acceso al modelo

La clave que permite usar la API de traducción no garantiza automáticamente que tenga permisos o cuota para Magpie TTS. NVIDIA puede requerir que se habilite/acepte el acceso al modelo Magpie TTS Multilingual en su plataforma.

La aplicación utiliza el endpoint alojado de NVIDIA para:
- Consultar `/v1/audio/list_voices` y filtrar las voces reales por idioma.
- Enviar el texto y la voz seleccionada a `/v1/audio/synthesize`.
- Recibir WAV PCM y reproducirlo en el navegador.

Documentación oficial:
- API de prueba Magpie TTS Multilingual: https://build.nvidia.com/nvidia/magpie-tts-multilingual/api
- Referencia HTTP de TTS: https://docs.nvidia.com/nim/speech/latest/reference/api-references/tts/http-tts.html
- Idiomas compatibles: https://docs.nvidia.com/nim/speech/latest/reference/support-matrix/tts.html

Magpie TTS Multilingual incluye español (`es-US`) y francés (`fr-FR`), además de otros idiomas. El catálogo mostrado en VozBridge depende de las voces que devuelva realmente la cuenta/modelo de NVIDIA.

## 3. Seleccionar una voz

En **Ajustes rápidos → Motor de voz**:

1. Selecciona **Neuronal · mayor naturalidad**.
2. Espera a que VozBridge consulte el catálogo NVIDIA del idioma actual.
3. Escoge una de las voces recibidas desde NVIDIA.
4. Pulsa **Escuchar muestra neuronal** para probarla.

Las preferencias se guardan por idioma. La voz francesa no sustituye la voz española.

## 4. Voz local y respaldo

La opción **Local inmediata · dispositivo** permanece disponible. También se conserva la selección de voz local como respaldo: si la llamada neuronal falla o el audio no se puede reproducir, VozBridge intenta reproducir el texto con la voz local del dispositivo.

La síntesis neuronal se entrega como WAV completo; esta integración no activa todavía el modo de audio en streaming.

## 5. Seguridad y límites

Las rutas de catálogo y síntesis requieren una sesión válida de Supabase y aplican límites básicos por usuario. La clave NVIDIA nunca se entrega al navegador.

La API alojada de NVIDIA puede estar sujeta a límites, disponibilidad, cuotas y condiciones de prueba del proveedor. Revisa las condiciones actuales de NVIDIA antes de enviar información sensible; evita usar datos personales o confidenciales como texto de prueba.

Variables que usa esta función:

| Variable | Uso |
|---|---|
| `NVIDIA_API_KEY` | Catálogo y síntesis Magpie en el servidor |
| `NEXT_PUBLIC_SUPABASE_URL` | Validar la sesión |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Validar la sesión |

No configures una variable `NEXT_PUBLIC_NVIDIA_API_KEY`: expondría la clave en el navegador.
