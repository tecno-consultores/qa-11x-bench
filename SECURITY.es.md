<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Política de Seguridad

## Reporte de Vulnerabilidades

Por favor reporta problemas de seguridad de forma privada a **soporte@tecnoconsultores.net** con pasos de reproducción y versión/commit afectado. No abras issues públicos en GitHub para vulnerabilidades sin parchear.

## Controles de Seguridad en `qa-11x-bench`

- **Contención de Rutas (`SEC-PATH-01`):** Todas las rutas de entrada y snapshots archivados rechazan bytes nulos, segmentos `..` y escapes vía enlaces simbólicos fuera del directorio permitido.
- **Rechazo de Claves JSON Duplicadas:** Un escáner estricto rechaza claves duplicadas en cualquier nivel antes de `JSON.parse`, bloqueando ataques de sobreescritura silenciosa.
- **Recálculo Estadístico Independiente:** Recalcula `p_value`, `pass@1`, `pass^k`, medias geométricas e IC 95% desde los resultados crudos, fallando cerrado ante discrepancias `> 1e-4` o métricas imposibles.
- **Redacción de Snapshots (`SEC-06`):** Sustituye rutas locales (`<LOCAL_HOME>`) y tokens/secretos (`<REDACTED_TOKEN>`) antes de guardar `results/runs/<run-id>.json`.
- **Leaderboard Estático Cero-XSS:** Escape HTML estricto en servidor para cada campo dinámico, cero `innerHTML`/`v-html`, cero scripts/fuentes externos y CSP con hash SHA-256 (`default-src 'none'`).
- **Cadena de Suministro y Contenedores:** Imágenes Docker no-root fijadas por `@sha256:`, `cap_drop: [ALL]`, `no-new-privileges:true`, `network_mode: none` para QA, `ignore-scripts=true`, `minimumReleaseAge: 1440`, Actions fijadas por SHA-40 (`persist-credentials: false`) y bloqueo root en `scripts/bench.sh`.
