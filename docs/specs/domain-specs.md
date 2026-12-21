# Domain specs (reglas puras declarativas)

Las **domain specs** describen el comportamiento de funciones/clases puras como
datos YAML. Un harness genérico las carga, valida y ejecuta como casos de pytest,
y un gate obliga a que toda la API declarada de `src/backend/app/domain/` tenga
cobertura declarativa.

No son feature specs ni el contrato OpenAPI: ver [Diferencia con otros specs](#diferencia-con-otros-specs).

## Formato

Cada archivo `src/backend/specs/domain/**/*.spec.yaml` (o
`src/frontend/specs/**/*.spec.yaml` en el frontend) tiene un único `target`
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
| `target` | sí | `modulo:simbolo` (identificadores con puntos, p. ej. `app.domain.money:format_money`); en frontend `src/path/module.ts:export` (puede ser una ruta de miembro, p. ej. `expenseQueryKeys.list`) |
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
| `raises` | uno de los dos | nombre de excepción (`ValueError` o `modulo.Clase`); en frontend también acepta mensaje exacto: `ErrorName: message` |

- Exactamente uno de `expect` o `raises` por caso.
- Campos desconocidos a nivel raíz o de caso se rechazan para atrapar errores de tipeo.
- Un archivo cubre un solo target; un módulo con varias funciones usa varios archivos
  (por ejemplo `money.spec.yaml` para `format_money` y `money-totals.spec.yaml` para
  `format_totals`).
- En frontend, YAML no tiene `undefined`: se escribe `!undefined` (tag escalar) tanto en
  `expect` como dentro de `args`/`kwargs`. `null` sigue siendo `null` de JS.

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

## Ejemplo frontend

Las funciones puras del frontend usan el mismo YAML bajo `src/frontend/specs/`:

```yaml
version: 1
target: src/utils/money.ts:formatMoney
kind: function
invariants: [deterministic]
cases:
  - name: "formats pesos with local symbol and separators"
    args: [30000, "ARS"]
    expect: "$ 30.000,00"
  - name: "rejects a bad optional value"
    args: [1500, null]
    expect: "$ 1.500,00"
```

El target es el módulo TypeScript relativo a `src/frontend/` y la exportación; después
de los dos puntos se admite una ruta de miembro (`expenseQueryKeys.list`). El harness
vive en `src/frontend/src/specs/`:

- `loader.ts` valida el schema estricto (campos desconocidos, `expect` xor `raises`,
  nombres únicos, invariantes del catálogo, target `src/.../*.ts:export`).
- `runner.ts` importa el módulo TS, resuelve la exportación y ejecuta cada caso. Los
  valores se comparan con `toEqual` (objetos/arrays incluidos); `raises` acepta el
  nombre del error (`RangeError`) o nombre + mensaje exacto (`RangeError: negative`).
- `invariants.ts` es el catálogo de invariantes del frontend.
- `domainSpecs.test.ts` descubre `specs/**/*.spec.yaml` y expone cada caso como un `it`
  legible (las specs inválidas aparecen como `invalid-spec`).

Como TypeScript no tiene argumentos con nombre, `kwargs` no vacío se adapta pasándose
como un único objeto adicional al final de la lista posicional: `target(...args, kwargs)`.
Las funciones que reciben un objeto de opciones pueden usar `args: []` y
`kwargs: {...}`, o simplemente pasar el objeto en `args`.

## Catálogo de invariantes

Los invariantes se ejecutan después del caso, con el mismo target y los mismos
argumentos:

| Invariante | Qué verifica |
|---|---|
| `deterministic` | Llamar al target dos veces con las mismas entradas devuelve el mismo valor, o lanza la misma excepción (tipo y mensaje) |

Un invariante desconocido hace fallar la carga de la spec con un mensaje que lista
los invariantes disponibles. Para agregar uno nuevo, se registra en el catálogo
(`src/backend/tests/spec_support/invariants.py` en backend,
`src/frontend/src/specs/invariants.ts` en frontend) con su descripción y su chequeo, y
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

Frontend (comportamiento puro; tests imperativos de Date/storage/DOM/QueryClient
quedan en `src/utils/*.test.ts`):

```bash
cd src/frontend
npx vitest run src/specs
node ../../scripts/spec_gate_frontend.mjs   # exit 0 si todo está cubierto
```

El gate `scripts/spec_gate_frontend.mjs`:

1. Carga cada `src/frontend/specs/**/*.spec.yaml` con el mismo `loader.ts` (schema
   estricto, campos desconocidos, `expect`/`raises`, invariantes).
2. Verifica que cada `target` apunte a un módulo `.ts`/`.tsx` existente dentro de
   `src/frontend/`, lo importa y confirma que la exportación (o ruta de miembro) exista
   y sea callable.
3. Comprueba que cada target del registro `PURE_MODULE_TARGETS` del script tenga al
   menos una spec; los helpers con efectos secundarios o dependientes del entorno no
   se registran y siguen en tests imperativos.

`scripts/verify.sh` corre el gate del frontend después de los unit tests.

## Ownership

- El harness (`src/backend/tests/spec_support/`,
  `src/backend/tests/test_domain_specs.py`, `src/frontend/src/specs/`), los gates
  (`src/backend/scripts/spec_gate.py`, `scripts/validate_architecture.py`,
  `scripts/validate_file_size.py`, `scripts/spec_gate_frontend.mjs`) y las specs
  viven en este repo. Los tests de Date/storage/DOM/QueryClient del frontend siguen
  siendo Vitest imperativos.
- Cualquier persona que cambie una regla pura agrega o actualiza casos/invariantes en
  su propio PR; no hay un equipo central que escriba los tests por vos.
- Los cambios al harness o al catálogo de invariantes son cambios genéricos y se
  revisan una sola vez para todas las specs.

## Diferencia con otros specs

| Artefacto | Dónde | Qué describe | Quién lo ejecuta |
|---|---|---|---|
| Domain spec | `src/backend/specs/domain/*.spec.yaml`, `src/frontend/specs/**/*.spec.yaml` | Casos entrada/salida e invariantes ejecutables de funciones/clases puras | `tests/test_domain_specs.py` + `spec_gate.py`; `src/specs/domainSpecs.test.ts` + `scripts/spec_gate_frontend.mjs` |
| Feature spec | `docs/specs/features/*.spec.yaml` | Requisitos de producto, alcance, endpoints, estado (`implemented`/`in-progress`) y referencias | `scripts/validate_docs.py` (matriz documental) |
| OpenAPI curado | `docs/specs/openapi.yaml` | Contrato HTTP de la API | `tests/test_openapi_contract.py` |

Las domain specs no reemplazan tests de integración/UI: routers, DB, auth, bots y
componentes React siguen con tests de comportamiento (pytest/Vitest/Playwright).
