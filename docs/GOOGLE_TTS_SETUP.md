# Configuración de voces neuronales en VozBridge

La aplicación usa dos motores:

- **Local (predeterminado):** Web Speech API del navegador/dispositivo. No requiere una clave externa.
- **Neuronal:** Google Cloud Text-to-Speech. La clave se mantiene exclusivamente en el servidor de Next.js; nunca se envía al navegador.

## 1. Crear la clave del proveedor

1. En un proyecto de Google Cloud, habilita **Cloud Text-to-Speech API**.
2. Configura la facturación y un presupuesto/alertas antes de hacer pruebas. Si no administras la facturación, pide a un adulto responsable que gestione esta parte.
3. Crea una API key y restríngele el acceso únicamente a **Cloud Text-to-Speech API**.
4. No pegues la clave en el código, en GitHub ni en el chat.

Documentación oficial:
- API y catálogo de voces: https://cloud.google.com/text-to-speech/docs/list-voices-and-types
- Precios vigentes: https://cloud.google.com/text-to-speech/pricing

## 2. Añadir la clave a Vercel (solo Preview al probar la rama)

1. Abre el proyecto **vozbridge** en Vercel.
2. Entra en **Settings → Environment Variables**.
3. Crea esta variable exacta:

   `GOOGLE_CLOUD_TTS_API_KEY`

4. Pega el valor de la clave como valor de la variable.
5. Selecciona **Preview** para probar esta rama sin modificar la configuración de Production.
6. Guarda y vuelve a desplegar el Preview de `feature/automatic-profile-history`.

La aplicación también necesita las variables de Supabase que ya usa para iniciar la sesión. Las rutas de catálogo y síntesis verifican la sesión de Supabase antes de llamar a Google.

## 3. Elegir y probar las voces

En VozBridge, en **Ajustes rápidos → Motor de voz**:

1. Deja **Local inmediata** si priorizas respuesta sin petición externa.
2. Selecciona **Neuronal** para abrir el catálogo de Google correspondiente al idioma de destino.
3. Elige una voz:
   - **Chirp 3 HD:** voz conversacional de mayor naturalidad.
   - **Neural2:** voz neuronal generalista.
   - **WaveNet:** alternativa de buena calidad.
4. Pulsa **Escuchar muestra neuronal** antes de usarla en una conversación.
5. La voz local elegida queda guardada como respaldo.

Las preferencias se guardan por idioma en `user_settings.preferences.voice_preferences` y se mantienen también en el almacenamiento local como respaldo. Cambiar la voz francesa no altera la española.

## 4. Costes y control

La facturación de Google depende del tipo de voz y del número de caracteres sintetizados. En la tabla oficial consultada, Chirp 3 HD tiene 1 millón de caracteres incluidos y después figura a USD 30 por millón; Neural2 tiene 1 millón incluidos y después USD 16 por millón; WaveNet/Standard muestran 4 millones incluidos y después USD 4 por millón. Comprueba siempre la tabla oficial antes de activar facturación, ya que las tarifas y condiciones pueden cambiar.

La app aplica un límite básico por sesión de servidor, limita el tamaño del texto y requiere una sesión de usuario. Estos controles reducen abuso, pero no sustituyen las cuotas y alertas de presupuesto configuradas en Google Cloud.

## 5. Variables necesarias

| Variable | Dónde | Uso |
|---|---|---|
| `GOOGLE_CLOUD_TTS_API_KEY` | Vercel Preview | Catálogo y síntesis neuronal |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel Preview | Sesión y preferencias |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel Preview | Sesión y preferencias |

Nunca crees una variable `NEXT_PUBLIC_GOOGLE_CLOUD_TTS_API_KEY`: expondría la clave en el navegador.
