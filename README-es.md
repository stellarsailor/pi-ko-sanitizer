# pi-ko-sanitizer

[English](README.md) · [한국어](README-ko.md) · [日本語](README-ja.md) · [简体中文](README-zh-CN.md) · [Français](README-fr.md) · **Español** · [Português (Brasil)](README-pt-BR.md)

Una extensión de [Pi](https://pi.dev) que sustituye las palabras chinas y japonesas filtradas en respuestas en coreano por coreano natural. Es un posprocesamiento, no un traductor ni una lista negra de caracteres.

```
문서에 使用된 용어를 확인하세요 → 문서에 사용된 용어를 확인하세요
표의 页面을 열어 주세요 → 표의 페이지를 열어 주세요
```

## Instalación

Requiere Node.js 22.19.0 o posterior.

```bash
pi install npm:pi-ko-sanitizer
pi -e npm:pi-ko-sanitizer
```

La extensión se ejecuta en `message_end`. Si también usas un conversor de hanja a hangul, carga primero esta extensión para que pueda coincidir con el texto original.

## Cómo funciona

- **La corrección por diccionario está activada por defecto.** Funciona de forma local sin ninguna llamada al modelo. Solo reemplaza los fragmentos que puede leer por completo, ajusta algunas partículas coreanas y puede leer terminaciones breves en kana adheridas a palabras en hangul.
- **Palabras hanja.** Una tabla integrada de 236 000 entradas coreanas con su escritura hanja lee palabras que combinan caracteres han y hangul, así como palabras hanja seguidas de una partícula coreana. Se aplican por palabra las reglas de sonido inicial y la regla de 렬/률 tras vocal o ㄴ. Las palabras con dos lecturas válidas o sin partícula ni hangul pasan a la lectura de respaldo descrita abajo en lugar de usar la tabla de palabras.
- **Fragmentos sin entrada en la tabla.** Cuando ninguna entrada coincide, cada carácter se lee con su lectura más frecuente en la tabla de 236 000 palabras, de modo que una palabra puramente china que el diccionario nunca ha visto (身子 → 신자) tampoco deja caracteres han en pantalla. La sustitución se registra como `zh-guess` para que cualquier error quede visible en el registro. Un fragmento solo permanece en chino si algún carácter carece de lectura en ambas tablas (algo poco frecuente gracias a la tabla de caracteres individuales) y se informa como `zh-unknown`.
- **Encabezados en japonés.** Una tabla integrada de 7600 pares de sustantivos japonés–coreano corrige encabezados que introducen texto en coreano, incluidos encabezados Markdown y etiquetas en negrita. Requiere dos puntos o un marcador de encabezado y omite texto japonés, citas, bloques de código, empates entre lecturas, cadenas kana que solo indican la lectura de un kanji y palabras que también traducen un adverbio coreano.
- **Formas de caracteres propias del japonés.** Formas exclusivas del japonés como 変 o 総 se asignan a la forma hanja de la tabla integrada, por lo que 変化 se lee como 변화. Si no coincide una palabra completa, cada carácter se sigue leyendo mediante las tablas de caracteres (`団体` → 단체, registrado como `zh-guess`); un fragmento solo queda intacto y se informa como `ja-shinjitai` cuando falta lectura en ambas tablas, y una secuencia kana sin lectura se informa como `ja-kana`.
- **Caracteres simplificados.** La tabla de palabras almacena la grafía tradicional que usa el coreano, por lo que los caracteres simplificados no aparecen directamente. Un fragmento simplificado se lee a través de sus formas tradicionales: 复元 pasa a 복원 y 活跃 a 활약. Un carácter con varias formas tradicionales (干: 幹/乾/干) solo se lee por esta vía cuando todas las formas legibles producen la misma palabra coreana; de lo contrario, 干扰 recurre a la lectura carácter por carácter. También se leen los fragmentos simplificados entre espacios, ya que las glosas hanja coreanas emplean la grafía tradicional, así como los seguidos de una partícula, de modo que los nombres propios chinos aparecen en hangul (广州市처럼).
- **Una entrada por palabra.** Antes de consultar el diccionario, cada carácter se normaliza a su forma simplificada canónica, de modo que 緩存, 缓存 y la grafía japonesa llegan a la misma entrada (緩存 → 캐시, 服務器 → 서버, 錯誤處理 → 오류처리). No hace falta duplicar entradas tradicionales y ambas grafías nunca divergen.
- **Compuestos.** Un compuesto chino se lee según las palabras que lo forman (缓存管理 → 캐시관리, 数据迁移 → 데이터천이, 模块化 → 모듈화). Cuando solo una mitad está en las tablas, la parte conocida se conserva y la desconocida se lee carácter por carácter y se informa por separado (内存清理 → 메모리청리, informado como `zh-guess` 清理), haciendo que una palabra desconocida converja en todos los compuestos donde aparezca.
- **Inicio de palabra.** La lectura por carácter aplica la regla de sonido inicial solo al comienzo de una palabra (盧武鉉 → 노무현, 羅氏 → 나씨) y nunca en su interior (行列 → 행열). Una entrada de sustantivo curada prevalece sobre la lectura literal, mientras que un adverbio seguido de una terminación coreana mantiene la lectura de la tabla de palabras (可能합니다 → 가능합니다, 完全한 → 완전한).
- La pasada de diccionario omite código, URL, prosa japonesa, glosas hanja y términos por los que preguntó el usuario. Lee los fragmentos inciertos en lugar de borrarlos y nunca elimina texto.
- **Lo que no hace: prohibir tokens han al decodificar.** Una gramática o máscara de tokens en el servidor del modelo elimina las fugas de raíz, pero afecta a toda la generación: también bloquea el chino dentro del código, los argumentos de herramientas y las traducciones solicitadas por el usuario. La pasada sobre la respuesta sigue siendo el único mecanismo para que el modelo conserve toda su capacidad y solo se corrija el texto mostrado.

## Datos incluidos y licencias

El código tiene licencia MIT. Las cuatro tablas son datos derivados bajo sus propias licencias, descritas en [`src/data/NOTICE.md`](src/data/NOTICE.md): lecturas de palabras y caracteres hanja procedentes de los archivos de datos de libhangul, pares japonés–coreano del Diccionario Básico de Coreano del Instituto Nacional de la Lengua Coreana (CC BY-SA 2.0 KR) y pares simplificado–tradicional de OpenCC (Apache-2.0). Las tablas solo contienen pares de palabras escritas; no incluyen definiciones, ejemplos, contenido multimedia, prompts ni salidas de modelos. `scripts/build-lexicons.py`, `scripts/build-variants.py` y `scripts/build-hanja-chars.py` las reconstruyen desde fuentes fijadas verificando sus hashes.

## Configuración

| Variable | Valor por defecto | Comportamiento |
|---|---|---|
| `PI_KO_SANITIZER_OFF` | desactivado | Establecer en `1` para desactivar la corrección y el registro. |
| `PI_KO_SANITIZER_DEBUG` | desactivado | Activa registros de diagnóstico adicionales. |
| `PI_KO_SANITIZER_LOG_TEXT` | desactivado | Establecer en `1` para incluir el texto filtrado en el registro de diagnóstico local. Por defecto solo se guardan resúmenes hash. |

Usa `/zh-ko` para ver los contadores de la sesión y la ruta del registro local. Mantén desactivado el registro de texto sin procesar en conversaciones sensibles. Con `PI_KO_SANITIZER_LOG_TEXT=1` activado, `npm run leaks` (o `npm run leaks -- --min 1`) lista los fragmentos repetidos del registro que aún no están en los léxicos integrados o locales.

El registro de diagnóstico se crea con permisos `0600` dentro de un directorio `0700`, y un registro existente corrige sus permisos en la siguiente escritura.

### Tus propios nombres

Un nombre personal no pertenece a una tabla pública. Colócalo en `~/.pi/agent/ko-sanitizer-lexicon.json` y la extensión lo leerá una vez al iniciar:

```json
{ "山田太郎": "야마다 타로" }
```

Si el archivo falta o está dañado se ignora, y nunca se escribe en él. Las entradas actúan como sustantivos: se combinan en compuestos y aceptan partículas coreanas igual que cualquier entrada integrada.

## Desarrollo

```bash
npm ci
npm run typecheck
npm test
```

Las pruebas usan únicamente ejemplos sintéticos. No hagas commit de transcripciones de conversaciones, historiales de búsqueda, prompts capturados de sesiones reales ni registros de diagnóstico. El núcleo de diccionario no depende de Pi: consulta `src/sanitize.ts`. No existe un punto de entrada npm separado para el núcleo.

## Referencias de hanja

Las reglas de escritura mixta se implementaron sin dependencias externas, tomando como referencia [rockpicado/hanja](https://github.com/rockpicado/hanja) (MIT) y lecturas seleccionadas de [masoris/hanja_hangul](https://github.com/masoris/hanja_hangul) (CC0 1.0). No se incluye la tabla completa de caracteres de ninguno de esos repositorios.

## Licencia

MIT.
