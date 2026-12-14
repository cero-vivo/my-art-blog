# Administración de Ø Registros

El panel /admin usa la sesión de Google de Firebase. No pide PIN ni nombre y no necesita llaves de cuentas de servicio. El UID de la cuenta propietaria se configura en el sitio y vuelve a verificarse en las reglas de Firestore; una comprobación en la interfaz sola no protege la base.

- Se puede redactar, ver una vista previa Markdown, guardar borradores, publicar, ocultar y eliminar. La eliminación de un artículo publicado es lógica. Los archivos Markdown originales se conservan.
- Los cambios sin publicar viven en registros_admin_drafts, separado del catálogo público. La lista pública filtra PUBLISHED antes de obtener datos de Firestore.

## Orden de activación
1. Mantener el panel deshabilitado mientras se publica la nueva consulta pública. Verificar sin sesión que la primera página y la paginación del blog siguen funcionando.
2. En Firestore, reemplazar la regla abierta solo para articles y registros_admin_drafts. Esas colecciones deben excluirse de cualquier match general permisivo. Un anónimo puede leer solo articles publicados y no puede escribir. Solo el UID propietario, con correo verificado y proveedor google.com, puede administrar artículos o acceder a borradores. Conservar la política vigente de las otras colecciones.
3. Probar las reglas con el simulador: lectura de un artículo publicado permitida, edición anónima denegada, lectura anónima de un borrador denegada y acceso al borrador permitido para el UID propietario autenticado.
4. Configurar NEXT_PUBLIC_BLOG_ADMIN_UID y NEXT_PUBLIC_BLOG_ADMIN_ENABLED=true solo en Production en Netlify y volver a desplegar. El identificador no es una credencial; la autorización ocurre en las reglas de Firebase. Verificar los flujos con un borrador sintético, sin editar publicaciones reales.

## Portadas
El editor acepta JPG, PNG o WebP y optimiza la imagen en el navegador. La copia de borrador queda en la colección privada y no tiene una URL pública. Al publicar, se sube el WebP versionado junto al artículo y se actualiza la portada visible; no se pisa la portada anterior ni el Markdown.

En Storage, los archivos nuevos cover-<32 hex>.webp bajo articles/<autor del blog>/<artículo>/ solo admiten creación/actualización del UID de Google del dueño, con MIME image/webp y hasta 320 KiB. No incluir esos nombres en reglas generales de escritura. Mantener disponibles las portadas migradas cover.webp y las rutas de los otros archivos.
