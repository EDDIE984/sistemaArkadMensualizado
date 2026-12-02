-- Ramo Asistencia Celular (ER, regla 20). Aditiva e idempotente: se aplica ANTES
-- de desplegar el código. No cambia datos de pólizas ni cotizaciones existentes.

begin;

-- 1. Ramo y plan que lo habilita.
insert into ramo_base (nombre, descripcion)
values ('ASISTENCIA_CELULAR', 'Asistencia para equipos celulares')
on conflict (nombre) do nothing;

insert into plan_suscripcion_ramo (plan_suscripcion_id, ramo_base_id)
select p.id, r.id from plan_suscripcion p join ramo_base r on r.nombre = 'ASISTENCIA_CELULAR'
where p.nombre = 'ENTERPRISE'
on conflict do nothing;

-- 2. Tasa única mensual por producto.
alter table producto add column if not exists tasa_mensual numeric(8,6);
alter table producto drop constraint if exists producto_tasa_mensual_chk;
alter table producto add constraint producto_tasa_mensual_chk
    check (tasa_mensual is null or (tasa_mensual > 0 and tasa_mensual <= 1));

-- 3. Bien asegurado: vehículo o celular.
alter table vehiculo add column if not exists tipo_bien text not null default 'VEHICULO';
alter table vehiculo add column if not exists imei text;
alter table vehiculo alter column uso drop not null;
alter table vehiculo drop constraint if exists vehiculo_tipo_bien_chk;
alter table vehiculo add constraint vehiculo_tipo_bien_chk check (
    (tipo_bien = 'VEHICULO' and uso is not null and imei is null)
    or (tipo_bien = 'CELULAR' and imei is not null and imei ~ '^[0-9]{15}$' and uso is null and placa is null)
);
create index if not exists idx_vehiculo_imei on vehiculo(imei) where imei is not null;

-- 4. Asistencia Celular no clasifica riesgo.
alter table cotizacion alter column nivel_riesgo drop not null;

-- 5. Condición de cada cobertura (configuración y snapshot).
alter table producto_cobertura add column if not exists condicion text;
alter table cotizacion_cobertura add column if not exists condicion_aplicada text;

-- 6. Catálogo de coberturas por ramo. Las coberturas que ya existen son de
--    vehículos; solo se marcan la primera vez, al crear la columna.
do $$
begin
    if not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'cobertura_base' and column_name = 'ramo_base_id'
    ) then
        alter table cobertura_base add column ramo_base_id uuid references ramo_base(id);
        update cobertura_base set ramo_base_id = (select id from ramo_base where nombre = 'VEHICULO');
    end if;
end
$$;
alter table cobertura_base add column if not exists orden int not null default 0;

insert into cobertura_base (nombre, descripcion_generica, ramo_base_id, orden)
select v.nombre, v.condicion, r.id, v.orden
from (values
    (1,  'Robo del equipo',          'Desde el inicio de vigencia, sin carencia'),
    (2,  'Rotura de pantalla',       'Reparación con display incluido'),
    (3,  'Daños por líquidos',       'Diagnóstico y reparación'),
    (4,  'Daños por arena',          'Limpieza y reparación de componentes'),
    (5,  'Caídas e impactos',        'Reparación de daños parciales'),
    (6,  'Abrasión',                 'Reparación de daños estéticos o funcionales, según evaluación'),
    (7,  'Piezas defectuosas',       'Sustitución de componentes'),
    (8,  'Bloqueo de patrón',        'Asistencia técnica para recuperación de acceso'),
    (9,  'Garantía de fábrica',      'Gestión, seguimiento y coordinación'),
    (10, 'Daño total irreparable',   'Reposición del dispositivo'),
    (11, 'Robo',                     'Reposición por equipo equivalente o indemnización'),
    (12, 'Desgravamen',              null)
) as v(orden, nombre, condicion)
join ramo_base r on r.nombre = 'ASISTENCIA_CELULAR'
where not exists (
    select 1 from cobertura_base cb where cb.ramo_base_id = r.id and cb.nombre = v.nombre
);

-- 7. Inspección: "carrocería" y tomas de celular.
alter table inspeccion drop constraint if exists inspeccion_carroceria_check;
alter table inspeccion add constraint inspeccion_carroceria_check check (carroceria in
    ('SEDAN','SUV','STATION_WAGON','HATCHBACK','LCV','CAMIONETA','MINIVAN','CELULAR'));

alter table inspeccion_foto drop constraint if exists inspeccion_foto_slot_check;
alter table inspeccion_foto add constraint inspeccion_foto_slot_check check (slot in (
    'FRENTE','ATRAS','LATERAL_DERECHO','LATERAL_IZQUIERDO',
    'MOTOR','CAJUELA','INTERIOR_TABLERO',
    'ASIENTOS_DELANTEROS','ASIENTOS_TRASEROS',
    'PUERTA_INT_DELANTERA_IZQ','PUERTA_INT_DELANTERA_DER',
    'PUERTA_INT_TRASERA_IZQ','PUERTA_INT_TRASERA_DER',
    'CEL_FRENTE','CEL_ATRAS','CEL_LATERAL_IZQUIERDO','CEL_LATERAL_DERECHO',
    'CEL_PUERTO_CARGA','CEL_IMEI'));

commit;
