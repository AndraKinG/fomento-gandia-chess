import { Cargando } from "@/components/ui/Cargando";

/** Sin esto Next no precarga nada de esta ruta (es dinámica, como todas las de `/club`). */
export default function Loading() {
  return <Cargando medida="lectura" filas={4} />;
}
