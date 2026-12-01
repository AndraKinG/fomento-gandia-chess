# Casilla de menores al registrarse y borrado automático de datos viejos (diseño corto, 2026-12-01)

Aprobado por el propietario el 2026-12-01 ("sí me vale" a las dos propuestas). Sale de la
política de privacidad en preparación (`docs/referencia/politica-privacidad-borrador.md`,
puntos 7 y 9).

## Por qué

- **Menores de 14**: en España no pueden dar sus datos por su cuenta; hace falta el permiso
  de su padre, madre o tutor. La app no pregunta la edad y en el club hay menores.
- **Plazos**: la ley pide guardar los datos solo mientras hacen falta. Hoy la IP de quien se
  registra o pide entrar (`registro_intentos`) y qué días entra cada socio
  (`uso_socios_dia`) no se borran nunca; las solicitudes de ingreso de quien no llega a
  entrar (`membership_requests`), tampoco.

## Qué hace

1. **Casilla obligatoria en `/registro`**: "Tengo 14 años o más, o mi padre, madre o tutor me
   da permiso para crear esta cuenta." Sin marcarla no se puede enviar, y el servidor lo
   vuelve a comprobar (a la acción se la puede llamar a mano). No se pide la fecha de
   nacimiento ni se guarda nada nuevo: crear la cuenta ya es la prueba de que se marcó.
2. **Limpieza diaria** dentro del cron director (Vercel, una vez al día, sin migración):
   - `registro_intentos` con más de **30 días**;
   - `uso_socios_dia` con más de **12 meses** (el recuento agregado `uso_diario` no es
     personal y se queda);
   - `membership_requests` en estado `pendiente` o `rechazada` con más de **1 año** (las
     `aceptada` se quedan: son el historial de altas del club).
   Nunca tumba la tarea del día: si falla, lo registra y sigue, como las abandonadas.

## Enfoques considerados

- **Casilla + limpieza en el cron director — ELEGIDO**: sin migración, todo en código y con
  tests.
- Pedir la fecha de nacimiento: más dato personal guardado para nada, y no lo pidió nadie.
- Limpieza con pg_cron en Supabase: obligaría a otra migración y otra tarea con el
  `CRON_SECRET` dentro; el cron director ya corre a diario.

## Decisiones de Claude (corregibles)

- Los tres cortes (30 días, 12 meses, 1 año) son constantes con nombre en un módulo puro
  (`src/lib/privacidad/plazos.ts`) con una función que calcula la fecha de corte, probada.
- Los socios con cuenta de antes no tienen que marcar nada: la junta revisa a mano si alguna
  de las cuentas actuales es de un menor de 14.
