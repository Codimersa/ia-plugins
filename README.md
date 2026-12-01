# Plugins de Claude Code de Codimersa

Marketplace interno con el plugin **`ai-flow`**: el flujo de entrega asistido por IA. El PO/PM convierte una idea en historias de Azure Boards con BMAD; el dev implementa cada historia con TDD (Superpowers o Spec Kit) y abre el PR en GitHub; el PO prueba y cierra.

## Instalación (una vez por persona)

Necesitas [Claude Code](https://claude.com/claude-code) (app de escritorio o terminal), acceso de lectura a este repo y `gh auth login` hecho.

```
/plugin marketplace add codimersa/ia-plugins
/plugin install ai-flow@codimersa
```

Reinicia Claude Code. El plugin trae el MCP de Azure DevOps (organización `codimersa`): la primera vez que se usa abre el inicio de sesión de Microsoft en el navegador. Entra con tu cuenta **de trabajo**.

Si el repo en el que trabajas ya corrió `/ai-flow:setup`, Claude Code te ofrece instalar todo al abrirlo.

## Qué usa cada rol

| Rol | Comando | Qué hace |
|---|---|---|
| Tech lead (una vez por repo) | `/ai-flow:setup` | Crea `.claude/ai-flow.json`, prepara BMAD, el check de GitHub, el contrato de historias y la plantilla de reglas. Dice qué falta. |
| PO / PM | `/ai-flow:create-epic <idea o página de la Wiki>` | Idea → PRD → diseño → arquitectura → historias, con tu aprobación en cada etapa. Publica los documentos en la Wiki y las historias en Boards como borrador. |
| PO | *(en Boards)* | Revisa cada historia y la pasa a **To-Do**. Al final la prueba y la pasa a **Done**. Solo el PO hace estos dos pasos. |
| Dev | `/ai-flow:take-task <id>` | Toma la historia, crea el plan (lo apruebas), las Tasks y la rama, implementa con TDD y abre el PR con `AB#<id>`. Crea una Task por criterio de aceptación. Después del merge, `/ai-flow:sync` la pasa a **Ready for testing**. |
| Dev | `/ai-flow:take-task <id de un Bug>` | Igual que una historia, pero empieza por un test que reproduce el fallo. El Bug debe tener pasos para reproducir, resultado esperado y resultado actual. |
| Dev | `/ai-flow:sync` | Después de un merge: busca tus historias y bugs en progreso cuyo PR ya está mergeado y los pasa todos a **Ready for testing**, con un comentario para el PO. |
| Dev | `/ai-flow:setup spec-kit` o `superpowers` | Cambia la herramienta de desarrollo (para el equipo o solo para ti). |

El flujo completo y la configuración del tablero: [`docs/azure-boards-github-setup.md`](docs/azure-boards-github-setup.md).

## Actualizar

```
/plugin marketplace update codimersa
```

Luego reinicia Claude Code. Para ver la versión instalada: `/plugin`.

## Si algo falla

| Síntoma | Qué hacer |
|---|---|
| Las herramientas de Azure DevOps no responden o piden permisos | Reinicia Claude Code e inicia sesión con tu cuenta de trabajo. Las cuentas personales de Microsoft pueden fallar. |
| "El estado X no existe" al mover una historia | El tablero no tiene los estados del flujo o cambiaron de nombre. Corre `/ai-flow:setup` para volver a detectarlos. |
| Boards rechaza pasar a To-Do o Done | Es intencional: solo el grupo `Product Owners` puede. |
| Claude dice "ai-flow guard: …" y no hace el cambio | Es intencional: el plugin no deja que el agente pase una historia a To-Do o Done, ni que escriba `Fixes AB#`. El PO mueve la historia en Boards. |
| El check `ai-flow-checks` falla en el PR | Falta `AB#<id>` en el título o descripción, o hay un `Fixes AB#` en el PR o en un commit. Usa solo `AB#<id>`. |
| No aparece `/ai-flow:...` | Revisa que el plugin esté instalado y habilitado en `/plugin` y reinicia. |

## Mantener el plugin

- Cambios por PR, con revisión. Cada cambio se anota en [`CHANGELOG.md`](CHANGELOG.md) (primero bajo *Unreleased*).
- Cada cambio sube la versión en `plugins/ai-flow/.claude-plugin/plugin.json` y en `.claude-plugin/marketplace.json` (las dos iguales).
- Valida antes de hacer merge: `claude plugin validate .`
- Al publicar una versión: mueve *Unreleased* a la versión nueva en el CHANGELOG, haz commit y crea el tag `ai-flow-v<versión>`.
- Las skills dependen de los nombres de los agentes de BMAD (`bmad-agent-po`, `bmad-agent-pm`, …) y de Superpowers. Probado con BMAD 7.1.0. Si actualizan BMAD, prueben `create-epic` antes de publicar.
- El contenido del plugin (skills, plantillas) está en inglés; los agentes hablan con el usuario en su idioma.
