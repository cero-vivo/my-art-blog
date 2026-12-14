# Administración de Ø Registros

La ruta /admin usa Firebase Auth con Google (correo verificado y coincidencia exacta con el correo administrador), nombre y PIN verificado del lado servidor. El PIN no está en el código ni en variables NEXT_PUBLIC. La sesión dura 30 minutos y las mutaciones también requieren el ID token del propietario. No se habilita por defecto.

Desde el panel se puede redactar y ver la vista previa Markdown, guardar borradores, publicar u ocultar, editar y eliminar con confirmación. Una edición sobre un artículo publicado queda pendiente hasta publicar los cambios; los archivos Markdown originales no se sobrescriben. Eliminar marca el estado DELETE, no borra los archivos originales. La API pública solo serializa artículos PUBLISHED; no devuelve ediciones pendientes.

## Antes de habilitarlo en producción

1. Habilitar Google en Firebase Auth y autorizar el dominio de producción 0-registros.netlify.app. Usar un proyecto de prueba separado para las pruebas de escritura.
2. Configurar en el entorno de servidor de Netlify un principal de Firebase Admin autorizado para el Firestore y el bucket de este proyecto. No guardar llaves en GitHub ni pegarlas en chats. Configurar FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON, BLOG_ADMIN_EMAIL, BLOG_ADMIN_NAME, BLOG_ADMIN_PIN_HASH y BLOG_ADMIN_SESSION_SECRET. El hash usa un salt aleatorio de 16 bytes codificado en hex, dos puntos y scrypt de 64 bytes codificado en hex. El secreto de sesión tiene que ser aleatorio e independiente, de al menos 32 caracteres. Usar un PIN nuevo en el despliegue.
3. Comprobar que la API pública lee correctamente con Firebase Admin antes de retirar accesos heredados. Revisar las reglas ACTIVAS de Firestore: ningún cliente anónimo o no autorizado debe poder leer o escribir articles ni registros_admin_attempts directamente. Un match global permisivo no se neutraliza con un deny más específico. Probar el corte con el CMS anterior antes de cambiar reglas: un cliente que usaba acceso directo puede dejar de funcionar. La API pública servirá solo publicaciones y las credenciales de servidor no se ven afectadas por las reglas del cliente.
4. Solo después de verificar el paso anterior, fijar BLOG_ADMIN_ENABLED=true en producción. No habilitarlo en previews públicos ni usar el PIN conocido en producción.
5. Verificar Google y PIN, crear un borrador sintético, probar vista previa, publicar, editar sin publicar, ocultar, publicar los cambios y eliminar. Desde una sesión anónima, verificar que no se puede acceder al panel ni obtener borradores de la API o Firestore. Mantener los Markdown y portadas originales.

El panel falla cerrado si el entorno no está configurado. No activar antes de validar las reglas y los permisos por separado.
