import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // NADA DE localStorage/sessionStorage A PELO (2026-12-11): hay navegadores que los
  // prohíben y entonces solo con nombrarlos la pantalla revienta (pasó en Perfil con
  // Chrome en Android). Todo pasa por src/lib/ui/almacen-local.ts, que nunca lanza.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/ui/almacen-local.ts", "src/**/*.test.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "localStorage", message: "Usa leerLocal/guardarLocal de @/lib/ui/almacen-local: hay navegadores que lo prohíben y revienta." },
        { name: "sessionStorage", message: "Usa un módulo seguro como @/lib/ui/almacen-local: hay navegadores que lo prohíben y revienta." },
      ],
      "no-restricted-properties": [
        "error",
        { object: "window", property: "localStorage", message: "Usa leerLocal/guardarLocal de @/lib/ui/almacen-local." },
        { object: "window", property: "sessionStorage", message: "Usa un módulo seguro como @/lib/ui/almacen-local." },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Stockfish va TAL CUAL, sin tocar: es código ajeno, compilado por emscripten y
    // minificado, y no tiene sentido pasarle nuestras reglas de estilo. Si algún día
    // se actualiza, se sustituye el fichero y ya.
    "public/motor/**",
  ]),
]);

export default eslintConfig;
