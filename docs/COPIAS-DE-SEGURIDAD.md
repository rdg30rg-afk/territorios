# Copias de seguridad de la base

La base de la app (`rkmioktcsgqqjshrlkmy`) es producción: tiene los datos reales
de la congregación. Esta página dice cómo se saca una copia, cómo se comprueba
que sirve y qué queda afuera. Primera copia completa y probada: 6/12/2026.

## Sacar la copia

Desde la carpeta del repo (tarda unos dos minutos; solo lee, no cambia nada):

```bash
SUPABASE_PROJECT_REF=rkmioktcsgqqjshrlkmy \
SUPABASE_SERVICE_ROLE_KEY_FILE="$PWD/.supabase-dev-service-role" \
SUPABASE_BACKUP_DIR="$PWD/respaldos/$(date +%F)-completo" \
node scripts/backup-supabase.mjs
```

Tiene que terminar con «Copia completa». Si una tabla no se pudo leer entera,
lo dice con nombre y termina con error: esa copia no vale, se repite.
`--listar` muestra las tablas y cuántas filas tiene cada una sin guardar nada.

## Probar que la copia sirve

```bash
LC_ALL=en_US.UTF-8 node scripts/test-restore-backup.mjs "$PWD/respaldos/2026-12-06-completo"
```

Tarda quince segundos y no usa internet. Levanta un Postgres en la Mac, arma la
base vacía con `schema.sql` y las migraciones, carga la copia y comprueba que
cada tabla tenga las mismas filas que producción, que cada fila sea idéntica,
que no haya referencias rotas y que las vistas den lo mismo que en producción.
Al final borra todo. Veredictos:

- **RESTAURA**: la copia sirve.
- **RESTAURA, CON DIFERENCIAS PARA REVISAR**: los datos entraron, pero la base
  real y las migraciones del repo no describen lo mismo. Lista qué difiere.
- **FALLÓ**: dice qué tabla o qué archivo. No confiar en esa copia.

Deja un informe (solo números) en `restauracion/` dentro de la copia.

## Qué entra

- Todas las tablas y vistas de `public` que muestra la API (el 6/12: 55 tablas
  y 6 vistas, 34.926 filas). No hay lista fija: si aparece una tabla nueva, entra.
- Los usuarios (correo, fechas, datos del perfil de acceso) y con qué se identifican.
- La descripción de la base según la API (tablas, columnas, funciones) y la
  copia de `schema.sql` y las migraciones de ese día.
- `manifest.json`: tabla por tabla, filas y huella SHA-256 de cada archivo.

## Qué NO entra

- **Las contraseñas.** La API no las entrega. Si hubiera que restaurar, hay que
  volver a crear a cada usuario y cada uno pide una contraseña nueva.
- El código que vive en la base (funciones, permisos, políticas, disparadores):
  se reconstruye con las migraciones del repo, no con lo que hay en producción.
  La prueba compara lo que puede (tablas, columnas, claves, nombres y
  argumentos de funciones), no el código por dentro.
- La configuración del proyecto en Supabase: correo, plantillas, proveedores.
- Archivos de Storage (hoy no hay ninguno).
- No es una foto de un instante: lee tabla por tabla. Conviene hacerla cuando
  nadie está cargando datos.

## Dónde queda

En `respaldos/AAAA-MM-DD-completo/`, dentro del repo pero fuera de git
(`respaldos/` está en `.gitignore`). Son datos personales: carpeta con permisos
solo para el dueño; no subirla a ningún lado ni mandarla por mensaje. Hoy vive
solo en esta Mac: conviene tener además una copia en un disco externo cifrado.

## Cada cuánto

- **Siempre antes de tocar la base**: una migración, una carga, una renumeración.
- Una vez por semana mientras se use la app, y probarla cada vez.
- Guardar las últimas cuatro y la anterior a cada cambio grande.

## Lo que hay que saber

- Las migraciones `20260906020000` (no debe aplicarse) y `20260921010000`
  (retiro de territorio: escrita, sin aplicar en producción) no forman parte de
  la base real. La prueba las saltea. Si alguna se aplica, hay que sacarla de
  la lista en `scripts/test-restore-backup.mjs`; la prueba avisa si no coincide.
- Restaurar de verdad en Supabase no está automatizado. La prueba demuestra que
  los datos entran completos y sanos en un Postgres; llevarlos a un proyecto
  nuevo es un trabajo a pedido del dueño.
- **La copia mejor, todavía pendiente:** un volcado con `pg_dump`, que sí trae
  contraseñas, funciones y políticas. Hace falta que el dueño inicie sesión con
  `supabase login` (o pase la contraseña de la base) y usar
  `/opt/homebrew/opt/libpq/bin/pg_dump` (el `pg_dump` común de esta Mac es
  versión 14 y la base es 17). Para probar ese volcado hace falta además
  PostgreSQL 17 instalado; hoy hay 14 y 15.
- Si la prueba se interrumpe a mano, borrar las carpetas
  `territorios-restauracion-*` de `$TMPDIR`.
