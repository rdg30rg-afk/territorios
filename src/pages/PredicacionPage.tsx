/**
 * VISTA DEL HERMANO
 *
 * Quien entra: un publicador de 70 anios, parado en una esquina, con sol de
 * frente y el telefono en la mano. Viene a una de dos cosas, y no siempre a
 * la misma: saber donde y a que hora es la salida de hoy, o saber que le
 * falta de su territorio personal.
 *
 * Vive fuera del AppShell a proposito: tiene sus propias pestanias abajo y
 * dos navegaciones a la vez no son navegacion.
 *
 * Tres reglas que gobiernan el CSS (src/styles/vista-hermano.css):
 *   1. Nada por debajo de 16px. Afuera y con sol, 14 no alcanza.
 *   2. Todo lo que se toca mide 56px de alto como minimo.
 *   3. El color nunca es el unico portador de significado: siempre va con
 *      un icono y con una palabra.
 *
 * Diferencia con el prototipo: los lados ya NO se calculan aca. Vienen de
 * manzana_lados, con id propio. El calculo en el navegador era derivado del
 * poligono, asi que al redibujar cambiaban de cantidad y de orden, y la
 * cobertura habria quedado apuntando a otra calle.
 */
import { conduccionAparte as cualConduccionVaAparte } from '../lib/conduccionAparte'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import L from 'leaflet'
import { useAuth } from '../context/useAuth'
import { conSalidasDePrueba, modoSimulacion } from '../lib/simulacion'
import { supabase } from '../lib/supabase'
import { readAllRows } from '../lib/readAllRows'
import { latestEventsAt, validAt } from '../lib/coverageHistory'
import { useCoverageOutbox } from '../lib/useCoverageOutbox'
import { MENSAJE_FALTA_HABILITAR_ADMIN, type CoverageInput } from '../lib/coverageOutbox'
import { avisoMarcandoComoAdmin, conOrigenAdmin, esAdminQueMarca, marcaComoAdmin, territorioDeLaDireccion } from '../lib/marcaComoAdmin'
import {
  DIAS_PARA_INFORMAR, avisosDeRechazo, botonDeTamanio, cerrarRechazo, cuandoDeLaSalida, desdeHaceDias, estadoDeInforme,
  hora24, leerRechazosCerrados, nombreDeTamanio, quienConduce, resumenDeSoloTipos, rotuloDeLaSalida,
  salidasSinInformar, siguienteTamanio, tamanioGuardado, textoFaltan, type ResultadoDeSalida,
} from '../lib/vistaHermanoSalidas'
import { canMarkSalidaNotHeld, canReportSalida } from '../lib/salidaPermissions'
import { crearPdfSalida, descargarPdf } from '../lib/salidaPdf'
import { InformePredicacionFlow, type InformePredicacionAction } from '../components/InformePredicacionFlow'
import { MiCuenta } from '../components/MiCuenta'
import { CoverageCorrectionForm } from '../components/CoverageCorrectionForm'
import { prepareCoverageCorrection } from '../lib/coverageCorrection'
import { ponerFondo as ponerTeselas } from '../lib/fondoMapa'
import { ponerNombresDeCalles } from '../lib/capaNombresCalles'
import { useDondeEstoy } from '../lib/useDondeEstoy'
import { cuidarLetras } from '../lib/despejarLetras'
import { cuidarEncuadre, type CuidadorDeEncuadre } from '../lib/cuidarEncuadre'
import { alTocarElMapa } from '../lib/blindajeToques'
import {
  coordenadasDePuntoCatalogado,
  sePuedeLlegar,
  urlComoLlegar,
  type ModoLlegar,
  type PuntoParaLlegar,
} from '../lib/comoLlegar'
import {
  esMiembroPendiente,
  filtrosSalidas,
  panelesHoy,
  puedePedirTerritorio,
  salidaCorrespondeAlGrupo,
  tieneGrupo,
  tituloSalidaGrupo,
  type ContextoHermano,
} from '../lib/vistaHermano'
import { ElegirDeLista } from '../components/ElegirDeLista'
import { ElegirTerritorio } from '../components/ElegirTerritorio'
import { CampoCodigoGrupo } from '../components/CampoCodigoGrupo'
import { EsperaAprobacionGrupo } from '../components/EsperaAprobacionGrupo'
import { TerritorioDelGrupo } from '../components/TerritorioDelGrupo'
import { HojaMiGrupo } from '../components/HojaMiGrupo'
import { Icono } from '../components/Icono'
import { Modal } from '../components/Modal'
import { SimboloTerritorios } from '../components/SimboloTerritorios'
import { AvisoDeshacer } from '../components/AvisoDeshacer'
import { MarcasPendientes } from '../components/MarcasPendientes'
import { AvisoDeCopia, EstadoMapaSinSenal } from '../components/MapaSinSenal'
import {
  almacenDelTelefono,
  guardarAsignaciones,
  guardarCopiaDeMapa,
  leerAsignacionesGuardadas,
  leerCopiaDeMapa,
} from '../lib/almacenSinSenal'
import { VERSION_COPIA, copiaALaVista, pareceFaltaDeRed, type CausaDeCopia } from '../lib/copiaDeMapa'
import {
  DURACION_DESHACER_MS,
  DURACION_DESHECHA_MS,
  cambiosParaMarcar,
  entradasDeMarca,
  entradasParaDeshacer,
  textoDeMarca,
  textoSinCambio,
  textoDePisada,
  TEXTO_MARCA_NO_GUARDADA,
  TEXTO_NO_SE_DESHIZO,
  type Alcance,
  type CambioDeMarca,
  type MarcaReciente,
} from '../lib/deshacerMarca'
import { estadosEnPantalla } from '../lib/conciliarCobertura'
import {
  apilar,
  cuentaDeAvance,
  desapilar,
  estadoDespuesDeMarcar,
  ARRANQUE_DEL_MARCADO,
  esToqueRepetido,
  guiaParaMarcar,
  TOQUE_REPETIDO_MS,
  frasesDeRumbo,
  rumboUnico,
  signoDeEstado,
  vibrarAlMarcar,
} from '../lib/marcadoFacil'
import { altoDelMapaMarcando, hayQueEncuadrar, ENCUADRE_CON_FRANJA, ENCUADRE_SIN_FRANJA } from '../lib/encuadreMapa'
import { mostrarSenalDeMarca } from '../lib/senalDeMarca'
import { BarraDeMarcado, BarraParaEmpezar, type PreguntaDeLaBarra } from '../components/BarraDeMarcado'
import { RepasoDelPin } from '../components/RepasoDelPin'
import {
  CONTEO_VACIO,
  contarCuadras,
  decirConteo,
  fraseDeLaTarjeta,
  textoDeRechazadas,
  totalDelConteo,
  useModoDeEnvio,
} from '../lib/marcasPendientes'
import { textoDelPedidoFallido } from '../lib/pedirTerritorio'
import { AvisoRechazadas } from '../components/AvisoRechazadas'
import { bloquearFondo, enfocarSinMover } from '../lib/vistaHermanoFondo'
import { usePantallaEncendida } from '../lib/pantallaEncendida'
import { useMapaSinSenal } from '../lib/useMapaSinSenal'
import '../styles/vista-hermano.css'
import '../styles/vista-hermano-calle.css'
import '../styles/vista-hermano-marcado.css'
import {
  LEYENDA_DE_ESTADOS,
  estadosALaVista,
  resumirManzana,
  textoDeCuadras,
  type ClaveDeLeyenda,
  type ResumenDeManzana,
} from '../lib/estadoManzana'
import { elegirManzana } from '../lib/elegirCuadra'
import { trazoDeLado } from '../lib/trazoCuadra'
import { bordeDeLado } from '../lib/bordeCuadra'
import {
  elegirCuadraDelLado,
  largoTipicoDeCuadra,
  opcionDeCuadraDudosa,
  preguntaToqueDudoso,
  textoToqueSinCuadra,
  TEXTO_TOQUE_SIN_MANZANA,
} from '../lib/toqueCuadra'
import { prepararTrazos, dibujarTrazo, estadoDelTrazo, estiloMarco, COLOR_TRAZO, RELLENO_AL_MARCAR, SUAVIZADO_AL_MARCAR } from '../lib/estiloTrazo'
import { describirCuadra, motivoHumano, agruparRechazadas } from '../lib/marcasRechazadas'

// Los tres mapas de la pantalla se arman igual.
//
// El nombre de la calle viene pintado adentro de la misma imagen que las
// cuadras, asi que un relleno opaco lo tacha, y parado en la esquina saber
// en que calle estas es la mitad de lo que se le pide a un mapa. La capa de
// manzanas se pinta en modo "multiply": el color se multiplica contra lo que
// hay debajo en vez de reemplazarlo, y lo oscuro de abajo -las lineas de las
// calles y sus nombres- atraviesa el color entero.
// Opciones comunes de los mapas con los que se interactúa: zoom hasta poder
// distinguir una cuadra de la de enfrente (las teselas se agrandan después
// del 19) y rueda un poco más ágil para el mouse.
const OPCIONES_MAPA: L.MapOptions = {
  zoomAnimation: false,
  maxZoom: 21,
  zoomControl: false,
  wheelPxPerZoomLevel: 70,
  // Sin esto el encuadre baja al zoom entero de abajo y el territorio queda
  // chico, en la mitad del ancho.
  zoomSnap: 0.25,
}

// Encuadrar al territorio con poco margen, en píxeles y no en proporción, y
// dejando libre la franja de controles de abajo (encuadreMapa): ni «Dónde
// estoy» ni − + tapan una manzana al abrir ni al «Volver al territorio».
const ENCUADRE: L.FitBoundsOptions = ENCUADRE_CON_FRANJA
// El mapa chico de una salida no tiene controles.
const ENCUADRE_MINI: L.FitBoundsOptions = ENCUADRE_SIN_FRANJA

// Lo que se puede informar al marcar vive en marcadoFacil (ESTADOS_DE_LA_BARRA):
// lo usan igual la barra del publicador y la del conductor.

// − y + van en la franja de abajo, a la derecha («Dónde estoy» va a la
// izquierda, lo pone useDondeEstoy). El crédito del mapa sube a la esquina
// de arriba: abajo quedaba pegado al «−», donde va el pulgar.
function ponerZoom(m: L.Map) {
  L.control.zoom({ position: 'bottomright', zoomInTitle: 'Acercar el mapa', zoomOutTitle: 'Alejar el mapa' }).addTo(m)
  m.attributionControl.setPosition('topright')
  // Dos letras de manzana no se pisan: de lejos, la píldora suelta el signo.
  cuidarLetras(m)
}

function ponerFondo(m: L.Map) {
  // Quien hace el mapa va nombrado: es la condicion de uso de las teselas.
  // Sin el "Leaflet |" adelante, que no le dice nada a nadie.
  m.attributionControl.setPrefix(false)
  ponerTeselas(L, m)
  m.getPane('overlayPane')!.style.mixBlendMode = 'multiply'
  // Las cuadras van en su propio panel, sin multiply: si no, el halo blanco
  // no se ve.
  prepararTrazos(m)
  // Los nombres de calle, legibles y encima de las cuadras (no toman toques).
  ponerNombresDeCalles(L, m)
}

// Se piden las proximas, no todas. Sesenta son mas de un mes de programa:
// nadie parado en una esquina esta averiguando la salida de dentro de dos
// meses, y pedir de mas es lo que rompio esta pantalla.
const SALIDAS_QUE_SE_TRAEN = 60
const LIMITE_CARGA_PROGRAMA_MS = 15_000
const MENSAJE_CARGA_PROGRAMA_LENTA = 'La carga del programa tardó demasiado.'

// Avisos de carga: se retiran solos cuando la recarga sale bien (antes
// quedaban en pantalla aunque ya estuviera todo al día).
const AVISO_PROGRAMA_LENTO = 'El programa tardó demasiado en cargar. Revisá la conexión y tocá Actualizar programa.'
const AVISO_PROGRAMA_FALLO = 'No pudimos actualizar el programa y tus asignaciones. Revisá la conexión y tocá Actualizar programa.'
// Antes mandaba a tocar un botón «Actualizar» que en «Mi territorio» no
// existe (auditoría del marcado, C9). Va con su «Volver a intentar».
const AVISO_COBERTURA_FALLO = 'No pudimos cargar lo que ya está marcado.'
const sinAvisoDeCarga = (visto: string | null, ...retirar: string[]) => (visto && retirar.includes(visto) ? null : visto)

const TAMANIO_GUARDADO = 'vh-tamanio-del-texto'

// Una consulta de red que no resuelve no puede dejar la vista en "Cargando…"
// para siempre. El request subyacente no se cancela aquí, pero la pantalla sí
// recupera el control y permite reintentar sin desmontar el contenido actual.
export function conLimiteDeCarga<T>(request: PromiseLike<T>, timeoutMs = LIMITE_CARGA_PROGRAMA_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(MENSAJE_CARGA_PROGRAMA_LENTA)), timeoutMs)
    Promise.resolve(request).then(
      (value) => {
        if (timer) clearTimeout(timer)
        resolve(value)
      },
      (failure) => {
        if (timer) clearTimeout(timer)
        reject(failure)
      },
    )
  })
}

// Las manzanas que hoy existen. Una manzana retirada por un redibujado
// sigue en la tabla porque los eventos de cobertura apuntan a ella, pero
// no se dibuja.
//
// El filtro puede no existir todavia (base sin la migracion de
// redibujado): si la columna no esta se pide sin filtrar, en vez de
// dejar el mapa vacio mientras el esquema y el cliente van en dos
// entregas distintas.
function manzanasVigentes(cliente: NonNullable<typeof supabase>, territoryId: string) {
  const campos = 'id, label, lat, lng, geometry_geojson'
  const orden = { ascending: true } as const
  return cliente
    .from('territorio_manzanas')
    .select(campos)
    .eq('territory_id', territoryId)
    .is('vigente_hasta', null)
    .order('label', orden)
    .then((res) =>
      res.error?.code === '42703'
        ? cliente
            .from('territorio_manzanas')
            .select(campos)
            .eq('territory_id', territoryId)
            .order('label', orden)
        : res,
    )
}

// Lo que el programa dice de cada salida. Las cuatro ultimas columnas las
// agrega la migracion 20260904120000: mientras no este aplicada, la base
// responde 42703 (la columna no existe) y se pide lo de antes. Que el
// esquema y el cliente viajen en dos entregas distintas no puede dejar al
// hermano sin saber a que hora se sale.
const CAMPOS_SALIDA =
  'id, driver_id, title, notes, territory_id, group_id, meeting_point_name, meeting_point_lat, meeting_point_lng, scheduled_for, tipo, conductor_texto, barrio, priorizar, territorio_codigo'
const CAMPOS_SALIDA_VIEJOS =
  'id, title, notes, territory_id, meeting_point_name, meeting_point_lat, meeting_point_lng, scheduled_for, tipo'

type RespuestaSalidas = {
  data: Record<string, unknown>[] | null
  error: { code?: string; message: string } | null
  count: number | null
}

async function salidasDesde(
  cliente: NonNullable<typeof supabase>,
  desde: string,
): Promise<RespuestaSalidas> {
  const pedir = async (campos: string) =>
    (await cliente
      .from('salidas')
      .select(campos, { count: 'exact' })
      .gte('scheduled_for', desde)
      .order('scheduled_for', { ascending: true })
      .limit(SALIDAS_QUE_SE_TRAEN)) as unknown as RespuestaSalidas

  const res = await pedir(CAMPOS_SALIDA)
  return res.error?.code === '42703' ? pedir(CAMPOS_SALIDA_VIEJOS) : res
}

// Una fila de la base contada como se la contarias a alguien.
//
// El territorio llega de dos maneras y ninguna sobra. territory_id es la
// relacion. territorio_codigo guarda el punto ("61.1"): el decimal es desde
// donde se sale, no otro territorio. Al hermano se le muestra el 61.
function comoSalida(f: Record<string, unknown>, territorios: Territorio[]): Salida {
  const cuando = new Date(f.scheduled_for as string)
  const codigo = ((f.territorio_codigo as string) ?? '').trim()
  const territorio = codigo.match(/^(\d+)/)?.[1] ?? (codigo && codigo !== '-' ? codigo : undefined)
  const porRelacion = territorios.find((t) => t.id === f.territory_id)
  const porCodigo = territorio
    ? territorios.find((t) => t.name === territorio)
    : undefined
  const texto = (v: unknown) => {
    const s = typeof v === 'string' ? v.trim() : ''
    return s && s !== '-' ? s : undefined
  }

  return {
    id: typeof f.id === 'string' ? f.id : undefined,
    driverId: typeof f.driver_id === 'string' ? f.driver_id : undefined,
    groupId: typeof f.group_id === 'string' ? f.group_id : undefined,
    title: typeof f.title === 'string' ? f.title : undefined,
    notes: typeof f.notes === 'string' ? f.notes : null,
    fecha: cuando.toLocaleDateString('sv-SE'),
    hora: cuando.toTimeString().slice(0, 5),
    puntoCodigo: codigo || undefined,
    lugar: (f.meeting_point_name as string) || '',
    lat: numeroOpcional(f.meeting_point_lat),
    lng: numeroOpcional(f.meeting_point_lng),
    terr: porRelacion?.name ?? territorio,
    // La FK sigue siendo válida aunque todavía no cargó el catálogo.
    terrId: typeof f.territory_id === 'string' && f.territory_id
      ? f.territory_id : porCodigo?.id,
    conductor: texto(f.conductor_texto),
    barrio: texto(f.barrio),
    priorizar: texto(f.priorizar),
    // La columna existe desde la importacion y la pantalla no la leia: dos
    // de las proximas son telefonicas y se mostraban como una salida comun,
    // con un "Cómo llegar" a ninguna parte.
    tipo: (() => {
      const raw = f.tipo
      if (raw === 'telefonica' || raw === 'grupos' || raw === 'asamblea' || raw === 'especial') {
        return raw
      }
      const codigoTipo = codigo.toUpperCase()
      if (codigoTipo === 'SG') return 'grupos'
      if (codigoTipo === 'TEL') return 'telefonica'
      if (codigoTipo === 'AC' || codigoTipo === 'AR') return 'asamblea'
      if (codigoTipo === 'SR' || codigoTipo === 'SS' || codigoTipo === 'ZO') return 'especial'
      if (/salidas de grupos/i.test(String(f.meeting_point_name ?? ''))) return 'grupos'
      return undefined
    })(),
  }
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

type Poligono = { type: 'Polygon'; coordinates: [number, number][][] }
type Linea = { type: 'LineString'; coordinates: [number, number][] }

type Manzana = {
  id: string
  label: string
  lat: number
  lng: number
  geometry_geojson: Poligono | null
  // Solo los trae el historial: el mapa de hoy trabaja con lo vigente.
  geometry_version?: number
  vigente_desde?: string | null
  vigente_hasta?: string | null
}

type Lado = {
  id: string
  manzana_id: string
  orden: number
  geometry_geojson: Linea
  largo_m: number
  geometry_version?: number
  vigente_desde?: string | null
  vigente_hasta?: string | null
}

function numeroOpcional(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return undefined
}

type Salida = {
  id?: string
  driverId?: string
  groupId?: string
  title?: string
  notes?: string | null
  fecha: string
  hora: string
  puntoCodigo?: string
  lugar?: string
  lat?: number
  lng?: number
  barrio?: string
  // El número del territorio (61), nunca el punto (61.1). El decimal es
  // interno: desde dónde se sale. El mapa se abre del territorio.
  terr?: string
  terrId?: string
  conductor?: string
  priorizar?: string
  tipo?: 'telefonica' | 'grupos' | 'asamblea' | 'especial'
}

export function isSyntheticQaOuting(outing: { notes?: unknown }) {
  const notes = typeof outing.notes === 'string' ? outing.notes : ''
  return notes.startsWith('Fixture sintético auditable;')
    || notes.startsWith('Salida sintética QA ')
}

export function showQaFromSearch(search: string) {
  return new URLSearchParams(search).get('qa') === '1'
}

type Territorio = { id: string; name: string }

const hoyISO = () => new Date().toLocaleDateString('sv-SE')
const mananaISO = () => {
  const m = new Date()
  m.setDate(m.getDate() + 1)
  return m.toLocaleDateString('sv-SE')
}

function nombreDeEstado(estado: string) {
  // Las palabras de la barra de marcado: una sola manera de decir cada cosa.
  return estado === 'recorrido' ? 'Recorrida' : estado === 'no_accesible' ? 'No se pudo' : estado === 'revisitar' ? 'Volver a pasar' : 'Sin dato'
}

function textoCuadras(n: number) {
  return n === 1 ? '1 cuadra' : `${n} cuadras`
}

function fechaLarga(iso: string) {
  const [a, m, d] = iso.split('-').map(Number)
  const f = new Date(a, m - 1, d)
  return `${DIAS[f.getDay()]} ${d} de ${MESES[m - 1]}`
}

// "Hoy" y "Mañana" se dicen con esas palabras: nadie mira el numero del dia
// para saber si es hoy.
function comoSeLlamaElDia(iso: string) {
  if (iso === hoyISO()) return 'Hoy'
  const m = new Date()
  m.setDate(m.getDate() + 1)
  if (iso === m.toLocaleDateString('sv-SE')) return 'Mañana'
  return null
}

// Una salida "de hoy" a las 09:30 vista a las 11:46 ya paso. Decirlo es la
// diferencia entre un programa y un horario.
function yaEmpezo(s: Salida) {
  if (s.fecha !== hoyISO()) return false
  const [h, m] = s.hora.split(':').map(Number)
  const ahora = new Date()
  return ahora.getHours() * 60 + ahora.getMinutes() > h * 60 + m
}

function sePuedeInformarAhora(s: Salida) {
  const scheduled = new Date(`${s.fecha}T${s.hora}:00`)
  return !Number.isNaN(scheduled.getTime()) && scheduled.getTime() <= Date.now()
}

function tituloSalida(s: Salida, contexto?: ContextoHermano | null) {
  if (s.tipo === 'telefonica') return 'Predicación telefónica'
  if (s.tipo === 'grupos') {
    return tituloSalidaGrupo({
      tipo: s.tipo,
      lugar: s.lugar,
      tieneGrupo: tieneGrupo(contexto),
      puntoNombre: contexto?.punto_grupo_nombre,
    })
  }
  return s.lugar ?? 'Salida'
}

// Que se recorre ese dia. Lo escribieron muchas manos durante anios y se
// nota: "Manzanas C,D,F", "Priorizar Mza G, H.", "priorizar manzanas A B C",
// "Priorizar Mz. I, F, E (Lateral Sur)", "Manzanas hasta Rio Bamba", "Todo
// menos Mza C". Son 183 formas distintas en 1.790 filas.
//
// Solo se pinta el mapa cuando lo que queda despues de sacar el encabezado
// son letras y nada mas. "Mza H (Departamentos)" no se pinta aunque tenga
// una H: pintar la H sola seria decir que ese dia se recorre la manzana
// entera, y lo que el programa pide es otra cosa. "Todo menos Mza C" tampoco,
// que ademas significa lo contrario de lo que parece. En esos casos se
// muestra la frase, que es lo que un hermano ya sabe leer.
function leerPriorizar(p?: string): { letras: Set<string> | null; frase: string | null } {
  const crudo = (p ?? '').trim().replace(/\s*\.\s*$/, '')
  if (!crudo || /^todo$/i.test(crudo)) return { letras: null, frase: null }

  // El verbo esta escrito de cuatro maneras, dos de ellas con dedazo:
  // "Priorizar", "priorizar", "priorizaar", "Piorizar".
  const sinVerbo = crudo.replace(/^p[a-z]*oriz[a-z]*\s+/i, '')
  const sinEncabezado = sinVerbo.replace(/^(manzanas?|mzas?\.?|mz\.?)\s+/i, '').trim()

  // La "y" de "A, B y C" es la conjuncion, pero la de "X,Y,Z" es una manzana:
  // el territorio 61 tiene 40 y llegan hasta la "an". Las separa el
  // separador, no la letra: pegada a una coma es manzana, entre espacios es
  // conjuncion.
  const partes = sinEncabezado
    .replace(/\s*,?\s+y\s+/gi, ',')
    .split(/[\s,]+/)
    .filter(Boolean)
  if (partes.length && partes.every((x) => /^[a-z]$/i.test(x))) {
    return { letras: new Set(partes.map((x) => x.toLowerCase())), frase: null }
  }

  // "Todo menos Mza C" ya dice que hacer, y ademas dice lo contrario de lo
  // que parece: ponerle "Priorizá" adelante lo da vuelta.
  const frase = /^todo\s+menos\b/i.test(sinVerbo)
    ? sinVerbo.charAt(0).toUpperCase() + sinVerbo.slice(1)
    : `Priorizá ${sinVerbo}`
  return { letras: null, frase }
}

const letrasPrioritarias = (p?: string) => leerPriorizar(p).letras

function enumerar(letras: Set<string>) {
  const l = [...letras].map((x) => x.toUpperCase())
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0]
}

function leyendaDelMapa(s: Salida) {
  const { letras, frase } = leerPriorizar(s.priorizar)
  if (letras) {
    return { llave: true, texto: `En verde, las manzanas de hoy: ${enumerar(letras)}.` }
  }
  if (frase) return { llave: false, texto: `${frase}.` }
  return { llave: false, texto: 'Se recorre el territorio entero.' }
}

function abrirComoLlegar(s: Salida, modo: ModoLlegar) {
  const url = urlComoLlegar({ modo, lat: s.lat, lng: s.lng })
  if (url) window.open(url, '_blank', 'noopener,noreferrer')
}

function IconoAuto() {
  return <Icono nombre="auto" tamaño={22} />
}

function IconoBondi() {
  return <Icono nombre="colectivo" tamaño={22} />
}

function BotonesComoLlegar({ salida }: { salida: Salida }) {
  if (!sePuedeLlegar(salida)) return null
  const donde = salida.lugar ?? 'el punto de encuentro'
  return (
    <div className="paresLlegar" data-guia="como-llegar">
      <p className="paresLlegarTitulo">Cómo llegar</p>
      <button
        className="boton principal"
        onClick={() => abrirComoLlegar(salida, 'driving')}
        aria-label={`Cómo llegar en auto a ${donde}`}
      >
        <IconoAuto />
        En auto
      </button>
      <button
        className="boton alternativa"
        onClick={() => abrirComoLlegar(salida, 'transit')}
        aria-label={`Cómo llegar en colectivo a ${donde}. Abre Google Maps con Red Tulum.`}
      >
        <IconoBondi />
        En colectivo
      </button>
    </div>
  )
}

function BotonPdfSalida({
  salida,
  contexto,
}: {
  salida: Salida
  contexto?: ContextoHermano | null
}) {
  const [preparando, setPreparando] = useState(false)
  const [fallo, setFallo] = useState(false)

  const descargar = async () => {
    setPreparando(true)
    setFallo(false)
    try {
      descargarPdf(
        await crearPdfSalida({
          title: salida.title || tituloSalida(salida, contexto),
          scheduledFor: `${salida.fecha}T${salida.hora}:00`,
          territoryName: salida.terr ? `Territorio ${salida.terr}` : tituloSalida(salida, contexto),
          driverName: salida.conductor,
          groupName: contexto?.group_number
            ? `Grupo ${contexto.group_number}`
            : contexto?.group_name,
          meetingPointName: salida.lugar,
          meetingCoords:
            salida.lat !== undefined && salida.lng !== undefined
              ? [salida.lng, salida.lat]
              : null,
          neighborhood: salida.barrio,
          priority: salida.priorizar,
          notes: salida.notes,
        }),
      )
    } catch {
      setFallo(true)
    } finally {
      setPreparando(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="boton secundario boton-pdf-salida"
        onClick={() => void descargar()}
        disabled={preparando}
      >
        <Icono nombre="descargar" tamaño={18} />
        {preparando ? 'Preparando PDF…' : 'Descargar PDF de la salida'}
      </button>
      {fallo ? (
        <p className="nota" role="alert">
          No se pudo preparar el PDF. Probá de nuevo.
        </p>
      ) : null}
    </>
  )
}

const anilloDe = (g: Poligono) => g.coordinates[0].map(([x, y]) => [y, x] as [number, number])

// El centro de una manzana, para colgarle la letra.
const centroDe = (anillo: [number, number][]) =>
  anillo.reduce(
    (a, [la, ln]) => [a[0] + la / anillo.length, a[1] + ln / anillo.length],
    [0, 0],
  ) as [number, number]

// Un solo lugar decide los colores de una manzana. Si el mapa vivo y el del
// historial se pintaran distinto, el mismo dato contaria dos historias.
function pinta(r: ResumenDeManzana) {
  const completa = r.tipo === 'completa'
  const media = r.tipo === 'media'
  // «No accesible» y «Para revisitar» llevan un signo en la letra además del
  // color, y sus cuadras van en puntos o en rayas: el color solo no alcanza.
  if (r.tipo === 'aparte') {
    const rev = r.aparte === 'revisitar'
    // Mezclada (recorridas y alguna aparte): verde claro, letra del color de
    // «recorrida» y el signo al lado. Las cuadras aparte se ven con su propio
    // trazo (rayas o puntos); la manzana no miente «toda para revisitar».
    // Marcando, el relleno baja como el de las demás (RELLENO_AL_MARCAR, en
    // pintarManzanas).
    if (r.mixta) {
      return { color: COLOR_TRAZO.recorrido, relleno: '#c9efd9', opacidad: 0.75, signo: rev ? '↻' : '✕' }
    }
    return {
      color: COLOR_TRAZO[rev ? 'revisitar' : 'no_accesible'],
      relleno: rev ? '#b9d4f5' : '#f1c2c2',
      opacidad: 0.85,
      signo: rev ? '↻' : '✕',
    }
  }
  // Rellenos claros: el modo "multiply" los oscurece contra el mapa, asi que
  // un color que ya viene fuerte termina en una mancha donde no se lee nada.
  // Sin recorrer no lleva casi color: el estado que importa es el otro.
  return {
    color: completa ? '#0f6b47' : media ? '#955408' : '#16191d',
    relleno: completa ? '#8fe0b6' : media ? '#ffd79a' : '#e4e8ec',
    opacidad: completa ? 0.9 : media ? 0.9 : 0.75,
    signo: '',
  }
}

// La letra de la manzana. El tamanio lo pone la CSS a partir de la escala
// del texto, no el JS: con 30px clavados aca, agrandar el texto dejaba el
// mapa igual de chico. El icono mide cero y la etiqueta se centra sola.
// El signo («✕», «↻») va AL LADO de la letra, en la misma píldora: apilados
// no entraban en el círculo y tapaban la manzana.
const etiqueta = (texto: string, fondo: string, signo = '') =>
  L.divIcon({
    className: '',
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    html: `<div class="etiquetaMz${signo ? ' conSigno' : ''}" style="background:${fondo}">${texto}${signo ? `<span class="etiquetaSigno">${signo}</span>` : ''}</div>`,
  })

// La leyenda del mapa: una muestra y una palabra por cada estado que se ve
// (y solo esos). El signo va escrito, igual que en la letra de la manzana: el
// color nunca viaja solo. La usan el mapa de la pestaña y el mapa grande.
function LeyendaDeEstados({ claves, className = '' }: { claves: readonly ClaveDeLeyenda[]; className?: string }) {
  const visibles = LEYENDA_DE_ESTADOS.filter((e) => claves.includes(e.clave))
  if (!visibles.length) return null
  return (
    <div className={`leyenda leyendaDeEstados ${className}`.trim()} role="group" aria-label="Qué significa cada color del mapa">
      {visibles.map((e) => (
        <span key={e.clave}>
          <i className={`punto ${e.clave}`} aria-hidden="true">{e.signo}</i>
          {e.texto}
        </span>
      ))}
    </div>
  )
}

// Dibuja las manzanas con un estado dado. Lo usan el mapa de la pestania y
// el del historial; el segundo nunca es interactivo.
function pintarManzanas(
  capa: L.LayerGroup,
  manzanas: Manzana[],
  ladosDe: (mz: Manzana) => Lado[],
  estados: Record<string, string>,
  marcando = false,
) {
  // Tocar el mapa lo resuelve un solo manejador del mapa (elige la manzana o
  // cuadra más cercana al toque), así que acá nada se toca.
  for (const mz of manzanas) {
    if (!mz.geometry_geojson) continue
    const anillo = anilloDe(mz.geometry_geojson)
    const c = pinta(resumirManzana(ladosDe(mz).map((l) => l.id), estados))
    L.polygon(anillo, {
      // El contorno es el marco: el lado sin marcar, fino y de tinta. Lo
      // marcado se dibuja encima, sobre esta misma línea (dibujarPropio).
      ...estiloMarco(undefined),
      fillColor: c.relleno,
      // Marcando, el relleno baja para que se vean las calles; el estado
      // sigue en el color de la letra, su signo y el trazo de las cuadras.
      fillOpacity: marcando ? c.opacidad * RELLENO_AL_MARCAR : c.opacidad,
      smoothFactor: marcando ? SUAVIZADO_AL_MARCAR : 1,
      interactive: false,
    }).addTo(capa)
    L.marker(centroDe(anillo), {
      interactive: false,
      icon: etiqueta(mz.label, c.color, c.signo),
      // Con su manzana a mano, `cuidarLetras` corre la letra adentro si pisa a otra.
      anillo,
    } as L.MarkerOptions).addTo(capa)
  }
}

// El territorio de una salida: en lima lo que se recorre hoy. Lo usan el mapa
// chico de la tarjeta y el grande; si se dibujaran distinto, el mismo dato
// contaria dos historias.
function pintarSalida(
  capa: L.LayerGroup,
  manzanas: Manzana[],
  priorizar?: string,
  etiquetas: 'todas' | 'marcadas' | 'ninguna' = 'todas',
) {
  const letras = letrasPrioritarias(priorizar)
  for (const mz of manzanas) {
    if (!mz.geometry_geojson) continue
    const anillo = anilloDe(mz.geometry_geojson)
    const marcada = !letras || letras.has(mz.label.toLowerCase())
    L.polygon(anillo, {
      color: marcada ? '#16191d' : '#8d939b',
      weight: marcada ? 2 : 1,
      fillColor: '#cbea5b',
      // La que no es de hoy se queda sin relleno y con el borde fino: en
      // modo "multiply" el blanco no pinta nada, asi que aclararla era
      // imposible; distinguirla oscureciendola habria sido al reves de lo
      // que dice el mapa.
      fillOpacity: marcada ? 0.8 : 0,
      interactive: false,
    }).addTo(capa)
    if (etiquetas === 'todas' || (etiquetas === 'marcadas' && marcada)) {
      L.marker(centroDe(anillo), {
        interactive: false,
        anillo,
        icon: etiqueta(mz.label, marcada ? '#16191d' : '#8d939b'),
      } as L.MarkerOptions).addTo(capa)
    }
  }
}

// Cuantas letras entran en el mapa chico. El territorio 61 tiene 40 manzanas
// y en 190 px de alto las etiquetas se pisan hasta tapar las calles: un
// peloton negro donde deberia verse donde queda el barrio.
const ENTRAN_LAS_LETRAS = 8

// Cuánto se espera al mapa del territorio antes de usar la copia guardada en
// el teléfono. Con una barra de señal la consulta puede no fallar nunca y
// tampoco volver: sin límite, la pantalla se quedaba en "Cargando el mapa…".
const LIMITE_CARGA_MAPA_MS = 12_000

type Evento = {
  id: string
  lado_id: string
  manzana_id: string
  estado: string
  informado_at: string
  informado_por: string | null
  corrige_evento_id?: string | null
  nota?: string | null
}

const soloDia = (iso: string) => new Date(iso).toLocaleDateString('sv-SE')

type ReservaPropia = {
  id: string; territory_id: string; assigned_to: string | null; requested_by: string | null
  status: 'solicitada' | 'activa' | 'liberada' | 'rechazada'; nota: string | null
}

export function PredicacionPage() {
  const { profile, contexto, retryAuth } = useAuth()
  const showQA = showQaFromSearch(typeof window === 'undefined' ? '' : window.location.search)

  const [vista, setVista] = useState<'hoy' | 'salidas' | 'territorio'>('hoy')
  // Quien necesita el texto grande lo necesita siempre, no una vez. Antes
  // volvia a 1 en cada recarga y habia que agrandarlo de nuevo.
  const [paso, setPaso] = useState(() => {
    try { return tamanioGuardado(localStorage.getItem(TAMANIO_GUARDADO)) } catch { return 1 }
  })
  const [modoMarcar, setModoMarcar] = useState<'manzana' | 'lado'>(ARRANQUE_DEL_MARCADO.modo)
  // «¿La d o la e?»: un toque entre dos manzanas. Se contesta en la barra.
  const [dudaDelToque, setDudaDelToque] = useState<{
    etiquetas: string[]
    opciones: Array<{ etiqueta: string; lado: Lado }>
    mapa: L.Map
  } | null>(null)
  // Se entra a marcar a proposito. Antes, un toque al pasar el dedo por el
  // mapa cambiaba el estado de una manzana y se guardaba solo. Mirar tiene
  // que ser lo que pasa cuando no pediste otra cosa.
  const [marcando, setMarcando] = useState(false)
  const [solicitando, setSolicitando] = useState(false)
  const [devolviendo, setDevolviendo] = useState(false)
  const [confirmaDescartar, setConfirmaDescartar] = useState(false)
  // La lista de lo que la base rechazó, abierta desde la barra o la tarjeta (M6).
  const [verRechazadas, setVerRechazadas] = useState(false)
  const [reservas, setReservas] = useState<ReservaPropia[]>([])
  const [revision, setRevision] = useState(0)

  const [territorios, setTerritorios] = useState<Territorio[]>([])
  const [miTerritorio, setMiTerritorio] = useState<Territorio | null>(null)
  const asignado = reservas.some((r) => r.status === 'activa' && r.assigned_to === profile?.id && r.territory_id === miTerritorio?.id)
  const solicitado = reservas.some((r) => r.status === 'solicitada' && r.territory_id === miTerritorio?.id)
  // Un administrador de territorios puede abrir y marcar uno que no es suyo con
  // /predicacion?territorio=<id>. Para el resto el parámetro no hace nada.
  const territorioPedido = useMemo(
    () => territorioDeLaDireccion(typeof window === 'undefined' ? '' : window.location.search),
    [],
  )
  const comoAdmin = marcaComoAdmin({ perfil: profile, territorioPedido, territorioAbierto: miTerritorio?.id, esPropio: asignado })
  // El territorio del grupo, abierto desde «Hoy». Lo ve todo el grupo; lo marcan
  // el superintendente, un ayudante o quien conduce la salida (lo decide la
  // base: `puedo_marcar`). Deja de valer en cuanto se abre otro territorio.
  const [deGrupo, setDeGrupo] = useState<{ territoryId: string; puedeMarcar: boolean } | null>(null)
  const grupoAbierto = deGrupo && deGrupo.territoryId === miTerritorio?.id && !asignado ? deGrupo : null
  const marcaDeGrupo = Boolean(grupoAbierto?.puedeMarcar)
  const [pedidosDeGrupo, setPedidosDeGrupo] = useState(0)
  const puedeTrabajar = asignado || comoAdmin || marcaDeGrupo
  // Lo que los efectos de carga leen al terminar sin tener que volver a correr
  // cada vez que cambia: si cambiara `asignado`, se volvería a pedir el mapa.
  const asignadoRef = useRef(false)
  asignadoRef.current = asignado
  const perfilIdRef = useRef<string | undefined>(undefined)
  perfilIdRef.current = profile?.id
  // Qué territorio ya tiene su dibujo en pantalla. Mientras se vuelve a pedir
  // el mismo, el mapa sigue disponible para marcar: antes cada confirmación
  // del servidor lo apagaba hasta que terminaba la consulta, y con poca señal
  // eso son segundos con el dedo sin respuesta.
  const territorioCargado = useRef<string | null>(null)
  // Cuando el mapa sale de la copia del teléfono y no de la base.
  const [desdeCopia, setDesdeCopia] = useState<{ territorioId: string; guardadoEl: string; causa: CausaDeCopia } | null>(null)
  // La última marca, para "Deshacer".
  const [reciente, setReciente] = useState<MarcaReciente | null>(null)
  const numeroDeMarca = useRef(0)
  // El último toque en el mapa, para no contar dos veces un doble toque (M4).
  const ultimoToque = useRef<{ clave: string; en: number } | null>(null)
  // Guardar el mapa para usar sin señal arranca cuando abre su territorio, no
  // al abrir la app: quien viene por la salida de hoy no necesita bajar el mapa.
  const [territorioAbierto, setTerritorioAbierto] = useState(false)
  const [manzanas, setManzanas] = useState<Manzana[]>([])
  // Un territorio que todavia no se dibujo y otro que ya se recorrio entero
  // llegan los dos con cero manzanas por recorrer. Sin esta bandera, "faltan
  // 0" felicitaba a alguien por un territorio que no existe en el mapa.
  const [dibujoListo, setDibujoListo] = useState(false)
  const [lados, setLados] = useState<Lado[]>([])
  const [estadosBase, setEstadosBase] = useState<Record<string, string>>({})
  const cola = useCoverageOutbox(profile?.id)
  const { checkpoint: checkpointCola, acknowledgeSnapshot, enqueueAll, sync } = cola
  const [estadoElegido, setEstadoElegido] = useState<CoverageInput['estado']>(ARRANQUE_DEL_MARCADO.estado)
  const encolando = useRef(false)
  // Lo que se ve: la base, más lo confirmado que la base todavía no trajo
  // (también lo que confirmó otra pestaña), más lo que sigue en camino.
  const estados = useMemo(
    () => estadosEnPantalla(estadosBase, cola.confirmed, cola.events, miTerritorio?.id),
    [estadosBase, cola.confirmed, cola.events, miTerritorio?.id],
  )
  const [salidas, setSalidas] = useState<Salida[]>([])
  const [salidasPrevias, setSalidasPrevias] = useState<Salida[]>([])
  const [resultadosSalidas, setResultadosSalidas] = useState<Map<string, ResultadoDeSalida>>(new Map())
  const [nombresInformantes, setNombresInformantes] = useState<Record<string, string>>({})
  const [resultadosLeidos, setResultadosLeidos] = useState(false)
  const [rechazosCerrados, setRechazosCerrados] = useState<Set<string>>(() => new Set())
  const [origenSalidas, setOrigenSalidas] = useState<'base' | 'archivo' | null>(null)
  const [recorte, setRecorte] = useState<{ trajo: number; hay: number } | null>(null)
  const [cargando, setCargando] = useState(true)
  // El territorio cuyo mapa no se pudo traer ni de la base ni de la copia.
  const [mapaFallo, setMapaFallo] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [filtroSalidas, setFiltroSalidas] = useState<'todas' | 'mias' | 'grupo'>('todas')
  const salidasVisibles = useMemo(() => {
    const base = showQA ? salidas : salidas.filter((salida) => !isSyntheticQaOuting(salida))
    if (filtroSalidas === 'mias' && profile?.driver_id) {
      return base.filter((salida) => salida.driverId === profile.driver_id)
    }
    if (filtroSalidas === 'grupo' && contexto?.group_id) {
      return base.filter((salida) => salidaCorrespondeAlGrupo(salida, contexto.group_id))
    }
    return base
  }, [salidas, showQA, filtroSalidas, profile?.driver_id, contexto?.group_id])

  // Solo se marca el territorio propio. Los demas se miran: la cobertura de
  // un territorio ajeno no la informa quien pasa a ver como es.
  const [abierta, setAbierta] = useState<string | null>(null)
  const [hoja, setHoja] = useState<{ salida?: Salida; propio?: boolean } | null>(null)
  const [informe, setInforme] = useState<{ salida: Salida; action: InformePredicacionAction } | null>(null)
  const [historial, setHistorial] = useState(false)
  const [hojaGrupo, setHojaGrupo] = useState(false)
  // «Cómo se usa»: el repaso del pin, que se abre desde «Mi cuenta».
  const [comoSeUsa, setComoSeUsa] = useState(false)
  // Se tocó «Listo»: la tarjeta dice cómo va el envío (B1), con la cola de
  // ahora, no la del momento del toque. Se va al volver a marcar.
  const [terminoDeMarcar, setTerminoDeMarcar] = useState(false)
  const [confirmaDevolver, setConfirmaDevolver] = useState(false)
  const cerrarDevolver = useCallback(() => setConfirmaDevolver(false), [])
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const prender = () => setOnline(true)
    const apagar = () => setOnline(false)
    window.addEventListener('online', prender)
    window.addEventListener('offline', apagar)
    return () => {
      window.removeEventListener('online', prender)
      window.removeEventListener('offline', apagar)
    }
  }, [])

  const paneles = panelesHoy(contexto)
  const filtros = filtrosSalidas(contexto)

  // Solo se marca el territorio propio, y solo despues de pedirlo. Mirar es
  // lo que pasa cuando no pediste otra cosa.
  const puedeMarcar =
    puedeTrabajar && Boolean(miTerritorio) && dibujoListo && !cola.error && !esMiembroPendiente(contexto)
  const editando = puedeMarcar && marcando

  // Recuperar una asignación o cambiar de territorio nunca reactiva por sí
  // solo el modo de escritura que se abrió sobre otro contexto.
  useEffect(() => { setMarcando(false); setTerminoDeMarcar(false) }, [miTerritorio?.id, asignado, comoAdmin, marcaDeGrupo, profile?.id])

  // La pantalla no se apaga mientras el mapa propio está a la vista en modo
  // marcar. (El mapa grande solo se abre desde esta misma pestaña.)
  usePantallaEncendida(editando && vista === 'territorio')

  useEffect(() => { if (vista === 'territorio') setTerritorioAbierto(true) }, [vista])

  // El mapa de la copia vale solo para el territorio que se guardó.
  const copiaVisible = desdeCopia && desdeCopia.territorioId === miTerritorio?.id ? desdeCopia : null
  // Volvió la señal con el mapa sacado de la copia: se vuelve a pedir a la
  // base. Antes nada lo pedía y «Sin señal» quedaba después de volver la red
  // (ronda «después», D).
  const hayCopia = useRef(false)
  hayCopia.current = Boolean(copiaVisible)
  useEffect(() => {
    if (online && hayCopia.current) setRevision((valor) => valor + 1)
  }, [online])

  // Guardar las teselas para usar sin señal. Si el mapa está saliendo de la
  // copia es que no hay red: no hay nada que bajar.
  const mapaSinSenal = useMapaSinSenal({
    activo: asignado && territorioAbierto && dibujoListo && !copiaVisible && manzanas.length > 0,
    userId: profile?.id,
    territorioId: miTerritorio?.id,
    manzanas,
  })

  // Marcas que esperan señal, con "Todo enviado" cuando se vacía la cola.
  // Las rechazadas para siempre van en su propio panel; acá solo las que
  // siguen en camino, y «sin enviar» es la que ya falló y espera reintento.
  const enCaminoLista = cola.events.filter((event) => event.status !== 'error')
  const marcasEnCola = enCaminoLista.length
  const marcasConError = enCaminoLista.some((event) => event.lastError)
  const modoDeEnvio = useModoDeEnvio(marcasEnCola)

  // Deshacer dura doce segundos; la confirmación, unos pocos. Una marca que
  // pisó otras se queda hasta el toque siguiente mientras se marca (M2). No
  // hay aviso si ya no se puede marcar.
  useEffect(() => {
    if (!reciente) return
    if (reciente.fija && reciente.fase !== 'deshecha' && editando) return
    const timer = window.setTimeout(
      () => setReciente(null),
      reciente.fase === 'reciente' ? DURACION_DESHACER_MS : DURACION_DESHECHA_MS,
    )
    return () => window.clearTimeout(timer)
  }, [reciente, editando])
  useEffect(() => { if (!puedeMarcar) setReciente(null) }, [puedeMarcar])

  // ------------------------------------------------------------ derivados
  const ladosPorManzana = useMemo(() => {
    const m = new Map<string, Lado[]>()
    for (const l of lados) {
      const lista = m.get(l.manzana_id) ?? []
      lista.push(l)
      m.set(l.manzana_id, lista)
    }
    for (const lista of m.values()) lista.sort((a, b) => a.orden - b.orden)
    return m
  }, [lados])

  const ladosDe = useCallback(
    (mz: Manzana) => ladosPorManzana.get(mz.id) ?? [],
    [ladosPorManzana],
  )
  // Lo que falta enviar, dicho en manzanas y cuadras (B5): una manzana con
  // todas sus cuadras en la cola es «1 manzana».
  const cuadrasDe = useCallback((manzanaId: string) => ladosPorManzana.get(manzanaId)?.length ?? 0, [ladosPorManzana])
  const porEnviar = contarCuadras(enCaminoLista, cuadrasDe)
  // Cómo está cada manzana: «No accesible» y «Para revisitar» cuentan como
  // resueltas (no como «te falta»), pero se ven aparte.
  const resumenDe = useCallback(
    (mz: Manzana) => resumirManzana(ladosDe(mz).map((l) => l.id), estados),
    [ladosDe, estados],
  )

  const estadosEnElMapa = useMemo(() => estadosALaVista(manzanas.map(resumenDe)), [manzanas, resumenDe])

  // Una sola cuenta de avance para toda la vista (título, tarjetas, barra de
  // marcado y mapa grande): la explica `cuentaDeAvance`, en marcadoFacil.
  const avance = useMemo(() => cuentaDeAvance(manzanas.map(resumenDe)), [manzanas, resumenDe])

  // ----------------------------------------------------------- carga
  useEffect(() => {
    let vivo = true
    if (!supabase) {
      setCargando(false)
      setAviso('La app no está conectada a la base.')
      return
    }

    void (async () => {
      try {
      // Esta consulta no tenia filtro ni limite y ordenaba ascendente, el
      // mismo error que en el admin: PostgREST corta en 1000 filas pase lo
      // que pase, asi que devolvia las mil MAS VIEJAS. Medido: llegaban
      // 1.000 salidas de abril de 2024 a mayo de 2025, ninguna futura, y la
      // pantalla decia "No hay salidas cargadas" con 16 proximas en la base.
      // Aca, ademas, el pasado no se pide: quien esta parado en la esquina
      // viene a saber la de hoy. La historia se mira en el Historial.
      const desdeHoy = new Date()
      desdeHoy.setHours(0, 0, 0, 0)

      const [terrRes, resRes, salRes, puntosRes] = await conLimiteDeCarga(Promise.all([
        supabase.from('territorios').select('id, name'),
        readAllRows<ReservaPropia>((from, to) => supabase!
          .from('territorio_personal_reservas')
          .select('id, territory_id, assigned_to, requested_by, status, nota')
          .or(`assigned_to.eq.${profile?.id},requested_by.eq.${profile?.id}`)
          .order('reserved_at', { ascending: false })
          .order('id', { ascending: false })
        .range(from, to)).then((data) => ({ data, error: null })),
        salidasDesde(supabase, desdeHoy.toISOString()),
        supabase.from('puntos_encuentro').select('codigo, nombre, lat, lng').eq('activo', true),
      ]))
      if (!vivo) return
      if (terrRes.error || resRes.error || salRes.error || puntosRes.error) {
        throw terrRes.error ?? resRes.error ?? salRes.error ?? puntosRes.error
      }

      const lista = ((terrRes.data as Territorio[]) ?? []).slice().sort(
        (a, b) => Number(a.name) - Number(b.name) || a.name.localeCompare(b.name),
      )
      setTerritorios(lista)

      const propias = (resRes.data ?? []) as ReservaPropia[]
      setReservas(propias)
      const mio = propias.find((r) => r.status === 'activa' && r.assigned_to === profile?.id)
      setMiTerritorio((actual) => actual ?? lista.find((t) => t.id === mio?.territory_id) ?? null)

      // Lo que se asignó queda guardado en el teléfono: si la próxima vez que
      // se abra no hay señal, el territorio propio se puede abrir igual.
      if (profile?.id) {
        const activas = propias.filter((r) => r.status === 'activa' && r.assigned_to === profile.id)
        void guardarAsignaciones(almacenDelTelefono(), {
          version: VERSION_COPIA,
          userId: profile.id,
          guardadoEl: new Date().toISOString(),
          reservas: activas,
          territorios: lista.filter((t) => activas.some((r) => r.territory_id === t.id)),
        })
      }

      const filas = modoSimulacion ? conSalidasDePrueba(salRes.data ?? [], 'proximas', lista) : salRes.data ?? []
      if (filas.length) {
        setOrigenSalidas('base')
        // Una lista recortada en silencio hace creer que eso es todo lo que
        // hay. Solo se dice cuando de verdad quedo algo afuera.
        setRecorte(
          salRes.count && salRes.count > filas.length
            ? { trajo: filas.length, hay: salRes.count }
            : null,
        )
        const puntos = (puntosRes.data ?? []) as PuntoParaLlegar[]
        const convertidas = filas.map((f: Record<string, unknown>) => {
          const salida = comoSalida(f, lista)
          const gps = coordenadasDePuntoCatalogado({
            codigo: salida.puntoCodigo,
            lugar: salida.lugar,
            lat: salida.lat,
            lng: salida.lng,
          }, puntos)
          return gps ? { ...salida, ...gps } : salida
        })
        setSalidas(convertidas)
      } else {
        setSalidas([])
        setOrigenSalidas('base')
      }
      setAviso((visto) => sinAvisoDeCarga(visto, AVISO_PROGRAMA_LENTO, AVISO_PROGRAMA_FALLO))
      } catch (failure) {
        if (vivo) setAviso(
          failure instanceof Error && failure.message === MENSAJE_CARGA_PROGRAMA_LENTA
            ? AVISO_PROGRAMA_LENTO
            : AVISO_PROGRAMA_FALLO,
        )
        // Sin señal, el territorio propio se abre con lo último que se guardó.
        const guardadas = vivo && profile?.id
          ? await leerAsignacionesGuardadas<ReservaPropia, Territorio>(almacenDelTelefono(), profile.id)
          : null
        if (vivo && guardadas?.reservas.length) {
          setTerritorios((actual) => (actual.length ? actual : guardadas.territorios))
          setReservas((actual) => (actual.length ? actual : guardadas.reservas))
          setMiTerritorio((actual) =>
            actual ?? guardadas.territorios.find((t) => t.id === guardadas.reservas[0].territory_id) ?? null,
          )
        }
      } finally {
        if (vivo) setCargando(false)
      }
    })()

    return () => {
      vivo = false
    }
  }, [profile?.id, revision])

  // /predicacion?territorio=<id>: solo un administrador de territorios abre y
  // marca un territorio que no es suyo. Para el resto no pasa nada.
  useEffect(() => {
    let almacen: Storage | null = null
    try { almacen = window.localStorage } catch { /* sin almacenamiento */ }
    setRechazosCerrados(leerRechazosCerrados(almacen, profile?.id))
  }, [profile?.id])
  const territorioAplicado = useRef(false)
  useEffect(() => {
    if (territorioAplicado.current || !territorioPedido || !esAdminQueMarca(profile)) return
    const pedido = territorios.find((t) => t.id.toLowerCase() === territorioPedido)
    if (!pedido) return
    territorioAplicado.current = true
    setMiTerritorio(pedido)
    setVista('territorio')
  }, [territorioPedido, territorios, profile])

  // Las salidas de los últimos días que le tocaron al conductor, y qué informes
  // hay de ellas y de las de hoy (quién informó). Si algo no se puede leer, no
  // se dice «sin informar»: no se sabe.
  useEffect(() => {
    if (!supabase || !profile?.id) return
    let vivo = true
    void (async () => {
      try {
        const hoy0 = desdeHaceDias(new Date(), 0)
        let previas: Salida[] = []
        if (profile.driver_id) {
          const res = await supabase
            .from('salidas')
            .select(CAMPOS_SALIDA)
            .eq('driver_id', profile.driver_id)
            .gte('scheduled_for', desdeHaceDias(new Date(), DIAS_PARA_INFORMAR).toISOString())
            .lt('scheduled_for', hoy0.toISOString())
            .order('scheduled_for', { ascending: false })
            .limit(60)
          if (res.error) throw res.error
          const leidas = (res.data ?? []) as unknown as Record<string, unknown>[]
          previas = (modoSimulacion ? conSalidasDePrueba(leidas, 'previas', territorios) : leidas).map((f) => comoSalida(f, territorios))
        }
        const hoy = hoyISO()
        const ids = [...new Set([
          ...previas.map((s) => s.id),
          ...salidas.filter((s) => s.fecha <= hoy).map((s) => s.id),
        ].filter((x): x is string => Boolean(x)))]
        const mapa = new Map<string, ResultadoDeSalida>()
        if (ids.length) {
          const r = await supabase
            .from('salida_resultado_actual')
            .select('salida_id, estado, informado_por')
            .in('salida_id', ids)
          if (r.error) throw r.error
          for (const fila of (r.data ?? []) as ResultadoDeSalida[]) mapa.set(fila.salida_id, fila)
        }
        const quienes = [...new Set([...mapa.values()].map((x) => x.informado_por).filter((x): x is string => Boolean(x)))]
        const nombres: Record<string, string> = {}
        if (quienes.length) {
          const { data: perfiles } = await supabase.from('profiles').select('id, full_name').in('id', quienes)
          for (const f of (perfiles ?? []) as { id: string; full_name: string | null }[]) if (f.full_name) nombres[f.id] = f.full_name
        }
        if (!vivo) return
        setSalidasPrevias(previas)
        setResultadosSalidas(mapa)
        setNombresInformantes(nombres)
        setResultadosLeidos(true)
      } catch {
        if (vivo) { setResultadosLeidos(false); setSalidasPrevias([]) }
      }
    })()
    return () => { vivo = false }
  }, [profile?.id, profile?.driver_id, territorios, salidas, revision])

  useEffect(() => {
    const actualizar = () => setRevision((value) => value + 1)
    let day = hoyISO()
    const timer = window.setInterval(() => {
      const next = hoyISO()
      if (next !== day) { day = next; actualizar() }
    }, 30_000)
    window.addEventListener('focus', actualizar)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', actualizar)
    }
  }, [])

  // Manzanas, lados y lo ya informado del territorio elegido.
  useEffect(() => {
    let vivo = true
    if (!supabase || !miTerritorio) {
      territorioCargado.current = null
      setManzanas([])
      setLados([])
      setEstadosBase({})
      setDibujoListo(false)
      return
    }
    // Volver a pedir el mismo territorio no apaga el mapa que ya está a la vista.
    if (territorioCargado.current !== miTerritorio.id) setDibujoListo(false)
    setMapaFallo(null)

    void (async () => {
      try {
      const checkpoint = checkpointCola()
      // Sin conexión no hay nada que esperar: se pasa directo a la copia.
      if (!navigator.onLine) throw new Error('Sin conexión')
      const [mzRes, ldRes, cbRes] = await conLimiteDeCarga(Promise.all([
        manzanasVigentes(supabase, miTerritorio.id),
        readAllRows<Lado>((from,to) => supabase!
          .from('manzana_lados')
          .select('id, manzana_id, orden, geometry_geojson, largo_m, geometry_version')
          .eq('territory_id', miTerritorio.id)
          .is('vigente_hasta', null)
          .order('orden', { ascending: true }).order('id').range(from,to)).then(data=>({data,error:null})),
        readAllRows<{lado_id:string;estado:string}>((from,to) => supabase!
          .from('cobertura_lado_actual')
          .select('lado_id, estado')
          .eq('territory_id', miTerritorio.id).order('lado_id').range(from,to)).then(data=>({data,error:null})),
      ]), LIMITE_CARGA_MAPA_MS)
      if (!vivo) return
      if (mzRes.error) throw mzRes.error
      const manzanasNuevas = (mzRes.data as Manzana[]) ?? []
      const ladosNuevos = (ldRes.data as Lado[]) ?? []
      const estadosNuevos: Record<string, string> = Object.fromEntries(cbRes.data.map((c)=>[c.lado_id,c.estado]))
      setManzanas(manzanasNuevas)
      setLados(ladosNuevos)
      setEstadosBase(estadosNuevos)
      setDesdeCopia(null)
      acknowledgeSnapshot(checkpoint)
      territorioCargado.current = miTerritorio.id
      setMapaFallo(null)
      setAviso((visto) => sinAvisoDeCarga(visto, AVISO_COBERTURA_FALLO))
      setDibujoListo(true)
      // Lo que acaba de llegar queda en el teléfono, con la fecha, para poder
      // abrir el mapa sin señal. Solo el territorio propio: el de consulta no.
      if (asignadoRef.current && perfilIdRef.current) {
        void guardarCopiaDeMapa(almacenDelTelefono(), {
          version: VERSION_COPIA,
          userId: perfilIdRef.current,
          territorioId: miTerritorio.id,
          territorioNombre: miTerritorio.name,
          guardadoEl: new Date().toISOString(),
          manzanas: manzanasNuevas,
          lados: ladosNuevos,
          estados: estadosNuevos,
        })
      }
      } catch (falla) {
        if (!vivo) return
        // Una recarga que falla con conexión (por ejemplo, justo mientras se
        // guarda una marca) no cambia lo que ya se ve: antes caía a la copia y
        // decía «Sin señal» con la señal bien. Sin conexión sí se usa la copia.
        if (navigator.onLine && territorioCargado.current === miTerritorio.id) return
        const idPerfil = perfilIdRef.current
        const copia = idPerfil
          ? await leerCopiaDeMapa<Manzana, Lado>(almacenDelTelefono(), idPerfil, miTerritorio.id)
          : null
        if (!vivo) return
        if (copia) {
          // El avance que se marcó sin señal sigue en la cola y se le suma encima.
          setManzanas(copia.manzanas)
          setLados(copia.lados)
          setEstadosBase(copia.estados)
          setDesdeCopia({
            territorioId: miTerritorio.id,
            guardadoEl: copia.guardadoEl,
            causa: !navigator.onLine && pareceFaltaDeRed(falla, false) ? 'red' : 'otra',
          })
          territorioCargado.current = miTerritorio.id
          setMapaFallo(null)
          setDibujoListo(true)
        } else {
          setAviso(AVISO_COBERTURA_FALLO)
          setMapaFallo(miTerritorio.id)
        }
      }
    })()

    return () => {
      vivo = false
    }
  }, [miTerritorio, revision, cola.remoteRevision, checkpointCola, acknowledgeSnapshot])

  // --------------------------------------------------------- marcar
  // La bitácora es de solo agregar: desmarcar no borra el evento anterior,
  // informa uno nuevo que dice "sin_dato". La historia queda.
  //
  // Marcar fácil (ronda «antes», diciembre de 2026):
  // - Un toque nunca se pierde: si el anterior todavía se está guardando, este
  //   espera su turno (antes se descartaba en silencio, y un «Deshacer»
  //   apretado en ese momento no deshacía nada).
  // - Las cuadras de una manzana se encolan juntas: no se ve «empezada» un
  //   instante antes de «recorrida».
  // - Se pueden deshacer las últimas marcas, de la última para atrás, también
  //   después de que se fue el aviso (botón «Deshacer» de la barra).
  const pila = useRef<MarcaReciente[]>([])
  const [hayParaDeshacer, setHayParaDeshacer] = useState(false)
  const estadosAlDia = useRef(estados)
  estadosAlDia.current = estados
  const cadena = useRef<Promise<void>>(Promise.resolve())
  const enFila = useCallback((tarea: () => Promise<void>) => {
    const turno = cadena.current.then(async () => {
      encolando.current = true
      try { await tarea() } finally { encolando.current = false }
    })
    cadena.current = turno.catch(() => {})
    return turno
  }, [])
  // Las marcas para deshacer son de este territorio. «Listo» no vacía la pila:
  // si se da cuenta después, vuelve a entrar y deshace (auditoría del
  // marcado, M10). Se vacía al cambiar de territorio.
  useEffect(() => {
    pila.current = []
    setHayParaDeshacer(false)
  }, [miTerritorio?.id])

  const informar = useCallback(
    (afectados: Lado[], alcance: Alcance, senal?: { mapa: L.Map; donde: L.LatLngExpression; letra: string }) => {
      if (!editando || !miTerritorio || !profile?.id || !afectados.length) return
      const territorioId = miTerritorio.id
      const userId = profile.id
      const estado = estadoElegido
      // Lo que falla se dice en la barra, donde se está mirando (M7): antes iba
      // arriba de la página, detrás del mapa grande. Queda hasta el toque siguiente.
      const avisarFalla = (texto: string) =>
        setReciente({ id: ++numeroDeMarca.current, texto, cambios: [], fase: 'error', fija: true })
      void enFila(async () => {
        let cambios: CambioDeMarca[]
        try {
          // Se revisan todas antes de encolar: una cuadra sin versión de
          // dibujo no deja la manzana a medio marcar.
          cambios = cambiosParaMarcar(afectados, estado, estadosAlDia.current)
        } catch (failure) {
          avisarFalla(failure instanceof Error ? failure.message : TEXTO_MARCA_NO_GUARDADA)
          return
        }
        try {
          setAviso(null)
          if (!cambios.length) {
            // Ya estaba así: se dice, para que un toque que cayó en la manzana
            // de al lado no pase sin que nadie se entere. No hay nada que
            // guardar: la señal va enseguida.
            if (senal) mostrarSenalDeMarca(senal.mapa, senal.donde, `${signoDeEstado(estado)} ${senal.letra}`)
            setReciente({ id: ++numeroDeMarca.current, texto: textoSinCambio(estado, alcance), cambios, fase: 'sin-cambio' })
            return
          }
          await enqueueAll(conOrigenAdmin(entradasDeMarca(cambios, estado, territorioId, userId), comoAdmin))
          // El «✓ C» sobre el lugar va DESPUÉS de guardar en el teléfono (M7):
          // antes se veía aunque el guardado fallara.
          if (senal) mostrarSenalDeMarca(senal.mapa, senal.donde, `${signoDeEstado(estado)} ${senal.letra}`)
          const alDia = { ...estadosAlDia.current }
          for (const c of cambios) alDia[c.ladoId] = estado
          estadosAlDia.current = alDia
          // Un toque de más se arregla en el momento: "Marcaste ... · Deshacer".
          // Si pisó otras marcas se dice, y el aviso queda hasta el toque siguiente (M2).
          const marca: MarcaReciente = {
            id: ++numeroDeMarca.current,
            texto: textoDeMarca(estado, alcance, cambios),
            cambios,
            fase: 'reciente',
            fija: Boolean(textoDePisada(estado, cambios)),
          }
          pila.current = apilar(pila.current, marca)
          setHayParaDeshacer(true)
          setReciente(marca)
          vibrarAlMarcar(typeof navigator === 'undefined' ? null : navigator)
          // «No se pudo», «Volver a pasar» y «Quitar» son para una marca;
          // después vuelve solo a «Recorrida», y el aviso lo dice.
          const siguiente = estadoDespuesDeMarcar(estado)
          if (siguiente !== estado) setEstadoElegido(siguiente)
        } catch {
          avisarFalla(TEXTO_MARCA_NO_GUARDADA)
        } finally {
          void sync()
        }
      })
    },
    [editando, miTerritorio, profile?.id, estadoElegido, enqueueAll, sync, comoAdmin, enFila],
  )

  // Deshacer es otro evento por cada cuadra que la marca cambió, devolviéndola
  // al estado que tenía (casi siempre "sin dato", igual que al desmarcar). No
  // se borra nada: la bitácora es de solo agregar.
  const deshacerUltima = useCallback(() => {
    if (!puedeMarcar || !miTerritorio || !profile?.id) return
    const territorioId = miTerritorio.id
    const userId = profile.id
    void enFila(async () => {
      const { marca: reciente, resto } = desapilar(pila.current)
      if (!reciente) return
      try {
        await enqueueAll(conOrigenAdmin(entradasParaDeshacer(reciente.cambios, territorioId, userId), comoAdmin))
        const alDia = { ...estadosAlDia.current }
        for (const c of reciente.cambios) alDia[c.ladoId] = c.estadoPrevio
        estadosAlDia.current = alDia
        pila.current = resto
        setHayParaDeshacer(resto.length > 0)
        setAviso(null)
        setReciente({ ...reciente, fase: 'deshecha' })
      } catch {
        // En la barra, como el error al marcar (M7).
        setReciente({ id: ++numeroDeMarca.current, texto: TEXTO_NO_SE_DESHIZO, cambios: [], fase: 'error', fija: true })
      } finally {
        void sync()
      }
    })
  }, [puedeMarcar, miTerritorio, profile?.id, enqueueAll, sync, comoAdmin, enFila])

  const marcarManzana = useCallback(
    (mz: Manzana, mapaVivo?: L.Map) => {
      const propios = ladosDe(mz)
      informar(
        propios,
        { tipo: 'manzana', etiqueta: mz.label },
        mapaVivo ? { mapa: mapaVivo, donde: [Number(mz.lat), Number(mz.lng)], letra: mz.label.toUpperCase() } : undefined,
      )
    },
    [ladosDe, informar],
  )

  const marcarLado = useCallback(
    (lado: Lado, mapaVivo?: L.Map) => {
      const mz = manzanas.find((m) => m.id === lado.manzana_id)
      const linea = (lado.geometry_geojson?.coordinates ?? []).map(([x, y]: [number, number]) => [y, x] as [number, number])
      const centro: [number, number] | null = mz ? [Number(mz.lat), Number(mz.lng)] : null
      const rumbo = centro
        ? rumboUnico(centro, linea, (mz ? ladosDe(mz) : []).map((l) => l.geometry_geojson.coordinates.map(([x, y]: [number, number]) => [y, x] as [number, number])))
        : null
      const medio = linea.length ? linea[Math.floor(linea.length / 2)] : centro
      informar(
        [lado],
        { tipo: 'cuadra', numero: lado.orden + 1, etiqueta: mz?.label ?? '', rumbo: rumbo ? frasesDeRumbo(rumbo) : null },
        mapaVivo && medio ? { mapa: mapaVivo, donde: medio, letra: (mz?.label ?? '').toUpperCase() } : undefined,
      )
    },
    [informar, manzanas, ladosDe],
  )

  // ----------------------------------------------------------- mapas
  const dibujarPropio = useCallback(
    (capa: L.LayerGroup) => {
      pintarManzanas(capa, manzanas, ladosDe, estados, editando)

      // Una sola línea por lado. El lado sin marcar ya está: es el marco de
      // la manzana. Acá van solo los marcados, sobre esa misma línea y medio
      // grosor hacia adentro (bordeCuadra): no pisan a la cuadra de enfrente
      // y las esquinas cierran. Grosor, puntos y rayas son de estiloTrazo.
      for (const mz of manzanas) {
        if (!mz.geometry_geojson) continue
        for (const lado of ladosDe(mz)) {
          const estado = estadoDelTrazo(estados[lado.id])
          if (estado === 'sin_marca') continue
          dibujarTrazo(L, capa, bordeDeLado(mz.geometry_geojson, lado.geometry_geojson), { estado })
        }
      }
    },
    [manzanas, ladosDe, estados, editando],
  )

  // Un toque en el mapa elige la manzana o la cuadra MÁS CERCANA, aunque haya
  // caído en la calle de al lado: la zona de toque era una franja de 26 px y
  // con el mouse o el dedo era fácil errarle. La calcula en píxeles de pantalla.
  const resolverToque = useCallback(
    (mapaVivo: L.Map, punto: L.Point) => {
      if (!editando) return
      // Un toque nuevo contesta (o descarta) la pregunta anterior.
      setDudaDelToque(null)
      const proyectar = (la: number, ln: number) => {
        const q = mapaVivo.latLngToContainerPoint([la, ln])
        return { x: q.x, y: q.y }
      }
      const p = { x: punto.x, y: punto.y }
      // Todo toque se contesta (M3): el que no cayó en nada también.
      const avisarToque = (texto: string) => setReciente({ id: ++numeroDeMarca.current, texto, cambios: [], fase: 'sin-cambio' })
      // El segundo toque de un doble toque no marca de nuevo (M4).
      const esRepetido = (clave: string) => {
        const ahora = Date.now()
        if (esToqueRepetido(ultimoToque.current, clave, ahora, TOQUE_REPETIDO_MS)) return true
        ultimoToque.current = { clave, en: ahora }
        return false
      }
      if (modoMarcar === 'manzana') {
        const mz = elegirManzana(
          p,
          manzanas.filter((m) => m.geometry_geojson).map((m) => ({
            item: m,
            anillo: anilloDe(m.geometry_geojson!).map(([la, ln]) => proyectar(la, ln)),
          })),
        )
        if (!mz) avisarToque(TEXTO_TOQUE_SIN_MANZANA)
        else if (!esRepetido(`m:${mz.id}`)) marcarManzana(mz, mapaVivo)
        return
      }
      // La cuadra del lado de la calle donde cayó el toque, con la línea como
      // se dibuja. Justo sobre el eje, entre dos manzanas, no marca: avisa.
      const tocables = manzanas.filter((m) => m.geometry_geojson).map((m) => ({
        item: m,
        anillo: anilloDe(m.geometry_geojson!).map(([la, ln]) => proyectar(la, ln)),
        cuadras: ladosDe(m).map((lado) => ({
          item: lado,
          linea: trazoDeLado(m.geometry_geojson!, lado.geometry_geojson).map(([la, ln]) => proyectar(la, ln)),
        })),
      }))
      const toque = elegirCuadraDelLado(p, tocables)
      if (toque.tipo === 'nada') {
        avisarToque(textoToqueSinCuadra(largoTipicoDeCuadra(tocables.flatMap((m) => m.cuadras.map((c) => c.linea)))))
      } else if (toque.tipo === 'cuadra') {
        if (!esRepetido(`l:${toque.cuadra.id}`)) marcarLado(toque.cuadra, mapaVivo)
      } else if (toque.tipo === 'dudoso') {
        // La pregunta va a la barra (siempre a la vista), no sobre el mapa.
        setDudaDelToque({
          etiquetas: toque.manzanas.map((m) => m.label),
          opciones: toque.opciones.map((o) => ({ etiqueta: o.manzana.label, lado: o.cuadra })),
          mapa: mapaVivo,
        })
      }
    },
    [editando, modoMarcar, manzanas, ladosDe, marcarManzana, marcarLado],
  )
  // Cambiar de modo o dejar de marcar descarta la pregunta.
  useEffect(() => { setDudaDelToque(null) }, [modoMarcar, editando])
  // Elegir otro estado u otro modo en la barra es a propósito: el toque que
  // sigue, aunque caiga en lo mismo, no es un doble toque (M4).
  const elegirEstado = useCallback((estado: CoverageInput['estado']) => {
    ultimoToque.current = null
    setEstadoElegido(estado)
  }, [])
  const elegirModo = useCallback((modo: 'manzana' | 'lado') => {
    ultimoToque.current = null
    setModoMarcar(modo)
  }, [])
  const preguntaDeLaBarra: PreguntaDeLaBarra | null = dudaDelToque
    ? {
        texto: preguntaToqueDudoso(dudaDelToque.etiquetas),
        opciones: dudaDelToque.opciones.map((o) => ({
          texto: opcionDeCuadraDudosa(o.etiqueta),
          alElegir: () => {
            setDudaDelToque(null)
            marcarLado(o.lado, dudaDelToque.mapa)
          },
        })),
      }
    : null
  // Los mapas se arman una vez; siempre llaman a la versión de este render.
  const toqueRef = useRef(resolverToque)
  toqueRef.current = resolverToque
  const alTocarMapa = useCallback((m: L.Map, p: L.Point) => toqueRef.current(m, p), [])

  const encuadre = useMemo(() => {
    const pts = manzanas.flatMap((m) => (m.geometry_geojson ? anilloDe(m.geometry_geojson) : []))
    return pts.length ? L.latLngBounds(pts) : null
  }, [manzanas])

  // Mapa de la pestaña, siempre a la vista.
  const cajaMapa = useRef<HTMLDivElement | null>(null)
  const mapa = useRef<L.Map | null>(null)
  const capa = useRef<L.LayerGroup | null>(null)
  // El efecto que pinta corre antes que el que crea el mapa, asi que sin
  // esta bandera la capa quedaba vacia hasta el siguiente cambio de estado.
  const [mapaListo, setMapaListo] = useState(false)

  // El encuadre cambia solo cuando la persona lo pide. Se encuadra una vez
  // por territorio, con la caja ya medida (una pestaña oculta mide cero), y
  // después nada lo mueve: ni los datos que llegan con cada marca confirmada
  // (antes `manzanas` era un arreglo nuevo en cada recarga y el mapa volvía
  // al territorio entero), ni cerrar el mapa grande, ni empezar a marcar.
  // Para volver está el botón «Volver al territorio».
  //
  // Una sola excepción (limpieza de diciembre): si la CAJA cambia de tamaño
  // (aparece la barra de marcado, cambia la letra, gira el teléfono) y la
  // persona no movió el mapa desde el último encuadre, se vuelve a encuadrar
  // para que el territorio siga entero a la vista (cuidarEncuadre).
  const encuadrado = useRef<{ territorioEncuadrado: string | null }>({ territorioEncuadrado: null })
  const cuidadoPestania = useRef<CuidadorDeEncuadre | null>(null)
  const encuadreRef = useRef(encuadre)
  encuadreRef.current = encuadre
  const encuadrarPestania = useCallback((pedidoPorLaPersona = false) => {
    const m = mapa.current
    const caja = cajaMapa.current
    const cuidado = cuidadoPestania.current
    if (!m || !caja || !cuidado || !encuadre || mapa.current !== m) return
    // El territorio de las manzanas que están dibujadas, no el que se acaba de elegir.
    const id = territorioCargado.current
    if (!hayQueEncuadrar(encuadrado.current, id, { ancho: caja.clientWidth, alto: caja.clientHeight }, pedidoPorLaPersona)) {
      // Solo medir; reencuadra si la vista sigue siendo la del último encuadre.
      cuidado.medir()
      return
    }
    m.invalidateSize({ animate: false, pan: false })
    if (cuidado.encuadrar()) encuadrado.current = { territorioEncuadrado: id }
  }, [encuadre])
  const encuadrarPestaniaRef = useRef(encuadrarPestania)
  encuadrarPestaniaRef.current = encuadrarPestania
  // «Dónde estoy»: el GPS corre solo con esta pestaña a la vista y sin el
  // mapa grande encima. Trae el único «Volver al territorio» del mapa, que
  // encuadra como lo pide la persona.
  const ubicacionPestania = useDondeEstoy({
    activo: vista === 'territorio' && !hoja && !informe,
    formas: manzanas,
    alVolver: () => encuadrarPestania(true),
  })
  const conectarUbicacionPestania = ubicacionPestania.conectar

  // Marcando en la pestaña, la barra fija tapaba el final del mapa en un
  // teléfono común (375×740) y, con él, «Dónde estoy» y − +. El mapa se achica
  // a lo que queda libre entre el encabezado y la barra. Se mide al empezar y
  // al girar el teléfono, no cuando la barra crece por una pregunta: si no, el
  // mapa se alejaría solo en medio del marcado.
  const barraFijaALaVista = editando && vista === 'territorio' && !hoja && !historial && !informe && !hojaGrupo
  useEffect(() => {
    const caja = cajaMapa.current
    if (!caja) return
    if (!barraFijaALaVista) {
      caja.style.height = ''
      return
    }
    const medir = () => {
      const barra = document.querySelector<HTMLElement>('.vh .barraMarcado.fija')
      if (!barra || barra.querySelector('.barraPregunta')) return
      const encabezado = document.querySelector<HTMLElement>('.vh .barra')?.offsetHeight ?? 0
      caja.style.height = `${altoDelMapaMarcando({ techo: encabezado + 12, piso: barra.getBoundingClientRect().top })}px`
    }
    const cuadro = requestAnimationFrame(medir)
    window.addEventListener('resize', medir)
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('resize', medir)
    }
  }, [barraFijaALaVista, paso])

  useEffect(() => {
    if (vista !== 'territorio' || !cajaMapa.current || !encuadre) return
    if (!mapa.current) {
      const m = L.map(cajaMapa.current, { ...OPCIONES_MAPA, scrollWheelZoom: false })
      // Leaflet necesita una vista para arrancar; el encuadre que vale es el
      // de abajo, con la caja medida.
      m.fitBounds(encuadre, ENCUADRE)
      ponerFondo(m)
      conectarUbicacionPestania(m)
      ponerZoom(m)
      alTocarElMapa(m, (e: L.LeafletMouseEvent) => alTocarMapa(m, e.containerPoint))
      capa.current = L.layerGroup().addTo(m)
      mapa.current = m
      // Si la caja cambia de tamaño por cualquier cosa (girar el teléfono,
      // aparecer el teclado o la barra de marcado), el mapa se entera.
      cuidadoPestania.current = cuidarEncuadre(m, () => encuadreRef.current, {
        alCambiarDeTamanio: () => { if (mapa.current === m) encuadrarPestaniaRef.current() },
      })
      setMapaListo(true)
    }
    const timer = window.setTimeout(() => encuadrarPestaniaRef.current(), 60)
    return () => window.clearTimeout(timer)
  }, [vista, encuadre, alTocarMapa, conectarUbicacionPestania])

  // Al cerrar el mapa grande (o volver a esta pestaña) el mapa chico se
  // rehace: sin esto quedaba sin fondo y con las letras amontonadas hasta
  // cambiar de pestaña, porque Leaflet no se entera de que la caja cambió de
  // tamaño detrás de la pantalla completa.
  // Solo se vuelve a medir: el zoom y el lugar que eligió la persona se
  // respetan (si nunca se había encuadrado con la caja medida, recién ahí).
  useEffect(() => {
    if (hoja || vista !== 'territorio') return
    const timers = [0, 150, 500].map((ms) => window.setTimeout(() => encuadrarPestaniaRef.current(), ms))
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [hoja, vista])

  // Marcando se puede acercar con la rueda (en la computadora) y el doble clic
  // no acerca: dos clics seguidos eran un doble toque, no un zoom. Sin marcar,
  // la rueda sigue siendo para desplazar la página.
  useEffect(() => {
    const m = mapa.current
    if (!m || !mapaListo) return
    if (editando) { m.scrollWheelZoom.enable(); m.doubleClickZoom.disable() }
    else { m.scrollWheelZoom.disable(); m.doubleClickZoom.enable() }
    m.getContainer().classList.toggle('mapaMarcando', editando)
  }, [editando, mapaListo])

  useEffect(() => {
    if (!mapaListo || !capa.current) return
    capa.current.clearLayers()
    dibujarPropio(capa.current)
  }, [dibujarPropio, mapaListo])

  useEffect(
    () => () => {
      mapa.current?.remove()
      mapa.current = null
      capa.current = null
    },
    [],
  )

  // El conmutador de tema del entorno local vive fijo abajo a la derecha y
  // se come la pestania "Mi territorio". Se esconde mientras esta pantalla
  // esta a la vista, porque ese borde es suyo.
  useEffect(() => {
    const boton = document.getElementById('theme-switch')
    if (!boton) return
    const antes = boton.style.display
    boton.style.display = 'none'
    return () => {
      boton.style.display = antes
    }
  }, [])

  const solicitarTerritorio = useCallback(async () => {
    if (!supabase || !miTerritorio || !profile?.id) return
    setSolicitando(true)
    const { error } = await supabase.rpc('solicitar_territorio', { p_territory_id: miTerritorio.id })
    setSolicitando(false)
    if (error) {
      // El motivo de la base, si lo dio («ya está asignado a otra persona»): M13.
      setAviso(textoDelPedidoFallido(error))
      return
    }
    setRevision((value) => value + 1)
    setAviso(null)
  }, [miTerritorio, profile?.id])

  // Marcas rechazadas para siempre: no cuentan como «pendientes».
  const rechazadas = cola.events.filter((event) => event.status === 'error')
  const enCamino = cola.events.length - rechazadas.length
  // Dichas en manzanas y cuadras, como lo que falta enviar (B5, M6).
  const conteoRechazadas = contarCuadras(rechazadas, cuadrasDe)

  // Devolver se pregunta en una hoja propia, con «Cancelar» a la vista. Lo
  // que impide devolver (marcas sin enviar) se dice antes de preguntar.
  const reservaParaDevolver = () => {
    const reserva = reservas.find(r => r.status === 'activa' && r.assigned_to === profile?.id && r.territory_id === miTerritorio?.id)
    if (!supabase || !reserva || devolviendo) return null
    if (cola.events.some(event => event.territory_id === reserva.territory_id && event.status !== 'error') || cola.error || encolando.current) {
      const falta = decirConteo(porEnviar)
      setAviso(`Antes de devolver el territorio, esperá a que se envíe lo que marcaste.${falta ? ` Falta enviar ${falta}.` : ''}`)
      window.scrollTo(0, 0)
      return null
    }
    return reserva
  }
  const preguntarDevolver = () => { if (reservaParaDevolver()) setConfirmaDevolver(true) }
  const devolverTerritorio = async () => {
    setConfirmaDevolver(false)
    const reserva = reservaParaDevolver()
    if (!supabase || !reserva) return
    setDevolviendo(true)
    setMarcando(false)
    try {
      const { error } = await supabase.rpc('gestionar_reserva', { p_reserva_id: reserva.id, p_accion: 'devolver' })
      if (error) throw error
      setReservas(current => current.map(r => r.id === reserva.id ? { ...r, status: 'liberada' } : r))
      setRevision(value => value + 1)
      setAviso('Territorio devuelto. El historial se conserva; ahora podés consultarlo sin marcar.')
    } catch {
      setAviso('No pudimos confirmar la devolución. Podés reintentar: no se duplica el movimiento.')
    } finally { setDevolviendo(false); window.scrollTo(0, 0) }
  }

  // Entrar a marcar arranca siempre en «Recorrida» y «Manzana», también si
  // la vez anterior quedó en «No se pudo» o en «Cuadra» (auditoría, M1).
  const empezarAMarcar = () => {
    setTerminoDeMarcar(false)
    setEstadoElegido(ARRANQUE_DEL_MARCADO.estado)
    setModoMarcar(ARRANQUE_DEL_MARCADO.modo)
    setMarcando(true)
  }
  // «Marcar lo que recorrí»: un toque abre el mapa grande ya en modo marcar.
  const abrirParaMarcar = () => {
    setHoja({ propio: true })
    empezarAMarcar()
  }
  // «Listo» (o cerrar el mapa marcando): se termina de marcar, se vuelve a la
  // pestaña y la tarjeta dice si quedó enviado o qué falta (fraseDeLaTarjeta).
  const terminarDeMarcar = () => {
    setTerminoDeMarcar(true)
    setMarcando(false)
    setHoja(null)
    window.scrollTo(0, 0)
  }

  const escala = { ['--step' as string]: paso.toFixed(2) } as React.CSSProperties
  const elegirTamanio = (n: number) => {
    try { localStorage.setItem(TAMANIO_GUARDADO, String(n)) } catch { /* sin almacenamiento */ }
    setPaso(n)
  }
  // Lo que hace cada pestaña de abajo. También lo usa el repaso del pin.
  const irAVista = (id: 'hoy' | 'salidas' | 'territorio') => {
    // «Mi territorio» es el propio: el del grupo se abre desde «Hoy».
    if (id === 'territorio' && deGrupo) {
      setDeGrupo(null)
      setMiTerritorio(territorios.find((t) => reservas.some((r) => r.status === 'activa' && r.assigned_to === profile?.id && r.territory_id === t.id)) ?? null)
    }
    setVista(id)
    window.scrollTo(0, 0)
  }
  // El repaso empieza con todo cerrado: ni mapa grande, ni grupo, ni historial.
  const despejarParaElRepaso = () => {
    setHoja(null)
    setMarcando(false)
    setHojaGrupo(false)
    setHistorial(false)
    setInforme(null)
  }
  const miReservaActiva = reservas.find((r) => r.status === 'activa' && r.assigned_to === profile?.id)
  const nombreDeMiTerritorio = miReservaActiva ? territorios.find((t) => t.id === miReservaActiva.territory_id)?.name ?? null : null

  // Que no haya manzanas no es un logro: es que nadie lo dibujo todavia.
  const sinDibujo = dibujoListo && manzanas.length === 0

  // ------------------------------------------------------------ render
  const hoy = hoyISO()
  const deHoy = salidasVisibles.filter((s) => s.fecha === hoy)
  const proxima = salidasVisibles.find((s) => s.fecha > hoy)
  const destacada = deHoy.find((s) => !s.tipo && !yaEmpezo(s)) ?? deHoy.find((s) => !s.tipo) ?? proxima
  const otras = deHoy.filter((s) => s !== destacada)
  // Lo que «Hoy» ya muestra con su tarjeta o su fila. Sirve para no repetir
  // la misma salida en «Sos el conductor» y en «Tu grupo sale».
  const yaEnHoy = new Set<Salida>([
    ...(destacada && destacada.tipo !== 'grupos' ? [destacada] : []),
    ...otras.filter((s) => s.tipo !== 'grupos'),
  ])
  const miProximaConduccion = profile?.driver_id
    ? salidasVisibles.find((s) => s.driverId === profile.driver_id && s.fecha >= hoy) ?? null
    : null
  // Ver src/lib/conduccionAparte.ts: una sola tarjeta por salida, y el botón
  // de informar siempre a la vista.
  const conduccionAparte = paneles.includes('sosConductor')
    ? cualConduccionVaAparte({ mia: miProximaConduccion, destacada, otras, yaEmpezo })
    : null
  const tambienHoy = otras.filter((s) => s.tipo !== 'grupos' && s !== conduccionAparte)
  const quedan = deHoy.filter((s) => !s.tipo && !yaEmpezo(s))
  const h = new Date().getHours()
  const manana = mananaISO()
  const miDriverId = profile?.driver_id ?? null
  const informadas = new Set([...resultadosSalidas.values()].filter((r) => r.estado !== 'sin_dato').map((r) => r.salida_id))
  const sinInformar = salidasSinInformar(
    showQA ? salidasPrevias : salidasPrevias.filter((s) => !isSyntheticQaOuting(s)),
    informadas, miDriverId, hoy,
  )
  const informeDe = (s: Salida) => {
    const e = estadoDeInforme(s.id, resultadosSalidas, nombresInformantes, resultadosLeidos)
    // «Sin informar» de una salida que todavía no empezó no dice nada.
    return e && (e.informada || sePuedeInformarAhora(s)) ? e : null
  }
  const rechazosAMostrar = avisosDeRechazo(reservas, profile?.id, rechazosCerrados)

  const resumenHoy = deHoy.length
    ? !deHoy.some((s) => !s.tipo)
      ? resumenDeSoloTipos(deHoy)
      : quedan.length === 1
        ? `Te queda la salida de las ${quedan[0].hora}.`
        : quedan.length > 1
          ? `Hoy quedan ${quedan.length} salidas.`
          : 'Las salidas de hoy ya pasaron.'
    : proxima
      ? `Hoy no hay salida. La próxima es el ${fechaLarga(proxima.fecha)}.`
      : // Sin programa cargado no se dice "no hay salidas", que suena a que
        // la congregación no sale. Se dice que falta cargarlo.
        'Todavía no está cargado el programa de las próximas salidas.'

  // Los tres avisos de abajo. Son siempre los mismos y se muestran en la
  // pagina o dentro del mapa grande, segun cual este a la vista. El estado
  // vive aca arriba, asi que cambiarlos de lugar no los reinicia.
  const enMapa = vista === 'territorio' || Boolean(hoja)
  // Marcando en el mapa de la pestaña, la barra va fija abajo.
  const barraEnLaPestania = editando && vista === 'territorio' && !hoja
  // Los tres avisos a la vez, un renglón cada uno (en la barra reemplazan al
  // contador). Antes iba uno solo por vez y, sin señal, el de la marca tapaba
  // el «Sin señal» y la cuenta de marcas sin enviar (ronda «después», D).
  // La frase de la tarjeta después de «Listo», viva: pasa sola a «Todo enviado.».
  // Si la base rechazó algo lo dice primero, en vez de «Guardado» (M6).
  const fraseTarjeta = terminoDeMarcar ? fraseDeLaTarjeta(porEnviar, conteoRechazadas) : null
  // Lo que la base rechazó, por manzana, con «Descartar». Va plegado arriba de
  // la página y en una hoja propia que se abre desde la barra o la tarjeta.
  const listaDeRechazadas = (
    <div className="rechazadasCuerpo">
      <p className="sub">No se guardaron en la base. Podés intentar de nuevo o descartarlas; lo demás sigue su camino.</p>
      {agruparRechazadas(rechazadas, manzanas).map((g) => (
        <div className="grupoRechazado" key={g.clave}>
          <h3>{g.titulo}</h3>
          {rechazadas.filter((e) => g.ids.includes(e.id)).map((e) => (
            <p className="marcaRechazada" key={e.id}>
              <span>
                {describirCuadra(e, manzanas, lados)}. {e.origen === 'admin' && e.lastError === MENSAJE_FALTA_HABILITAR_ADMIN ? e.lastError : motivoHumano(e.lastError)}
              </span>
              <button type="button" className="botonChico" onClick={() => void cola.discard([e.id])}>
                <Icono nombre="eliminar" tamaño={18} />
                Descartar
              </button>
            </p>
          ))}
        </div>
      ))}
      <div className="botonesRechazadas">
        <button className="boton secundario" disabled={cola.sending} onClick={() => void cola.retry()}>
          <Icono nombre="reintentar" tamaño={18} />Intentar de nuevo
        </button>
        <button
          className="boton secundario"
          onClick={() => setConfirmaDescartar(true)}
        >
          <Icono nombre="eliminar" tamaño={18} />
          Descartar todas
        </button>
      </div>
    </div>
  )
  const avisosCalle = (
    <>
      <AvisoDeCopia copia={copiaALaVista({ enMapa, copia: copiaVisible, enLinea: online })} />
      <MarcasPendientes
        // Con señal y sin error, «Enviando…» espera a que se vaya el aviso de
        // la marca (es ruido). Sin señal o trabada, la cuenta se ve siempre.
        modo={enMapa && reciente && online && !marcasConError ? 'oculto' : modoDeEnvio}
        porEnviar={porEnviar}
        conError={marcasConError}
        enLinea={online}
        onReintentar={() => void cola.retry()}
      />
      <AvisoDeshacer marca={enMapa ? reciente : null} onDeshacer={() => void deshacerUltima()} />
      {/* Lo que la base rechazó se dice también mientras se marca (M6). */}
      <AvisoRechazadas rechazadas={enMapa ? conteoRechazadas : CONTEO_VACIO} onVer={() => setVerRechazadas(true)} />
    </>
  )

  // El título de «Mi territorio» y su frase. Quien no tiene territorio llega
  // a «Pedir un territorio», no a «Estás mirando, no marcando».
  const tituloTerritorio = (
    <>
      <h1 className="saludo">
        {asignado ? 'Mi territorio' : comoAdmin ? 'Marcar como administrador' : grupoAbierto ? 'El territorio de tu grupo' : 'Pedir un territorio'}
        <span className="sub">
          {!miTerritorio
            ? 'Todavía no tenés uno. Elegí cuál querés y pedilo.'
            : !dibujoListo ? (mapaFallo === miTerritorio.id ? 'No pudimos cargar el mapa.' : 'Cargando el mapa…') : !puedeTrabajar ? (grupoAbierto ? `Estás mirando el territorio ${miTerritorio.name}, el de tu grupo.` : `Estás mirando el territorio ${miTerritorio.name}. Todavía no es tuyo.`) : sinDibujo
              ? `El territorio ${miTerritorio.name} todavía no está dibujado.`
              : avance.faltan === 0
                ? `Terminaste el territorio ${miTerritorio.name}.`
                : `${textoFaltan(avance.faltan)} del territorio ${miTerritorio.name}.`}
        </span>
      </h1>
      {miTerritorio && !dibujoListo && mapaFallo === miTerritorio.id && (
        <button
          className="boton principal"
          onClick={() => { setMapaFallo(null); setRevision((value) => value + 1) }}
        >
          <Icono nombre="reintentar" tamaño={18} />
          Volver a intentar
        </button>
      )}
    </>
  )

  return (
    <div className="vh" style={escala} data-texto={nombreDeTamanio(paso)}>
      <header className="barra">
        <span className="marca">
          <SimboloTerritorios tamaño={36} />
          Territorios
        </span>
        <div className="barra-controles">
          <MiCuenta key={profile?.id} compact alAbrirComoSeUsa={() => setComoSeUsa(true)} />
          <button
            className="btnIcono btnTamanio"
            data-guia="letra"
            aria-label={botonDeTamanio(paso).etiqueta}
            onClick={() => elegirTamanio(siguienteTamanio(paso))}
          >
            {/* Siempre dice «Letra» y, abajo, cómo está ahora. */}
            <span>{botonDeTamanio(paso).texto}</span>
            <small>{botonDeTamanio(paso).nivel}</small>
          </button>
        </div>
      </header>

      {/* La region vive siempre, aunque este vacia: un role="status" que
          aparece junto con su texto no lo anuncia, porque no habia nada que
          cambiara. Vacia no ocupa lugar. */}
      <p className="hoja nota" role="status" hidden={!aviso}>
        <Icono nombre="pendiente" tamaño={20} />
        <span>{aviso}</span>
      </p>
      {/* En «Mi territorio» el título ya trae su «Volver a intentar». */}
      {aviso === AVISO_COBERTURA_FALLO && !(vista === 'territorio' && mapaFallo === miTerritorio?.id) && (
        <div className="hoja">
          <button className="boton principal" onClick={() => { setMapaFallo(null); setRevision((value) => value + 1) }}>
            <Icono nombre="reintentar" tamaño={18} />
            Volver a intentar
          </button>
        </div>
      )}
      {/* Arriba de la página solo lo que hay que resolver: un error de la cola o
          marcas rechazadas. Lo que está en camino lo dice el aviso de abajo
          («Enviando…», «Todo enviado»). Antes este bloque aparecía y se iba con
          cada marca y empujaba la página 230 px: el mapa se escapaba de abajo
          del dedo después de cada toque (ronda «antes», D). */}
      <div className="hoja" hidden={!cola.error && !rechazadas.length}>
        {cola.error && <p className="nota" role="alert">{cola.error}</p>}
        {/* Las que el servidor rechazó no se arreglan esperando: se pueden
            descartar. Van plegadas y por manzana para no empujar la pantalla. */}
        {rechazadas.length > 0 && (
          <details className="rechazadas">
            <summary>
              <Icono nombre="error" tamaño={22} />
              {textoDeRechazadas(conteoRechazadas)}
            </summary>
            {listaDeRechazadas}
          </details>
        )}
        {enCamino > 0 && rechazadas.length > 0 && <p className="sub">Hay marcas que todavía no se enviaron. No desinstales la app hasta que diga «Todo enviado».</p>}
      </div>

      {/* ------------------------------------------------------------ HOY */}
      <section className={vista === 'hoy' ? 'vista activa hoja' : 'vista hoja'}>
        <h1 className="saludo">
          {h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches'}
          {profile?.full_name ? `, ${profile.full_name.split(' ')[0]}.` : '.'}
          <span className="sub">{cargando ? 'Cargando…' : resumenHoy}</span>
        </h1>

        {esMiembroPendiente(contexto) ? (
          <p className="nota" role="status">
            Estás en el {contexto?.group_number ? `Grupo ${contexto.group_number}` : 'grupo'} esperando
            que te confirmen. Mientras, podés ver el programa.
          </p>
        ) : null}

        {sinInformar.length > 0 && canReportSalida(profile, miDriverId, contexto?.puede_informar_salidas) ? (
          <section className="panel sinInformar" aria-label="Te quedó sin informar">
            <h2>Te quedó sin informar</h2>
            <p className="sub">
              {sinInformar.length === 1 ? 'Una salida de estos días no tiene informe.' : `${sinInformar.length} salidas de estos días no tienen informe.`}
            </p>
            {sinInformar.map((s) => (
              <div className="salidaSinInformar" key={s.id}>
                <p>
                  <strong>{cuandoDeLaSalida(comoSeLlamaElDia(s.fecha) ?? fechaLarga(s.fecha), s.hora)}</strong>
                  <span>{tituloSalida(s, contexto)}</span>
                </p>
                {/* Un solo botón, igual que en la tarjeta de la salida: «solo el
                    resultado» y «no se realizó» se eligen adentro del informe. */}
                <button className="boton principal" data-guia="informar" onClick={() => setInforme({ salida: s, action: sinMapaLaSalida(s) ? 'resultado' : 'recorrido' })}>
                  <Icono nombre="marcar" tamaño={18} />
                  Informar la salida
                </button>
              </div>
            ))}
          </section>
        ) : null}

        {/* La salida de hoy va primero y una sola vez. Antes la misma salida
            salía hasta tres veces: «Sos el conductor», «Tu grupo sale» y esta
            tarjeta. Las otras dos quedan solo para una salida distinta. */}
        {destacada && destacada.tipo !== 'grupos' && (
          <TarjetaDestacada
            salida={destacada}
            contexto={contexto}
            rotulo={rotuloDeLaSalida(destacada.fecha, hoy, manana, Boolean(contexto?.group_id) && destacada.groupId === contexto?.group_id)}
            miDriverId={miDriverId}
            informe={informeDe(destacada)}
            onMapa={() => setHoja({ salida: destacada })}
            onInformar={(action) => setInforme({ salida: destacada, action })}
            puedeInformar={Boolean(destacada.id) && canReportSalida(profile, destacada.driverId, contexto?.puede_informar_salidas)}
            puedeMarcarNoRealizada={canMarkSalidaNotHeld(profile, destacada.driverId, contexto?.puede_abrir_panel)}
          />
        )}

        {tambienHoy.length > 0 && (
          <>
            <p className="salidaDia">También hoy</p>
            {tambienHoy.map((s, i) => (
              <FilaSalida
                key={`${s.fecha}-${s.hora}-${i}`}
                salida={s}
                contexto={contexto}
                miDriverId={miDriverId}
                informe={informeDe(s)}
                abierta={abierta === `hoy-${i}`}
                onAbrir={() => setAbierta(abierta === `hoy-${i}` ? null : `hoy-${i}`)}
                onMapa={() => setHoja({ salida: s })}
                onInformar={(action) => setInforme({ salida: s, action })}
                puedeInformar={Boolean(s.id) && canReportSalida(profile, s.driverId, contexto?.puede_informar_salidas)}
                puedeMarcarNoRealizada={canMarkSalidaNotHeld(profile, s.driverId, contexto?.puede_abrir_panel)}
              />
            ))}
          </>
        )}


        {conduccionAparte ? (
          <section className="tarjeta lima">
            <p className="rotulo">Sos el conductor</p>
            {[conduccionAparte].map((s) => (
                <div key={s.id ?? s.hora}>
                  <p className="numeroGrande">{s.hora} <small>{comoSeLlamaElDia(s.fecha) ?? fechaLarga(s.fecha)}</small></p>
                  <p>{tituloSalida(s, contexto)}</p>
                  <EstadoInforme dato={informeDe(s)} />
                  {yaEmpezo(s) && s.id ? (
                    <button className="boton principal" data-guia="informar" onClick={() => setInforme({ salida: s, action: sinMapaLaSalida(s) ? 'resultado' : 'recorrido' })}>
                      <Icono nombre="marcar" tamaño={18} />
                      Informar la salida
                    </button>
                  ) : null}
                </div>
              ))}
          </section>
        ) : null}

        {paneles.includes('tuGrupoSale') ? (
          <TarjetaGrupoSale contexto={contexto} salidas={salidasVisibles} yaMostradas={yaEnHoy} />
        ) : null}

        {/* El territorio del grupo: lo ve todo el grupo (y quien conduce su
            salida); se abre en el mismo mapa que el personal. */}
        <TerritorioDelGrupo
          groupId={contexto?.group_id ?? null}
          puedeGestionar={Boolean(contexto?.es_super_de_grupo)}
          sinConexion={!online}
          // Asignado o devuelto: lo que se sabía del que estaba abierto ya no vale.
          alCambiar={() => setDeGrupo(null)}
          alAbrir={(t) => {
            const territorio = territorios.find((x) => x.id === t.territory_id)
            if (!territorio) return
            setMarcando(false)
            setDeGrupo({ territoryId: t.territory_id, puedeMarcar: t.puedo_marcar })
            setMiTerritorio(territorio)
            setVista('territorio')
            window.scrollTo(0, 0)
          }}
        />

        {paneles.includes('sinGrupo') ? (
          <section className="panel" data-guia="codigo-grupo">
            <h2>Todavía no estás en un grupo</h2>
            <p className="sub">Pedile el código al superintendente y ponelo acá.</p>
            <EsperaAprobacionGrupo vuelta={pedidosDeGrupo} alAprobar={retryAuth} />
            <CampoCodigoGrupo
              ocupado={!online}
              alUnir={async (codigo) => {
                if (!supabase) return 'Todavía no está la conexión.'
                const { error } = await supabase.rpc('unirme_a_grupo', { p_codigo: codigo })
                if (error) {
                  return /ningún grupo|ningun grupo|22023/i.test(error.message)
                    ? 'Ese código no es de ningún grupo. Fijate si lo copiaste bien.'
                    : error.message
                }
                setPedidosDeGrupo((n) => n + 1)
                retryAuth()
                return null
              }}
            />
          </section>
        ) : null}

        {paneles.includes('resumenGrupo') ? (
          <section className="panel">
            <h2>Tu grupo</h2>
            <p className="sub">
              {contexto?.group_number ? `Grupo ${contexto.group_number}` : contexto?.group_name} · tocá para
              confirmar hermanos y el punto de encuentro.
            </p>
            <button type="button" className="boton principal" data-guia="tu-grupo" onClick={() => setHojaGrupo(true)}>
              <Icono nombre="grupo" tamaño={18} />
              Abrir mi grupo
            </button>
          </section>
        ) : null}

        <section className="panel">
          <h2>Tu territorio</h2>
          {miTerritorio && asignado ? (
            <>
              <p className="sub">
                Tenés el <strong>{miTerritorio.name}</strong>.{' '}
                {!dibujoListo ? 'Cargando el mapa…' : sinDibujo
                  ? 'Todavía no está dibujado en el mapa.'
                  : avance.faltan === 0
                    ? 'Ya lo terminaste.'
                    : `${textoFaltan(avance.faltan)}.`}
              </p>
              {dibujoListo && !sinDibujo && (
                <>
                  <div className="barraProgreso sobreClaro" role="img" aria-label={avance.frase}>
                    <i style={{ width: `${avance.pct}%` }} />
                  </div>
                  <p className="pieProgreso sobreClaro">{avance.frase}</p>
                </>
              )}
              {!sinDibujo && (
                <button className="boton principal tinta" onClick={() => { setVista('territorio'); window.scrollTo(0, 0) }}>
                  <Icono nombre="personal" tamaño={18} />
                  Ver mi territorio
                </button>
              )}
            </>
          ) : (
            <>
              {/* Antes decía «Podés pedirlo en Mi territorio» y no había por
                  dónde: el botón lleva a la pestaña, que recibe con «Pedir un
                  territorio». Acá no se pide nada todavía. */}
              <p className="sub">
                {reservas.some((r) => r.status === 'solicitada' && r.requested_by === profile?.id)
                  ? 'Ya pediste uno. Falta que te lo confirmen.'
                  : 'Todavía no tenés uno.'}
              </p>
              <button className="boton principal tinta" onClick={() => { setVista('territorio'); window.scrollTo(0, 0) }}>
                <Icono nombre="reservar" tamaño={18} />
                {reservas.some((r) => r.status === 'solicitada' && r.requested_by === profile?.id) ? 'Ver mi pedido' : 'Pedir un territorio'}
              </button>
            </>
          )}
        </section>
      </section>

      {/* -------------------------------------------------------- SALIDAS */}
      <section className={vista === 'salidas' ? 'vista activa hoja' : 'vista hoja'}>
        <div className="salidasEncabezado">
          <h1 className="saludo">
            Salidas
            <span className="sub">
              {cargando
                ? 'Cargando…'
                : origenSalidas === 'archivo'
                  ? 'Del programa que pasan por WhatsApp.'
                  : salidasVisibles.length
                    ? 'De hoy en adelante.'
                    : // Sin salidas, lo dice el cartel de abajo: acá sería decirlo dos veces.
                      null}
            </span>
          </h1>
          <button
            className="boton secundario actualizar-programa"
            type="button"
            aria-label="Actualizar programa"
            aria-controls="lista-salidas"
            title="Actualizar programa"
            onClick={() => setRevision((value) => value + 1)}
          >
            Actualizar programa
          </button>
        </div>
        {recorte && (
          <p className="nota">
            <Icono nombre="pendiente" tamaño={20} />
            <span>
              Se muestran las {recorte.trajo} más próximas de {recorte.hay}.
            </span>
          </p>
        )}
        {(filtros.lasMias || filtros.lasDeMiGrupo) && (
          <div className="filtros-salidas">
            <button
              type="button"
              className={filtroSalidas === 'todas' ? 'boton principal' : 'boton secundario'}
              onClick={() => setFiltroSalidas('todas')}
            >
              Todas
            </button>
            {filtros.lasMias ? (
              <button
                type="button"
                className={filtroSalidas === 'mias' ? 'boton principal' : 'boton secundario'}
                onClick={() => setFiltroSalidas('mias')}
              >
                Mis salidas
              </button>
            ) : null}
            {filtros.lasDeMiGrupo ? (
              <button
                type="button"
                className={filtroSalidas === 'grupo' ? 'boton principal' : 'boton secundario'}
                onClick={() => setFiltroSalidas('grupo')}
              >
                Las de mi grupo
              </button>
            ) : null}
          </div>
        )}
        <div id="lista-salidas" data-guia="lista-salidas">
          <ListaSalidas
            salidas={salidasVisibles}
            contexto={contexto}
            cargando={cargando}
            miDriverId={miDriverId}
            informeDe={informeDe}
            abierta={abierta}
            setAbierta={setAbierta}
            onMapa={(s) => setHoja({ salida: s })}
            onInformar={(s, action) => setInforme({ salida: s, action })}
            puedeInformar={(s) => Boolean(s.id) && canReportSalida(profile, s.driverId, contexto?.puede_informar_salidas)}
            puedeMarcarNoRealizada={(s) => canMarkSalidaNotHeld(profile, s.driverId, contexto?.puede_abrir_panel)}
          />
        </div>
      </section>

      {/* ----------------------------------------------------- TERRITORIO */}
      <section className={vista === 'territorio' ? 'vista activa hoja' : 'vista hoja'}>
        {/* Con un solo territorio, y ese abierto, no hay nada que elegir: el
            selector solo repetía «Territorio 14» arriba del título. */}
        {(comoAdmin || (() => {
          const propias = reservas.filter((r) => r.status === 'activa' && r.assigned_to === profile?.id)
          return propias.length > 1 || (propias.length === 1 && miTerritorio?.id !== propias[0].territory_id)
        })()) && (
          <ElegirDeLista
            etiqueta="Mis territorios asignados"
            valor={asignado || comoAdmin ? miTerritorio?.id ?? '' : ''}
            vacio="Elegí tu territorio…"
            alElegir={(valor) => {
              // No se apaga el dibujo acá: si se elige el mismo territorio no hay
              // nada que recargar y quedaría «Cargando el mapa…» para siempre.
              // El efecto de carga ya lo apaga cuando de verdad cambia.
              setMarcando(false)
              setMiTerritorio(territorios.find((t) => t.id === valor) ?? null)
            }}
            opciones={[
              // Como administrador el territorio abierto (?territorio=) puede no
              // ser de los asignados: va primero, para que el selector diga
              // cuál se está viendo y no «Elegí tu territorio…».
              ...(comoAdmin && miTerritorio && !reservas.some((r) => r.status === 'activa' && r.assigned_to === profile?.id && r.territory_id === miTerritorio.id)
                ? [{ valor: miTerritorio.id, texto: `Territorio ${miTerritorio.name}`, detalle: 'Lo abriste como administrador' }]
                : []),
              ...reservas
                .filter((r) => r.status === 'activa' && r.assigned_to === profile?.id)
                .map((r) => ({
                  valor: r.territory_id,
                  texto: `Territorio ${territorios.find((t) => t.id === r.territory_id)?.name ?? 'sin nombre'}`,
                })),
            ]}
          />
        )}
        {rechazosAMostrar.map((r) => (
          <div className="nota notaCerrable" key={r.id} role="status">
            <span>Tu pedido del territorio {territorios.find((t) => t.id === r.territory_id)?.name ?? 'sin nombre'} no fue aprobado: {r.nota || 'Consultá al administrador.'}</span>
            <button
              type="button"
              className="botonChico"
              onClick={() => {
                let almacen: Storage | null = null
                try { almacen = window.localStorage } catch { /* sin almacenamiento */ }
                setRechazosCerrados(cerrarRechazo(almacen, profile?.id, r.id))
              }}
            >
              <Icono nombre="cerrar" tamaño={18} />
              Cerrar aviso
            </button>
          </div>
        ))}
        {comoAdmin && miTerritorio && (
          <p className="nota avisoAdmin" role="status">
            <Icono nombre="marcar" tamaño={22} />
            <span>{avisoMarcandoComoAdmin(miTerritorio.name)}. Tus marcas quedan a nombre de tu cuenta de administrador.</span>
          </p>
        )}
        {/* El título y la frase. Con el territorio a la vista van adentro de la
            grilla (en pantalla ancha, a la derecha del mapa). */}
        {!(miTerritorio && !sinDibujo && puedeTrabajar) && tituloTerritorio}

        {!puedeTrabajar && (
          <section className="panel">
            <h2>{miTerritorio ? `Territorio ${miTerritorio.name}` : 'Elegí cuál querés'}</h2>
            <p className="sub">
              {grupoAbierto
                ? 'Es el territorio de tu grupo. Lo marca quien conduce la salida, el superintendente o un ayudante. Vos lo podés mirar.'
                : miTerritorio
                  ? 'Lo podés mirar. Para marcar lo que recorras tiene que ser tuyo: pedilo.'
                  : 'Elegí un territorio de la lista y pedilo.'}
            </p>
            <ElegirTerritorio
              etiqueta="Territorio"
              valorId={miTerritorio?.id ?? null}
              territorios={territorios.map((t) => ({
                id: t.id,
                name: t.name,
                marca: reservas.some((r) => r.status === 'activa' && r.assigned_to === profile?.id && r.territory_id === t.id)
                  ? 'tuyo'
                  : reservas.some((r) => r.status === 'solicitada' && r.territory_id === t.id)
                    ? 'pedido'
                    : reservas.some((r) => r.status === 'activa' && r.territory_id === t.id)
                      ? 'reservado'
                      : null,
              }))}
              alElegir={(id) => {
                setMarcando(false)
                setMiTerritorio(territorios.find((t) => t.id === id) ?? null)
              }}
            />
            {miTerritorio && !grupoAbierto &&
              (solicitado ? (
                <p className="nota" style={{ marginTop: 16 }}>
                  <Icono nombre="completo" tamaño={20} />
                  <span>
                    Pediste el territorio {miTerritorio.name}. Cuando el superintendente de tu grupo
                    o el siervo de territorios lo confirme, lo vas a ver acá.
                  </span>
                </p>
              ) : esMiembroPendiente(contexto) ? (
                <p className="nota" style={{ marginTop: 16 }}>
                  Cuando te confirmen en el grupo vas a poder pedirlo.
                </p>
              ) : reservas.some((r) => r.status === 'activa' && r.territory_id === miTerritorio.id && r.assigned_to !== profile?.id) ? (
                <p className="nota" style={{ marginTop: 16 }}>
                  Lo tiene otra persona.
                </p>
              ) : (
                <button
                  className="boton principal"
                  data-guia="pedir"
                  disabled={solicitando || !puedePedirTerritorio(contexto)}
                  onClick={() => void solicitarTerritorio()}
                >
                  <Icono nombre="reservar" tamaño={18} />
                  {solicitando ? 'Enviando…' : `Pedir el territorio ${miTerritorio.name}`}
                </button>
              ))}
          </section>
        )}

        {miTerritorio && sinDibujo && (
          <div className="vacio">
            <span className="marcoVacio" aria-hidden="true">
              <Icono nombre="territorios" tamaño={28} />
            </span>
            <h2>El territorio {miTerritorio.name} todavía no está en el mapa</h2>
            <p>
              Nadie dibujó sus manzanas todavía, así que no hay nada que marcar ni que mirar.
              Avisale al hermano que arma los mapas.
            </p>
          </div>
        )}

        {miTerritorio && !sinDibujo && (
          <div className={puedeTrabajar ? 'miTerritorio' : 'miTerritorio consulta'}>
            {puedeTrabajar && tituloTerritorio}
            {/* La frase de arriba, una barra y UNA acción: marcar. Lo demás
                (cifras, porcentaje de metros, cuadras sin dato) no cambiaba
                ninguna decisión de quien está parado en la esquina. */}
            {dibujoListo && (
              <section className={puedeTrabajar ? 'tarjeta tarjetaAvance' : 'tarjeta consulta tarjetaAvance'}>
                <div
                  className={puedeTrabajar ? 'barraProgreso' : 'barraProgreso sobreClaro'}
                  role="img"
                  aria-label={avance.frase}
                >
                  <i style={{ width: `${avance.pct}%` }} />
                </div>
                <p className={puedeTrabajar ? 'pieProgreso' : 'pieProgreso sobreClaro'}>{avance.frase}</p>
                {/* Siempre vive (vacía no ocupa lugar): un role="status" que
                    aparece junto con su texto no se anuncia. */}
                <p className="guardado" role="status" hidden={!fraseTarjeta}>
                  {fraseTarjeta?.verCuales ? (
                    // «2 cuadras no se guardaron. Tocá para ver cuáles.» (M6)
                    <button type="button" className="guardadoVerCuales" onClick={() => setVerRechazadas(true)}>
                      <Icono nombre={fraseTarjeta.icono} tamaño={22} />
                      <span>{fraseTarjeta.texto}</span>
                    </button>
                  ) : fraseTarjeta ? (
                    <>
                      <Icono nombre={fraseTarjeta.icono} tamaño={22} />
                      <span>{fraseTarjeta.texto}</span>
                    </>
                  ) : null}
                </p>
                {puedeMarcar && (
                  <button className="boton principal" data-guia="marcar" onClick={abrirParaMarcar}>
                    <Icono nombre="marcar" tamaño={20} />
                    Marcar lo que recorrí
                  </button>
                )}
              </section>
            )}

            <section className="panel panelMapa">
              {/* Cómo va el guardado del mapa para usar sin señal. Solo en el
                  territorio propio: el de consulta no se guarda. */}
              {asignado && (
                <EstadoMapaSinSenal estado={mapaSinSenal.estado} onReintentar={mapaSinSenal.reintentar} />
              )}
              {/* Vista previa: no se arrastra ni se marca acá. Se toca y se
                  abre el mapa grande, que es donde están los controles. */}
              <div className="cajaDeMapa previa">
                <div id="mapa" ref={cajaMapa} />
                <button
                  type="button"
                  className="mapaPrevia"
                  aria-label={`Agrandar el mapa del territorio ${miTerritorio.name}`}
                  onClick={() => setHoja({ propio: true })}
                >
                  <span className="mapaPreviaRotulo">
                    <Icono nombre="territorios" tamaño={20} />
                    Agrandar el mapa
                  </span>
                </button>
              </div>
              {/* En el mapa el estado lo lleva el color y nada mas. Abajo va
                  dicho con palabras, que es la regla 3: una muestra y una
                  palabra por cada estado que se ve, con las de la barra. */}
              <LeyendaDeEstados claves={estadosEnElMapa} />
            </section>

            <section className="panel panelManzanas">
              <h2>{puedeTrabajar && !grupoAbierto ? 'Tus manzanas' : 'Las manzanas'}</h2>
              <ul className="rejilla soloLectura">
                {manzanas.map((mz) => {
                  const r = resumenDe(mz)
                  const completa = r.tipo === 'completa'
                  const media = r.tipo === 'media'
                  const aparte = r.tipo === 'aparte'
                  return (
                    <li
                      key={mz.id}
                      className={`manzana${completa ? ' hecha' : ''}${media ? ' media' : ''}${aparte ? ` aparte ${r.aparte === 'revisitar' ? 'revisitar' : 'noaccesible'}` : ''}`}
                    >
                      {mz.label}
                      <small>{completa
                        ? <><Icono nombre="completo" tamaño={15} /> hecha</>
                        : aparte
                          ? <>{r.aparte === 'revisitar' ? '↻ ' : '✕ '}{textoDeCuadras(r)}</>
                          : media ? textoDeCuadras(r) : puedeTrabajar ? 'te falta' : 'sin marcar'}</small>
                    </li>
                  )
                })}
              </ul>
            </section>

            {/* Lo que no es de todos los días va al pie: mirar qué se marcó y
                devolver. Devolver pregunta antes, en su propia hoja. */}
            {puedeTrabajar && (
              <div className="pieTerritorio">
                <button className="boton secundario" onClick={() => setHistorial(true)}>
                  <Icono nombre="historial" tamaño={18} />
                  Historial
                </button>
                {asignado && (
                  <button className="boton secundario" data-guia="devolver" disabled={devolviendo || cola.sending} onClick={preguntarDevolver}>
                    <Icono nombre="mover" tamaño={18} />
                    {devolviendo ? 'Devolviendo…' : 'Devolver territorio'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <Modal
          abierto={confirmaDevolver}
          alCerrar={cerrarDevolver}
          titulo={`¿Devolver el territorio ${miTerritorio?.name ?? ''}?`}
        >
          <p className="devolverTexto">
            Dejás de poder marcarlo y queda libre para otro hermano. Lo que marcaste no se pierde: queda en el historial.
          </p>
          <div className="devolverBotones">
            <button type="button" className="boton secundario" onClick={cerrarDevolver}>
              No, me lo quedo
            </button>
            <button type="button" className="boton peligro" onClick={() => void devolverTerritorio()}>
              <Icono nombre="mover" tamaño={18} />
              Sí, devolver el territorio
            </button>
          </div>
        </Modal>
      </section>

      {/* Avisos de la calle: sin señal, marcas pendientes y deshacer. Con el
          mapa grande abierto viven adentro de él; con otra hoja abierta no
          se muestran para no pisar sus botones. */}
      {!hoja && !historial && !informe && !hojaGrupo && !barraEnLaPestania && (
        <div className="avisosCalle">{avisosCalle}</div>
      )}
      {/* La barra de marcado: fija abajo mientras se marca en esta pestaña,
          con los avisos (Deshacer, envío) justo arriba de sus botones. */}
      {barraFijaALaVista && (
        <BarraDeMarcado
          fija
          estado={estadoElegido}
          alElegirEstado={elegirEstado}
          modo={modoMarcar}
          alElegirModo={elegirModo}
          puedeDeshacer={hayParaDeshacer}
          onDeshacer={deshacerUltima}
          contador={avance.frase}
          onTerminar={terminarDeMarcar}
          avisos={avisosCalle}
          guia={guiaParaMarcar(modoMarcar)}
          pregunta={preguntaDeLaBarra}
        />
      )}

      {/* El pin: la bienvenida la primera vez, el repaso sobre estas mismas
          pantallas y «Cómo se usa». No guarda nada en la base. */}
      <RepasoDelPin
        key={profile?.id ?? 'sin-cuenta'}
        usuario={profile?.id ?? null}
        nombre={profile?.full_name?.trim().split(/\s+/)[0] || null}
        saludo={h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches'}
        contexto={contexto}
        territorio={nombreDeMiTerritorio}
        listo={!cargando}
        paso={paso}
        alElegirTamanio={elegirTamanio}
        vista={vista}
        irA={irAVista}
        despejar={despejarParaElRepaso}
        comoSeUsa={comoSeUsa}
        alCerrarComoSeUsa={() => setComoSeUsa(false)}
      />

      {/* ------------------------------------------------------- pestañas */}
      <nav className="pestanias" aria-label="Secciones" data-guia="pestanias">
        {([
          ['hoy', 'Hoy', 'inicio'],
          ['salidas', 'Salidas', 'salidas'],
          ['territorio', 'Mi territorio', 'personal'],
        ] as const).map(([id, texto, icono]) => (
          <button
            key={id}
            data-guia={`pestania-${id}`}
            onClick={() => irAVista(id)}
            {...(vista === id ? { 'aria-current': 'page' as const } : {})}
          >
            <Icono nombre={icono} tamaño={24} className="pestaniaIcono" />
            <span>{texto}</span>
            <i className="marcaActiva" />
          </button>
        ))}
      </nav>

      {/* Era un cartel del navegador. Va acá, fuera de las tres vistas: el
          botón «Descartar todas» se ve en «Hoy», «Salidas» y «Territorio», y
          una hoja metida en una vista oculta no se dibuja. */}
      {/* Lo que no se guardó, abierto desde la barra o la tarjeta (M6). Es un
          <dialog>: se ve también encima del mapa grande. */}
      <Modal
        abierto={verRechazadas && rechazadas.length > 0}
        alCerrar={() => setVerRechazadas(false)}
        titulo={rechazadas.length ? textoDeRechazadas(conteoRechazadas) : 'Todo se guardó'}
      >
        {listaDeRechazadas}
      </Modal>
      <Modal
        abierto={confirmaDescartar && rechazadas.length > 0}
        alCerrar={() => setConfirmaDescartar(false)}
        titulo={`¿Descartar ${decirConteo(conteoRechazadas)} que no se ${totalDelConteo(conteoRechazadas) === 1 ? 'guardó' : 'guardaron'}?`}
      >
        <p className="devolverTexto">
          No se envían y el mapa vuelve a como está guardado.
        </p>
        <div className="devolverBotones">
          <button type="button" className="boton secundario" onClick={() => setConfirmaDescartar(false)}>
            No, dejarlas
          </button>
          <button type="button" className="boton peligro" onClick={() => { setConfirmaDescartar(false); void cola.discard() }}>
            <Icono nombre="eliminar" tamaño={18} />
            Sí, descartar
          </button>
        </div>
      </Modal>
      {historial && miTerritorio && (
        <HojaHistorial territorio={miTerritorio} cola={cola} onCerrar={() => setHistorial(false)} />
      )}
      {contexto?.es_super_de_grupo ? (
        <HojaMiGrupo
          contexto={contexto}
          abierto={hojaGrupo}
          onCerrar={() => setHojaGrupo(false)}
          onCambio={() => retryAuth()}
        />
      ) : null}

      {hoja && (
        <HojaMapa
          salida={hoja.salida}
          propio={hoja.propio}
          editable={editando}
          modoMarcar={modoMarcar}
          setModoMarcar={elegirModo}
          estadoElegido={estadoElegido}
          setEstadoElegido={elegirEstado}
          territorio={miTerritorio}
          manzanas={manzanas}
          dibujarPropio={dibujarPropio}
          alTocar={alTocarMapa}
          avisos={avisosCalle}
          pregunta={preguntaDeLaBarra}
          // Cerrar el mapa marcando es terminar: las marcas ya se guardaron
          // con cada toque, y se dice igual que con «Listo».
          onCerrar={() => { if (hoja.propio && editando) terminarDeMarcar(); else setHoja(null) }}
          puedeMarcar={puedeMarcar}
          onEmpezar={empezarAMarcar}
          onTerminar={terminarDeMarcar}
          puedeDeshacer={hayParaDeshacer}
          onDeshacer={deshacerUltima}
          contador={avance.frase}
          estadosEnElMapa={estadosEnElMapa}
        />
      )}
      {informe && (
        <InformePredicacionFlow
          outing={informe.salida}
          action={informe.action}
          queue={cola}
          canCorrect={Boolean(contexto?.puede_abrir_panel)}
          yaInformada={Boolean(informe.salida.id && informadas.has(informe.salida.id))}
          puedeNoRealizada={canMarkSalidaNotHeld(profile, informe.salida.driverId, contexto?.puede_abrir_panel)}
          // Al cerrar se vuelven a leer los informes: si no, la tarjeta sigue
          // diciendo «Todavía sin informar» hasta recargar la página.
          onClose={() => { setInforme(null); setRevision((value) => value + 1) }}
        />
      )}
    </div>
  )
}

// =====================================================================
function ChipsDeSalida({ salida }: { salida: Salida }) {
  if (salida.tipo === 'telefonica') return <span className="marca-chip tel"><Icono nombre="telefono" tamaño={17} /> Por teléfono</span>
  if (salida.tipo === 'grupos') return <span className="marca-chip tel"><Icono nombre="grupo" tamaño={17} /> Cada grupo por su lado</span>
  // El mismo criterio que usa el mapa. Con dos lecturas distintas, la misma
  // salida decia una cosa en el chip y pintaba otra abajo.
  const { letras: mz, frase } = leerPriorizar(salida.priorizar)
  const letras = mz
    ? `Priorizá ${mz.size > 1 ? 'las manzanas' : 'la manzana'} ${enumerar(mz)}`
    : frase
  return (
    <>
      {salida.terr && (
        <span className="marca-chip terr">
          <b>Territorio</b> <span className="terrNombre">{salida.terr}</span>
        </span>
      )}
      {letras && (
        <span className="marca-chip priorizar">
          <Icono nombre="priorizar" tamaño={20} />
          <span>{letras}</span>
        </span>
      )}
    </>
  )
}

// El mapa chico del territorio de la salida. Estaba en el prototipo y se
// perdio en la mudanza a la app: quedaba solo el boton, y ver donde queda
// pasaba a ser una decision en vez de un vistazo.
//
// No se arrastra ni se le hace zoom. Adentro de una pagina que scrollea, un
// mapa que agarra el dedo es una trampa: se toca y se abre grande, que es lo
// que la persona queria hacer. El control accesible es el boton de abajo,
// asi que este no se anuncia dos veces.
function MapaMini({ salida, onAbrir }: { salida: Salida; onAbrir: () => void }) {
  const caja = useRef<HTMLDivElement | null>(null)
  const mapa = useRef<L.Map | null>(null)
  const [formas, setFormas] = useState<Manzana[] | null>(null)

  useEffect(() => {
    if (!supabase || !salida.terrId) return
    let vivo = true
    void (async () => {
      const { data } = await manzanasVigentes(supabase, salida.terrId!)
      if (vivo) setFormas((data as Manzana[]) ?? [])
    })()
    return () => {
      vivo = false
    }
  }, [salida.terrId])

  useEffect(() => {
    if (!caja.current || !formas?.length || mapa.current) return
    const pts = formas.flatMap((m) => (m.geometry_geojson ? anilloDe(m.geometry_geojson) : []))
    if (!pts.length) return

    const m = L.map(caja.current, {
      zoomAnimation: false,
      dragging: false,
      touchZoom: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      zoomControl: false,
    })
    ponerFondo(m)
    const capa = L.layerGroup().addTo(m)
    const b = L.latLngBounds(pts)
    m.fitBounds(b, ENCUADRE_MINI)
    // Las letras van solo cuando hay manzanas priorizadas: ahi sirven para
    // ver cuales son las verdes. Si se recorre el territorio entero no
    // distinguen nada y solo tapan las calles, que es lo unico que este mapa
    // tiene para decir.
    const letras = letrasPrioritarias(salida.priorizar)
    const rotuladas = letras ? formas.filter((f) => letras.has(f.label.toLowerCase())) : []
    pintarSalida(
      capa,
      formas,
      salida.priorizar,
      rotuladas.length > 0 && rotuladas.length <= ENTRAN_LAS_LETRAS ? 'marcadas' : 'ninguna',
    )
    mapa.current = m
    window.setTimeout(() => {
      m.invalidateSize({ animate: false, pan: false })
      m.fitBounds(b, ENCUADRE_MINI)
    }, 60)
  }, [formas, salida.priorizar])

  useEffect(
    () => () => {
      mapa.current?.remove()
      mapa.current = null
    },
    [],
  )

  if (!salida.terrId || (formas && !formas.length)) return null

  const leyenda = leyendaDelMapa(salida)
  return (
    <>
      <div className="mapaMini" ref={caja} onClick={onAbrir} aria-hidden="true" />
      <p className="mapaPie">
        {leyenda.llave ? (
          <span className="llave" aria-hidden="true" />
        ) : (
          <Icono nombre="territorios" tamaño={20} />
        )}
        <span>{leyenda.texto}</span>
      </p>
    </>
  )
}

function TarjetaGrupoSale({
  contexto,
  salidas,
  yaMostradas,
}: {
  contexto: ContextoHermano | null
  salidas: Salida[]
  /** Las salidas que «Hoy» ya muestra en su tarjeta: no se repiten acá. */
  yaMostradas: ReadonlySet<Salida>
}) {
  const hoy = hoyISO()
  const salida =
    salidas.find((s) => salidaCorrespondeAlGrupo(s, contexto?.group_id) && s.groupId === contexto?.group_id && s.fecha >= hoy) ??
    salidas.find((s) => salidaCorrespondeAlGrupo(s, contexto?.group_id) && !s.groupId && s.fecha >= hoy) ??
    salidas.find((s) => salidaCorrespondeAlGrupo(s, contexto?.group_id))
  const lugarSalida = salida?.lugar?.trim()
  const punto = lugarSalida || contexto?.punto_grupo_nombre || ''
  const usaLugarDeLaSalida = Boolean(lugarSalida)
  const lat = usaLugarDeLaSalida ? salida?.lat : contexto?.punto_grupo_lat ?? undefined
  const lng = usaLugarDeLaSalida ? salida?.lng : contexto?.punto_grupo_lng ?? undefined
  const grupo = contexto?.group_number ? `Grupo ${contexto.group_number}` : contexto?.group_name
  const salidaPunto: Salida = {
    fecha: salida?.fecha ?? hoy,
    hora: salida?.hora ?? '',
    lat,
    lng,
    lugar: punto || undefined,
  }
  // Sin salida y sin punto de encuentro la tarjeta no le dice nada al hermano:
  // el saludo de arriba ya avisa que falta el programa.
  if (!salida && !punto) return null
  // La salida del grupo ya está arriba, con su lugar: repetirla es ruido. Si
  // no trae lugar propio y el grupo tiene punto de encuentro, la tarjeta se
  // queda, porque es la única que dice dónde.
  if (salida && yaMostradas.has(salida) && (lugarSalida || !contexto?.punto_grupo_nombre)) return null
  return (
    <section className="tarjeta">
      <p className="rotulo">Tu grupo sale</p>
      {salida ? (
        <p className="numeroGrande">
          <span className="numeroHora">{salida.hora}</span>{' '}
          <small>{comoSeLlamaElDia(salida.fecha) ?? fechaLarga(salida.fecha)}</small>
        </p>
      ) : (
        <p className="numeroGrande sinSalida">
          <small>Tu grupo todavía no tiene salida cargada</small>
        </p>
      )}
      {punto ? (
        <p>
          {punto}
          {grupo ? ` · ${grupo}` : ''}
        </p>
      ) : (
        <p className="sub">El lugar se avisa en el grupo. Puede ser una casa, una esquina o Zoom.</p>
      )}
      <BotonesComoLlegar salida={salidaPunto} />
    </section>
  )
}

// Una salida por teléfono o sin territorio no tiene mapa que marcar: solo se
// informa cómo salió.
function sinMapaLaSalida(s: Salida) {
  return !s.terrId || s.tipo === 'telefonica'
}

// Un solo botón para informar. «Todo el territorio», «No se realizó» y
// «solo el resultado» se eligen adentro del informe (InformePredicacionFlow).
function AccionesConduccion({
  onInformar,
  sinMapa,
}: {
  onInformar: (action: InformePredicacionAction) => void
  sinMapa: boolean
}) {
  return <section className="acciones-conduccion" aria-label="Conducción">
    <h3>Conducción</h3>
    <button type="button" className="boton principal" data-guia="informar" onClick={() => onInformar(sinMapa ? 'resultado' : 'recorrido')}>
      <Icono nombre="marcar" tamaño={20} />Informar la salida
    </button>
  </section>
}

// «Conducís vos»: con texto y con ícono, no solo con color.
function ChipsDeConduccion({ salida, miDriverId }: { salida: Salida; miDriverId: string | null }) {
  if (!quienConduce(salida, miDriverId).esMia) return null
  return (
    <span className="marca-chip mia">
      <Icono nombre="conductor" tamaño={20} /> Conducís vos
    </span>
  )
}

// Si la salida ya tiene informe y de quién; si pasó la hora y no lo tiene, lo dice.
function EstadoInforme({ dato }: { dato: { informada: boolean; texto: string } | null }) {
  if (!dato) return null
  return (
    <p className={`estadoInforme ${dato.informada ? 'informada' : 'sinInformar'}`}>
      <Icono nombre={dato.informada ? 'completo' : 'pendiente'} tamaño={20} />
      <span>{dato.texto}</span>
    </p>
  )
}

function TarjetaDestacada({
  salida,
  contexto,
  rotulo,
  miDriverId,
  informe,
  onMapa,
  onInformar,
  puedeInformar,
  puedeMarcarNoRealizada,
}: {
  salida: Salida
  contexto?: ContextoHermano | null
  rotulo: string
  miDriverId: string | null
  informe: { informada: boolean; texto: string } | null
  onMapa: () => void
  onInformar: (action: InformePredicacionAction) => void
  puedeInformar: boolean
  puedeMarcarNoRealizada: boolean
}) {
  const apodo = comoSeLlamaElDia(salida.fecha) ?? fechaLarga(salida.fecha)
  // Si la conducís vos, lo dice la marca «Conducís vos» de abajo: no dos veces.
  const conduce = quienConduce(salida, miDriverId)
  const quienLaConduce = conduce.esMia ? '' : conduce.texto
  return (
    <section className="tarjeta" data-guia="salida-de-hoy">
      <p className="rotulo">{yaEmpezo(salida) ? `${rotulo} · ya pasó` : rotulo}</p>
      <p className="numeroGrande">
        <span className="numeroHora">{salida.hora}</span> <small>{apodo}</small>
      </p>
      <div className="frase">
        <span className="marco" aria-hidden="true">
          <Icono nombre="punto" tamaño={24} />
        </span>
        <span>
          <strong>{tituloSalida(salida, contexto)}</strong>
          {/* Sin barrio ni conductor decia "San Juan", que es donde vive todo
              el mundo que abre esto: un renglon que no informa nada. */}
          {(salida.barrio || quienLaConduce) && (
            <small>
              {[salida.barrio, quienLaConduce]
                .filter(Boolean)
                .join(' · ')}
            </small>
          )}
        </span>
      </div>
      <div className="marcas">
        <ChipsDeSalida salida={salida} />
        <ChipsDeConduccion salida={salida} miDriverId={miDriverId} />
      </div>
      <EstadoInforme dato={informe} />
      <MapaMini salida={salida} onAbrir={onMapa} />
      <BotonesComoLlegar salida={salida} />
      {/* Sin numero extra: el chip ya dice el territorio y el mapa es el
          mismo. Dos numeros distintos para la misma cosa se leen como un
          error. */}
      {salida.terrId && (
        <button className="boton chico" onClick={onMapa}>
          <Icono nombre="territorios" tamaño={18} />
          Ver el mapa del territorio
        </button>
      )}
      {/* El PDF es de quien conduce esta salida o de un responsable: la misma
          regla que `puedeMarcarNoRealizada`. */}
      {puedeMarcarNoRealizada ? <BotonPdfSalida salida={salida} contexto={contexto} /> : null}
      {sePuedeInformarAhora(salida) && puedeInformar ? (
        <AccionesConduccion onInformar={onInformar} sinMapa={sinMapaLaSalida(salida)} />
      ) : null}
    </section>
  )
}

function FilaSalida({
  salida,
  contexto,
  miDriverId,
  informe,
  abierta,
  onAbrir,
  onMapa,
  onInformar,
  puedeInformar,
  puedeMarcarNoRealizada,
}: {
  salida: Salida
  contexto?: ContextoHermano | null
  miDriverId: string | null
  informe: { informada: boolean; texto: string } | null
  abierta: boolean
  onAbrir: () => void
  onMapa: () => void
  onInformar: (action: InformePredicacionAction) => void
  puedeInformar: boolean
  puedeMarcarNoRealizada: boolean
}) {
  const paso = yaEmpezo(salida)
  const puedeAbrir = Boolean(salida.lugar || (sePuedeInformarAhora(salida) && puedeInformar))
  return (
    <div className="salidaBloque">
      <button
        className={`salida${salida.fecha === hoyISO() ? ' esHoy' : ''}${paso ? ' pasada' : ''}${quienConduce(salida, miDriverId).esMia ? ' esMia' : ''}`}
        {...(puedeAbrir ? { 'aria-expanded': abierta } : {})}
        onClick={puedeAbrir ? onAbrir : undefined}
        style={puedeAbrir ? undefined : { cursor: 'default' }}
      >
        <span className="cuando">
          {salida.hora}
          {paso && <span className="yaPaso">ya pasó</span>}
        </span>
        <span className="donde">
          <strong>{tituloSalida(salida, contexto)}</strong>
          {salida.barrio && <span>{salida.barrio}</span>}
          {!quienConduce(salida, miDriverId).esMia && salida.conductor && <span>Conduce {salida.conductor}</span>}
          <div className="marcas">
            <ChipsDeSalida salida={salida} />
            <ChipsDeConduccion salida={salida} miDriverId={miDriverId} />
          </div>
          <EstadoInforme dato={informe} />
        </span>
        {puedeAbrir && (
          <span className="flecha" aria-hidden="true">
            <Icono nombre="chevron-abajo" tamaño={18} />
          </span>
        )}
      </button>
      {abierta && puedeAbrir && (
        <div className="salidaDetalle">
          {salida.terrId ? <MapaMini salida={salida} onAbrir={onMapa} /> : null}
          {salida.lugar ? <BotonesComoLlegar salida={salida} /> : null}
          {salida.terrId && (
            <button className="boton chico" onClick={onMapa}>
              <Icono nombre="territorios" tamaño={18} />
              Ver el mapa del territorio
            </button>
          )}
          {puedeMarcarNoRealizada ? <BotonPdfSalida salida={salida} contexto={contexto} /> : null}
          {sePuedeInformarAhora(salida) && puedeInformar ? (
            <AccionesConduccion onInformar={onInformar} sinMapa={sinMapaLaSalida(salida)} />
          ) : null}
        </div>
      )}
    </div>
  )
}

function ListaSalidas({
  salidas,
  contexto,
  cargando,
  miDriverId,
  informeDe,
  abierta,
  setAbierta,
  onMapa,
  onInformar,
  puedeInformar,
  puedeMarcarNoRealizada,
}: {
  salidas: Salida[]
  contexto?: ContextoHermano | null
  cargando: boolean
  miDriverId: string | null
  informeDe: (s: Salida) => { informada: boolean; texto: string } | null
  abierta: string | null
  setAbierta: (v: string | null) => void
  onMapa: (s: Salida) => void
  onInformar: (s: Salida, action: InformePredicacionAction) => void
  puedeInformar: (s: Salida) => boolean
  puedeMarcarNoRealizada: (s: Salida) => boolean
}) {
  const hoy = hoyISO()
  const futuras = salidas.filter((s) => s.fecha >= hoy)
  const lista = futuras.length ? futuras : salidas
  let dia: string | null = null

  // Una pantalla en blanco parece rota. Si no hay nada que mostrar, se dice
  // que no lo hay y de quien depende que aparezca.
  if (!cargando && !salidas.length) {
    return (
      <div className="vacio">
        <span className="marcoVacio" aria-hidden="true">
          <Icono nombre="salidas" tamaño={28} />
        </span>
        <h2>Todavía no hay salidas</h2>
        <p>
          Cuando el hermano encargado cargue el programa, las vas a ver acá con la hora y el
          lugar.
        </p>
      </div>
    )
  }

  return (
    <>
      {!futuras.length && salidas.length > 0 && (
        <p className="nota">
          <Icono nombre="pendiente" tamaño={20} />
          <span>Estas salidas ya pasaron. Cuando llegue el programa nuevo lo vas a ver acá.</span>
        </p>
      )}
      {lista.map((s, i) => {
        const cabecera = s.fecha !== dia ? s.fecha : null
        dia = s.fecha
        const apodo = cabecera ? comoSeLlamaElDia(cabecera) : null
        return (
          <div key={`${s.fecha}-${s.hora}-${i}`}>
            {cabecera && (
              <p className={`salidaDia${apodo === 'Hoy' ? ' esHoy' : ''}`}>
                {apodo ?? fechaLarga(cabecera)}
                {apodo && <small>{fechaLarga(cabecera)}</small>}
              </p>
            )}
            <FilaSalida
              salida={s}
              contexto={contexto}
              miDriverId={miDriverId}
              informe={informeDe(s)}
              abierta={abierta === `lista-${i}`}
              onAbrir={() => setAbierta(abierta === `lista-${i}` ? null : `lista-${i}`)}
              onMapa={() => onMapa(s)}
              onInformar={(action) => onInformar(s, action)}
              puedeInformar={puedeInformar(s)}
              puedeMarcarNoRealizada={puedeMarcarNoRealizada(s)}
            />
          </div>
        )
      })}
    </>
  )
}

/**
 * HISTORIAL
 *
 * No hace falta guardar "como estaba el territorio el 15 de agosto": la
 * bitacora tiene cada hecho con su fecha, asi que el estado de un dia se
 * calcula quedandose con el ultimo hecho de cada lado hasta el final de
 * ese dia. Eso es lo que compra una tabla de solo agregar.
 *
 * Nadie edita esto, ni un admin: update y delete estan revocados a nivel
 * de privilegio. Corregir es agregar un hecho nuevo que apunta al viejo,
 * y la correccion queda a la vista. Es mas fuerte que "solo los admin
 * pueden editar": asi nadie puede hacer desaparecer que algo se informo.
 */
function HojaHistorial({
  territorio,
  cola,
  onCerrar,
}: {
  territorio: Territorio
  cola: ReturnType<typeof useCoverageOutbox>
  onCerrar: () => void
}) {
  const {profile}=useAuth()
  const canCorrect=profile?.role==='admin'&&profile.access_status==='active'
  const [correcting,setCorrecting]=useState<string|null>(null)
  const [correctionNotice,setCorrectionNotice]=useState<string|null>(null)
  // El historial NO usa el dibujo vigente: usa TODO el dibujo, incluido
  // el que se retiro. Un territorio redibujado deja sus manzanas viejas
  // marcadas con vigente_hasta, y los eventos siguen apuntando ahi. Con
  // el filtro de vigencia, el dia que se informo sobre el dibujo anterior
  // aparecia vacio: los hechos estaban en la base y la pantalla no los
  // sabia dibujar. El pasado se mira con la forma que tenia entonces.
  const [manzanas, setManzanas] = useState<Manzana[]>([])
  const [lados, setLados] = useState<Lado[]>([])
  const [eventos, setEventos] = useState<Evento[] | null>(null)
  const [dia, setDia] = useState<string | null>(null)
  const [nombres, setNombres] = useState<Record<string, string>>({})
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [instante, setInstante] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const onCerrarRef = useRef(onCerrar)
  onCerrarRef.current = onCerrar
  const cerrarRef = useRef<HTMLButtonElement | null>(null)
  const caja = useRef<HTMLDivElement | null>(null)
  const mapa = useRef<L.Map | null>(null)
  const capa = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    if (!supabase) return
    let vivo = true
    void (async () => {
      try {
      const [mzRes, ldRes] = await Promise.all([
        readAllRows<Manzana>((from,to) => supabase!
          .from('territorio_manzanas')
          .select('id, label, lat, lng, geometry_geojson, geometry_version, vigente_desde, vigente_hasta')
          .eq('territory_id', territorio.id)
          .order('label', { ascending: true }).order('id').range(from,to)),
        readAllRows<Lado>((from,to) => supabase!
          .from('manzana_lados')
          .select('id, manzana_id, orden, geometry_geojson, largo_m, geometry_version, vigente_desde, vigente_hasta')
          .eq('territory_id', territorio.id)
          .order('orden', { ascending: true }).order('id').range(from,to)),
      ])
      if (!vivo) return
      setManzanas(mzRes)
      setLados(ldRes)
      } catch { if (vivo) setHistoryError('No pudimos cargar los dibujos históricos. Cerrá el historial y volvé a intentar.') }
    })()
    return () => {
      vivo = false
    }
  }, [territorio.id])


  useEffect(() => {
    if (!supabase) return
    let vivo = true
    void (async () => {
      try {
      const filas = await readAllRows<Evento>((from,to) => supabase!
        .from('cobertura_eventos')
        .select('id, lado_id, manzana_id, estado, informado_at, informado_por, corrige_evento_id, nota')
        .eq('territory_id', territorio.id)
        .order('informado_at', { ascending: true }).order('id').range(from,to))
      if (!vivo) return
      setEventos(filas)
      const dias = [...new Set(filas.map((e) => soloDia(e.informado_at)))]
      setDia(dias[dias.length - 1] ?? null)

      // Los nombres pueden no venir: un hermano solo puede leer su propio
      // perfil. Lo que no llega se muestra como "un hermano", que es la
      // verdad, en vez de inventar un nombre.
      const ids = [...new Set(filas.map((e) => e.informado_por).filter(Boolean))] as string[]
      if (ids.length) {
        const { data: perfiles } = await supabase.from('profiles').select('id, full_name').in('id', ids)
        if (vivo) {
          setNombres(
            Object.fromEntries(
              ((perfiles as { id: string; full_name: string | null }[]) ?? []).map((p) => [
                p.id,
                p.full_name ?? 'un hermano',
              ]),
            ),
          )
        }
      }
      } catch { if (vivo) setHistoryError('No pudimos cargar los movimientos. Cerrá el historial y volvé a intentar.') }
    })()
    return () => {
      vivo = false
    }
  }, [territorio.id, cola.remoteRevision])

  const dias = useMemo(
    () => [...new Set((eventos ?? []).map((e) => soloDia(e.informado_at)))],
    [eventos],
  )
  const indice = dia ? dias.indexOf(dia) : -1
  const corte = instante && soloDia(instante) === dia ? instante
    : dia ? new Date(`${dia}T23:59:59.999`).toISOString() : ''

  // El estado al cierre de un dia: el ultimo hecho de cada lado hasta ahi.
  const hechosAl = useMemo(() => {
    return new Set([...latestEventsAt(eventos ?? [], corte).values()].filter((e) => e.estado === 'recorrido').map((e) => e.lado_id))
  }, [eventos, corte])

  const estadosAl = useMemo(
    () => Object.fromEntries([...latestEventsAt(eventos ?? [], corte).values()].map((e) => [e.lado_id, e.estado])),
    [eventos, corte],
  )

  const delDia = useMemo(
    () => (eventos ?? []).filter((e) => dia && soloDia(e.informado_at) === dia),
    [eventos, dia],
  )

  const manzanasDelDia = useMemo(
    () => manzanas.filter((m) => validAt(m, corte)),
    [manzanas, corte],
  )

  const ladosDe = useCallback(
    (mz: Manzana) => lados.filter((l) => l.manzana_id === mz.id && validAt(l, corte)),
    [lados, corte],
  )

  useEffect(() => {
    capa.current?.clearLayers()
    if (!caja.current || !manzanasDelDia.length) return
    const pts = manzanasDelDia.flatMap((m) => (m.geometry_geojson ? anilloDe(m.geometry_geojson) : []))
    if (!pts.length) return
    const b = L.latLngBounds(pts)
    if (!mapa.current) {
      const m = L.map(caja.current, OPCIONES_MAPA)
      m.fitBounds(b, ENCUADRE)
      ponerFondo(m)
      ponerZoom(m)
      capa.current = L.layerGroup().addTo(m)
      mapa.current = m
      // Encuadra con la caja ya medida y vuelve a hacerlo si cambia de tamaño
      // mientras nadie haya movido el mapa.
      cuidarEncuadre(m, () => b).encuadrar()
    }
    capa.current!.clearLayers()
    pintarManzanas(capa.current!, manzanasDelDia, ladosDe, estadosAl)
  }, [manzanasDelDia, ladosDe, estadosAl])

  useEffect(() => {
    const soltarFondo = bloquearFondo()
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrarRef.current()
      if (e.key === 'Tab') {
        const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]') ?? []).filter((element) => element.getClientRects().length > 0)
        const first = controls[0], last = controls.at(-1)
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
      }
    }
    window.addEventListener('keydown', esc)
    // El foco entra a la ventana y vuelve de donde vino. Sin esto, cerrar
    // dejaba el foco en el fondo y el teclado seguia en otra pantalla.
    const veniaDe = document.activeElement as HTMLElement | null
    enfocarSinMover(cerrarRef.current)
    return () => {
      soltarFondo()
      window.removeEventListener('keydown', esc)
      enfocarSinMover(veniaDe)
      mapa.current?.remove()
      mapa.current = null
    }
  }, [])

  // Lo que paso ese dia se cuenta por LADO, no por evento: marcar, desmarcar
  // y volver a marcar la misma calle son tres hechos en la bitacora y un solo
  // lado recorrido. Vale el ultimo hecho del dia para cada lado.
  const cierreDelDia = useMemo(() => {
    const m = new Map<string, Evento>()
    for (const e of delDia) m.set(e.lado_id, e)
    return [...m.values()]
  }, [delDia])

  // Cada manzana tocada ese dia, con cuantas cuadras se hicieron y como
  // quedo AL CIERRE: una manzana puede tener dos cuadras de hoy y dos de
  // la semana pasada, y esta hecha igual.
  const porManzana = useMemo(() => {
    const m = new Map<
      string,
      { letra: string; cuadras: number; total: number; completa: boolean; quien: Set<string> }
    >()
    for (const e of cierreDelDia) {
      if (e.estado !== 'recorrido') continue
      const mz = manzanasDelDia.find((x) => x.id === e.manzana_id)
      if (!mz) continue
      const suyas = ladosDe(mz)
      const fila =
        m.get(mz.id) ?? {
          letra: mz.label,
          cuadras: 0,
          total: suyas.length,
          completa: suyas.length > 0 && suyas.every((l) => hechosAl.has(l.id)),
          quien: new Set<string>(),
        }
      fila.cuadras++
      fila.quien.add(e.informado_por ? (nombres[e.informado_por] ?? 'un hermano') : 'alguien')
      m.set(mz.id, fila)
    }
    return [...m.values()].sort((a, b) => a.letra.localeCompare(b.letra))
  }, [cierreDelDia, manzanasDelDia, ladosDe, hechosAl, nombres])

  // Los movimientos del día, agrupados por momento (al minuto), manzana,
  // estado y quién: marcar 4 cuadras de una manzana de una vez es un
  // movimiento, no cuatro filas.
  const movimientosAgrupados = useMemo(() => {
    const m = new Map<string, {
      clave: string; hora: string; letra: string; estado: string; quien: string; correccion: boolean
      eventos: Evento[]; notas: string[]; ultimoAt: string
    }>()
    for (const e of delDia) {
      const hora = hora24(e.informado_at)
      const letra = (manzanas.find((x) => x.id === e.manzana_id)?.label ?? 'sin rótulo').toUpperCase()
      const estado = nombreDeEstado(e.estado)
      const quien = e.informado_por ? nombres[e.informado_por] ?? 'un hermano' : 'sin autor disponible'
      const correccion = Boolean(e.corrige_evento_id)
      const clave = [hora, e.manzana_id, e.estado, e.informado_por ?? '', correccion].join('|')
      const g = m.get(clave) ?? { clave, hora, letra, estado, quien, correccion, eventos: [], notas: [], ultimoAt: e.informado_at }
      g.eventos.push(e)
      if (e.nota && !g.notas.includes(e.nota)) g.notas.push(e.nota)
      if (e.informado_at > g.ultimoAt) g.ultimoAt = e.informado_at
      m.set(clave, g)
    }
    return [...m.values()]
  }, [delDia, manzanas, nombres])

  // Lo que quedó al cierre del día en cada cuadra que no está «recorrida»,
  // dicho por separado: no es lo mismo «no accesible» que «se quitó la marca».
  const cierresSinRecorrer = useMemo(() => {
    const cuenta = { no_accesible: 0, revisitar: 0, sin_dato: 0 }
    for (const e of cierreDelDia) {
      if (e.estado === 'no_accesible') cuenta.no_accesible++
      else if (e.estado === 'revisitar') cuenta.revisitar++
      else if (e.estado !== 'recorrido') cuenta.sin_dato++
    }
    return cuenta
  }, [cierreDelDia])
  const deshechos = cierresSinRecorrer.no_accesible + cierresSinRecorrer.revisitar + cierresSinRecorrer.sin_dato

  // El resumen se cuenta en manzanas, que es como se habla del territorio.
  // Una manzana sin cuadras cargadas no se cuenta como hecha ni como
  // empezada: no hay con que decirlo.
  const alCierre = useMemo(() => {
    let completas = 0
    let empezadas = 0
    for (const mz of manzanasDelDia) {
      const suyas = ladosDe(mz)
      if (!suyas.length) continue
      const n = suyas.filter((l) => hechosAl.has(l.id)).length
      if (n === suyas.length) completas++
      else if (n > 0) empezadas++
    }
    return { completas, empezadas }
  }, [manzanasDelDia, ladosDe, hechosAl])

  return (
    <div ref={dialogRef} className="sobre" role="dialog" aria-modal="true" aria-label={`Historial del territorio ${territorio.name}`}>
      {correctionNotice?<p role="status">{correctionNotice}</p>:null}
      {cola.events.some(e=>e.origen==='correccion'&&e.territory_id===territorio.id)?<div role="status">
        <p>Hay correcciones pendientes o con error. Todavía no forman parte del historial confirmado.</p>
        <button className="boton secundario" disabled={cola.sending} onClick={()=>void cola.retry()}>
          <Icono nombre="reintentar" tamaño={18} />
          Reintentar envíos
        </button>
      </div>:null}
      {cola.error?<p role="alert">{cola.error}</p>:null}
      <div className="sobreBarra">
        <button ref={cerrarRef} className="btnIcono" aria-label="Cerrar el historial" onClick={onCerrar}>
          <Icono nombre="cerrar" tamaño={20} />
        </button>
        <h2>
          Historial
          <small>Territorio {territorio.name}</small>
        </h2>
      </div>

      {historyError ? <p className="sobrePie" role="alert">{historyError}</p> : eventos === null ? (
        <p className="sobrePie">
          <Icono nombre="pendiente" tamaño={20} />
          <span>Cargando…</span>
        </p>
      ) : !dias.length ? (
        <p className="sobrePie">
          <Icono nombre="historial" tamaño={20} />
          <span>Todavía no hay nada informado en este territorio.</span>
        </p>
      ) : (
        <>
          <div className="histBarra">
            <button
              className="btnIcono"
              aria-label="Día anterior"
              disabled={indice <= 0}
              onClick={() => { setInstante(null); setDia(dias[indice - 1]) }}
            >
              <Icono nombre="anterior" tamaño={22} />
            </button>
            <span className="histDia">
              <strong>{comoSeLlamaElDia(dia!) ?? fechaLarga(dia!)}</strong>
              <small>
                {indice + 1} de {dias.length} día{dias.length > 1 ? 's' : ''} con movimiento
              </small>
            </span>
            <button
              className="btnIcono"
              aria-label="Día siguiente"
              disabled={indice >= dias.length - 1}
              onClick={() => { setInstante(null); setDia(dias[indice + 1]) }}
            >
              <Icono nombre="siguiente" tamaño={22} />
            </button>
          </div>

          <div className="sobreCuerpo">
            {!manzanasDelDia.length && <p className="nota">No hay un dibujo con vigencia comprobada en este momento.</p>}
            <div className="mapaGrande" ref={caja} />
          </div>

          <div className="histPie">
            <p className="histResumen">
              <strong>
                {alCierre.completas} de {manzanasDelDia.length} manzanas
              </strong>{' '}
              hechas {instante ? 'en el momento elegido' : 'al cierre de ese día'}
              {alCierre.empezadas > 0 &&
                (alCierre.empezadas === 1
                  ? ', y 1 empezada.'
                  : `, y ${alCierre.empezadas} empezadas.`)}
              {alCierre.empezadas === 0 && '.'}
            </p>
            {porManzana.length === 0 && deshechos === 0 ? (
              <p className="histNada">Ese día no se marcó nada.</p>
            ) : (
              <ul className="histLista">
                {porManzana.map((f) => (
                  <li key={f.letra}>
                    <b>{f.letra}</b>
                    <span>
                      {f.completa
                        ? 'se hizo completo'
                        : `se hicieron ${f.cuadras} de ${f.total} cuadras`}{' '}
                      · {[...f.quien].join(', ')}
                    </span>
                  </li>
                ))}
                {cierresSinRecorrer.no_accesible > 0 && (
                  <li className="histDeshecho">
                    <b>✕</b>
                    <span>{textoCuadras(cierresSinRecorrer.no_accesible)} marcada{cierresSinRecorrer.no_accesible === 1 ? '' : 's'} como «No se pudo»</span>
                  </li>
                )}
                {cierresSinRecorrer.revisitar > 0 && (
                  <li className="histDeshecho">
                    <b>↻</b>
                    <span>{textoCuadras(cierresSinRecorrer.revisitar)} para volver a pasar</span>
                  </li>
                )}
                {cierresSinRecorrer.sin_dato > 0 && (
                  <li className="histDeshecho">
                    <b><Icono nombre="deshacer" tamaño={18} /></b>
                    <span>{textoCuadras(cierresSinRecorrer.sin_dato)} a las que se les quitó la marca ese día</span>
                  </li>
                )}
              </ul>
            )}
          </div>
          <details className="histPie">
            <summary>Ver los {delDia.length} movimientos del día</summary>
            <button className="boton secundario" onClick={() => setInstante(null)}>
              <Icono nombre="historial" tamaño={18} />
              Ver el cierre del día
            </button>
            <ol className="histMovimientos">{movimientosAgrupados.map((g) => (
              <li key={g.clave}>
                <p className="histMovimiento">
                  {g.correccion && <strong>Corrección · </strong>}
                  {g.hora} · <strong>Manzana {g.letra}</strong> · {g.eventos.length === 1 ? '1 cuadra' : `${g.eventos.length} cuadras`} · {g.estado} · {g.quien}
                </p>
                {g.notas.map((nota) => <p key={nota} className="histNota">{nota}</p>)}
                <button type="button" className="botonChico histVerMapa" onClick={() => setInstante(g.ultimoAt)}>
                  <Icono nombre="territorios" tamaño={18} />
                  Ver el mapa a esa hora
                </button>
                {canCorrect ? <details className="histCorregir">
                  <summary>Corregir una cuadra de este grupo</summary>
                  {g.eventos.map((e, i) => <div key={e.id} className="histCorregirFila">
                    <span>Cuadra {i + 1} de {g.eventos.length}</span>
                    {correcting!==e.id?<button className="boton secundario"
                      disabled={cola.events.some(item=>item.corrige_evento_id===e.id)}
                      onClick={()=>setCorrecting(e.id)}>
                      <Icono nombre="dibujar" tamaño={18} />
                      Corregir esta marca
                    </button>:null}
                    {correcting===e.id?<CoverageCorrectionForm onCancel={()=>setCorrecting(null)}
                      disabled={!!cola.error} onSubmit={async(state,note)=>{
                        if(!profile)throw Error('Falta la sesión.')
                        const side=lados.find(item=>item.id===e.lado_id)
                        if(!side?.geometry_version)throw Error('No se pudo cargar la versión original del lado.')
                        if(cola.events.some(item=>item.corrige_evento_id===e.id))throw Error('Esta marca ya tiene una corrección pendiente.')
                        const input=prepareCoverageCorrection(profile,e,{...side,geometry_version:side.geometry_version},territorio.id,state,note)
                        await cola.enqueue(input)
                        setCorrecting(null)
                        setCorrectionNotice('Corrección conservada en este dispositivo. Se incorpora al historial cuando el servidor la confirme.')
                        void cola.sync()
                      }}/>:null}
                  </div>)}
                </details> : null}
              </li>
            ))}</ol>
          </details>
        </>
      )}
    </div>
  )
}

// El mapa a pantalla completa, compartido por los dos casos: el territorio
// de una salida (mirar) y el propio (marcar).
function HojaMapa({
  salida,
  propio,
  editable,
  modoMarcar,
  setModoMarcar,
  estadoElegido,
  setEstadoElegido,
  territorio,
  manzanas,
  dibujarPropio,
  alTocar,
  avisos,
  pregunta = null,
  onCerrar,
  puedeMarcar = false,
  onEmpezar,
  onTerminar,
  puedeDeshacer = false,
  onDeshacer,
  contador = '',
  estadosEnElMapa = [],
}: {
  salida?: Salida
  propio?: boolean
  editable?: boolean
  /** Los estados que se ven en el mapa propio: lo que explica la leyenda. */
  estadosEnElMapa?: readonly ClaveDeLeyenda[]
  /** Es el territorio propio y se puede marcar (aunque todavía no se empezó). */
  puedeMarcar?: boolean
  onEmpezar?: () => void
  onTerminar?: () => void
  puedeDeshacer?: boolean
  onDeshacer?: () => void
  contador?: string
  modoMarcar: 'manzana' | 'lado'
  setModoMarcar: (v: 'manzana' | 'lado') => void
  estadoElegido?: CoverageInput['estado']
  setEstadoElegido?: (v: CoverageInput['estado']) => void
  territorio: Territorio | null
  manzanas: Manzana[]
  dibujarPropio: (capa: L.LayerGroup) => void
  /** Un toque en el mapa (para elegir la manzana o cuadra más cercana). Debe ser estable. */
  alTocar?: (m: L.Map, p: L.Point) => void
  /** Avisos de la calle (marcas pendientes, deshacer), pegados al borde de abajo del mapa. */
  avisos?: ReactNode
  /** «¿La d o la e?», en la barra de marcado. */
  pregunta?: PreguntaDeLaBarra | null
  onCerrar: () => void
}) {
  const cerrarRef = useRef<HTMLButtonElement | null>(null)
  const caja = useRef<HTMLDivElement | null>(null)
  const mapa = useRef<L.Map | null>(null)
  const capa = useRef<L.LayerGroup | null>(null)
  const [formas, setFormas] = useState<Manzana[]>(propio ? manzanas : [])
  const marcandoAca = Boolean(propio && editable && setEstadoElegido && estadoElegido && onDeshacer)
  const limites = useMemo(() => {
    const pts = formas.flatMap((f) => (f.geometry_geojson ? anilloDe(f.geometry_geojson) : []))
    return pts.length ? L.latLngBounds(pts) : null
  }, [formas])
  const limitesRef = useRef(limites)
  limitesRef.current = limites
  // Quien encuadra: al abrir, al «Volver al territorio» y cuando la caja
  // cambia de tamaño sin que la persona haya movido el mapa (cuidarEncuadre).
  const cuidado = useRef<CuidadorDeEncuadre | null>(null)
  // «Dónde estoy» y el único «Volver al territorio» del mapa grande, en la
  // franja de abajo (a la izquierda; − y + a la derecha), al alcance del pulgar.
  const ubicacion = useDondeEstoy({
    activo: true,
    formas,
    alVolver: () => { cuidado.current?.encuadrar() },
  })
  const conectarUbicacion = ubicacion.conectar

  // Para una salida, las manzanas son las de ESE territorio, que puede no
  // ser el propio.
  useEffect(() => {
    if (propio || !salida?.terrId || !supabase) return
    let vivo = true
    void (async () => {
      const { data } = await manzanasVigentes(supabase, salida.terrId!)
      if (vivo) setFormas((data as Manzana[]) ?? [])
    })()
    return () => {
      vivo = false
    }
  }, [propio, salida?.terrId])

  useEffect(() => {
    if (propio) setFormas(manzanas)
  }, [propio, manzanas])

  // El mapa se arma UNA vez. Antes este efecto dependía de `dibujarPropio` y
  // `onCerrar`, funciones que se crean de nuevo en cada render: cada marca
  // desarmaba el mapa y volvía el zoom al territorio entero. Ahora solo se
  // vuelven a pintar las capas; el encuadre es solo de la primera vez.
  const onCerrarRef = useRef(onCerrar)
  onCerrarRef.current = onCerrar
  const alTocarRef = useRef(alTocar)
  alTocarRef.current = alTocar

  useEffect(() => {
    if (!caja.current || !formas.length) return
    const pts = formas.flatMap((m) => (m.geometry_geojson ? anilloDe(m.geometry_geojson) : []))
    if (!pts.length) return
    const b = L.latLngBounds(pts)
    if (!mapa.current) {
      const m = L.map(caja.current, OPCIONES_MAPA)
      m.fitBounds(b, ENCUADRE)
      ponerFondo(m)
      ponerZoom(m)
      conectarUbicacion(m)
      alTocarElMapa(m, (e: L.LeafletMouseEvent) => alTocarRef.current?.(m, e.containerPoint))
      capa.current = L.layerGroup().addTo(m)
      mapa.current = m
      // La caja puede no tener su tamaño final todavía, y cambia cuando
      // aparece o se va la barra de marcado (125 px menos de mapa), cambia la
      // letra o gira el teléfono. Cada vez se vuelve a medir y, si la persona
      // no movió el mapa desde el último encuadre, el territorio se vuelve a
      // encuadrar entero. Que lleguen datos (cada marca confirmada cambia
      // `formas`) no mueve nada: el mapa no se aleja solo al marcar.
      cuidado.current = cuidarEncuadre(m, () => limitesRef.current)
      cuidado.current.encuadrar()
    }
    const c = capa.current!
    c.clearLayers()
    if (propio) {
      dibujarPropio(c)
      return
    }
    pintarSalida(c, formas, salida?.priorizar)
  }, [formas, propio, salida?.priorizar, dibujarPropio, conectarUbicacion])

  // Marcando, el doble clic no acerca (dos clics seguidos son un doble toque).
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const marcando = Boolean(propio && editable)
    if (marcando) m.doubleClickZoom.disable(); else m.doubleClickZoom.enable()
    m.getContainer().classList.toggle('mapaMarcando', marcando)
  }, [propio, editable, formas])

  useEffect(() => {
    const soltarFondo = bloquearFondo()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrarRef.current()
    window.addEventListener('keydown', esc)
    const veniaDe = document.activeElement as HTMLElement | null
    enfocarSinMover(cerrarRef.current)
    return () => {
      soltarFondo()
      window.removeEventListener('keydown', esc)
      enfocarSinMover(veniaDe)
      mapa.current?.remove()
      mapa.current = null
    }
  }, [])

  // Mirando el territorio propio no hay frase: la leyenda dice qué es cada
  // color que se ve (antes, «En verde, lo que ya se recorrió», y el naranja,
  // el rojo y el gris quedaban sin explicar). Marcando, lo que el dedo puede
  // hacer ahora lo dice la barra, en su renglón de avisos (guiaParaMarcar):
  // las frases que había acá no se mostraban nunca en ese modo (C6).
  const conLeyenda = Boolean(propio && !editable && estadosEnElMapa.length)
  const leyenda = propio
    ? { llave: true, texto: '' }
    : salida
      ? leyendaDelMapa(salida)
      : { llave: false, texto: '' }

  return (
    <div
      className="sobre sobreMapa"
      role="dialog"
      aria-modal="true"
      aria-label={`Mapa del territorio ${propio ? territorio?.name : salida?.terr}`}
    >
      <div className="sobreBarra">
        <button ref={cerrarRef} className="btnIcono" aria-label="Cerrar el mapa" onClick={onCerrar}>
          <Icono nombre="cerrar" tamaño={20} />
        </button>
        <h2>
          Territorio {propio ? territorio?.name : salida?.terr}
          {!propio && salida?.lugar ? <small>Se sale de {salida.lugar}</small> : null}
        </h2>
      </div>
      <div className="sobreCuerpo">
        <div className="mapaGrande" data-guia="mapa-marcar" ref={caja} />
        {ubicacion.control}
        {/* Marcando, los avisos van adentro de la barra, no encima del mapa. */}
        {propio && avisos && !marcandoAca && <div className="avisosCalle enMapa">{avisos}</div>}
      </div>
      {/* La barra de marcado, la misma de la pestaña y del conductor: abajo,
          siempre a la vista, sin menús plegados. Antes era un «Cambiar ▾» que
          al abrirse tapaba el mapa y no se cerraba solo (ronda «antes», A y D).
          Mirando, un solo botón para empezar sin volver a la pantalla de atrás. */}
      {marcandoAca && setEstadoElegido && estadoElegido && onDeshacer ? (
        <BarraDeMarcado
          estado={estadoElegido}
          alElegirEstado={setEstadoElegido}
          modo={modoMarcar}
          alElegirModo={setModoMarcar}
          puedeDeshacer={puedeDeshacer}
          onDeshacer={onDeshacer}
          contador={contador}
          onTerminar={onTerminar}
          pregunta={pregunta}
          avisos={avisos}
          guia={guiaParaMarcar(modoMarcar)}
        />
      ) : (
        <>
          {propio && puedeMarcar && onEmpezar ? <BarraParaEmpezar onEmpezar={onEmpezar} /> : null}
          {conLeyenda ? (
            <LeyendaDeEstados claves={estadosEnElMapa} className="sobrePie" />
          ) : leyenda.texto ? (
            <p className="sobrePie">
              {leyenda.llave ? (
                <span className={propio ? 'llave hecha' : 'llave'} aria-hidden="true" />
              ) : (
                <Icono nombre="territorios" tamaño={20} />
              )}
              <span>{leyenda.texto}</span>
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}
