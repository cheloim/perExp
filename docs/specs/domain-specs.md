# Domain specs (reglas puras declarativas)

Las **domain specs** describen el comportamiento de funciones/clases puras como
datos YAML. Un harness genérico las carga, valida y ejecuta como casos de pytest,
y un gate obliga a que toda la API declarada de `src/backend/app/domain/` tenga
cobertura declarativa.

No son feature specs ni el contrato OpenAPI: ver [Diferencia con otros specs](#diferencia-con-otros-specs).

## Formato

Cada archivo `src/backend/specs/domain/**/*.spec.yaml` tiene un único `target`
(una función o clase) y este schema:

```yaml
version: 1
target: app.domain.money:format_money
kind: function
invariants: [deterministic]
cases:
  - name: "formats pesos with local symbol and separators"
    args: [30000, "ARS"]
    expect: "$ 30.000,00"
  - name: "rejects an unsupported input"
    args: ["x"]
    kwargs: {strict: true}
    raises: ValueError
```

Campos:

| Campo | Obligatorio | Reglas |
|---|---|---|
| `version` | sí | `1` |
| `target` | sí | `modulo:simbolo` (identificadores con puntos, p. ej. `app.domain.money:format_money`) |
| `kind` | sí | `function` (único tipo soportado hoy) |
| `cases` | sí | lista no vacía de casos |
| `invariants` | no | lista de nombres del catálogo; default `[]` |

Cada caso:

| Campo | Obligatorio | Reglas |
|---|---|---|
| `name` | sí | string no vacío, único dentro del archivo |
| `args` | no | lista de argumentos posicionales; default `[]` |
| `kwargs` | no | mapa de argumentos con nombre; default `{}` |
| `expect` | uno de los dos | valor esperado de retorno (puede ser `null`) |
| `raises` | uno de los dos | nombre de excepción (`ValueError` o `modulo.Clase`) |

- Exactamente uno de `expect` o `raises` por caso.
- Campos desconocidos a nivel raíz o de caso se rechazan para atrapar errores de tipeo.
- Un archivo cubre un solo target; un módulo con varias funciones usa varios archivos
  (por ejemplo `money.spec.yaml` para `format_money` y `money-totals.spec.yaml` para
  `format_totals`).

## Ejemplo backend

`src/backend/app/domain/money.py`:

```python
__all__ = ["format_money", "format_totals"]

def format_money(amount: float, currency: str | None = None) -> str:
    ...
```

`src/backend/specs/domain/money.spec.yaml`:

```yaml
version: 1
target: app.domain.money:format_money
kind: function
invariants: [deterministic]
cases:
  - name: "formats pesos with local symbol and separators"
    args: [30000, "ARS"]
    expect: "$ 30.000,00"
  - name: "treats a null currency as pesos"
    args: [1500, null]
    expect: "$ 1.500,00"
```

## Ejemplo frontend (previsto)

Cuando se agregue el runner Vitest, las funciones puras del frontend usarán el mismo
YAML bajo `src/frontend/specs/` (hoy no existe runner de frontend):

```yaml
version: 1
target: src/utils/money.ts:formatMoney
kind: function
invariants: [deterministic]
cases:
  - name: "formats pesos with local symbol and separators"
    args: [30000, "ARS"]
    expect: "$ 30.000,00"
```

El target del frontend será el módulo TypeScript y la función exportada; el formato
de casos e invariantes es el mismo.

## Catálogo de invariantes

Los invariantes se ejecutan después del caso, con el mismo target y los mismos
argumentos:

| Invariante | Qué verifica |
|---|---|
| `deterministic` | Llamar al target dos veces con las mismas entradas devuelve el mismo valor, o lanza la misma excepción (tipo y mensaje) |

Un invariante desconocido hace fallar la carga de la spec con un mensaje que lista
los invariantes disponibles. Para agregar uno nuevo, se registra en el catálogo
(`src/backend/tests/spec_support/invariants.py`) con su descripción y su chequeo, y
se documenta acá.

## Cómo se ejecuta y se gatea

Loop interno (mismos requisitos de entorno que el resto del backend):

```bash
cd src/backend
pytest tests/test_domain_specs.py
```

Cada caso del YAML aparece como un test parametrizado con id legible
(`money::format_money::formats pesos ...`). Las specs inválidas se reportan como un
caso `invalid-spec` con el error concreto.

Gate de declaración:

```bash
cd src/backend
python scripts/spec_gate.py          # exit 0 si todo está cubierto
```

El gate:

1. Escanea `src/backend/app/domain/**/*.py`; ignora `_*.py` y `__init__.py` salvo
   que declaren un `__all__` no vacío.
2. Exige que cada módulo público declare su API con un `__all__` literal de strings.
3. Rechaza imports fuera de stdlib/Pydantic/`app.domain` (nada de `fastapi`,
   `sqlalchemy`, `httpx`, `app.models`, `app.routers`, etc.).
4. Importa cada módulo y verifica que cada símbolo de `__all__` sea importable.
5. Lee todos los `target` de `src/backend/specs/domain/**/*.spec.yaml`, verifica que
   cada target exista (módulo y símbolo) y falla si alguna función/clase declarada en
   `__all__` no tiene al menos un target.

`scripts/verify.sh` corre el gate después de tests/coverage, y el job `backend` de
`.github/workflows/ci.yml` lo ejecuta como paso propio. Un PR con lógica de dominio
sin spec no pasa CI.

## Ownership

- El harness (`src/backend/tests/spec_support/`, `src/backend/tests/test_domain_specs.py`),
  el gate (`src/backend/scripts/spec_gate.py`) y las specs viven en este repo.
- Cualquier persona que cambie una regla pura agrega o actualiza casos/invariantes en
  su propio PR; no hay un equipo central que escriba los tests por vos.
- Los cambios al harness o al catálogo de invariantes son cambios genéricos y se
  revisan una sola vez para todas las specs.

## Diferencia con otros specs

| Artefacto | Dónde | Qué describe | Quién lo ejecuta |
|---|---|---|---|
| Domain spec | `src/backend/specs/domain/*.spec.yaml` (frontend futuro: `src/frontend/specs/`) | Casos entrada/salida e invariantes ejecutables de funciones/clases puras | `tests/test_domain_specs.py` + `spec_gate.py` |
| Feature spec | `docs/specs/features/*.spec.yaml` | Requisitos de producto, alcance, endpoints, estado (`implemented`/`in-progress`) y referencias | `scripts/validate_docs.py` (matriz documental) |
| OpenAPI curado | `docs/specs/openapi.yaml` | Contrato HTTP de la API | `tests/test_openapi_contract.py` |

Las domain specs no reemplazan tests de integración/UI: routers, DB, auth, bots y
componentes React siguen con tests de comportamiento (pytest/Vitest/Playwright).
