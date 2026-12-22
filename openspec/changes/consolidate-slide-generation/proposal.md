# Consolidar la compilación de diapositivas

Los decks de sesión y Academy ya compartían el renderizador y el validador.
Consolidar su creación en un orquestador único permite que ambas entradas
entreguen su fuente de contenido a la misma función. La función prepara el spec,
genera HTML y ejecuta QA, con la preparación visual de Academy donde aplica.

La preparación de materiales aprobados de sesión y la planificación editorial de
Academy responden a contratos distintos. La comparación local usa los mismos
títulos y puntos, plantilla base, formato, idioma y apariencia, con entrada manual
en Academy para aislar el efecto de la composición de las diapositivas.
