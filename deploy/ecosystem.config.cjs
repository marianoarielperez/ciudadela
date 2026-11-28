// La app en el PM2 del usuario sigev (servicio pm2-sigev; el PM2 de root y sus
// apps no se tocan). La arranca y la recarga deploy/scripts/deploy.sh:
//   pm2 startOrReload deploy/ecosystem.config.cjs --update-env && pm2 save
//
// - Una sola instancia, en modo fork: los candados por DNI y por socio y los
//   limitadores de pedidos viven en la memoria del proceso (docs/03). Con dos
//   instancias dejan de valer. Nunca más de una.
// - Solo en 127.0.0.1:3006 (nunca 0.0.0.0 ni todas las interfaces): desde
//   afuera se llega por Nginx, que apunta a http://127.0.0.1:3006.
//   Se escribe `-H 127.0.0.1` y no `-H localhost`: Next arma con ese valor el
//   origen interno (__NEXT_PRIVATE_ORIGIN) al que se pide a sí mismo la página
//   de un redirect() de server action, y así coincide con donde escucha sin
//   resolver ningún nombre. SIGeV no reescribe rutas en proxy.ts: el motivo por
//   el que drmartin usa `localhost` no aplica.
// - cwd es la carpeta de la app: los PDF leen assets/logo.png desde ahí, y Next
//   y los scripts leen el .env de ahí.
// - Tope de memoria: hoy el proceso ocupa unos 400 MB. Es una red contra una
//   fuga en un servidor compartido.
// - Acá solo va lo que no es secreto: los secretos están en el .env.
module.exports = {
  apps: [
    {
      name: 'sigev',
      cwd: '/srv/sigev/app',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3006 -H 127.0.0.1',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      // Si pasa de 1 GB, PM2 la reinicia (un corte de segundos).
      max_memory_restart: '1G',
      // Fecha y hora en cada línea de `pm2 logs sigev`.
      time: true,
      env: {
        NODE_ENV: 'production',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
}
