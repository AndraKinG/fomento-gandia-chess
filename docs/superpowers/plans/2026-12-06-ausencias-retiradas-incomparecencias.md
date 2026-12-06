# Descansos pedidos, retiradas, tardíos, incomparecencias y cambios a mano — plan

**Spec:** `docs/superpowers/specs/2026-12-06-ausencias-retiradas-incomparecencias-design.md`
**Ejecución:** en esta sesión (el propietario aprobó "hazlo"), con revisión independiente al
final de toda la rama.

## Restricciones globales

- Nada se exporta de un fichero `"use server"` salvo acciones.
- Toda acción del torneo termina en `refrescar()` (difunde en tiempo real).
- Las escrituras de jugadores van con clave de servicio tras comprobarlo todo; RLS sin
  políticas de escritura nuevas.
- Un fallo al leer no es "no hay nada".
- Scripts que toquen la base: nunca en `src/**/*.test.ts`.
- Textos de cara al usuario en español; pistas de la FIDE citadas en comentarios.

## Focos de revisión

1. Un jugador con descanso pedido o retirado NUNCA aparece en una mesa ni en el descanso
   del impar de esa ronda.
2. Dos que tuvieron incomparecencia pueden volver a emparejarse; dos que jugaron, nunca.
3. Una victoria por incomparecencia impide el descanso del impar después (C2).
4. La clasificación de un torneo SIN nada de esto da exactamente lo mismo que antes
   (todos los tests viejos de `clasificacion.test.ts` siguen en verde sin tocarlos).
5. El cupo de ½: el tercer descanso pedido (cupo 2) y el de la última ronda valen 0.

## Tareas

1. **Migración 0060** (`supabase/migrations/0060_ausencias_y_incomparecencias.sql`):
   columnas, tabla `club_tournament_byes` con RLS de lectura, `check` resultado ↔
   incomparecencia (el trigger 0057 no se toca); comprobaciones al final.
2. **`src/lib/club/situacion.ts` + tests**: situación por ronda y jugador; cupo de ½.
3. **Clasificación con el Art. 16** + tests nuevos (sin tocar los viejos).
4. **Emparejador**: `derivarEstado` desde situaciones; activos en `decidirRonda`;
   `repiteEnfrentamiento` sin incomparecencias; tests.
5. **Datos**: `leerTorneo` lee lo nuevo; TPN del tardío (`siembra.ts`) + tests.
6. **Acciones**: descansos, retirada, tardío, incomparecencia, cambio a mano.
7. **Pantallas**: ausencias, inscritos de la junta, rondas, clasificación, crear torneo.
8. **Guía y documentación**; tsc, lint, tests, build; revisión independiente.
