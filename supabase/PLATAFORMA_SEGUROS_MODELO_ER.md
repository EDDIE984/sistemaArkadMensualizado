# Plataforma Multi-Aseguradora de Cotización ("Netflix de los Seguros")
## Modelo Entidad-Relación y especificación funcional

> Este documento es la fuente de verdad del negocio y del modelo de datos.
> Está pensado para pegarse en Claude Code (VS Code) y guiar el desarrollo
> **incremental** (NO se debe generar todo el proyecto de una sola vez — el
> desarrollo se irá indicando módulo por módulo).
>
> Complementa a `UNINOVA_NOW_spec_modelo_datos.md` (que trae el detalle línea
> por línea de las fórmulas del Excel original). Aquí esas mismas fórmulas se
> re-scopean para que cada aseguradora tenga su propia configuración.

---

## 1. Concepto del negocio

Plataforma tipo marketplace donde **varias aseguradoras (tenants)** configuran
sus propios productos de seguro **vehicular** y de **asistencia celular**
(regla 20). Cada aseguradora:

- Define sus **productos**, divididos en **canales** (ej. EMPRESAS / INDIVIDUAL,
  o canales adicionales que ella misma cree).
- Configura de forma **100% independiente**: coberturas, cláusulas, tasas de
  riesgo (por marca, ciudad, género, uso, monto, color, estado civil, edad),
  depreciación y tabla de pérdidas.
- Puede tener **productos distintos por ciudad**, o un producto único válido
  para todas las ciudades (bandera `aplica_todas_ciudades`).

**Dos tipos de actores se autentican en el sistema, de forma distinta:**

1. **Personal interno / aliados** (`USUARIO`): se provisiona en cascada —
   Sistemas (tú) crea el `ADMIN_ASEGURADORA` de cada aseguradora → ese admin
   crea las credenciales de sus `USUARIO_CANAL` (agentes/brokers).
2. **Clientes finales** (`CLIENTE`): se **autoregistran** en la plataforma
   (flujo inicial: tipo INDIVIDUAL) para poder solicitar cotizaciones
   directamente, sin depender de un canal. El registro comienza con nombre y
   correo en `REGISTRO_CLIENTE_PENDIENTE`; el correo se confirma mediante un
   token temporal de un solo uso y solo entonces el cliente define su
   contraseña y se crea `CLIENTE`. La identificación y el resto del perfil se
   completan después y son obligatorios antes de cotizar. El cliente **no
   pertenece a una aseguradora** — es de la plataforma y puede cotizar con
   varias.

La autenticación es propia de la aplicación: las contraseñas se almacenan
exclusivamente como hash Argon2id, los tokens de activación y sesión se guardan
hasheados, y las sesiones se transportan mediante cookies `HttpOnly`, `Secure`
en producción y `SameSite=Lax`. No se usa Supabase Auth.

**Flujo end-to-end:**
```
Cliente se registra / Agente de canal lo atiende
        ↓
Cotización (usa el motor de tarificación del producto elegido)
        ↓
Cliente ACEPTA la cotización
        ↓
Se emite PÓLIZA (entidad propia, separada de la cotización)
        ↓
Se genera TABLA_COBRANZA (cronograma de fechas/cuotas)
        ↓
Se registran PAGOS contra cada cuota (sin pasarela de pago por ahora)
```

---

## 2. Diagrama Entidad-Relación completo

```mermaid
erDiagram
    ASEGURADORA ||--o{ CANAL : define
    ASEGURADORA ||--o{ PRODUCTO : configura
    ASEGURADORA ||--o{ USUARIO : emplea
    ASEGURADORA ||--o{ ASEGURADORA_SUSCRIPCION : contrata
    ASEGURADORA ||--o{ ASEGURADORA_RAMO : activa

    PLAN_SUSCRIPCION ||--o{ ASEGURADORA_SUSCRIPCION : origina
    PLAN_SUSCRIPCION ||--o{ PLAN_SUSCRIPCION_RAMO : incluye
    RAMO_BASE ||--o{ PLAN_SUSCRIPCION_RAMO : referencia
    RAMO_BASE ||--o{ ASEGURADORA_RAMO : referencia
    ASEGURADORA_RAMO ||--o{ PRODUCTO : clasifica

    CANAL ||--o{ PRODUCTO : agrupa
    CANAL ||--o{ USUARIO : agrupa_agentes

    PRODUCTO ||--o{ PRODUCTO_CIUDAD : "restringe a (si no aplica todas)"
    PRODUCTO ||--o{ PRODUCTO_COBERTURA : ofrece
    PRODUCTO ||--o{ PRODUCTO_CLAUSULA : incluye
    PRODUCTO ||--o{ PRODUCTO_DEDUCIBLE : aplica
    COBERTURA_BASE ||--o{ PRODUCTO_COBERTURA : origina
    CLAUSULA_BASE ||--o{ PRODUCTO_CLAUSULA : origina
    DEDUCIBLE_BASE ||--o{ PRODUCTO_DEDUCIBLE : origina
    PRODUCTO_COBERTURA ||--o{ PRODUCTO_DEDUCIBLE : "especifico de (opcional)"
    PRODUCTO ||--o{ TIPO_VEHICULO : clasifica
    PRODUCTO ||--o{ RIESGO_MODELO : parametriza
    PRODUCTO ||--o{ RIESGO_CIUDAD : parametriza
    PRODUCTO ||--o{ RIESGO_GENERO : parametriza
    PRODUCTO ||--o{ RIESGO_USO : parametriza
    PRODUCTO ||--o{ RIESGO_MONTO_ASEGURADO : parametriza
    PRODUCTO ||--o{ RIESGO_COLOR : parametriza
    PRODUCTO ||--o{ RIESGO_ESTADO_CIVIL : parametriza
    PRODUCTO ||--o{ RIESGO_EDAD : parametriza
    PRODUCTO ||--o{ TABLA_DEPRECIACION : parametriza
    PRODUCTO ||--o{ TABLA_PERDIDAS : parametriza
    PRODUCTO ||--o{ TARIFA_BASE : parametriza
    PRODUCTO ||--|| PARAMETRO_MODELO_MENSUAL : define
    PRODUCTO ||--o{ TASA_ANUAL_PRODUCTO : define
    PRODUCTO ||--o{ TASA_POR_NIVEL_RIESGO : define
    PRODUCTO ||--o{ COTIZACION : origina

    CIUDAD ||--o{ PRODUCTO_CIUDAD : referencia
    CIUDAD ||--o{ RIESGO_CIUDAD : referencia
    CIUDAD ||--o{ CLIENTE : reside_en
    CIUDAD ||--o{ COTIZACION : ubicacion_riesgo

    PERFIL ||--o{ USUARIO : clasifica

    CLIENTE ||--o{ VEHICULO : posee
    CLIENTE ||--o{ COTIZACION : solicita
    TIPO_VEHICULO ||--o{ VEHICULO : clasifica

    USUARIO ||--o{ COTIZACION : "asiste (opcional)"

    COTIZACION ||--o{ COTIZACION_COBERTURA : incluye
    COTIZACION ||--o{ COTIZACION_DEDUCIBLE : incluye
    COTIZACION ||--o{ AMORTIZACION_MENSUAL : calcula
    COTIZACION ||--o| POLIZA : "se convierte en (si es aceptada)"
    COTIZACION ||--o| INSPECCION : "se inspecciona (opcional, informativo)"
    INSPECCION ||--o{ INSPECCION_FOTO : contiene
    INSPECCION_FOTO ||--o{ INSPECCION_DANO : "detecta (análisis IA)"
    USUARIO ||--o{ INSPECCION : "revisa (opcional)"
    COTIZACION ||--o| CERTIFICADO_COBERTURA : "certifica (canal; obligatorio al registrar)"
    USUARIO ||--o{ CERTIFICADO_COBERTURA : envía

    POLIZA ||--o{ TABLA_COBRANZA : genera
    TABLA_COBRANZA ||--o{ PAGO : recibe
    POLIZA ||--o| CANCELACION_POLIZA : "se cancela (opcional)"
    CANCELACION_POLIZA ||--|| NIVELACION : genera
    USUARIO ||--o{ CANCELACION_POLIZA : registra

    AUDITORIA }o--|| USUARIO : registrada_por

    ASEGURADORA {
        uuid id PK
        string nombre_comercial
        string razon_social
        string ruc
        string logo_url
        boolean activo
        timestamp creado_en
    }

    CANAL {
        uuid id PK
        uuid aseguradora_id FK
        string nombre "EMPRESAS | INDIVIDUAL | personalizado"
        string descripcion
        string ruc "opcional, 13 dígitos"
        string direccion "opcional"
        string telefono "opcional"
        string contacto_nombre "opcional, persona de contacto"
        boolean activo
    }

    PRODUCTO {
        uuid id PK
        uuid aseguradora_id FK
        uuid canal_id FK
        uuid aseguradora_ramo_id FK
        string nombre
        decimal comision_canal_pct "corte interno del canal sobre prima neta mensual (0..1); no afecta al cliente"
        decimal tasa_mensual "solo ASISTENCIA_CELULAR: tasa única mensual (0..1); null en VEHICULO"
        boolean aplica_todas_ciudades
        boolean activo
        timestamp creado_en
    }

    RAMO_BASE {
        uuid id PK
        string nombre "VEHICULO | ASISTENCIA_CELULAR | VIDA | ASISTENCIA_MEDICA | HOGAR..."
        text descripcion
        boolean activo
    }

    PLAN_SUSCRIPCION {
        uuid id PK
        string nombre "BASICO | PROFESIONAL | ENTERPRISE"
        text descripcion
        int max_ramos "null = ilimitado"
        decimal precio_mensual
        boolean activo
    }

    PLAN_SUSCRIPCION_RAMO {
        uuid plan_suscripcion_id FK
        uuid ramo_base_id FK
    }

    ASEGURADORA_SUSCRIPCION {
        uuid id PK
        uuid aseguradora_id FK
        uuid plan_suscripcion_id FK
        date fecha_inicio
        date fecha_fin "null = vigente"
        string estado "ACTIVA|VENCIDA|CANCELADA"
    }

    ASEGURADORA_RAMO {
        uuid id PK
        uuid aseguradora_id FK
        uuid ramo_base_id FK
        boolean activo
        date fecha_activacion
    }

    PRODUCTO_CIUDAD {
        uuid producto_id FK
        uuid ciudad_id FK
    }

    CIUDAD {
        uuid id PK
        string nombre
        string provincia
    }

    COBERTURA_BASE {
        uuid id PK
        string nombre
        text descripcion_generica
        uuid ramo_base_id FK "null = vale para cualquier ramo"
        int orden "orden sugerido en el catálogo"
        boolean activo
    }

    CLAUSULA_BASE {
        uuid id PK
        string titulo
        text texto_generico
        boolean activo
    }

    DEDUCIBLE_BASE {
        uuid id PK
        string nombre
        string tipo_calculo "PORCENTAJE | VALOR_FIJO"
        text descripcion
        boolean activo
    }

    PRODUCTO_COBERTURA {
        uuid id PK
        uuid producto_id FK
        uuid cobertura_base_id FK
        decimal valor_o_porcentaje
        text condicion "null = usa descripcion_generica del catálogo"
        int orden
        boolean activo
    }

    PRODUCTO_CLAUSULA {
        uuid id PK
        uuid producto_id FK
        uuid clausula_base_id FK
        text texto_personalizado "null = usa el texto_generico del catalogo"
        int orden
        boolean activo
    }

    PRODUCTO_DEDUCIBLE {
        uuid id PK
        uuid producto_id FK
        uuid deducible_base_id FK
        uuid producto_cobertura_id FK "nullable: null = deducible general del producto"
        decimal valor
        boolean activo
    }

    TIPO_VEHICULO {
        uuid id PK
        uuid producto_id FK
        string descripcion "LIVIANOS PARTICULARES | ALTA GAMA | ALQUILER..."
    }

    RIESGO_MODELO {
        uuid id PK
        uuid producto_id FK
        string marca
        string modelo
        int nivel_riesgo "1 Alto 2 Moderado 3 Bajo"
        text justificacion
    }

    RIESGO_CIUDAD {
        uuid id PK
        uuid producto_id FK
        uuid ciudad_id FK
        int nivel_riesgo
        text justificacion
    }

    RIESGO_GENERO {
        uuid id PK
        uuid producto_id FK
        string genero "HOMBRE | MUJER"
        decimal porcentaje_participacion
        int nivel_riesgo
    }

    RIESGO_USO {
        uuid id PK
        uuid producto_id FK
        string uso "COMERCIAL | PARTICULAR | CORPORATIVO"
        int nivel_riesgo
    }

    RIESGO_MONTO_ASEGURADO {
        uuid id PK
        uuid producto_id FK
        decimal monto_desde
        decimal monto_hasta
        int nivel_riesgo
    }

    TASA_POR_NIVEL_RIESGO {
        uuid id PK
        uuid producto_id FK
        int nivel_riesgo "1 Alto 2 Moderado 3 Bajo"
        decimal tasa
    }

    RIESGO_COLOR {
        uuid id PK
        uuid producto_id FK
        string color
        int nivel_riesgo
    }

    RIESGO_ESTADO_CIVIL {
        uuid id PK
        uuid producto_id FK
        string estado_civil
        int nivel_riesgo
    }

    RIESGO_EDAD {
        uuid id PK
        uuid producto_id FK
        int edad_desde
        int edad_hasta
        int nivel_riesgo
    }

    TABLA_DEPRECIACION {
        uuid id PK
        uuid producto_id FK
        string tipo "NUEVO_1ER_ANIO|NUEVO_DESDE_2DO|USADO_1ER_ANIO|USADO_DESDE_2DO"
        decimal porcentaje
    }

    TABLA_PERDIDAS {
        uuid id PK
        uuid producto_id FK
        int nivel_riesgo
        string perdidas_parciales
        string perdidas_totales
    }

    TARIFA_BASE {
        uuid id PK
        uuid producto_id FK
        uuid tipo_vehiculo_id FK
        string tiempo_credito "HASTA 2 AÑOS | 3 A 5 AÑOS"
        int riesgo_marca
        int riesgo_ciudad
        int riesgo_genero
        int riesgo_uso
        decimal depreciacion
        decimal tasa
    }

    PARAMETRO_MODELO_MENSUAL {
        uuid id PK
        uuid producto_id FK
        decimal super_bancos_pct
        decimal seguro_campesino_pct
        decimal derechos_emision_valor
        decimal iva_pct
    }

    TASA_ANUAL_PRODUCTO {
        uuid id PK
        uuid producto_id FK
        int numero_anio "2, 3, 4, 5 (el año 1 usa la tasa_promedio de la cotización)"
        decimal tasa
    }

    PERFIL {
        uuid id PK
        string codigo "ADMIN_PLATAFORMA|ADMIN_ASEGURADORA|USUARIO_CANAL"
        string descripcion
    }

    USUARIO {
        uuid id PK
        uuid perfil_id FK
        uuid aseguradora_id FK "null solo para ADMIN_PLATAFORMA"
        uuid canal_id FK "null salvo USUARIO_CANAL"
        string nombre
        string email
        string password_hash
        boolean activo
        timestamp creado_en
    }

    CLIENTE {
        uuid id PK
        string tipo_cliente "INDIVIDUAL | EMPRESA"
        string nombre_razon_social
        string identificacion "cedula | ruc; nullable hasta completar perfil"
        string email
        string password_hash
        string telefono
        uuid ciudad_id FK
        string direccion
        date fecha_nacimiento "solo individual"
        string genero "solo individual"
        string estado_civil "solo individual"
        string representante_legal "solo empresa"
        boolean activo
        string estado_registro "ACTIVO|BLOQUEADO"
        timestamp email_verificado_en
        int intentos_fallidos
        timestamp bloqueado_hasta
        timestamp ultimo_acceso_en
        timestamp fecha_registro
    }

    REGISTRO_CLIENTE_PENDIENTE {
        uuid id PK
        string nombre
        string email
        string estado "PENDIENTE_CONFIRMACION|COMPLETADO|EXPIRADO|CANCELADO"
        int intentos_envio
        timestamp ultimo_envio_en
        timestamp expira_en
        timestamp creado_en
    }

    TOKEN_ACTIVACION {
        uuid id PK
        uuid registro_pendiente_id FK
        string token_hash
        timestamp expira_en
        timestamp usado_en
        timestamp creado_en
    }

    SESION_AUTENTICACION {
        uuid id PK
        string token_hash
        string tipo_actor "CLIENTE|USUARIO"
        uuid cliente_id FK
        uuid usuario_id FK
        timestamp expira_en
        timestamp ultimo_uso_en
        timestamp revocado_en
        timestamp creado_en
    }

    VEHICULO {
        uuid id PK
        uuid cliente_id FK
        uuid tipo_vehiculo_id FK
        string marca
        string modelo
        int anio
        string color
        decimal valor_asegurado
        string estado_vh "NUEVO | USADO"
        string uso "null en CELULAR"
        string placa
        string tipo_bien "VEHICULO | CELULAR"
        string imei "15 dígitos; obligatorio en CELULAR"
    }

    COTIZACION {
        uuid id PK
        uuid aseguradora_id FK
        uuid producto_id FK
        uuid cliente_id FK
        uuid vehiculo_id FK
        uuid usuario_id FK "null si fue autogestión del cliente"
        uuid ciudad_id FK
        string origen "AUTOGESTION | CANAL"
        int anios_vigencia
        date fecha_inicio_vigencia "obligatoria para origen CANAL"
        date fecha_fin_vigencia "calculada: inicio + años - 1 día"
        int total_dias "diferencia inclusiva entre las fechas"
        decimal tasa_promedio
        int nivel_riesgo "null en ASISTENCIA_CELULAR"
        decimal cuota_fija_mensual
        decimal comision_canal_pct "snapshot de PRODUCTO.comision_canal_pct al cotizar (0..1); interno"
        string estado "PENDIENTE|ACEPTADA|RECHAZADA|EXPIRADA"
        timestamp creado_en
        timestamp fecha_aceptacion
    }

    COTIZACION_COBERTURA {
        uuid id PK
        uuid cotizacion_id FK
        uuid producto_cobertura_id FK
        decimal valor_aplicado
        text condicion_aplicada "snapshot de la condición al cotizar"
    }

    COTIZACION_DEDUCIBLE {
        uuid id PK
        uuid cotizacion_id FK
        uuid producto_deducible_id FK
        uuid cotizacion_cobertura_id FK "nullable: null = deducible general"
        decimal valor_aplicado
    }

    AMORTIZACION_MENSUAL {
        uuid id PK
        uuid cotizacion_id FK
        int mes
        decimal valor_asegurado_mes
        decimal prima_neta_mes
        decimal comision_canal "prima_neta_mes * COTIZACION.comision_canal_pct; interno, no entra en subtotal/iva/cuota"
        decimal super_bancos
        decimal seguro_campesino
        decimal derechos_emision
        decimal subtotal
        decimal iva
        decimal prima_total_mes
        decimal cuota_fija
        decimal diferencia
        decimal nivelacion_acumulada
    }

    POLIZA {
        uuid id PK
        uuid cotizacion_id FK
        string numero_poliza
        date fecha_emision
        date fecha_inicio_vigencia
        date fecha_fin_vigencia
        string estado "VIGENTE|VENCIDA|CANCELADA"
        date fecha_cancelacion "nullable; primer día del mes de cancelación"
    }

    TABLA_COBRANZA {
        uuid id PK
        uuid poliza_id FK
        int numero_cuota
        date fecha_vencimiento
        decimal monto
        string estado "PENDIENTE|PAGADO|VENCIDO|CANCELADA"
    }

    CANCELACION_POLIZA {
        uuid id PK
        uuid poliza_id FK "unique"
        uuid canal_id FK
        date mes_cancelacion "día 1 del mes"
        int cuota_desde "primera cuota cancelada"
        int cuotas_canceladas
        string motivo "nullable"
        string origen "INDIVIDUAL|EXCEL"
        string tipo "NORMAL|PERDIDA_TOTAL"
        date fecha_siniestro "solo PERDIDA_TOTAL"
        string numero_reclamo "nullable"
        uuid usuario_id FK
        timestamp creado_en
    }

    NIVELACION {
        uuid id PK
        uuid cancelacion_id FK "unique"
        uuid poliza_id FK
        int cuota_desde
        int cuota_hasta
        string tipo "NORMAL|PERDIDA_TOTAL"
        decimal valor "NORMAL: suma de nivelacion_acumulada de las cuotas canceladas; PERDIDA_TOTAL: prima_pendiente - nivelacion_acumulada"
        decimal prima_pendiente "solo PERDIDA_TOTAL"
        decimal nivelacion_acumulada "solo PERDIDA_TOTAL: acumulada al mes anterior al siniestro"
        string estado "PENDIENTE"
        timestamp creado_en
    }

    PAGO {
        uuid id PK
        uuid cobranza_id FK
        date fecha_pago
        decimal monto_pagado
        string metodo_pago
        string referencia
        uuid usuario_registro_id FK
        string estado "REGISTRADO|ANULADO"
        timestamptz conciliado_en "null = por conciliar"
        uuid conciliado_por_id FK "usuario ADMIN_ASEGURADORA"
    }

    AUDITORIA {
        uuid id PK
        string entidad "COTIZACION|POLIZA|TARIFA_BASE|..."
        uuid entidad_id
        string accion "CREACION|EDICION|CAMBIO_ESTADO"
        jsonb datos_anteriores
        jsonb datos_nuevos
        uuid usuario_id FK
        timestamp creado_en
    }

    CERTIFICADO_COBERTURA {
        uuid id PK
        uuid cotizacion_id FK "unique — un certificado por cotización"
        string numero "unique, KX-AAAA-NNNNNN (secuencia certificado_cobertura_seq)"
        string storage_path "PDF en bucket privado 'certificados'"
        string canal_envio "CORREO|WHATSAPP"
        string destino "correo o teléfono E.164 al que se envió"
        string proveedor_mensaje_id "id del mensaje (SMTP message-id o WasenderAPI msgId); nullable"
        uuid enviado_por_usuario_id FK "USUARIO de canal que registró y envió"
        timestamp enviado_en
        timestamp creado_en
    }

    INSPECCION {
        uuid id PK
        uuid cotizacion_id FK "unique — una inspección por cotización"
        string carroceria "SEDAN|SUV|STATION_WAGON|HATCHBACK|LCV|CAMIONETA|MINIVAN|CELULAR"
        string estado "EN_PROGRESO|COMPLETADA (derivado de slots requeridos; informativo)"
        string origen "AUTOGESTION|CANAL (snapshot de COTIZACION.origen)"
        string analisis_estado "PENDIENTE|EN_PROCESO|COMPLETADO|CON_ERRORES (rollup del análisis IA)"
        string calificacion_dano "SIN_DANOS|LEVE|MODERADA|GRAVE (peor severidad IA; nullable)"
        string estado_revision "PENDIENTE|APROBADA|RECHAZADA (lo setea el inspector de la aseguradora)"
        uuid revisado_por_usuario_id FK "USUARIO que aprobó/rechazó; nullable"
        string revision_motivo "motivo obligatorio al aprobar/rechazar; nullable hasta revisar"
        timestamp creado_en
        timestamp completada_en
        timestamp analisis_completado_en
        timestamp revisado_en
    }

    INSPECCION_FOTO {
        uuid id PK
        uuid inspeccion_id FK
        string slot "FRENTE|ATRAS|LATERAL_*|MOTOR|CAJUELA|INTERIOR_TABLERO|ASIENTOS_*|PUERTA_INT_* (unique por inspección)"
        string storage_path "objeto original en bucket privado 'inspecciones'"
        string analizada_storage_path "PNG anotado con los daños (nullable)"
        string mime "image/jpeg|image/webp"
        int bytes
        int ancho
        int alto
        decimal lat "geolocalización del navegador al capturar; nullable"
        decimal lng
        decimal precision_m
        timestamp geo_capturado_en
        string capturado_con "CAMARA|ARCHIVO"
        string analisis_estado "PENDIENTE|ANALIZANDO|ANALIZADA|SIN_DANOS|ERROR"
        string analisis_modelo "modelo de visión usado (ej. gpt-4o)"
        string analisis_error "mensaje si analisis_estado=ERROR"
        int danos_total
        string dano_peor "LEVE|MODERADA|GRAVE (nullable)"
        string observacion_tecnico "nota del inspector de la aseguradora sobre esta foto; nullable"
        timestamp analisis_iniciado_en
        timestamp analizada_en
        timestamp creado_en
    }

    INSPECCION_DANO {
        uuid id PK
        uuid inspeccion_foto_id FK
        string tipo "RAYON|ABOLLADURA|HUNDIMIENTO|FISURA|PIEZA_ROTA|PIEZA_FALTANTE|DESALINEACION|CRISTAL_ROTO|PINTURA_SALTADA|CORROSION|LLANTA|OTRO"
        string severidad "LEVE|MODERADA|GRAVE (dictamen de la IA; no se sobrescribe)"
        string severidad_revisada "LEVE|MODERADA|GRAVE — override del técnico; null = se usa la de la IA"
        string accion_recomendada "PULIR|PINTAR|REPARAR|REEMPLAZAR|REVISAR"
        string pieza "texto libre, ej. 'parachoque delantero'"
        string descripcion
        decimal bbox_x "recuadro normalizado 0..1"
        decimal bbox_y
        decimal bbox_w
        decimal bbox_h
        decimal confianza "0..1 (nullable)"
        timestamp dano_revisado_en "cuándo el técnico ajustó la gravedad; nullable"
        timestamp creado_en
    }
```

---

## 3. Flujo operativo de cotización (qué tabla se lee/escribe en cada paso)

Este es el recorrido que debe seguir el sistema desde que el cliente entra a
cotizar hasta que queda con su cronograma de cobranza listo. Es la referencia
que debe usar Claude Code para implementar el motor de cotización — el orden
importa y no debe alterarse.

1. **Registro / login del cliente** — Si es la primera vez, se crea un
   `REGISTRO_CLIENTE_PENDIENTE` con nombre y correo y se envía un enlace de
   confirmación respaldado por un `TOKEN_ACTIVACION` hasheado, de un solo uso
   y con expiración. Al abrir un token válido, el cliente define su contraseña;
   el backend guarda únicamente su hash Argon2id, crea `CLIENTE` con
   `tipo_cliente=INDIVIDUAL`, marca el correo como verificado e invalida el
   token dentro de la misma transacción. La identificación y demás datos del
   perfil se solicitan después, pero deben completarse antes de cotizar. Si ya
   existe, se valida el hash y se crea una `SESION_AUTENTICACION` cuyo token
   también se guarda hasheado. Este paso no depende de ninguna aseguradora.

2. **Explorar aseguradoras, ramos y productos disponibles** — Se consulta
   `ASEGURADORA` (activas) → `ASEGURADORA_RAMO` (ramos que esa aseguradora
   activó, ej. VEHICULO) → `PRODUCTO` (productos de ese ramo/canal). Si el
   producto tiene `aplica_todas_ciudades = false`, se filtra además por
   `PRODUCTO_CIUDAD` contra la ciudad del cliente.

3. **Registrar el vehículo a asegurar** — Se crea un registro en `VEHICULO`
   (marca, modelo, año, color, valor asegurado, uso, estado nuevo/usado, y
   `tipo_vehiculo_id` — la categoría configurada por el producto, ej.
   particular/alta gama/alquiler), ligado a `cliente_id`. Si el cliente ya
   tiene vehículos registrados, puede reutilizar uno existente.

4. **El motor consulta las tablas de riesgo y tarifa del producto elegido** —
   Con el `producto_id` ya definido, se leen en paralelo `RIESGO_MODELO`,
   `RIESGO_CIUDAD`, `RIESGO_GENERO`, `RIESGO_USO`, `RIESGO_MONTO_ASEGURADO`,
   `RIESGO_COLOR`, `RIESGO_ESTADO_CIVIL`, `RIESGO_EDAD` (con la edad
   calculada al vuelo desde `CLIENTE.fecha_nacimiento`) y `TARIFA_BASE`
   (esta última usando además `VEHICULO.tipo_vehiculo_id`) — todas filtradas
   por ese `producto_id`, cruzando los datos del cliente y del vehículo.

5. **Se calcula la tasa promedio y el nivel de riesgo** — Cada uno de los 8
   factores anteriores (excepto `TARIFA_BASE`) solo devuelve un
   `nivel_riesgo` (1/2/3); ese nivel se traduce a tasa consultando
   `TASA_POR_NIVEL_RIESGO` del producto. Con esas 8 tasas + la tasa propia de
   `TARIFA_BASE` se obtiene `tasa_promedio` (AVERAGE de las 9). El
   `nivel_riesgo` general de la cotización es el de `RIESGO_MODELO` del
   vehículo. Con ese `nivel_riesgo` se consulta `TABLA_PERDIDAS` para la
   cobertura de pérdidas parciales/totales, y se listan las opciones de
   `PRODUCTO_COBERTURA` y `PRODUCTO_DEDUCIBLE` disponibles en ese producto
   para que el cliente elija.

6. **Se guarda la cotización completa** — Se inserta la fila principal en
   `COTIZACION` (`estado = PENDIENTE`) con la tasa y cuota calculadas. Junto
   con eso se insertan las "fotos" de lo elegido en `COTIZACION_COBERTURA` y
   `COTIZACION_DEDUCIBLE`, y las 12–60 filas del detalle mes a mes en
   `AMORTIZACION_MENSUAL` (usando `PARAMETRO_MODELO_MENSUAL` del producto).
   **Recomendación**: los pasos 4, 5 y 6 deben ejecutarse en una sola
   transacción de base de datos, para que nunca quede una `COTIZACION` sin su
   `AMORTIZACION_MENSUAL` completa.

7. **El cliente acepta o rechaza la cotización** — Si rechaza, solo se
   actualiza `COTIZACION.estado = RECHAZADA` y termina el flujo. Si acepta,
   se actualiza `COTIZACION.estado = ACEPTADA` + `fecha_aceptacion`, y se
   dispara la creación de un registro en `POLIZA` (`numero_poliza`,
   `fecha_inicio_vigencia`, `fecha_fin_vigencia`).

8. **Se genera el cronograma de cobranza** — A partir de la `POLIZA` recién
   creada se generan automáticamente las filas de `TABLA_COBRANZA` (una por
   cada cuota, con su `fecha_vencimiento` y `monto = cuota_fija_mensual`).
   Esto **debe ser automático** (trigger o lógica de backend disparada por el
   cambio de estado de la póliza), nunca una acción manual del cliente. De
   ahí en adelante, cada pago que se registre manualmente crea una fila en
   `PAGO` ligada a su `cobranza_id` correspondiente.

### Variante: ramo Asistencia Celular

Cambian los pasos 3 a 5 (regla 20):

- **Paso 3:** el bien es un celular. Se guarda en `VEHICULO` con
  `tipo_bien = CELULAR`, marca y modelo en texto libre, `imei`, color, estado y
  valor asegurado. Sin tipo de vehículo, año, uso ni placa.
- **Paso 4:** no se consultan `RIESGO_*`, `TASA_POR_NIVEL_RIESGO` ni
  `TARIFA_BASE`. Se lee `PRODUCTO.tasa_mensual`.
- **Paso 5:** `tasa_promedio = tasa_mensual * 12` y `nivel_riesgo = NULL`. No
  aplica `TABLA_PERDIDAS`. Las coberturas son un paquete cerrado: se incluyen
  todas las `PRODUCTO_COBERTURA` activas.

El resto del flujo (cotización, certificado, inspección, póliza, cobranza,
pagos, cancelaciones) es el mismo.

### Variante: cotización asistida por un agente de canal

Si quien cotiza es un `USUARIO_CANAL` (no el cliente directo), el paso 1
cambia: el agente ya está autenticado como `USUARIO`, y en el paso 2 él
busca o crea el `CLIENTE` (con o sin login propio). En ese caso,
`COTIZACION.usuario_id` queda con el id del agente y
`COTIZACION.canal_id` conserva el canal de origen y
`COTIZACION.origen = CANAL`. El agente solo puede usar productos cuyo
`PRODUCTO.canal_id` coincida con el canal de su sesión. Si fue el propio cliente quien cotizó solo,
`usuario_id` queda `NULL` y `origen = AUTOGESTION`.

Para una cotización de canal, el agente ingresa únicamente
`fecha_inicio_vigencia` y selecciona `anios_vigencia` (1–5). El sistema
calcula `fecha_fin_vigencia = fecha_inicio_vigencia + anios_vigencia años -
1 día` y `total_dias` contando ambas fechas. La fecha inicial debe estar entre
la fecha actual y 90 días en el futuro. La fecha final no es editable. Esto
garantiza siempre 12, 24, 36, 48 o 60 períodos completos, por lo que las
fórmulas mensuales, tasas por año, depreciación y nivelación no se prorratean
ni cambian. Estas fechas se copian a `POLIZA` al momento de emitirla.

Cuando el agente crea un cliente sin acceso propio, `CLIENTE.password_hash`
queda `NULL` y `estado_registro = SIN_ACCESO`; esto permite cotizar, pero no
iniciar sesión. `CANAL_CLIENTE` registra la relación operativa para que el
canal pueda volver a encontrar a ese cliente sin exponer el catálogo global.
Los clientes existentes solo se vinculan mediante coincidencia exacta de
identificación o correo; si ya existe, se reutiliza sin aviso (regla 21). Una futura invitación verificada podrá establecer la
contraseña y cambiar el estado a `ACTIVO`.

```mermaid
sequenceDiagram
    actor Cliente
    actor Agente as Agente de Canal (opcional)
    participant DB as Base de Datos

    alt Autogestión
        Cliente->>DB: INSERT/SELECT en CLIENTE (registro o login)
    else Asistida por canal
        Agente->>DB: SELECT USUARIO (login ya hecho)
        Agente->>DB: SELECT/INSERT CLIENTE (busca o crea al cliente)
    end

    Cliente-->>DB: SELECT ASEGURADORA, ASEGURADORA_RAMO, PRODUCTO, PRODUCTO_CIUDAD
    Cliente-->>DB: INSERT VEHICULO (incluye tipo_vehiculo_id)

    DB->>DB: SELECT RIESGO_MODELO, RIESGO_CIUDAD, RIESGO_GENERO,<br/>RIESGO_USO, RIESGO_MONTO_ASEGURADO, RIESGO_COLOR,<br/>RIESGO_ESTADO_CIVIL, RIESGO_EDAD, TARIFA_BASE
    DB->>DB: Calcula tasa_promedio (año 1) y nivel_riesgo
    DB->>DB: SELECT TASA_ANUAL_PRODUCTO (tasas configuradas años 2-5)
    DB->>DB: SELECT TABLA_PERDIDAS, PRODUCTO_COBERTURA, PRODUCTO_DEDUCIBLE

    DB->>DB: INSERT COTIZACION (estado=PENDIENTE)
    DB->>DB: INSERT COTIZACION_COBERTURA, COTIZACION_DEDUCIBLE
    DB->>DB: INSERT AMORTIZACION_MENSUAL (todas las filas mes a mes)

    Cliente->>DB: Acepta la cotización
    DB->>DB: UPDATE COTIZACION SET estado=ACEPTADA, fecha_aceptacion
    DB->>DB: INSERT POLIZA
    DB->>DB: INSERT TABLA_COBRANZA (una fila por cuota) [automático]

    Note over DB: Pagos futuros → INSERT PAGO ligado a cada cobranza_id
```

### Variante: cancelación de póliza y nivelación (canal)

El `USUARIO_CANAL` cancela pólizas `VIGENTE` de su canal desde el menú
**Cancelaciones**: primero "Registrar cancelación" y luego elige
**Cancelación individual** (busca y selecciona una emisión) o **Carga masiva
desde Excel** (plantilla con cédula + placa + producto + mes de cancelación +
motivo opcional; validación previa y guardado todo o nada). En una transacción:

1. Se calcula `cuota_desde` = primera cuota de `TABLA_COBRANZA` cuya
   `fecha_vencimiento` cae en el mes de cancelación o después.
2. `TABLA_COBRANZA.estado = 'CANCELADA'` para las cuotas `>= cuota_desde`.
3. `POLIZA.estado = 'CANCELADA'`, `POLIZA.fecha_cancelacion = mes de cancelación`.
4. `INSERT CANCELACION_POLIZA` + `INSERT NIVELACION` + `AUDITORIA`.

En la cancelación individual se elige el **tipo**: normal (mes de cancelación)
o **pérdida total** (fecha del siniestro y número de reclamo opcional; el mes
de cancelación es el del siniestro). Ver regla 19 para su nivelación.

### Variante: inspección fotográfica de la cotización (informativa)

Una vez creada la `COTIZACION`, en su pantalla de detalle aparece un botón
**"Inspección"** disponible para el cliente (autogestión, en `/mi-cuenta`) y para
el agente de canal (`/canal`). Al abrir la página de inspección:

1. Si aún no existe `INSPECCION` para esa cotización, el usuario elige la
   **carrocería** del vehículo (`SEDAN|SUV|STATION_WAGON|HATCHBACK|LCV|CAMIONETA|MINIVAN`).
   Eso ejecuta un Server Action que `INSERT INSPECCION` (`estado='EN_PROGRESO'`,
   `origen` copiado de `COTIZACION.origen`).
2. La carrocería determina el conjunto de **tomas requeridas** (matriz en
   `lib/inspeccion/slots.ts`: 11 tomas base + 2 de puertas traseras salvo
   `LCV`/`CAMIONETA`). Por cada toma el usuario captura una foto con la cámara del
   dispositivo (guía de silueta superpuesta) o, si no hay cámara / se niega el
   permiso, con el selector de archivos. La imagen se comprime en el navegador
   (~1600 px, JPEG) y se sube por un **Route Handler** (`service_role`) que
   `PUT` del objeto en el bucket privado `inspecciones` e `INSERT/replace` en
   `INSPECCION_FOTO` (con `lat/lng/precision_m/geo_capturado_en` del navegador si
   el usuario concedió geolocalización). Re-tomar una foto reemplaza fila y objeto.
3. `INSPECCION.estado` pasa a `COMPLETADA` (y se fija `completada_en`) cuando hay
   una foto por cada toma requerida. Este estado es **sólo informativo**: no se
   lee ni se escribe en `COTIZACION.estado`, y la aceptación de la cotización y la
   emisión de la póliza funcionan igual con o sin inspección.
4. **Análisis de daños con IA (backend, disponible para avance parcial).** El
   usuario puede guardar las fotos disponibles y solicitar su análisis aun cuando
   falten tomas; la interfaz informa cuántas faltan y que la inspección sólo queda
   `COMPLETADA` al cubrirlas todas. El navegador procesa las fotos existentes en
   lotes. Por cada foto: se reduce a ~1024 px
   y se envía a OpenAI (`OPENAI_VISION_MODEL`, default
   `gpt-4o`), que devuelve una lista de daños, cada uno con `tipo`, `severidad`
   (`LEVE|MODERADA|GRAVE`), `accion_recomendada`, `pieza` y un recuadro
   normalizado `bbox` (aproximado). Se guarda una fila por daño en
   `INSPECCION_DANO`, se marca `INSPECCION_FOTO.analisis_estado`
   (`ANALIZADA|SIN_DANOS|ERROR`) y, si hubo daños, se genera y sube un **PNG
   anotado** (original + recuadros) a `INSPECCION_FOTO.analizada_storage_path` en
   el mismo bucket. `INSPECCION.calificacion_dano` y `INSPECCION.analisis_estado`
   son el rollup. Todo esto es **informativo**: no toca `COTIZACION.estado` ni la
   emisión. Los resultados viven sólo en BD/Storage.
5. **Revisión del inspector de la aseguradora.** Un `ADMIN_ASEGURADORA` entra a
   `/aseguradora/inspecciones` (solo ve inspecciones `COMPLETADA` de cotizaciones
   con `COTIZACION.aseguradora_id` propio). En el detalle puede: escribir una
   `INSPECCION_FOTO.observacion_tecnico` por foto, corregir la gravedad de cada
   daño (`INSPECCION_DANO.severidad_revisada`; la `severidad` de la IA se
   conserva), y **aprobar o rechazar con un motivo obligatorio**
   (`INSPECCION.estado_revision`, `revisado_por_usuario_id`, `revisado_en`,
   `revision_motivo`). También es **informativo**: no toca `COTIZACION.estado`, la
   aceptación ni la emisión.

Sólo se audita a nivel `INSPECCION` (`CREACION` al iniciarla, `CAMBIO_ESTADO` al
completarse, en cada `ANALISIS_FOTO`, y en `APROBACION`/`RECHAZO`/`REVISION_TECNICO`
vía `datos_nuevos.accion`), no cada foto ni cada daño.

---

## 4. Reglas clave de diseño (para que Claude Code no las reinterprete)

1. **Aislamiento total por `producto_id`**: todas las tablas de riesgo/tarifas
   (`RIESGO_*`, `TABLA_DEPRECIACION`, `TABLA_PERDIDAS`, `TARIFA_BASE`,
   `PARAMETRO_MODELO_MENSUAL`) cuelgan de `producto_id`, nunca directamente de
   `aseguradora_id` — así una aseguradora puede tener productos distintos
   (ej. uno para Quito/Guayaquil y otro para el resto del país) sin cruzarse.
2. **`RIESGO_CIUDAD` es por producto**: si `producto.aplica_todas_ciudades =
   true`, se espera una fila de `RIESGO_CIUDAD` por cada ciudad relevante
   igual; si es `false`, las ciudades permitidas están en `PRODUCTO_CIUDAD` y
   sólo esas deberían tener fila en `RIESGO_CIUDAD`.
3. **`CLIENTE` es de la plataforma, no de una aseguradora**: nunca debe llevar
   `aseguradora_id`. La relación con la aseguradora vive en `COTIZACION` (y
   luego en `POLIZA` a través de la cotización).
4. **Cascada de credenciales**: `ADMIN_PLATAFORMA` crea `ADMIN_ASEGURADORA` →
   `ADMIN_ASEGURADORA` crea `USUARIO_CANAL` de su propia aseguradora/canal →
   `CLIENTE` se autoregistra sin intervención de nadie (tipo INDIVIDUAL en la
   primera fase).
   El autorregistro público nunca permite escoger un perfil interno: siempre
   produce un `CLIENTE` `INDIVIDUAL`.
5. **Activación y sesiones propias**: los enlaces de activación son aleatorios,
   expiran, solo pueden usarse una vez y se almacenan como hash. Las
   contraseñas usan Argon2id y las sesiones opacas se envían únicamente en
   cookies protegidas; ningún secreto de autenticación se guarda en
   `localStorage`.
   La recuperación de contraseña sigue el mismo patrón: la solicitud nunca
   confirma si un correo existe, el token se almacena solo como hash, expira y
   se usa una sola vez. El cambio de contraseña y la invalidación del token se
   ejecutan en una transacción; al completarse se revocan todas las sesiones
   activas del cliente o usuario para obligar a iniciar sesión nuevamente.
6. **Origen de la cotización**: `COTIZACION.usuario_id` nullable distingue
   autogestión (cliente solo) de asistida (agente de canal) vía `origen`.
   Para cotizaciones asistidas, `COTIZACION.canal_id` es obligatorio como
   snapshot histórico y debe coincidir con el canal del usuario y producto.
7. **`POLIZA` sólo existe si `COTIZACION.estado = ACEPTADA`** (relación 1:1
   opcional). Al crearse la póliza se dispara la generación de
   `TABLA_COBRANZA` (una fila por cuota, según `anios_vigencia * 12` o el
   plan de pagos que se defina).
   **Eliminación de cotizaciones pendientes (canal)**: el usuario de canal
   puede eliminar físicamente una cotización asistida de su canal ("Orden de
   Emisión" en la interfaz del canal) solo si `estado = PENDIENTE` y no tiene
   `POLIZA`. No se marca como `RECHAZADA`: la fila se borra y, por
   `on delete cascade`, también `COTIZACION_COBERTURA`,
   `COTIZACION_DEDUCIBLE`, `AMORTIZACION_MENSUAL`, `INSPECCION`,
   `INSPECCION_FOTO` e `INSPECCION_DANO`; los archivos de la inspección se
   eliminan del bucket de Storage. El `VEHICULO` y el `CLIENTE` se conservan.
   **Carga masiva de cotizaciones asistidas (canal)**: el usuario de canal
   puede registrar hasta 100 cotizaciones desde una plantilla Excel. Reglas:
   un solo `PRODUCTO` (del canal y aseguradora del usuario) para todo el
   archivo, con todas sus `PRODUCTO_COBERTURA` activas; cada fila crea un
   `VEHICULO` nuevo y una `COTIZACION` (`origen = CANAL`, `estado =
   PENDIENTE`) con el mismo motor de cálculo del registro manual. Si la
   cédula/RUC o el correo ya existen en `CLIENTE`, se **actualizan** sus datos
   personales con los del archivo (sin tocar credenciales ni
   `estado_registro`) y se vincula en `CANAL_CLIENTE`; si no, se crea con
   `estado_registro = SIN_ACCESO`. El guardado es **todo o nada**: una sola
   transacción; si alguna fila falla no se guarda ninguna. Las columnas del
   bien dependen del ramo del producto; en Asistencia Celular el IMEI no puede
   repetirse en el archivo.
8. **Auditoría genérica**: la tabla `AUDITORIA` es agnóstica a la entidad
   (patrón `entidad` + `entidad_id` + JSON antes/después) para no crear una
   tabla de historial por cada entidad. Se registra al menos en: `COTIZACION`
   (creación y cambios de estado), `POLIZA` (creación, cambios de estado),
   `TARIFA_BASE` y demás tablas `RIESGO_*` (ediciones), `PAGO` (registro y
   anulación).
9. **Patrón "catálogo base + personalización por producto"**: igual que
   `CIUDAD` (catálogo global) se combina con `RIESGO_CIUDAD` (la aseguradora
   define el riesgo/tasa de esa ciudad para SU producto), lo mismo aplica a:
   - `COBERTURA_BASE` → `PRODUCTO_COBERTURA` (la aseguradora elige coberturas
     del catálogo general y define su valor/porcentaje para su producto)
   - `CLAUSULA_BASE` → `PRODUCTO_CLAUSULA` (elige cláusulas del catálogo y
     opcionalmente sobreescribe el texto genérico)
   - `DEDUCIBLE_BASE` → `PRODUCTO_DEDUCIBLE` (elige un deducible; si
     `producto_cobertura_id` es `NULL` es un deducible general del producto/
     póliza, si tiene valor es el deducible específico de esa cobertura)
   Esto evita que cada aseguradora escriba desde cero coberturas/cláusulas/
   deducibles que en la práctica son estándar del mercado, sin dejar de
   permitirle personalizar valores y textos. Cuando se genera una cotización,
   `COTIZACION_COBERTURA` y `COTIZACION_DEDUCIBLE` toman una "foto" (snapshot)
   de los valores vigentes en `PRODUCTO_COBERTURA` / `PRODUCTO_DEDUCIBLE` en
   ese momento, para que cambios posteriores en la configuración del producto
   no alteren cotizaciones ya emitidas.
10. **Ramo dentro de un plan de suscripción**: `RAMO_BASE` es un catálogo
   general de la plataforma (VEHICULO, ASISTENCIA_CELULAR, VIDA, ASISTENCIA_MEDICA, HOGAR...).
   Cada `ASEGURADORA` contrata un `PLAN_SUSCRIPCION` (registrado en
   `ASEGURADORA_SUSCRIPCION`, con histórico de vigencia), y ese plan define
   qué ramos tiene disponibles (`PLAN_SUSCRIPCION_RAMO`). Dentro de lo que su
   plan permite, la aseguradora **activa** los ramos que efectivamente va a
   operar (`ASEGURADORA_RAMO` — esta es la tabla que representa "el plan que
   arma la aseguradora"). Cada `PRODUCTO` se crea sobre un `ASEGURADORA_RAMO`
   ya activado, nunca directamente sobre `RAMO_BASE`, para garantizar que
   nadie cree un producto de un ramo que la aseguradora no tiene contratado.
11. **Tasa por año de vigencia configurable, no calculada**: solo el año 1 de
    la póliza usa la tasa que arroja el motor de riesgo (`tasa_promedio` de
    la cotización). Del año 2 en adelante, la tasa **la define la aseguradora
    por producto** en `TASA_ANUAL_PRODUCTO` — así se confirmó revisando el
    Excel original, donde esos valores estaban tipeados a mano y no salían de
    ninguna fórmula de riesgo. No se debe recalcular el riesgo para los años
    2-5; solo se consulta esta tabla.
12. **Tipo de vehículo sí afecta la tasa (diseño completado respecto al
    Excel)**: en el Excel original, la hoja `TARIFICACIÓN` definía tasas
    distintas según el tipo de vehículo (particulares / alta gama desde
    $40.000 / alquiler), pero esa tabla nunca se conectó a ninguna fórmula
    activa — la pantalla `COTIZACIÓN` nunca pedía el tipo de vehículo, y el
    cálculo real usaba una tabla simplificada sin esa dimensión. En la
    plataforma se **completa el diseño**: `VEHICULO.tipo_vehiculo_id` se
    captura al registrar el vehículo, y `TARIFA_BASE` sí se usa con las 4
    dimensiones de riesgo + tipo de vehículo + tiempo de crédito, tal como
    sugería la estructura original de `TARIFICACIÓN`.
13. **Edad siempre calculada, nunca almacenada como número fijo**: aunque en
    el Excel se tipeaba la edad manualmente, `CLIENTE` solo guarda
    `fecha_nacimiento`; la edad usada en `RIESGO_EDAD` se calcula en el
    momento de cada cotización, para que nunca quede desactualizada.
14. **8 de los 9 factores de riesgo comparten una sola escala de tasas**:
    auditando las fórmulas `P12:P19` del Excel se confirmó que `RIESGO_MODELO`,
    `RIESGO_CIUDAD`, `RIESGO_GENERO`, `RIESGO_USO`, `RIESGO_COLOR`,
    `RIESGO_ESTADO_CIVIL`, `RIESGO_EDAD` y `RIESGO_MONTO_ASEGURADO` **no**
    tienen cada uno su propia tasa — todos clasifican en `nivel_riesgo`
    (1/2/3) y ese nivel se traduce a tasa mediante la tabla compartida
    `TASA_POR_NIVEL_RIESGO` (por producto). Solo `TARIFA_BASE` (el 9º factor,
    que combina tiempo de crédito + tipo de vehículo) tiene una tasa
    verdaderamente propia e independiente de esa escala.
15. **Comisión del canal = corte interno sobre la prima neta**: cada `PRODUCTO`
    define `comision_canal_pct` (decimal 0..1) con la fracción de la
    `prima_neta_mes` que le corresponde al `CANAL` dueño del producto
    (`producto.canal_id`, siempre exactamente uno). Al cotizar, ese porcentaje
    se **congela** en `COTIZACION.comision_canal_pct` (snapshot histórico, igual
    que coberturas/deducibles) y se desglosa mes a mes en
    `AMORTIZACION_MENSUAL.comision_canal = prima_neta_mes *
    COTIZACION.comision_canal_pct`. Es **exclusivamente interno**: no modifica
    `cuota_fija_mensual`, `prima_total_mes`, `subtotal`, `iva`, impuestos ni
    ningún número que vea el cliente; solo sirve para liquidar al canal, para
    los indicadores del panel de la aseguradora y para el Resumen del propio
    canal, que ve **solo su comisión de pólizas ya emitidas**. En el Resumen,
    prima y comisión corresponden a la **producción del período filtrado**: las
    cuotas (`TABLA_COBRANZA.fecha_vencimiento` dentro del período, estado distinto
    de `CANCELADA`) de toda la cartera del canal, con el desglose de su fila de
    `AMORTIZACION_MENSUAL` (prima neta, super de bancos, seguro campesino,
    derechos de emisión, subtotal, IVA, prima total y comisión); la descarga Excel
    lo detalla por póliza con los mismos montos. Vehículos y clientes del Resumen
    siguen contando pólizas emitidas en el período. Un producto sin comisión
    configurada usa 0. Un producto del canal `INDIVIDUAL` (autogestión) con
    `comision_canal_pct > 0` también la registra, aunque su cotización no tenga
    `canal_id`; por eso debe mantenerse en 0 salvo que se quiera reservar un
    corte interno sin canal externo.
    **Resumen de la aseguradora** (`ADMIN_ASEGURADORA`): mismos cálculos que el
    Resumen del canal (producción por cuotas del período, comisión del período,
    comisión proyectada = cuotas por vencer sin `CANCELADA`, vencimientos), pero
    sobre toda la aseguradora. El alcance sigue al **canal dueño del producto**
    (`PRODUCTO.canal_id`), no a `COTIZACION.canal_id`, para que la autogestión
    (cotización sin canal) se atribuya al canal `INDIVIDUAL` de su producto. Los
    filtros son dependientes: Canal (todos o uno activo de la aseguradora) →
    Productos (todos o los `activo` del canal elegido); cualquier id ajeno a la
    aseguradora de la sesión se descarta. Las cards por producto de la
    aseguradora muestran solo productos activos; el Resumen del canal muestra
    todos sus productos.
16. **Inspección fotográfica (informativa).** `INSPECCION` es 1:0..1 con
    `COTIZACION` (`unique(cotizacion_id)`) y sólo existe si el cliente (autogestión)
    o el agente de canal la inicia desde el detalle de la cotización. La
    `carroceria` (`SEDAN|SUV|STATION_WAGON|HATCHBACK|LCV|CAMIONETA|MINIVAN`) se
    elige al inspeccionar y vive en `INSPECCION`, **no** en `VEHICULO`
    (`VEHICULO.tipo_vehiculo_id` es la categoría tarifaria del producto, no la
    forma de la carrocería). Para un bien `CELULAR` la carrocería es siempre
    `CELULAR` (no se elige) con 6 tomas propias, y el análisis usa un criterio
    de celulares; el servidor exige que la carrocería corresponda al `tipo_bien`. El catálogo de tomas (slots) y la matriz
    `carroceria → slots requeridos` viven en código (`lib/inspeccion/slots.ts`),
    no en tablas: no son catálogos editables por tenant y la BD sólo fija los
    dominios con CHECK. Las fotos se guardan en Supabase Storage privado (bucket
    `inspecciones`); `INSPECCION_FOTO` sólo persiste `storage_path` + metadatos
    (`mime`, `bytes`, `ancho`, `alto`, `capturado_con`) y la **geolocalización
    capturada por el navegador** (`lat`, `lng`, `precision_m`, `geo_capturado_en`).
    Nunca se guarda el binario en la BD (ni base64). Una re-toma reemplaza la fila
    y el objeto (`unique(inspeccion_id, slot)`), sin historial. `INSPECCION.estado`
    (`EN_PROGRESO|COMPLETADA`) se **deriva** de cubrir todos los slots requeridos
    y es puramente informativo: **no** condiciona `COTIZACION.estado`, la
    aceptación ni la emisión de póliza. La subida/borrado de binarios va por un
    Route Handler con `service_role` (los Server Actions topan en 1 MB); iniciar
    la inspección y cambiar la carrocería van por Server Action. `INSPECCION`,
    `INSPECCION_FOTO` e `INSPECCION_DANO` llevan RLS activado sin políticas +
    `revoke` a `anon, authenticated` (sólo `service_role`), como las tablas
    sensibles de autenticación.

    **Análisis de daños con IA:** el usuario puede solicitar el análisis de las
    fotos ya guardadas, incluso si `INSPECCION.estado='EN_PROGRESO'`. La interfaz
    mantiene visible el número de tomas faltantes; sólo al cubrirlas todas la
    inspección pasa a `COMPLETADA`. El navegador procesa por lotes (≤4 fotos por
    invocación para no chocar el timeout serverless). Por foto se
    guarda una fila por daño en `INSPECCION_DANO` (`tipo`, `severidad`
    `LEVE|MODERADA|GRAVE`, `accion_recomendada`, `pieza`, `bbox_*` normalizado
    0..1, `confianza`), se setea `INSPECCION_FOTO.analisis_estado`
    (`PENDIENTE→ANALIZANDO→ANALIZADA|SIN_DANOS|ERROR`) y, si hubo daños, se genera
    con `sharp` un **PNG anotado** (original + recuadros) y se sube a
    `INSPECCION_FOTO.analizada_storage_path` (mismo bucket; la migración habilita
    `image/png` en `allowed_mime_types`). `INSPECCION.analisis_estado`
    (`PENDIENTE|EN_PROCESO|COMPLETADO|CON_ERRORES`) y `INSPECCION.calificacion_dano`
    (peor severidad IA) son el rollup. Se conservan **ambas** imágenes (original y
    anotada). Todo esto sigue siendo informativo: **no** toca `COTIZACION.estado`
    ni la emisión.

    **Revisión del inspector:** un `ADMIN_ASEGURADORA` revisa las inspecciones
    `COMPLETADA` de sus cotizaciones desde `/aseguradora/inspecciones` (scope por
    `COTIZACION.aseguradora_id`, ya que `INSPECCION` no tiene `aseguradora_id`).
    Puede fijar `INSPECCION_FOTO.observacion_tecnico` por foto y
    `INSPECCION_DANO.severidad_revisada` por daño (la `severidad` de la IA no se
    sobrescribe; la gravedad "efectiva" = `coalesce(severidad_revisada, severidad)`),
    y **aprobar o rechazar con motivo obligatorio** (`INSPECCION.estado_revision`
    `PENDIENTE|APROBADA|RECHAZADA`, `revisado_por_usuario_id`, `revisado_en`,
    `revision_motivo`). Sigue siendo informativo: no condiciona `COTIZACION.estado`,
    la aceptación ni la emisión. Las acciones van por Server Action con
    `requireInsurerAdmin` (archivo `app/actions/inspeccion-revision.ts`, separado del
    de cliente/canal).

    La auditoría se registra sólo a nivel `INSPECCION` (`CREACION` al iniciar,
    `CAMBIO_ESTADO` al completarse, por cada `ANALISIS_FOTO`, y en
    `APROBACION`/`RECHAZO`/`REVISION_TECNICO` vía `datos_nuevos.accion`), no por foto
    ni por daño.

17. **Certificado de cobertura obligatorio (canal).** Toda cotización asistida
    por canal genera un `CERTIFICADO_COBERTURA` en PDF que **debe enviarse al
    cliente para que la cotización exista**: la creación de la `COTIZACION`, el
    certificado y su envío ocurren en una sola transacción y, si el envío
    falla, se revierte todo (no queda ni la cotización ni el certificado).
    - Registro manual: el usuario elige `CORREO` o `WHATSAPP` (WasenderAPI,
      verificando antes que el número exista en WhatsApp; máximo un mensaje
      cada 7 s en toda la plataforma para proteger la cuenta).
    - Carga masiva: siempre `CORREO`, automático y con advertencia previa. Se
      verifica el dominio de cada correo antes de enviar; cada envío se
      reintenta y, si uno falla definitivamente, se revierte toda la carga y se
      informa a qué clientes ya se les envió.
    - Los mensajes indican que son automáticos y que no se deben responder.
    - Al eliminar una cotización pendiente se borra también el PDF del bucket.
    - Reenvío: desde la pantalla Clientes del canal se puede reenviar el mismo
      PDF ya emitido (por correo o WhatsApp, a los datos actuales del cliente).
      No crea otro certificado: cada reenvío se registra en `AUDITORIA`
      (`entidad = 'CERTIFICADO_COBERTURA'`, `accion = 'EDICION'`,
      `datos_nuevos = {reenvio, canal, destino, mensaje_id}`) y cuenta para el
      límite de WhatsApp.
    - Corrección de una Orden de Emisión pendiente: el `USUARIO_CANAL` que
      pertenece al canal de origen puede corregir los datos del titular, del
      vehículo, producto, vigencia y coberturas. La corrección vuelve a correr
      el motor, reemplaza los snapshots y la amortización de la `COTIZACION`,
      y requiere regenerar y enviar el certificado. Se conserva el mismo
      registro y número de `CERTIFICADO_COBERTURA`; sólo se reemplaza su PDF y
      se audita la actualización. No se permite corregir una orden no
      pendiente ni una que ya tenga póliza.
    - El flujo de autogestión del cliente y el recálculo de la aseguradora no
      generan certificado.

18. **Cancelaciones (canal).** El `USUARIO_CANAL` puede cancelar pólizas
    `VIGENTE` de su propio canal indicando el **mes de cancelación**.
    - `cuota_desde` = primera cuota cuya `fecha_vencimiento` cae en ese mes o
      después; desde esa cuota hasta la última quedan en estado `CANCELADA`.
    - Se rechaza si el mes es anterior al mes de emisión, si no hay cuotas en
      o después de ese mes, o si alguna cuota `>= cuota_desde` ya está `PAGADO`.
    - Una póliza se cancela una sola vez (`CANCELACION_POLIZA.poliza_id` único).
    - Las cuotas canceladas no cuentan como prima ni comisión del canal (ni
      emitida ni futura) en los indicadores.
    - El detalle del cliente muestra la fecha de emisión, la fecha de
      cancelación y la cuota desde la que se canceló.
    - Carga por Excel: identifica la póliza por cédula del cliente + placa o
      IMEI + producto; es todo o nada (si una fila falla no se cancela ninguna).

19. **Nivelación por cancelación.** Toda cancelación genera un registro en
    `NIVELACION` con `valor = Σ AMORTIZACION_MENSUAL.nivelacion_acumulada` de
    los meses `cuota_desde .. cuota_hasta` (las cuotas canceladas). Es un
    valor **interno**: no se muestra al canal ni al cliente. Queda en estado
    `PENDIENTE` hasta que se defina su cobro/visualización.
    - **Pérdida total** (`tipo = 'PERDIDA_TOTAL'`, solo cancelación
      individual): la prima se considera devengada hasta el **fin del año de
      vigencia en curso**. Con `k` = primera cuota cancelada (mes del
      siniestro) y `H = min(ceil(k/12)·12, última cuota)`:
      `prima_pendiente = Σ prima_total_mes (k..H)`,
      `nivelacion_acumulada = AMORTIZACION_MENSUAL.nivelacion_acumulada` del
      mes `k−1` (0 si `k = 1`) y `valor = prima_pendiente − nivelacion_acumulada`
      (prima devengada hasta el fin del año menos las cuotas fijas de los meses
      anteriores). Es el valor a descontar de la indemnización; se guarda con su
      desglose y `NIVELACION.cuota_hasta = H`. La fecha del siniestro no puede
      ser futura ni anterior a la emisión. El canal ve que la póliza se canceló
      por pérdida total (fecha y reclamo), nunca el valor; la aseguradora ve el
      desglose en el detalle de la póliza.

20. **Ramo Asistencia Celular.** `RAMO_BASE.nombre = 'ASISTENCIA_CELULAR'`.
    Funciona con los mismos módulos que VEHICULO y se configura por canal.
    - **Una tasa por producto:** `PRODUCTO.tasa_mensual` (decimal 0..1) se
      aplica al valor asegurado de cada mes, en todos los años de vigencia. No
      usa `RIESGO_*`, `TASA_POR_NIVEL_RIESGO`, `TARIFA_BASE` ni
      `TASA_ANUAL_PRODUCTO`. `COTIZACION.tasa_promedio` guarda la tasa anual
      (`tasa_mensual * 12`) y `nivel_riesgo` queda `NULL`. Sin `tasa_mensual`
      no se puede cotizar.
    - Cargos, impuestos (`PARAMETRO_MODELO_MENSUAL`), depreciación
      (`TABLA_DEPRECIACION`), comisión del canal, cuota fija y nivelación son
      los mismos de VEHICULO.
    - **Bien asegurado:** `VEHICULO` representa el bien (nombre histórico).
      `tipo_bien` distingue `VEHICULO` y `CELULAR`; `CELULAR` exige `imei` de
      15 dígitos y `VEHICULO` exige `uso`. Un bien solo se reutiliza en
      productos de su mismo ramo y una cotización no cambia de ramo. Si el
      bien de una orden (vehículo o celular) lo usa otra cotización, editar la
      orden crea otro registro y no altera el de la otra.
    - **Ramo del producto:** solo cambia si no tiene cotizaciones, y al cambiar
      se desactivan sus coberturas.
    - **Cobertura cerrada:** la cotización incluye todas las coberturas
      activas del producto; no se pueden desmarcar y el servidor lo exige.
      Cada una lleva su condición (`PRODUCTO_COBERTURA.condicion`, o
      `COBERTURA_BASE.descripcion_generica` si es `NULL`), que se congela en
      `COTIZACION_COBERTURA.condicion_aplicada`. Una cobertura sin condición
      se muestra como "Incluida".
    - **Productos iniciales:** Cobertura Cerrada (0,48 % mensual) y Cobertura
      Cerrada + Desgravamen (0,78 % mensual). Desgravamen depende del plan: solo
      la lleva el segundo producto.
    - **Certificado propio:** plantilla de Asistencia Celular con equipo, IMEI
      y tabla Cobertura / Condición; la numeración y el envío son los de la
      regla 17.
    - **Consultas con ambos ramos:** las pantallas y Excel muestran los dos
      ramos juntos, con etiqueta de ramo y placa o IMEI; la aseguradora puede
      filtrar por ramo. El ramo sale de `PRODUCTO → ASEGURADORA_RAMO →
      RAMO_BASE`.

21. **Aislamiento entre canales.** `CLIENTE` es único en la plataforma y puede
    estar vinculado a varios canales (`CANAL_CLIENTE`); por ejemplo, un
    vehículo con el canal A y un celular con el canal B. Cada canal ve solo
    la información de sus propias órdenes, aunque el cliente sea el mismo.
    - **Canal dueño de una orden:** `COTIZACION.canal_id`. En autogestión es
      `NULL` y el dueño es `PRODUCTO.canal_id` (INDIVIDUAL). Pantallas,
      reportes, Excel y resúmenes usan `coalesce(COTIZACION.canal_id,
      PRODUCTO.canal_id)`.
    - **Cliente existente:** si el canal registra una cédula o correo que ya
      existe, el cliente se reutiliza y se vincula sin aviso. En el registro
      uno a uno solo se llenan los datos personales que estén vacíos; la carga
      masiva los actualiza (regla 7).
    - **Bienes:** un canal solo ve y reutiliza los vehículos o celulares que
      aparecen en sus propias cotizaciones; nunca los que el cliente registró
      con otro canal o por autogestión. El cliente en autogestión sí ve todos
      sus bienes.
    - **Canal del producto:** solo cambia si el producto no tiene
      cotizaciones; si ya las tiene, se crea otro producto.

---

## 5. Motor de cálculo (resumen — detalle completo en `UNINOVA_NOW_spec_modelo_datos.md`)

La lógica es la misma del Excel original, pero **todas las búsquedas ahora
filtran primero por `producto_id`** antes de aplicar la fórmula.

**Hallazgo clave de la auditoría**: los 8 primeros componentes del promedio
(`P12:P19` en el Excel — modelo, uso, ciudad, género, color, estado civil,
edad, monto asegurado) **no tienen cada uno su propia tasa** — las 8 fórmulas
devuelven un valor de la misma celda `PARAMETRIZACIÓN!B9:B11`. Es decir, son
8 formas distintas de clasificar al cliente/vehículo en **Alto/Moderado/Bajo**,
y las 3 categorías comparten **una sola escala de tasas** (`0.042 / 0.036 /
0.029` en el caso de prueba). Solo el 9º componente (`P20`, tiempo de crédito
+ tipo de vehículo) tiene una tasa verdaderamente independiente, tomada de
`TARIFICACIÓN!I3:I14` (valores como 0.049, 0.044, etc., distintos a la escala
de los otros 8).

Por eso `RIESGO_MODELO`, `RIESGO_CIUDAD`, `RIESGO_GENERO`, `RIESGO_USO` y
`RIESGO_MONTO_ASEGURADO` **no guardan una tasa propia** — igual que
`RIESGO_COLOR`, `RIESGO_ESTADO_CIVIL` y `RIESGO_EDAD`, solo clasifican en
`nivel_riesgo` (1/2/3). La tasa real de esos 8 componentes sale de la nueva
tabla **`TASA_POR_NIVEL_RIESGO`** (por producto: nivel → tasa), que es la
que cada aseguradora configura para su escala Alta/Moderada/Baja:

```
tasa_promedio(cotizacion) = AVERAGE(
    tasa_por_nivel(nivel_riesgo de RIESGO_MODELO          WHERE producto_id = X),
    tasa_por_nivel(nivel_riesgo de RIESGO_USO             WHERE producto_id = X),
    tasa_por_nivel(nivel_riesgo de RIESGO_CIUDAD          WHERE producto_id = X),
    tasa_por_nivel(nivel_riesgo de RIESGO_GENERO          WHERE producto_id = X),
    tasa_por_nivel(nivel_riesgo de RIESGO_COLOR           WHERE producto_id = X),
    tasa_por_nivel(nivel_riesgo de RIESGO_ESTADO_CIVIL    WHERE producto_id = X),
    tasa_por_nivel(nivel_riesgo de RIESGO_EDAD            WHERE producto_id = X,
                    edad = calculada a partir de CLIENTE.fecha_nacimiento
                    en la fecha de la cotización, nunca un valor fijo guardado),
    tasa_por_nivel(nivel_riesgo de RIESGO_MONTO_ASEGURADO WHERE producto_id = X),
    tasa_por_tarifa_base   (TARIFA_BASE WHERE producto_id = X,        -- ÚNICO componente
                             tipo_vehiculo_id = VEHICULO.tipo_vehiculo_id,   -- con tasa
                             tiempo_credito = derivado de anios_vigencia,     -- INDEPENDIENTE
                             riesgo_marca = nivel_riesgo de RIESGO_MODELO,
                             riesgo_ciudad = nivel_riesgo de RIESGO_CIUDAD,
                             riesgo_genero = nivel_riesgo de RIESGO_GENERO,
                             riesgo_uso = nivel_riesgo de RIESGO_USO)
)
-- donde tasa_por_nivel(n) = lookup(TASA_POR_NIVEL_RIESGO WHERE producto_id = X, nivel_riesgo = n)

nivel_riesgo(cotizacion) = nivel_riesgo de RIESGO_MODELO del vehículo cotizado
cobertura_perdidas = lookup(TABLA_PERDIDAS WHERE producto_id = X, nivel_riesgo)
```

**Nota**: `TARIFA_BASE.depreciacion` (heredada de la columna "DEPRECIACIÓN" de
`TARIFICACIÓN`) es un valor distinto al de `TABLA_DEPRECIACION` (que sí está
conectada y es la que efectivamente se usa en el modelo de amortización
mensual). Se conserva en `TARIFA_BASE` como referencia/reporte de esa
combinación de tipo de vehículo + riesgos, pero **no reemplaza** a
`TABLA_DEPRECIACION` en el cálculo mes a mes.

El **modelo de amortización mensual** (valor asegurado que se deprecia mes a
mes, prima neta, impuestos, cuota fija por promedio y nivelación acumulada)
se mantiene exactamente igual a la sección 4.3 de `UNINOVA_NOW_spec_modelo_datos.md`,
usando `PARAMETRO_MODELO_MENSUAL` (por producto) en vez de constantes fijas.

Además, por cada mes se calcula `comision_canal = prima_neta_mes *
COTIZACION.comision_canal_pct` (ver regla 15 de la sección 4). Es un valor
interno de la aseguradora/canal y **no** interviene en `subtotal`, `iva`,
`prima_total_mes` ni `cuota_fija`; solo se guarda en `AMORTIZACION_MENSUAL`
para liquidación al canal y para los indicadores del panel.

**Tasa aplicable por año de vigencia** (evidencia tomada directamente del
Excel, hoja `MODELO MENSUALIZADO`, celdas `H6:H10`):

```
tasa_anual(y=1) = tasa_promedio de la cotización   -- celda H6: =COTIZACIÓN!I11 (fórmula)
tasa_anual(y>1) = lookup(TASA_ANUAL_PRODUCTO WHERE producto_id = X, numero_anio = y)
                                                     -- celdas H7:H10: valores fijos (0.0352),
                                                     -- tipeados a mano en el Excel original.
                                                     -- En la plataforma esto se vuelve
                                                     -- configurable por la aseguradora
                                                     -- en TASA_ANUAL_PRODUCTO, en vez de
                                                     -- que cada agente lo escriba a mano
                                                     -- por cotización.
```

En **Asistencia Celular** (regla 20) no hay promedio de factores:
`tasa_anual(y) = PRODUCTO.tasa_mensual * 12` para todo `y`.

Si `TASA_ANUAL_PRODUCTO` no tiene una fila para un `numero_anio` específico
(ej. la aseguradora solo configuró hasta el año 3 pero la póliza es a 5 años),
el sistema debe repetir la tasa del último año configurado — nunca dejar el
cálculo sin tasa.

---

### Registro de pagos por canal

El menú **Pagos** de `USUARIO_CANAL` permite consultar cuotas de pólizas emitidas
de su canal y aseguradora. Filtra por rango inclusivo de `fecha_vencimiento`,
uno o varios productos y estado. El mes afectado es el mes de vencimiento de
la cuota, independiente de la fecha en que se registra el pago.

- Cada fila corresponde a una `TABLA_COBRANZA`. Se puede seleccionar una,
  varias o todas las cuotas por cobrar del filtro, incluyendo otras páginas.
- Se paga el saldo completo: `monto - SUM(PAGO.monto_pagado WHERE estado =
  'REGISTRADO')`. Los pagos anulados no reducen el saldo. No se capturan abonos
  parciales en este proceso; se respetan los abonos registrados previamente.
- **Orden obligatorio:** las cuotas de una póliza se pagan en orden. Una cuota
  solo se paga si todas sus cuotas anteriores por cobrar están pagadas o van en
  el mismo lote. Las cuotas cuya póliza tiene una cuota anterior por cobrar fuera
  del filtro no son seleccionables. Quitar una cuota de la selección quita
  también las siguientes de esa póliza; con "todas las del filtro" se puede
  desmarcar sin afectar el resto de la selección.
- **Pago por adelantado:** se permite pagar cuotas que aún no vencen. Una póliza
  con cuotas pagadas solo puede cancelarse desde la cuota siguiente a la última
  pagada (la cancelación nunca afecta cuotas `PAGADO`).
- La fecha de pago no puede ser futura ni anterior a `POLIZA.fecha_emision`.
- Cada cuota seleccionada genera un `PAGO` con fecha real del pago (no futura),
  método, referencia opcional y usuario autenticado; queda `PAGADO`. Las cuotas
  pagadas o canceladas no son seleccionables. Cuotas anteriores no canceladas
  de una póliza cancelada sí pueden cobrarse.
- El servidor valida pertenencia, saldo y estados nuevamente. Si el número
  de cuotas o total cambió respecto a la confirmación, rechaza el lote completo
  y solicita actualizar la consulta. Límite por operación: 10.000 cuotas.
- El lote se registra en una transacción con bloqueo ordenado de pólizas y
  cuotas, compartiendo el bloqueo de póliza con cancelaciones. No hay éxitos
  parciales ni duplicados por reenvíos concurrentes. Se auditan tanto el pago
  como el cambio de estado de cada cuota.
- El estado vencido de consulta incluye cuotas pendientes cuya fecha de
  vencimiento es anterior a hoy en `America/Guayaquil`.

**Indicadores de cobranza del Resumen de la aseguradora** (mismo alcance de la
regla 15; cuotas sin `CANCELADA`, pagos con `estado = 'REGISTRADO'`, "hoy" en
`America/Guayaquil`):

- **Recaudado:** `SUM(PAGO.monto_pagado)` con `fecha_pago` dentro del período.
- **Exigible:** `SUM(TABLA_COBRANZA.monto)` de las cuotas que vencen en el
  período y no después de hoy; **pagado del exigible** = lo pagado de esas
  cuotas (tope: su monto).
- **Efectividad:** pagado del exigible / exigible (sin dato si el exigible es 0).
- **Por cobrar (a hoy):** saldo de cuotas `PENDIENTE|VENCIDO` que vencen desde hoy.
- **Mora (a hoy):** saldo de cuotas `PENDIENTE|VENCIDO` con vencimiento anterior
  a hoy, y número de pólizas con saldo vencido.
- **Antigüedad de la mora:** ese saldo por días de atraso en tramos 1–30,
  31–60, 61–90 y más de 90 (monto, cuotas y pólizas).
- **Cobranza por canal:** exigible, pagado, efectividad, mora y pólizas en mora
  de cada canal; solo se muestra con "Todos los canales".

### Pagos de la aseguradora y conciliación

La aseguradora (`ADMIN_ASEGURADORA`) consulta en **Pagos** los `PAGO` en estado
`REGISTRADO` que notificaron sus canales: una fila por cuota pagada.

- **Alcance:** igual que el Resumen de la aseguradora (regla 15): solo su
  aseguradora; Canal (todos o uno activo) → Productos (todos o los activos del
  canal elegido), por el canal dueño del producto (`PRODUCTO.canal_id`). Los ids
  ajenos a la aseguradora se descartan.
- **Fechas:** se filtra por `PAGO.fecha_pago` (por defecto, el mes en curso).
  Filtros adicionales: estado de conciliación (todos, por conciliar,
  conciliados) y método de pago.
- **Conciliar** = la aseguradora confirma que recibió el pago: se guarda
  `conciliado_en` y `conciliado_por_id`. Es una marca interna: no cambia montos,
  `PAGO.estado`, el estado de la cuota ni nada que vea el canal o el cliente. Se
  puede **quitar la conciliación** (vuelven a `NULL`) para corregir errores. Se
  concilian pagos sueltos o todos los del filtro (con exclusiones); el servidor
  vuelve a aplicar el alcance de la aseguradora y solo cambia los pagos que
  están en el estado contrario. Cada cambio se audita (`AUDITORIA`, entidad
  `PAGO`, acción `EDICION`, con `conciliado_en`/`conciliado_por_id` antes y
  después).
- **Excel:** exporta todos los pagos del filtro (sin paginar) con cliente,
  póliza, vehículo, producto, canal, cuota, vencimiento, monto, método,
  referencia, quién registró y la conciliación.

### Pólizas emitidas y vencimientos (aseguradora)

Mismo alcance que el Resumen de la aseguradora (regla 15: canal dueño del
producto y productos activos validados).

- **Pólizas emitidas:** filtra por `POLIZA.fecha_emision` (por defecto, el año
  en curso), estado de la póliza y texto (cliente, cédula/RUC, placa, IMEI, número
  de póliza). El detalle muestra condiciones (coberturas y deducibles congelados
  en la cotización) y las cuotas con sus pagos `REGISTRADO`; el Excel trae una
  hoja de pólizas con sus condiciones y otra con cuotas y pagos.
- **Vencimientos:** pólizas **no canceladas** (`VIGENTE` o `VENCIDA`) cuyo
  `POLIZA.fecha_fin_vigencia` cae en el rango (por defecto, de hoy a 90 días;
  un rango pasado muestra las que vencieron sin renovar). Días restantes =
  fin de vigencia − hoy (`America/Guayaquil`); se marcan las pólizas con cuotas
  vencidas sin pagar.

## 6. Roles y permisos (resumen para el backend)

| Perfil | Puede |
|---|---|
| `ADMIN_PLATAFORMA` | Crear/editar aseguradoras, crear `ADMIN_ASEGURADORA`, ver todo el sistema |
| `ADMIN_ASEGURADORA` | Configurar productos, canales, coberturas, cláusulas, tarifas/riesgos de **su** aseguradora; crear `USUARIO_CANAL` propios; ver cotizaciones/pólizas/cobranzas de su aseguradora; consultar, conciliar y exportar los pagos registrados por sus canales |
| `USUARIO_CANAL` | Cotizar y gestionar clientes dentro de su canal/aseguradora asignada; corregir sus Órdenes de Emisión pendientes y regenerar/enviar su certificado; cancelar pólizas vigentes de su canal (individual o Excel); consultar y registrar pagos completos de cuotas de su canal desde Pagos |
| `CLIENTE` | Registrarse, cotizar (autogestión), ver sus propias cotizaciones/pólizas/cobranzas, aceptar/rechazar cotizaciones |

**Acceso a la base de datos (regla general):** estos permisos se aplican en el
servidor (Server Actions, Route Handlers) con sesión propia; la base **no** se
expone a la API pública de Supabase. Por eso **todas** las tablas de `public`
llevan RLS activado **sin políticas** + `revoke all` a `anon, authenticated`,
y sólo las tocan `service_role` (cliente admin) y la conexión directa de
Postgres, que no están sujetas a RLS. Toda tabla nueva debe crearse con ese
mismo patrón; no existe cliente Supabase con la anon key en la aplicación.

### 6.1 Alcance del panel `ADMIN_PLATAFORMA`

El panel de plataforma tiene navegación propia y separada de `CLIENTE`. Sus
mantenimientos son: aseguradoras, suscripciones y asignación de planes,
planes de suscripción, catálogos globales (`CIUDAD`, `RAMO_BASE`,
`COBERTURA_BASE`, `CLAUSULA_BASE`, `DEDUCIBLE_BASE`) y creación de usuarios
`ADMIN_ASEGURADORA`. También ofrece una vista global de los indicadores de la
plataforma.

`ADMIN_PLATAFORMA` no mantiene marcas, modelos, canales, productos ni tablas
de riesgo/tarifa. Esas configuraciones pertenecen a `ADMIN_ASEGURADORA` y
deben quedar aisladas por `producto_id`. El administrador de plataforma puede
ver su existencia para supervisión, pero no editarlas desde sus mantenimientos
operativos.

### 6.2 Alcance del panel `ADMIN_ASEGURADORA`

El panel de aseguradora tiene navegación propia y siempre opera dentro de la
`aseguradora_id` asignada al usuario autenticado. Sus mantenimientos son:
canales, productos y toda la configuración aislada por producto (tipos de
vehículo, marcas/modelos y niveles de riesgo, factores de riesgo, tasas,
tarifas, depreciación, pérdidas, coberturas, cláusulas y deducibles). También
permite crear y administrar credenciales `USUARIO_CANAL` únicamente para
canales de su misma aseguradora.

Este perfil puede consultar las cotizaciones, pólizas y cobranzas generadas
para su aseguradora, pero no puede acceder ni modificar datos de otros tenants,
planes de suscripción o catálogos globales. Marcas y modelos no son un catálogo
global: se administran en `RIESGO_MODELO` para cada `producto_id`.

---

## 7. Sugerencia de orden de construcción (referencial — tú decides el ritmo real con Claude Code)

No se pide construir todo de una vez. Como referencia, el orden natural sería:

1. Esquema de base de datos completo en Supabase (todas las tablas de este documento) + seed de `CIUDAD` y `PERFIL`.
2. Módulo de autenticación por tabla propia (registro pendiente, activación por correo, Argon2id, sesiones opacas en cookie, login `USUARIO` y login `CLIENTE`, cascada de creación de credenciales).
3. CRUD de configuración de producto para `ADMIN_ASEGURADORA` (canales, productos, coberturas, cláusulas, tablas de riesgo/tarifas).
4. Motor de cotización (cálculo de tasa, riesgo, cuota mensual y tabla de amortización) — reutilizando el caso de prueba del Excel para validar.
5. Flujo de aceptación de cotización → emisión de póliza → generación de tabla de cobranza.
6. Registro manual de pagos contra cobranza.
7. (Futuro) Integración de pasarela de pago real.

---

## 8. Caso de prueba de referencia

Usar el mismo caso de prueba documentado en `UNINOVA_NOW_spec_modelo_datos.md`
(sección 7), pero creando primero: una `ASEGURADORA` de prueba, un `PRODUCTO`
"Vehicular Individual" en canal `INDIVIDUAL`, con `aplica_todas_ciudades =
true`, y cargando las tablas `RIESGO_*` / `TARIFA_BASE` con los mismos valores
del Excel (ya extraídos en los CSV de `csv_export/`). El resultado del motor
de cálculo debe coincidir con:
- `tasa_promedio ≈ 0.035556`
- `nivel_riesgo → ALTO`
- `cuota_fija_mensual ≈ 101.768`

### 8.1 Parametrización operativa del producto de demostración

La cotización de referencia combina los niveles de riesgo `1,1,1,2` para
modelo, ciudad, género y uso. El Excel solo exponía algunas filas homogéneas
de `TARIFA_BASE`, por lo que esas filas no cubren todas las combinaciones que
puede producir un formulario real. Para el producto de demostración se debe
sembrar una matriz completa de las cuatro dimensiones (3⁴ por cada tipo de
vehículo y tramo de vigencia), tomando la banda de tarifa correspondiente al
promedio redondeado de sus cuatro niveles. Esto es exclusivamente una
parametrización inicial del producto demo; cada aseguradora podrá reemplazarla
por su propia matriz comercial.

La combinación del caso de referencia (`1,1,1,2`, vehículo liviano particular,
vigencia de 4 años) debe resolver a tasa `0.035`, para conservar los resultados
validados del Excel.

### 8.2 Fórmulas mensuales verificadas contra el Excel

Para cada año se toma el valor asegurado al inicio del año y se calcula una
depreciación lineal en sus doce meses. El primer año usa
`NUEVO_1ER_ANIO`/`USADO_1ER_ANIO`; los siguientes usan
`NUEVO_DESDE_2DO`/`USADO_DESDE_2DO`.

```
depreciacion_anual = valor_inicio_anio * porcentaje_depreciacion
depreciacion_mensual = depreciacion_anual / 12
valor_asegurado_mes = valor_inicio_anio - depreciacion_mensual * indice_mes_del_anio
prima_neta_mes = valor_asegurado_mes * tasa_anual / 12
comision_canal = prima_neta_mes * comision_canal_pct   -- interno; NO entra en subtotal/iva/cuota_fija
super_bancos = prima_neta_mes * super_bancos_pct
seguro_campesino = prima_neta_mes * seguro_campesino_pct
subtotal = prima_neta_mes + super_bancos + seguro_campesino + derechos_emision_valor
iva = subtotal * iva_pct
prima_total_mes = subtotal + iva
cuota_fija = promedio(prima_total_mes de todos los meses de vigencia)
diferencia = cuota_fija - prima_total_mes
nivelacion_acumulada = suma acumulada de diferencia
```

El índice mensual dentro de cada año comienza en cero, de modo que el mes 1
conserva el valor asegurado inicial y el mes 13 conserva el valor resultante al
cierre del primer año. Los importes se guardan con la precisión definida en el
esquema y solo se redondean a dos decimales para presentación.

En Asistencia Celular `tasa_anual / 12 = tasa_mensual`, por lo que
`prima_neta_mes = valor_asegurado_mes * tasa_mensual`. Referencia: celular de
$800, 1 año, sin depreciación y con los cargos por defecto → cuota **$5,17**
(0,48 %) y **$8,04** (0,78 %).
