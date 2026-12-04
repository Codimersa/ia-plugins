# Plugins de Claude Code de Codimersa

Marketplace interno con el plugin **`ai-flow`**: el flujo de entrega asistido por IA. El PO/PM convierte una idea en historias de Azure Boards con BMAD; el dev implementa cada historia con TDD (Superpowers o Spec Kit) y abre el PR en GitHub; el PO prueba y cierra.

## Instalación (una vez por persona)

Necesitas [Claude Code](https://claude.com/claude-code) (app de escritorio o terminal), acceso de lectura a este repo y `gh auth login` hecho.

```
/plugin marketplace add codimersa/ia-plugins
/plugin install ai-flow@codimersa
```

Reinicia Claude Code. El plugin trae el MCP de Azure DevOps (organización `codimersa`): la primera vez que se usa abre el inicio de sesión de Microsoft en el navegador. Entra con tu cuenta **de trabajo**.

Funciona en macOS, Windows y Linux; solo necesita Node 20 o más.

**Para que no pida iniciar sesión cada vez:** instala el [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) y corre `az login --allow-no-subscriptions` una vez con tu cuenta de trabajo (con `az login` a secas la sesión no se guarda, porque nuestras cuentas no tienen suscripciones de Azure). Si el plugin encuentra esa sesión, la usa y no abre el navegador; si no, entra por el navegador como siempre. En un Linux sin pantalla (SSH, contenedor) la sesión del Azure CLI es la única opción. Para elegir tú la forma de entrar, define `AI_FLOW_ADO_AUTH` (`interactive`, `azcli`, `env`, `envvar` o `pat`) antes de abrir Claude Code.

Si el repo en el que trabajas ya corrió `/ai-flow:setup`, Claude Code te ofrece instalar todo al abrirlo.

## Preparar un repo desde la terminal

El CLI `codimersa-ia` prepara un repo sin abrir Claude Code. No hay que instalarlo: se ejecuta con `npx` (necesita Node 20 o más y acceso a este repo).

**Repo nuevo**, con los archivos del flujo y el primer commit:

```
npx github:Codimersa/ia-plugins new servicio-pagos
```

Con `--github` crea además el repo privado en la organización y lo sube.

**Repo que ya existe.** Lo analiza y le agrega el flujo:

```
npx github:Codimersa/ia-plugins adopt . --dry-run
```

Muestra qué encontró (lenguaje, framework, comandos de pruebas, lint y build, migraciones, CI, ADRs) y qué archivos escribiría. Sin `--dry-run` los escribe y deja las reglas de ingeniería con esos datos ya puestos; lo demás queda como `TODO` para el equipo. Nunca reemplaza un archivo que ya existe ni hace commit: los cambios quedan para que los revises.

En los dos casos, el último paso es abrir el repo en Claude Code y correr `/ai-flow:setup`, que lee el tablero de Azure y completa el proyecto, los estados y la Wiki. El CLI no puede leer Azure.

Opciones: `npx github:Codimersa/ia-plugins help`.

## Qué usa cada rol

| Rol | Comando | Qué hace |
|---|---|---|
| Todos (una vez por persona) | `/ai-flow:setup` | Pregunta tu rol (PO/PM, dev o tech lead) y revisa solo lo que ese rol necesita en tu máquina, con el paso exacto para lo que falte. A un PO no le pide GitHub ni herramientas de desarrollo; a un dev no le pide BMAD. Recuerda el rol; se cambia con `/ai-flow:setup po`, `dev` o `lead`. |
| Tech lead (una vez por repo) | `/ai-flow:setup lead` | Además prepara el repo: crea `.claude/ai-flow.json`, BMAD, el check de GitHub, el contrato de historias y la plantilla de reglas. Dice qué falta. |
| PO / PM | `/ai-flow:context` | Trae el contexto del proyecto desde la Wiki a una copia local de solo lectura: la página de contexto (glosario, restricciones, decisiones), las ideas y los documentos de las épicas. Dice qué cambió desde la última vez. La copia local necesita la sesión del Azure CLI (`az login --allow-no-subscriptions`); sin ella, lee la Wiki directamente y no guarda copia. Con `write` te ayuda a escribir la página de contexto. La Wiki manda; nada se sincroniza de vuelta. |
| PO / PM | `/ai-flow:idea [título]` | Guarda una idea en la Wiki aunque no esté terminada: lo que se sabe y una lista de lo que falta definir. Después la retomas, tú u otra persona, y cuando no queda nada pendiente pasa a lista para `create-epic`. No crea nada en Boards. |
| PO / PM | `/ai-flow:create-epic <idea o página de la Wiki>` | Idea → PRD → diseño → arquitectura → historias, con tu aprobación en cada etapa. Publica los documentos en la Wiki y las historias en Boards como borrador. |
| PO | `/ai-flow:assign <id> [persona]` | Libera una historia a los devs sin abrir Boards: la revisa contra el contrato, la pasa a **To-Do** y se la asigna a una persona, con tu "sí". Solo funciona en la máquina de quien configuró el rol PO (`/ai-flow:setup po`); en cualquier otra el candado lo bloquea. |
| PO | *(en Boards)* | También puede pasar la historia a **To-Do** aquí. Al final la prueba y la pasa a **Done**, y eso solo se hace en Boards. Solo el PO hace estos dos pasos. |
| Dev | `/ai-flow:take-task <id>` | Toma la historia, crea el plan (lo apruebas), las Tasks y la rama, implementa con TDD y abre el PR con `AB#<id>`. Crea una Task por criterio de aceptación. Después del merge, `/ai-flow:sync` la pasa a **Ready for testing**. |
| Dev | `/ai-flow:take-task <id de un Bug>` | Igual que una historia, pero empieza por un test que reproduce el fallo. El Bug debe tener pasos para reproducir, resultado esperado y resultado actual. |
| Dev | `/ai-flow:sync` | Después de un merge: busca tus historias y bugs en progreso cuyo PR ya está mergeado y los pasa todos a **Ready for testing**, con un comentario para el PO. |
| Dev | `/ai-flow:setup spec-kit` o `superpowers` | Cambia la herramienta de desarrollo (para el equipo o solo para ti). |
| Dev o tech lead | `/ai-flow:check-docs` | Diagnostica si `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` y el README siguen describiendo el proyecto como es hoy (comandos, rutas, versiones, estructura) y si no se contradicen entre sí. Muestra cada fallo con su evidencia y corrige solo lo que apruebes. Sirve en cualquier repo. |

## El flujo

```mermaid
flowchart TD
    subgraph PO["PO / PM"]
        A["Escribe la idea<br/>Wiki: /Ideas"]
        B["/ai-flow:create-epic<br/>BMAD: PRD, diseño, arquitectura, historias"]
        C{"¿Aprueba<br/>cada etapa?"}
        D["Documentos en Wiki: /Epicas<br/>Historias en Boards: Draft"]
        BUG["Reporta un Bug en Boards<br/>pasos, esperado, actual"]
        E{"¿Historia o bug<br/>listo?"}
        N{"¿Pasa la prueba?"}
        O(["Done"])
    end

    subgraph DEV["Dev"]
        F["/ai-flow:take-task id<br/>Plan"]
        R["Bug: test que<br/>reproduce el fallo"]
        G{"¿Aprueba<br/>el plan?"}
        H["Tasks + rama feature/ o fix/<br/>Boards: In Progress"]
        I["TDD: test que falla, código, commit AB#id"]
        J["Pull request con AB#id<br/>Checks + revisión humana"]
        K{"¿Aprobado?"}
        L["Merge a main"]
        M["/ai-flow:sync<br/>Boards: Ready for testing"]
        X["Blocked<br/>con comentario"]
    end

    A --> B --> C
    C -- "No, corregir" --> B
    C -- "Sí" --> D --> E
    BUG --> E
    E -- "No, corregir en Boards" --> E
    E -- "Sí: To-Do" --> F
    F -- "Historia" --> G
    F -- "Bug" --> R --> G
    G -- "No" --> F
    G -- "Sí" --> H --> I --> J --> K
    I -. "algo externo lo frena" .-> X
    X -. "se resuelve" .-> I
    K -- "Cambios" --> I
    K -- "Sí" --> L --> M --> N
    N -- "No: vuelve a In Progress" --> I
    N -- "Sí" --> O
```

Los rombos son decisiones de una persona: nada avanza sin ellas. Solo el PO pasa una historia o un bug a **To-Do** y a **Done**. Un bug no pasa por BMAD: el PO lo reporta en Boards y sigue el mismo camino desde To-Do.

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
| Claude dice "ai-flow guard: run the tests before opening the pull request" | El repo define `testCommand` en `.claude/ai-flow.json` y las pruebas no han pasado sobre el código actual. Claude debe correr ese comando solo, sin `\|\| true` ni pipes. Si cambia un archivo después, hay que correrlo otra vez. |
| Claude dice "ai-flow guard: … but the board shows …" | El tablero no aceptó el cambio de estado (una regla del proceso o alguien lo movió). Revisa el work item en Boards. |
| El check `ai-flow-checks` falla en el PR | Falta `AB#<id>` en el título o descripción, o hay un `Fixes AB#` en el PR o en un commit. Usa solo `AB#<id>`. |
| No aparece `/ai-flow:...` | Revisa que el plugin esté instalado y habilitado en `/plugin` y reinicia. |

## Mantener el plugin

- Cambios por PR, con revisión. Cada cambio se anota en [`CHANGELOG.md`](CHANGELOG.md) (primero bajo *Unreleased*).
- Cada cambio sube la versión en `plugins/ai-flow/.claude-plugin/plugin.json`, en `.claude-plugin/marketplace.json` y en `package.json` (las tres iguales).
- Valida antes de hacer merge: `claude plugin validate .` y `npm test` (pruebas del CLI y del hook de protección).
- Al publicar una versión: mueve *Unreleased* a la versión nueva en el CHANGELOG, haz commit y crea el tag `ai-flow-v<versión>`.
- El grafo del código es opcional y usa Graphify (`uv tool install graphifyy`, cada dev en su máquina). Probado con Graphify 0.9.108: `take-task` y `create-epic` usan los comandos `update`, `extract --code-only`, `query`, `affected`, `explain` y `god-nodes`. Si alguno cambia en una versión nueva, hay que ajustar esas dos skills.
- Las skills dependen de los nombres de los agentes de BMAD (`bmad-agent-po`, `bmad-agent-pm`, …) y de Superpowers. Probado con BMAD 7.1.0. Si actualizan BMAD, prueben `create-epic` antes de publicar.
- El contenido del plugin (skills, plantillas) está en inglés; los agentes hablan con el usuario en su idioma.
