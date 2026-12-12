# Diseño

La programación y el destino de un taller pertenecen a Academy. Architect
confirma el aula elegida y la revisión de preparación. Una nueva entrega
reutiliza esa revisión mientras sus materiales sigan aprobados y vigentes.

Al guardar el recorrido, Architect vuelve a validar los planes con agenda
idéntica, huella previa vigente y vínculos de estudio compatibles. El nuevo
recorrido necesita aprobación explícita. La huella de materiales sigue
dependiendo del plan y de las fuentes. Los planes o materiales pendientes de
actualizar conservan ese estado hasta revisar la dependencia afectada.

Academy valida una huella registrada en sus planes y componentes existentes.
Al editar el recorrido, Architect conserva esa huella si el temario y los
módulos que recibe el generador de Academy son idénticos. El documento guarda
el par de huellas como metadato opcional para leer las revisiones existentes
sin migración. Si cambia el contenido de estudio, se usa la huella de la
distribución vigente y se mantienen las validaciones existentes.

No se requiere migración de Architect. Una reversión debe conservar la lectura
del nuevo metadato en el validador estricto del documento si ya hay revisiones
guardadas con él.

## Recuperación histórica del borrador

El revisor previsualiza una revisión anterior con plan y materiales aprobados
cuyos hashes coincidan con el contenido conservado. El servidor filtra por
artefacto, organización y revisión y exige el mismo temario híbrido aprobado.
La confirmación comprueba el hash del contenido elegido y guarda usando el CAS
existente; una edición concurrente exige volver a consultar. El guardado conserva
la versión desplazada y cancela sus ejecuciones mediante el RPC vigente.

Se registra `restoredFrom`, se retiran ambas aprobaciones y se comprueban las
dependencias de planes y materiales. No se cambian marcas de generación,
componentes de Academy, archivos, sesiones programadas ni grabaciones. Un plan
de Academy diferente aparece como pendiente separado; recuperar Hub no permite
aprobar Academy ni acredita equivalencia semántica del plan posterior.

La reversión debe conservar el campo opcional `restoredFrom` en el lector
estricto cuando ya existan documentos guardados con esa trazabilidad.
