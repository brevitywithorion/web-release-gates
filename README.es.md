[English](README.md) | Español

# web-release-gates

Cinco compuertas pequeñas de línea de comandos para ejecutar sobre un **sitio estático ya construido** (una carpeta `dist/`) antes de publicarlo. Node puro, dos dependencias (`axe-core` y `jsdom`, solo para `a11y-gate`).

| Herramienta | Qué comprueba |
| --- | --- |
| `seo-gate` | Por página: título y meta descripción (presencia, rango de longitud, sin cortar con puntos suspensivos), un solo `rel=canonical` (https absoluto), exactamente un `<h1>`, `lang`, imágenes con `alt`, JSON-LD con JSON válido; en todo el sitio: títulos y descripciones duplicados. |
| `llms-txt` | `generate` crea un `llms.txt` con el título y la descripción de cada página construida, o `check` valida un archivo existente contra el formato. |
| `ai-readiness` | `robots.txt` (acceso de rastreadores con nombre, línea `Sitemap`), `sitemap.xml`, formato de `llms.txt` y JSON-LD bien formado (propiedades requeridas por tipo). |
| `a11y-gate` | [axe-core](https://github.com/dequelabs/axe-core) en cada página, con un `--self-test` que demuestra que la compuerta falla ante una página con defectos sembrados. |
| `contrast` | Razón de contraste WCAG de dos colores, AA o AAA, texto normal o grande. |

## Lo instalamos por ti

¿Prefieres no montarlo tú? Lo hacemos por ti:

- ponemos las puertas de SEO, preparación para IA y accesibilidad en el CI de tu web para que, una vez activado el bloqueo, una compilación que no las pase no se publique;
- ajustamos los umbrales y las comprobaciones a tu sitio, y empezamos con las puertas solo avisando antes de que bloqueen nada;
- lo dejamos probado, documentado y entregado a tu equipo.

Cuéntanos qué usas hoy y te respondemos con alcance y plazo antes de empezar: [Lo instalamos por ti](https://github.com/mateopinto56-go/agent-ops-toolkit/blob/main/docs/lo-instalamos.md?utm_source=github&utm_medium=readme&utm_campaign=web-release-gates).

## Instalación

```sh
git clone <este repositorio> && cd web-release-gates && npm ci
npx seo-gate dist            # o: node bin/seo-gate.js dist
```

Node 20+.

Cada versión se publica también en GitHub Packages. El registro pide iniciar sesión incluso para paquetes públicos: usa tu usuario de GitHub y, como contraseña, un token personal (classic) con `read:packages` ([documentación de GitHub](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)).

```sh
npm login --scope=@mateopinto56-go --auth-type=legacy --registry=https://npm.pkg.github.com
npm install --save-dev @mateopinto56-go/web-release-gates
npx seo-gate dist            # también: llms-txt, ai-readiness, a11y-gate, contrast
```

## Ejemplos

```sh
node bin/seo-gate.js dist --config examples/gate.example.json
node bin/llms-txt.js generate dist --site-url https://example.com --name "Example" --summary "What the site is." --out dist/llms.txt
node bin/llms-txt.js check dist/llms.txt
node bin/ai-readiness.js dist --require-llms
node bin/a11y-gate.js --self-test && node bin/a11y-gate.js dist --min-impact serious
node bin/contrast.js "#767676" "#ffffff" --level AA
```

Códigos de salida: `0` pasa, `1` hay problemas, `2` error de uso. Úsalos como pasos de CI (ver `.github/workflows/ci.yml`).

## Reglas y fuentes

Todo lo siguiente sale de documentación pública. Donde un umbral es solo una convención, se dice y se puede configurar.

- **Formato llms.txt:** <https://llmstxt.org> (H1 con el nombre, resumen en cita, secciones H2 con `- [nombre](url): notas` y una sección `Optional` para enlaces secundarios).
- **Datos estructurados:** <https://schema.org> (vocabulario) y Google Search Central, [Introducción a los datos estructurados](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data) y las páginas por función (por ejemplo [FAQ](https://developers.google.com/search/docs/appearance/structured-data/faqpage), [Breadcrumb](https://developers.google.com/search/docs/appearance/structured-data/breadcrumb)) para las propiedades requeridas de `lib/ai.js`.
- **Títulos y descripciones:** Google Search Central, [Title links](https://developers.google.com/search/docs/appearance/title-link) y [Snippets](https://developers.google.com/search/docs/appearance/snippet). Google documenta que **no hay un límite fijo de longitud**; los rangos por defecto (título 15-65, descripción 50-170) son convenciones propias, no reglas de Google. Lo que recomienda la documentación es texto único y descriptivo por página.
- **URL canónicas:** Google Search Central, [Consolidate duplicate URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).
- **robots.txt:** [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309) y la [introducción a robots.txt](https://developers.google.com/search/docs/crawling-indexing/robots/intro) de Google. Los tokens de rastreador de `lib/ai.js` (`GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `CCBot`) son los nombres de user-agent publicados por sus operadores; son identificadores que el verificador necesita y nada más. Consulta la documentación de cada operador para la lista vigente y sustitúyela con `--crawlers`.
- **Accesibilidad:** [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (fórmula y umbrales de contraste) y las reglas propias de axe-core.

## Límites

Estas compuertas comprueban que archivos y marcado estén **bien formados**. No predicen posicionamiento, citas ni experiencia de usuario. El lector de HTML se basa en expresiones regulares (suficiente para sitios estáticos construidos, no es un analizador completo). `a11y-gate` corre en jsdom, que no tiene motor de maquetación: el contraste de color y otras reglas de renderizado están desactivadas allí (usa `contrast` para pares de colores conocidos y un navegador real para el resto), y no sustituye la revisión manual con teclado y lector de pantalla.

## Pruebas

```sh
bash tests/run.sh
```

## Licencia

MIT, ver [LICENSE](LICENSE).
