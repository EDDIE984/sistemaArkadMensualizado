<!-- Diseño aprobado el 2026-12-02. Fuente de verdad del modelo: supabase/PLATAFORMA_SEGUROS_MODELO_ER.md, regla 20. -->

# Nuevo ramo: ASISTENCIA CELULAR

## Context

Kuantiq hoy solo opera el ramo VEHICULO. Se necesita un segundo ramo, **Asistencia Celular**, que se configure por canal y pase por los mismos módulos (cotización, orden de emisión, carga masiva, certificado, inspección, póliza, cobranza, pagos, cancelaciones, reportes). La diferencia de negocio: en vez de los 9 factores de riesgo, **cada producto tiene una sola tasa**. Se mantienen cargos mensuales, impuestos, depreciación anual, comisión del canal y nivelación.

Dos productos:

| Producto | Tasa mensual | Coberturas |
|---|---|---|
| 1. Cobertura cerrada | 0,48% | Las 11 de la captura |
| 2. Cobertura cerrada + desgravamen | 0,78% | Las 11 + Desgravamen |

### Decidido por el usuario
- 0,48 y 0,78 son **% mensual** sobre el valor asegurado del mes (0.0048 / 0.0078). El 0,78 se presentó como tasa total del Producto 2 (no 0,48 + 0,78) y no lo corrigió.
- Marca y modelo en **texto libre**; IMEI obligatorio de 15 dígitos en lugar de placa; color, estado nuevo/usado y valor asegurado.
- **Inspección con IA adaptada a celulares**.

### Definiciones mías (corregibles al revisar este plan)
1. **Cobertura cerrada** = paquete fijo: las coberturas se muestran con su condición, pero no se pueden desmarcar. El servidor también lo exige. En vehículos sigue igual que hoy.
2. La tasa del producto rige **todos los años** de vigencia (1 a 5); no usa `TASA_ANUAL_PRODUCTO`.
3. Cada fila de la captura es una cobertura literal, incluidas "Robo del equipo" y "Robo". "Desgravamen" queda sin condición: la captura no la trae y se edita en pantalla.
4. Celulares no usa uso, tipo de vehículo, año, nivel de riesgo ni "condiciones por pérdidas".
5. Disponible también en autogestión si la aseguradora crea el producto en el canal INDIVIDUAL, igual que vehículos.
6. "Vehículos emitidos" pasa a "Pólizas emitidas" en los resúmenes (ya cuenta pólizas).

### Fuera de alcance
Calculadora "Tradicional"; pantalla para que la aseguradora active ramos (hoy se hace por SQL, igual que vehículos); bloqueo de IMEI ya asegurado; reglas propias del desgravamen (edad, saldo de deuda). Los porcentajes de depreciación no vinieron: los carga la aseguradora; sin ellos el motor avisa y no cotiza.

## Approaches

- **A. Reutilizar `VEHICULO` como "bien asegurado" con `tipo_bien` (elegido).** Todos los módulos ya llegan al bien por `cotizacion.vehiculo_id`; siguen funcionando sin tocar sus joins. Costo: la tabla conserva un nombre que le queda corto; se documenta en el ER.
- **B. Tabla `EQUIPO_CELULAR` y `vehiculo_id` nullable.** Modelo más puro, pero hay `join vehiculo` internos en unos 10 archivos (pólizas, vencimientos, resúmenes, certificado): uno olvidado haría desaparecer celulares sin error.
- **C. Simular con la parametrización actual** (todos los riesgos con la misma tasa). Sin código, pero pide datos de auto y obliga a llenar 9 tablas por producto.

## Diseño

### 1. Documento fuente primero
`supabase/PLATAFORMA_SEGUROS_MODELO_ER.md`: ramo nuevo, columnas nuevas, variante de flujo (pasos 3 a 5), regla 20 "Asistencia Celular" y ajustes a las reglas 7, 16 y 18, §5 y §8.2. Guardar además este diseño en `docs/superpowers/specs/2026-12-02-asistencia-celular-design.md`.

### 2. Migración `supabase/migrations/20261202000000_asistencia_celular.sql`
Aditiva e idempotente; la aplica el usuario en el SQL Editor **antes** del despliegue.
- `ramo_base`: `ASISTENCIA_CELULAR`; vincularlo al plan ENTERPRISE en `plan_suscripcion_ramo` (PROFESIONAL ya usa sus 3 cupos).
- `producto.tasa_mensual numeric(8,6)` null, check `> 0 and <= 1`.
- `vehiculo`: `tipo_bien text not null default 'VEHICULO'` (`VEHICULO|CELULAR`), `imei text` (15 dígitos), `uso` nullable. Check: CELULAR exige imei; VEHICULO exige uso.
- `cotizacion.nivel_riesgo` nullable.
- `producto_cobertura.condicion text` (null = `cobertura_base.descripcion_generica`) y `cotizacion_cobertura.condicion_aplicada text` (snapshot, regla 9).
- Ampliar los CHECK de `inspeccion.carroceria` (`CELULAR`) y `inspeccion_foto.slot` (tomas de celular).
- Semilla de 12 `cobertura_base` con las condiciones de la captura.

Aparte, se entrega en el chat un SQL de activación con el RUC de la aseguradora como parámetro (`insert` en `aseguradora_ramo`), más consultas de verificación.

### 3. Motor — `lib/quotes/create-quote.ts`
- Extraer el cálculo mensual (hoy líneas 233-255) a una función pura `lib/quotes/amortization.ts`, sin cambiar la fórmula, para usarla en ambos ramos y probarla sin BD.
- La consulta del producto acepta ambos ramos y devuelve el ramo y `tasa_mensual`.
- CELULAR: omite los 8 factores, `tarifa_base` y `tasa_anual_producto`. Tasa anual = `tasa_mensual * 12`; `tasa_promedio` guarda ese valor anual (la columna conserva su significado) y la interfaz lo muestra ÷12 como "Tasa mensual". `nivel_riesgo = null`.
- `prima_neta_mes = valor_asegurado_mes * tasa_mensual`; impuestos, cargos, depreciación, comisión y nivelación usan el mismo código.
- Coberturas: exige exactamente todas las activas del producto; guarda `condicion_aplicada`.
- Insert, update y reutilización del bien filtran por `tipo_bien`. Al recalcular no se puede cambiar de ramo.

### 4. Configuración de la aseguradora
- `productos/[id]/page.tsx`: si el ramo es CELULAR muestra solo **Tasa del producto** (captura en %, 0,48 → 0.0048), **Impuestos y cargos**, **Depreciación** y **Coberturas**. `saveProduct` no permite cambiar el ramo de un producto con cotizaciones.
- **Panel Coberturas (nuevo, ambos ramos)**: hoy no existe pantalla y las coberturas se cargan por SQL; sin él un producto nuevo no podría cotizarse. Marca coberturas del catálogo, condición y orden. Acciones `saveProductRate` y `saveProductCoverages` en `app/actions/insurer.ts`, reutilizando `ownsProduct`, `revalidateProduct` y los componentes `Form`/`Field`/`Grid`.
- `productos/page.tsx`: nombre del ramo legible ("ASISTENCIA CELULAR").

### 5. Captura y edición de la orden
Nuevo `lib/quotes/branch.ts`: tipo `Branch`, etiquetas (bien, identificador) y validación Zod de datos por ramo, compartida por las acciones `quotes.ts`, `channel.ts` e `insurer.ts`.
- `lib/quotes/data.ts` y `types.ts`: producto con `branch`; bienes con `kind` e `imei`.
- `quote-wizard.tsx` y `order-editor.tsx`: el paso "Vehículo" cambia según el producto elegido y filtra los bienes registrados; coberturas bloqueadas en CELULAR; al editar solo se ofrecen productos del mismo ramo.
- Carga masiva (`bulk-orders.ts`, `schemas.ts`, `bulk-upload.tsx`): columnas según el ramo del producto (CELULAR sin tipo, uso, año ni placa; con IMEI), IMEI repetido en el archivo es error.

### 6. Certificado propio de Asistencia Celular
El ramo tiene **su propia plantilla de PDF**; el certificado de vehículos no cambia. Misma marca (logo, azul y turquesa), numeración `KX-AAAA-NNNNNN`, vista previa, envío por correo o WhatsApp y reenvío.

Así se vería (Producto 2; los datos son de ejemplo, celular de $800, 1 año y sin depreciación):

```
┌────────────────────────────────────────────────────────────────────────────┐
│ [LOGO KUANTIQ]                       CERTIFICADO DE ASISTENCIA CELULAR     │
│                                                    Nº KX-2026-000123       │
│                                            Emitido el 02/12/2026           │
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
│ Certificamos que el equipo celular descrito a continuación cuenta con las  │
│ coberturas indicadas, contratadas con [ASEGURADORA] mediante el producto   │
│ Cobertura Cerrada + Desgravamen.                                           │
│                                                                            │
│ ┌ DATOS DEL ASEGURADO ────────────┐ ┌ DATOS DEL EQUIPO ──────────────────┐ │
│ │ ASEGURADO      Nombre Apellido  │ │ EQUIPO           Samsung Galaxy S24│ │
│ │ CÉDULA / RUC   1700000000       │ │ IMEI             356789012345678   │ │
│ │ CORREO         cliente@correo   │ │ COLOR            Negro             │ │
│ │ TELÉFONO       0991234567       │ │ ESTADO           Nuevo             │ │
│ │ CIUDAD         Quito            │ │ VALOR ASEGURADO  $800,00           │ │
│ └─────────────────────────────────┘ └────────────────────────────────────┘ │
│ ┌ PRODUCTO ───────────────────────┐ ┌ VIGENCIA ──────────────────────────┐ │
│ │ ASEGURADORA    [Aseguradora]    │ │ INICIO           02/12/2026        │ │
│ │ PRODUCTO       Cob. Cerrada + D.│ │ FIN              01/12/2027        │ │
│ │ CANAL          [Canal]          │ │ PLAZO            1 año · 12 cuotas │ │
│ └─────────────────────────────────┘ └────────────────────────────────────┘ │
│ ┌ COBERTURAS ─────────────── CONDICIÓN ──────────────────────────────────┐ │
│ │ • Robo del equipo          Desde el inicio de vigencia, sin carencia   │ │
│ │ • Rotura de pantalla       Reparación con display incluido             │ │
│ │ • Daños por líquidos       Diagnóstico y reparación                    │ │
│ │ • Daños por arena          Limpieza y reparación de componentes        │ │
│ │ • Caídas e impactos        Reparación de daños parciales               │ │
│ │ • Abrasión                 Reparación de daños estéticos o             │ │
│ │                            funcionales, según evaluación               │ │
│ │ • Piezas defectuosas       Sustitución de componentes                  │ │
│ │ • Bloqueo de patrón        Asistencia técnica para recuperación de     │ │
│ │                            acceso                                      │ │
│ │ • Garantía de fábrica      Gestión, seguimiento y coordinación         │ │
│ │ • Daño total irreparable   Reposición del dispositivo                  │ │
│ │ • Robo                     Reposición por equipo equivalente o         │ │
│ │                            indemnización                               │ │
│ │ • Desgravamen              Incluida              ← solo Producto 2     │ │
│ └────────────────────────────────────────────────────────────────────────┘ │
│ ┌────────────────────────────────────────────────────────────────────────┐ │
│ │ CUOTA MENSUAL                                   TOTAL DE LA VIGENCIA   │ │
│ │ $8,04                                                        $96,48    │ │
│ │                                                12 cuotas mensuales     │ │
│ └────────────────────────────────────────────────────────────────────────┘ │
│ ────────────────────────────────────────────────────────────────────────── │
│ Documento generado electrónicamente; no requiere firma. La póliza será     │
│ emitida por la aseguradora conforme a sus condiciones…                     │
│ Nº KX-2026-000123                            Kuantiq · Tecnología confiable│
└────────────────────────────────────────────────────────────────────────────┘
```

- **Producto 1**: igual, con 11 coberturas, sin Desgravamen; cuota $5,17 y total $62,04 en el mismo ejemplo.
- **Coberturas**: tabla de dos columnas, Cobertura y Condición, como la captura y en su mismo orden. Reemplaza la columna "Valor" del certificado de vehículos. La condición sale de `condicion_aplicada`; si está vacía dice "Incluida". Las condiciones largas pasan a una segunda línea solo si no caben (a 9 pt, las de la captura caben en una).
- **No aparecen**: placa, uso, año, tasa ni nivel de riesgo. La comisión del canal sigue siendo interna.
- **Una sola página**: la plantilla actual no alcanza (22 pt por cobertura; 11-12 se montan sobre el pago y el pie). Con filas de 17 pt y bloques más compactos, 12 coberturas terminan unos 20 pt antes del pie. Si la aseguradora agrega más o alarga textos, la tabla continúa en una página 2, nunca encima del pie.
- **Correo y WhatsApp**: asunto "Tu certificado de asistencia celular Nº…", y equipo con IMEI en lugar de vehículo con placa.

Archivos: nueva plantilla `lib/certificates/pdf-celular.ts`; `pdf.ts` elige la plantilla según `tipo_bien` y comparte colores y helpers; `data.ts` agrega `kind`, `imei` y `condition`; `send.ts` ajusta los textos. `issue.ts` (numeración, bucket, vista previa, reenvío) no cambia de lógica.

### 7. Inspección
- `slots.ts`: `CELULAR` como carrocería sin selector, con 6 tomas: frente encendido, atrás, lateral izquierdo, lateral derecho, puerto de carga, pantalla con IMEI (`*#06#`).
- El servidor exige que la carrocería corresponda a `tipo_bien`.
- `inspeccion-workspace.tsx`: en CELULAR inicia directo; silueta propia en `silhouettes.tsx`.
- `analisis.ts`: prompt de perito de celulares; tipos y acciones limitados a los que aplican de la lista existente (sin cambios de CHECK en daños).
- La revisión de la aseguradora es la misma pantalla, con IMEI.

### 8. Emisión y consulta de pólizas con los dos ramos

**Sí se ven juntas.** Una aseguradora o un canal con pólizas de ambos ramos usa las mismas pantallas; cada registro lleva su etiqueta de ramo y muestra los datos que le corresponden (placa o IMEI). Un mismo cliente puede tener pólizas de los dos ramos y cada una es independiente: número, vigencia, cronograma, pagos y cancelación propios.

#### 8.1 Emisión (aseguradora → Pendientes de emisión)
Mismo proceso que vehículos: la aseguradora ingresa el número de póliza y emite. `emitPolicy` (`lib/policies/emit-policy.ts`) no depende del ramo y **no cambia**: valida que esté PENDIENTE, sin póliza previa, con comisión y cronograma completos; crea la póliza y las cuotas (años × 12). El número de póliza sigue siendo único en toda la plataforma, para ambos ramos. La inspección se muestra pero no bloquea la emisión, igual que hoy.

```
PENDIENTES DE EMISIÓN (2)
Ramo [Todos ▾]  Canal [Todos ▾]  Producto [Todos ▾]  Desde [ ]  Hasta [ ]  [Aplicar]
┌────────────────────────────────────────────────────────────────────────────┐
│ María Pérez   [ASISTENCIA CELULAR]            [Inspección aprobada]        │
│ Cobertura Cerrada + Desgravamen · Canal X     [Ver cálculo] [Editar]       │
│ Samsung Galaxy S24 · IMEI 356789012345678                                  │
│ $8,04 / mes · 12 cuotas · Inicio 02/12/2026                                │
│ Número de póliza [____________]  [Emitir póliza]                           │
├────────────────────────────────────────────────────────────────────────────┤
│ María Pérez   [VEHÍCULO]                      [Inspección pendiente]       │
│ Producto Auto · Canal X                       [Ver cálculo] [Editar]       │
│ Kia Sportage 2022 · Placa PBA1234                                          │
│ $101,77 / mes · 48 cuotas · Inicio 02/12/2026                              │
│ Número de póliza [____________]  [Emitir póliza]                           │
└────────────────────────────────────────────────────────────────────────────┘
```
El bien (marca, modelo, placa o IMEI) es nuevo en la tarjeta: hoy solo muestra el producto. En la misma pantalla, la lista "Pólizas emitidas" se busca también por IMEI, y ella y "Cotizaciones" muestran el ramo. "Ver cálculo" de un celular muestra la tasa mensual y no el nivel de riesgo; "Editar y recalcular" usa el formulario de celular.

#### 8.2 Consulta (aseguradora → Pólizas emitidas)
```
Ramo [Todos ▾]  Canal [Todos ▾]  Productos [Todos ▾]  Emisión [desde][hasta]
Estado [Todas ▾]  Buscar [Cliente, cédula, placa, IMEI, póliza]   [Aplicar]
┌────────────────────────────────────────────────────────────────────────────┐
│ María Pérez  1700000000     [ASISTENCIA CELULAR] [Póliza AC-0001 VIGENTE]  │
│ EQUIPO Samsung Galaxy S24   IMEI 356789012345678                           │
│ PRODUCTO Cob. Cerrada + D.  CANAL X   CUOTAS PAGADAS 1 de 12   $8,04/mes   │
├────────────────────────────────────────────────────────────────────────────┤
│ María Pérez  1700000000     [VEHÍCULO]           [Póliza V-0045 VIGENTE]   │
│ VEHÍCULO Kia Sportage 2022  PLACA PBA1234                                  │
│ PRODUCTO Producto Auto      CANAL X   CUOTAS PAGADAS 3 de 48  $101,77/mes  │
└────────────────────────────────────────────────────────────────────────────┘
```
Los indicadores de arriba (pólizas, vigentes, canceladas, monto pagado, con cuotas vencidas) suman lo que muestra el filtro: ambos ramos con "Todos", uno solo al elegirlo.

**Detalle de una póliza de celular** (misma pantalla, aseguradora y canal, `order-detail-view.tsx`): tarjeta **Equipo** (marca, modelo, IMEI, color, estado, valor asegurado) en lugar de Vehículo; sin nivel de riesgo; **coberturas con su condición**; certificado, cronograma y pagos igual. La de vehículo se ve como hoy.

#### 8.3 Dónde se consulta cada ramo

| Pantalla | Con los dos ramos |
|---|---|
| Aseguradora: Pendientes de emisión, Pólizas, Vencimientos, Pagos, Resumen | Todos los ramos por defecto; **filtro Ramo**; búsqueda por IMEI donde hoy se busca por placa |
| Canal: Órdenes de Emisión y Clientes | Se buscan juntos por cliente, cédula, placa, IMEI o nombre del ramo; etiqueta de ramo en cada tarjeta |
| Canal: Pagos | Juntos; etiqueta de ramo y "Placa / IMEI"; se separan con el filtro de productos que ya existe |
| Canal: Cancelaciones | Individual y Excel, por placa o IMEI |
| Canal: Resumen | Totales de ambos ramos; detalle por producto, con su ramo |
| Cliente: Mi cuenta | Sus cotizaciones de ambos ramos, cada una con sus datos |
| Excel (pólizas, vencimientos, pagos, resumen) | Una sola hoja con columnas **Ramo** e **IMEI**; para descargar un solo ramo se usa el filtro. En celulares quedan vacías año, placa, uso y nivel de riesgo |

La columna de tasa del Excel de pólizas se mantiene anual en ambos ramos y se rotula "Tasa anual promedio" para no mezclar unidades (celular 0,48% mensual = 5,76%).

#### 8.4 Cómo se implementa el filtro Ramo
- `resolveInsurerSummaryScope` (`lib/insurer/summary-scope.ts`) recibe `ramo` y lo traduce a ids de producto: si se eligió un ramo sin productos concretos, `scope.productIds` = **todos** los del ramo, incluidos los inactivos (que pueden tener pólizas); si no hay ninguno, un UUID imposible, porque la lista vacía significa "todos". Así no se toca el SQL de pólizas, vencimientos, pagos, cobranzas ni resúmenes.
- El ramo no se deduce del nombre: sale de `producto → ramo_base`. La etiqueta de cada fila sale de `vehiculo.tipo_bien`.
- Selector en `summary-scope-filter.tsx` y `pending-emission-filters.tsx`; solo aparece si la aseguradora tiene productos de más de un ramo. Cambiar de ramo descarta los productos que no apliquen, como ya hace el canal.
- El ramo se conserva en paginación, "volver" y descargas (`policiesQuery`, `paymentsQuery`, `expirationsQuery`).
- **Conciliar "todos los del filtro"** en Pagos (`reconcilePayments`) recibe también el ramo: si no, conciliaría pagos del otro ramo que no están en pantalla. `insurerPaymentFiltersSchema` lo incluye.
- Componente único `components/policy/branch-pill.tsx` para la etiqueta.

### 9. Resto de módulos (patrón repetido)
Donde se muestra o busca placa: `coalesce(v.imei, v.placa)`, etiqueta "Placa / IMEI" y "Vehículo" → etiqueta según `tipo_bien`. Donde se muestra `nivel_riesgo`: ocultarlo si es null. Donde se listan coberturas: mostrar `condicion_aplicada`.
Representativos: `lib/channel/order-search.ts`, `lib/insurer/{policies,expirations,payments}.ts`, `lib/channel/summary.ts`, `lib/policies/{order-detail,cancel-policy}.ts`, `components/policy/order-detail-view.tsx`, `mi-cuenta/cotizaciones/[id]/page.tsx`, los `descargar/route.ts`.
- Cancelación por Excel: columna "Placa / IMEI"; se sigue aceptando el encabezado "Placa" de plantillas ya descargadas.
- `lib/soporte/conocimiento.ts`: documentar el ramo. `docs/PENDIENTES.md`: prueba de punta a punta y condición de Desgravamen.

## Orden de ejecución
1. ER y spec → 2. migración → 3. amortización pura con pruebas → 4. motor → 5. configuración → 6. captura, edición y carga masiva → 7. certificado → 8. inspección → 9. emisión y consultas con ambos ramos → 10. resto de módulos → 11. verificación.
Antes de escribir código Next, leer la guía pertinente en `node_modules/next/dist/docs/` (AGENTS.md). Trabajar en una rama; commit o push solo si el usuario lo pide.

## Verificación
1. **Pruebas sin BD** (`tests/amortization.test.ts`, `npx tsx --tsconfig tests/tsconfig.json`):
   - Vehículo de referencia (ER §8, seed): cuota ≈ 101,768 en 48 meses y nivelación final 0. Garantiza que extraer la función no cambió vehículos.
   - Celular $800, 1 año, depreciación 0, cargos por defecto: **$5,17** (0,48%) y **$8,04** (0,78%).
   - Celular a 2 años con depreciación: el mes 13 parte del valor depreciado.
   - Validación de datos por ramo.
   - **Certificado**: generar los PDF de muestra del Producto 1 (11 coberturas) y Producto 2 (12), la vista previa con marca de agua y uno con textos largos (página 2). Revisarlos visualmente y **mostrárselos al usuario antes de seguir** con la inspección. El de vehículos debe verse igual que hoy.
2. `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, `npm run build`.
3. Revisar que no quede `v.placa` sin `coalesce` ni `nivel_riesgo` sin manejo de null (`git grep`).
4. **Con BD, a cargo del usuario** (Claude no ejecuta SQL en la base hosteada): aplicar migración y activación, enviar capturas de las consultas de verificación, y recorrer: crear los 2 productos → cotizar → certificado → inspección → emitir → pagar → cancelar → exportar. Repetir una orden de vehículo como regresión.
   **Ambos ramos a la vez**: un mismo cliente con una póliza de vehículo y una de celular. Comprobar que con "Todos" salen las dos en cada pantalla de 8.3; que cada ramo filtrado muestra solo la suya y los totales cuadran (vehículo + celular = todos); que se encuentra la de celular por IMEI y la de vehículo por placa; que "conciliar todos" filtrado por un ramo no toca el otro; que cancelar una no afecta a la otra; y que el Excel trae ambas con su ramo. Las pruebas `tests/*.real.test.ts` también las corre el usuario.
