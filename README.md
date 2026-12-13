# Mi Bolsillo (PWA)

App de gastos personales que funciona sin internet. Los datos viven solo en el teléfono.

## Subir a Vercel (sin comandos)
1. Crea un repositorio en GitHub y sube todo el contenido de esta carpeta (que `index.html` quede en la raíz).
2. Entra a vercel.com → Add New → Project → importa el repositorio.
3. Framework Preset: **Other**. Build Command y Output Directory: déjalos vacíos. Deploy.

## Subir a Vercel (con comandos)
    npm i -g vercel
    vercel --prod

## Instalar en el iPhone
Abre el link en **Safari** → Compartir → **Añadir a pantalla de inicio**. Abre la app una vez con internet; después funciona sin conexión.

## Actualizar la app
Cambia lo que quieras, sube `VERSION` en `sw.js` (v1 → v2) y vuelve a desplegar.
