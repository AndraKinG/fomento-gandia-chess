# Interclubs 2027: dejarlo listo (diseño, 2026-12-03)

Pedido por el propietario el 2026-12-03: "este año se hará uso de él en el club y debe estar
perfecto … revisa todo, coches y demás". Ensayo general EN LA APP REAL (decisión suya).

## Por qué ahora y con prisa

- Fechas FACV (circular 34/2026): bases el 15-dic, grupos el 28-dic, **calendario el 4-ene,
  órdenes de fuerza el 5-ene, primera jornada el 9-ene**. Rondas: 9, 16, 23, 30 ene; 6, 13,
  20, 27 feb; 13, 20 mar; 3 abr.
- La parte de capitanes **nunca se ha usado en real**: 0 convocatorias y 0 disponibilidades
  en producción (2026 se cargó a posteriori).
- No hay temporada activa (la 2026 se cerró).
- Revisión adversarial de todo el Interclubs (dos revisores, 2026-12-03). Ya arreglado ese
  día: **las tres pasadas de resultados del fin de semana recibían 405** (pg_cron llama por
  POST y la ruta solo tenía GET).

## Qué se arregla — Bloque 1: fallos claros (no dependen de interpretar el reglamento)

Convocatorias y disponibilidad
1. **Publicar publica lo que se ve en pantalla** (hoy publica el último borrador guardado).
2. **Las bajas no desplazan los bloques A/B/C** del orden de fuerza: se calculan sobre el
   orden completo y la baja solo deja de ser elegible.
3. **Volver a publicar avisa bien**: a quien sale, "ya no estás convocado"; a los nuevos o
   con tablero cambiado, su convocatoria; a los que siguen igual, nada. Despublicar avisa a
   los que estaban.
4. **Publicar dos veces a la vez no manda dos avisos** (`.eq("estado","borrador")`).
5. **Blindaje de la 0007 completo**: no se puede insertar una convocatoria ya publicada ni
   tocar los tableros de una publicada (migración).
6. **"¿Puedes jugar?" y el recordatorio**: no a bajas ni fichas de prueba; botón de Admin
   "Pedir disponibilidad ahora" (próximos 7 días), para la primera semana.
7. **Inicio**: la jornada de MIS equipos y "estás convocado" si lo estás.

Temporada, calendario y resultados
8. **"Abrir temporada nueva" desde la FACV**: crea la temporada activa y trae el orden de
   fuerza con la sincronización buena (cruce tolerante de nombres y ELO oficial). Con el id
   del calendario FACV **guardado en la temporada** y editable en Admin, para no desplegar
   el 4-ene. La importación manual queda como respaldo y también guarda el ELO oficial.
9. **El calendario entra en la sincronización semanal** (antes de los resultados), para que
   aplazamientos y cambios de hora lleguen solos. Rechaza jornadas anteriores al inicio de
   la temporada (evita importar 2026 con el id viejo). Importa la sede si la FACV la da.
10. **Editar un equipo** (categoría, margen ELO, nº de tableros) desde Admin.
11. **Marcador**: si el capitán dejó tableros sin anotar y el acta oficial está completa,
    manda el acta; si capitán y FACV no cuadran, aviso en Admin → Errores.
12. **Un encuentro sin jugar no se marca "jugado"**: el marcador FACV solo cuenta si la
    fecha ya pasó y suma los tableros del equipo.
13. **La junta puede crear una ficha sin temporada activa** si no la mete en el orden.
14. **Socios de baja que vuelven en el orden nuevo**: se listan al importar para reactivarlos.
15. **Asistente**: marcador bueno (el del capitán o el acta), "4½" y horas de Madrid, y las
    jornadas más recientes primero.

Coches
16. **Arreglos en los coches de torneos**: borrar un coche comprueba permiso antes de avisar;
    al bajarse no se dice "ya no va"; los avisos enlazan al torneo; un doble clic no crea dos
    coches; un conductor no ve "Me apunto" en coches ajenos.
17. **Coches para jornadas fuera de casa** (la base ya lo soporta): en la jornada, si se juega
    fuera, el bloque de coches de siempre; pueden ofrecer y coger plaza los convocados y el
    capitán; aviso a los convocados cuando hay un coche; si alguien sale de la convocatoria,
    se libera su plaza. Sede de la jornada editable a mano si la FACV no la trae.

Ensayo
18. **Equipos de prueba** (`teams.de_prueba`, migración): sus jornadas solo las ven las fichas
    de prueba y los admins; fuera de Inicio, disponibilidad, "¿Puedes jugar?", recordatorio,
    crónica y sincronizaciones.
19. **"¿Puedes jugar?" en seco**: `?forzar=pedir&seco=1` dice a quién iría y con qué texto, sin
    mandar nada.
20. **Script de ensayo** `scripts/ensayo-interclubs.mjs crear|quitar` (equipo ENSAYO, capitán y
    dos socios de prueba, orden de prueba, jornada fuera contra un rival inventado).

## Bloque 2: reglamento (se decide con las bases del 15-dic)

Puntos donde el validador puede rechazar alineaciones legales o aceptar ilegales, según
cómo se lea el RGC. Se cierran al leer las bases 2027; mientras, NO se toca la lógica:
- **Regla del 50 % (art. 51.3)**: hoy cuenta sobre las rondas YA JUGADAS, así que un titular
  del B que cubre una vez al A en la 1ª ronda queda bloqueado en el B toda la temporada. La
  lectura probable es sobre el TOTAL de rondas del grupo. Pregunta al propietario/FACV.
- **Tope de la posición 28 para el B (51.5.c)**: hoy solo si el propio B es autonómico; el
  RGC lo liga a que el CLUB juegue autonómicas.
- **Bises intercalados**: bloques por posición en la lista o por número.
- **Rondas en distinto día** (R7 solo compara el mismo día) y **orden A/B/C por nombre**.

## Fuera de alcance

- Cambiar el sistema de avisos o el diseño de las pantallas más allá de lo dicho.
- Pulido visual menor (ledger).

## Decisiones de Claude (corregibles)

- Coches en jornadas: solo convocados y capitán (no todo el club), solo si se juega fuera.
- El aviso de "hay coche" cuenta en el grupo "interclubs" de los avisos.
- El ensayo se hace con un equipo de prueba en la temporada más reciente, sin activar
  ninguna temporada de prueba (lo que ven los socios no cambia).
