# Herramientas de trabajo

Una página con cuatro opciones: **CORRECTOR TXT**, **REPORTE DE MES**, **REPORTE DE LOTES** y **CORREGIR ZIP BANCARIO**. Todos los procesos se ejecutan en el navegador; los archivos no se envían a servidores.

## Actualizar tu página

1. Descomprime el ZIP.
2. En tu repositorio, entra a **Add file → Upload files**.
3. Arrastra **todo el contenido extraído**, incluidas las carpetas `assets`, `lib` y `vendor`. Reemplaza los archivos anteriores. Sube el contenido, no el ZIP ni la carpeta que lo contiene.
4. Confirma con **Commit changes** en la rama utilizada por GitHub Pages.
5. Espera a que termine la publicación y abre la misma página. Si aparece la versión anterior, recarga con **Ctrl + F5**.

`index.html` debe quedar en la raíz del repositorio. No necesitas otro repositorio, instalar paquetes ni configurar claves. Si aún no tienes Pages activado: **Settings → Pages → Deploy from a branch → main → / (root) → Save**.

## Archivos incluidos

- `index.html`, `app.js`, `styles.css`: corrector TXT.
- `reporte.html`, `reporte.js`, `reporte.css`: reporte mensual.
- `lotes.html`, `lotes.js`, `lotes.css`: lotes de proveedores desde Excel.
- `bancos.html`, `bancos.js`, `bancos.css`: corrección de los TXT bancarios dentro de un ZIP.
- `lib/corrector.js`, `lib/report.js`, `lib/lotes.js`, `lib/bancos.js`, `lib/bancos-zip.js`: procesamiento.
- `assets/icon.svg`: icono.
- `vendor`: ExcelJS 4.4.0, JSZip 3.10.1 y sus licencias.
- `README.md` y `.nojekyll`.

Las bibliotecas están incluidas, sin CDN durante el uso. El ZIP no contiene bases de datos ni diarios reales.

## Reporte de mes

Selecciona **REPORTE DE MES**, carga la base `.xlsx`, revisa las exclusiones si hace falta y pulsa **Generar reporte**. Luego pulsa **Descargar reporte Excel**.

### Reglas

- Cuentas: `42120001`, `42120002`, `42410001`, `43120001` y `43120002`.
- Año 2026 según **Fecha comprobante**, tanto para incluidos como para excluidos.
- Exclusión parcial por nombre, ignorando tildes, mayúsculas, espacios y puntuación. No se aplican aproximaciones por errores ortográficos que puedan eliminar proveedores por accidente.
- Las aseguradoras se identifican por las palabras y nombres visibles en la página. **ONCOSALUD permanece incluido**. Añade cualquier aseguradora nueva que use otro nombre a esa lista.
- Las listas pueden editarse; los cambios no se guardan al salir o recargar.
- Se conservan las columnas anteriores a **Saldo EUR**, excepto **Importe EUR**. Se elimina **Saldo EUR** y todo lo que esté a su derecha.
- Los importes se muestran sin decimales, conservando la precisión real para los cálculos.

### Hojas

| Hoja | Contenido |
|---|---|
| TOTAL | Base limpia. |
| EXCLUIDOS | Registros excluidos por proveedor, solo cuentas seleccionadas de 2026, con el motivo. |
| RESUMEN | Una fila por proveedor con Saldo PEN y USD, más un total al final. |
| DATA | Base limpia más Mes, según Fecha comprobante, como fecha real con formato español `mmmm - yy`. |
| VCTO | Tabla dinámica nativa: proveedores en filas, meses en columnas y suma de Saldo PEN y USD. Con totales inferiores por mes y moneda; sin totales a la derecha. |

Los meses están en orden cronológico; aparecen solo los meses presentes en la base incluida. La fecha de vencimiento se conserva y no se usa para agrupar. Los registros de otras cuentas o años se omiten de todas las hojas; su cantidad aparece en la página.

RESUMEN agrupa por nombre exacto de proveedor, retirando espacios al principio y al final. No fusiona nombres distintos automáticamente.

La tabla dinámica incluye su caché y no requiere macros. Después de editar DATA en Excel, actualiza la tabla dinámica. Si agregas filas fuera del rango original, amplía su origen de datos. Para cambiar las reglas, genera otro reporte desde la base original.

### Entrada y límites

Una sola hoja debe tener los encabezados en la primera fila, incluyendo Proveedor, Cuenta principal, Fecha comprobante, Saldo PEN, Saldo USD y Saldo EUR. Se reconocen diferencias de mayúsculas, puntuación, tildes y espacios en los encabezados.

Hasta 20 MiB por archivo y 100 000 filas. Sin contraseña. Los importes deben ser números de Excel. Se rechazan fechas inválidas y fórmulas sin resultado guardado. Si no quedan registros incluidos, se muestra un aviso y no se descarga un reporte vacío.

## Corrector TXT

Mantiene la corrección anterior: cambia únicamente `10` por `01` en las columnas 86–87 del detalle, justo antes de `2026`, con el prefijo `00`: `00102026` pasa a `00012026`.

Espera una cabecera de 68 bytes que empieza por `P` y detalles de 107 bytes que empiezan por `6`. Conserva los demás bytes, espacios, codificación compatible con ASCII, BOM UTF-8 si existe y saltos CRLF, LF o CR. Verifica todo el archivo antes de descargar. No admite UTF-16 ni UTF-32. Hasta 20 archivos y 20 MiB por sesión; máximo 5 MiB por archivo.

## Privacidad

Publica solo los archivos de la herramienta. **No subas tus Excel o TXT de trabajo al repositorio.** `.gitignore` no controla el tratamiento de archivos dentro de una página.

La aplicación procesa los archivos en memoria y genera una descarga local. No utiliza historial, analítica, almacenamiento persistente del navegador ni servidor de procesamiento. La política de seguridad bloquea conexiones salientes del código. Los botones de limpiar liberan la selección y los resultados; las copias descargadas permanecen en tu equipo.

GitHub sirve la página y puede registrar datos habituales de la visita, como la dirección IP. El contenido de tus archivos no se envía.

## Verificación

Pruebas automáticas del corrector, filtros, ZIP bancario y privacidad. Prueba de navegación, generación, descarga, limpieza y tamaño móvil en Edge. Con el ejemplo Excel se compararon los registros conservados celda por celda y se conciliaron las sumas por proveedor y mes. Se verificaron las cinco hojas, XML, campos y registros de la caché de la tabla dinámica con un lector independiente. Se comprobó con Excel de escritorio la apertura normal y la actualización de la tabla dinámica, tanto al generar como al actualizar desde TOTAL.

La función bancaria se contrastó con los 16 archivos del ZIP de ejemplo (12 BCP y 4 BBVA) y con un TXT BBVA adicional. Se comprobó byte por byte que solo desaparece el documento nulo y cambian los contadores correspondientes, conservando los proveedores y el importe total. La descarga generada en Edge coincide con la del módulo. No se ha enviado ningún archivo a una plataforma bancaria. Los ejemplos reales y los resultados de las pruebas no se incluyen en la distribución.

## CORREGIR ZIP BANCARIO

1. Abre la nueva opción del menú.
2. Selecciona o arrastra el ZIP con los archivos de pago. Pueden estar dentro de carpetas; se admiten los BCP sin extensión.
3. Pulsa **Corregir ZIP**. Revisa los cambios y los avisos de cada archivo.
4. Descarga `<nombre original>_corregido.zip`. Los archivos internos conservan exactamente sus nombres y rutas. Se añade `_reporte_correcciones.csv`; si ese nombre existe, se usa un sufijo para no reemplazarlo. También puedes descargar el CSV por separado.

### Correcciones BCP

- En registros de proveedor, tipo de cuenta `C` para 13 dígitos, `A` para 14 y `B` para 20. Se conserva el número, incluidos los ceros iniciales.
- En el campo de identificación, `16` para un RUC de 11 dígitos y `11` para un DNI de 8. Otros tipos o longitudes se señalan para revisión.
- Solo en la cuenta de cargo de la cabecera, se eliminan los guiones y se añaden tantos espacios al final del campo como guiones eliminados. **Tres guiones se sustituyen por tres espacios en total**, manteniendo la posición del importe. No se tocan los guiones de las facturas.

Se comprueban los importes del proveedor, de sus documentos y de la cabecera. El número de cuenta no se consulta al banco ni se verifica su titularidad.

### Corrección BBVA

Se reconoce la estructura de AX con registros `3110`, `3120`, `3210`, `3220`, `3310`, `3810` y `3910`. Se elimina un documento `3310` solo si el importe es cero y el número está vacío/en ceros o alguna fecha falta o es inválida. Un documento completo y válido de importe cero permanece.

Se actualizan los contadores de registros y documentos del proveedor (`3810`) y el contador de registros del lote (`3910`). El contador general de proveedores no cambia. Los controles y totales originales deben cuadrar antes de aplicar correcciones; todos los importes se concilian en céntimos enteros.

Si un proveedor quedaría sin documentos válidos, no se elimina automáticamente: se conserva el archivo para revisión. Se reconocen también los documentos nulos de AX que omiten los campos de fecha y por ello son más cortos.

### Reporte y casos pendientes

El reporte muestra archivo, banco, estado, línea original, proveedor, DNI/RUC, cuenta, campo modificado, valor anterior, valor nuevo y total antes/después. Sirve para identificar qué corregir en AX. Los identificadores numéricos largos o con ceros iniciales llevan un apóstrofo en el CSV para evitar que Excel los redondee; la pantalla muestra el valor original.

**«Revisar · original conservado» significa que ese archivo está dentro del ZIP, completo y SIN CORREGIR.** Puede deberse a una cuenta vacía, longitud desconocida, registro partido, discrepancia de importe o formato no soportado. No se aplican cambios parciales a ese archivo ni se inventan datos. Los demás archivos del ZIP se procesan normalmente.

Los adjuntos de otros formatos se conservan sin procesar. El estado «Sin cambios» se refiere a las reglas de esta herramienta, no a una certificación de aceptación bancaria. Es una corrección de formatos, no una operación de pago.

### Límites y conservación

Hasta 20 MiB comprimidos, 60 MiB descomprimidos, 200 entradas incluyendo carpetas y 5 MiB por archivo. ZIP estándar sin contraseña, con compresión Deflate o sin compresión. Se rechazan rutas inseguras, nombres duplicados, archivos corruptos y ZIP64.

Los TXT se modifican por posiciones de bytes: se conservan ANSI/Windows-1252 o UTF-8 compatible con los anchos del formato, BOM UTF-8 si existe y saltos CRLF, LF o CR. No se recodifican los nombres de proveedores ni se normalizan espacios. UTF-16/UTF-32 y variantes no reconocidas se señalan para revisión. La recompresión puede cambiar los bytes y el tamaño del contenedor ZIP, sin alterar los contenidos que no requieren corrección.


## Actualizar después de editar TOTAL

1. En el Excel generado, agrega, elimina o corrige registros en TOTAL. Conserva los encabezados y usa fechas de comprobante de 2026. Guarda el archivo.
2. En la página selecciona **Actualizar desde TOTAL**, carga ese Excel y pulsa **Actualizar desde TOTAL**.
3. Descarga el nuevo reporte. RESUMEN, DATA y VCTO se reconstruyen desde TOTAL, sin volver a filtrar cuentas o proveedores. Se conservan los valores y el orden de TOTAL; los formatos se generan de nuevo.

Puedes copiar una fila desde EXCLUIDOS a TOTAL. Si ambas filas tienen los mismos datos, la copia de EXCLUIDOS se retira automáticamente, una por cada coincidencia. Si además cambias sus datos, retírala tú de EXCLUIDOS para evitar que figure en ambas hojas. Las filas eliminadas de TOTAL no se archivan automáticamente en EXCLUIDOS. Si quieres conservarlas, muévelas a EXCLUIDOS antes de guardar.

Se genera un archivo nuevo con las cinco hojas. Otras hojas, anotaciones, formatos personalizados y fórmulas originales no se conservan: se utilizan sus valores guardados. Las fórmulas deben tener resultado calculado en Excel. No añadas una fila de totales manual en TOTAL.

VCTO conserva los totales inferiores y omite los totales a la derecha, tanto al generar como al actualizar.


Corrección de compatibilidad: metadatos de tipos de datos de la caché ajustados al formato aceptado por Excel. Se verificó que los totales inferiores se conservan después de actualizar la tabla.


## REPORTE DE LOTES

Tercera opción del menú. Procesa un Excel por empresa. Define la fecha del lote; se propone como corte el mismo día del mes anterior (ajustado al último día si hace falta). Puedes editar el corte, que es inclusivo. Año general: 2026.

Carga la base con Cuenta principal, Asiento, Cuenta proveedor, Fecha comprobante, Moneda, Importe PEN/USD y Saldo PEN/USD. Indica el nombre de la hoja base: en los cinco ejemplos es Sheet1. Las hojas anteriores PEN/USD no se combinan con la base. Se admite la base completa o una base sin columnas EUR.

Reglas:
- Cuentas generales 42120001, 42120002, 42410001, 43120001 y 43120002.
- 43120001/43120002 ignoran el año y el corte; siguen cumpliendo proveedor, DNI y asiento.
- ZETA GLOBAL y nombres que contienen ESTUDIO y PONCE ignoran cuenta, fecha, asiento y proveedor, pero no se incluyen si algún Importe PEN/USD es negativo. Deben cumplir el filtro de DNI.
- DHL omite solo la exclusión por proveedor, con importes no negativos. ONCOSALUD queda exceptuado de la exclusión de aseguradoras.
- Asientos DET, LOTE, LIQ, TRANS, ABFIN y NCREP se excluyen por prefijo, salvo la excepción de Zeta Global/Estudios Ponce.
- Cuenta proveedor de exactamente 8 dígitos se excluye salvo autorización explícita. Introduce el DNI exacto, conservando ceros iniciales, en la lista de autorizados para ese lote. Esto no omite otras reglas. Limpiar y recargar borran esas autorizaciones.
- Lista editable de proveedores excluidos, con coincidencia parcial sin tildes, puntuación ni espacios. Los nombres de aseguradoras incluidos aparecen en la página. No se infieren excepciones de reportes históricos.

Salida: TOTAL, PEN, USD, EXCLUIDOS y CONTROL. PEN/USD se separan según Moneda, manteniendo los importes y saldos de ambas monedas. Se conserva precisión y se muestran dos decimales. Las filas incluidas muestran el criterio o excepción aplicado.

EXCLUIDOS contiene solo registros rechazados de las cinco cuentas seleccionadas y de 2026, con sus motivos. Los descartados fuera de ese alcance se contabilizan en CONTROL, sin detalle. La hoja CONTROL registra archivo, fechas, recuentos y DNI autorizados. Si no queda ningún incluido, el archivo igualmente permite revisar EXCLUIDOS y CONTROL.

Probado con los cinco archivos históricos suministrados, comparación de valores originales y separación de monedas; descarga en Edge y apertura normal en Excel. Los resultados se calculan según las reglas confirmadas y el corte elegido, no buscan reproducir exactamente lotes históricos con otros cortes o autorizaciones puntuales.

Archivos adicionales: lotes.html, lotes.js, lotes.css y lib/lotes.js. Sube todo el ZIP con sus carpetas para mostrar las tres opciones. No contiene archivos reales de proveedores.


### Corrección de antigüedad e importes en LOTES

Para un lote de noviembre, el inicio general es 1 de agosto; el corte propuesto sigue siendo el mismo día de octubre. Ejemplo: lote 15/11/2026 → 01/08/2026 a 15/10/2026, inclusivos. El inicio se calcula desde el mes del lote, no desde un corte modificado. Se muestra en la página y en CONTROL. Se mantiene el filtro general del año 2026.

43120001/43120002 y Zeta Global/Estudios Ponce conservan sus excepciones de fechas, incluido el límite inferior. Por ello pueden aparecer fechas anteriores en esos casos explícitos.

Importe PEN o Importe USD negativo excluye el registro para TODOS, incluso proveedores especiales, cuentas sin restricción de fechas y DNI autorizados. Los ceros están permitidos. No se convierte el importe a positivo. La condición se refiere a las columnas Importe PEN/USD; los saldos se conservan como vienen en la base.


### Lista de exclusiones ampliada para lotes

La lista inicial de LOTES incluye también todos los proveedores excluidos del reporte mensual: CALL SHIPPING, INTEGRATEL, INTERNATIONAL MOTORS LLC, LA CASA DEL RETEN, LUZ DEL SUR, OPERADOR LOGISTICO PUMA, PEX PERU, PLUZ ENERGIA, RESTAURANTE Y PICANTERIA, servicios de agua y alcantarillado, SINBA SURA y TRAMA PACIFICO, además de los que ya estaban. Se mantienen las coincidencias parciales sin tildes ni puntuación y la excepción ONCOSALUD. Las demás reglas de lotes no cambian.
