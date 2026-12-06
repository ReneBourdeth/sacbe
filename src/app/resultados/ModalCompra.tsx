'use client'

import { useEffect, useState } from 'react'
import { useLang } from '@/lib/i18n'
import { reservarAsientos } from '@/lib/api'
import { createClient, type Asiento, type Viaje } from '@/lib/supabase'
import { formatoFechaHora, formatoHora } from '@/lib/fecha'
import { CARGO_SERVICIO, totalConCargo } from '@/lib/precios'
import { nombreTerminal } from '@/lib/terminales'
import { qrComoImagen } from '@/lib/qr'
import { numeroWhatsApp } from '@/lib/telefono'
import { useAsientos } from './useAsientos'
import MapaAsientos from './MapaAsientos'
import { S } from './estilos'

// 1 seats → 2 passengers → 3 payment (cash) → 4 confirmation
type Paso = 1 | 2 | 3 | 4
type Pasajero = { nombre: string; identidad: string; esMenor: boolean }
type BoletoListo = { numero: string; nombre: string; codigo: string; qr: string }

// Same limit the database enforces per person and trip
const MAX_ASIENTOS = 6
const VACIO: Pasajero = { nombre: '', identidad: '', esMenor: false }

type Props = {
  viaje: Viaje
  inicial?: Asiento[] // seats already picked in the departures window: the window opens on the passengers
  siguiente?: { href: string; texto: string } // round trip: after the trip out is booked, go book the trip back
  onCerrar: () => void
}

/**
 * Booking window for one trip: up to 6 seats in one purchase, one passenger per seat.
 * It owns all booking state, so closing it (which unmounts it) resets everything.
 */
export default function ModalCompra({ viaje, inicial = [], siguiente, onCerrar }: Props) {
  const { t, locale } = useLang()
  const { asientos, cargado } = useAsientos(viaje.id)

  const [paso, setPaso] = useState<Paso>(inicial.length ? 2 : 1)
  const [elegidos, setElegidos] = useState<Asiento[]>(inicial)
  const [pasajeros, setPasajeros] = useState<Record<string, Pasajero>>({}) // by seat id
  // cash is the only real payment; 'tarjeta' shows a mockup of the card form that can't book
  const [metodo, setMetodo] = useState<'efectivo' | 'tarjeta'>('efectivo')
  const [enviando, setEnviando] = useState(false)
  const [logueado, setLogueado] = useState(true) // assume yes until checked, to avoid a flash
  // guests only: the confirmation goes by email (Supabase sends it) or to their WhatsApp (they send it to themselves)
  const [via, setVia] = useState<'correo' | 'whatsapp'>('correo')
  const [correo, setCorreo] = useState('')
  const [telefono, setTelefono] = useState('')
  const [correoEnviado, setCorreoEnviado] = useState('')
  const [whatsappDe, setWhatsappDe] = useState('') // the guest's number, digits with country code
  const [boletos, setBoletos] = useState<BoletoListo[]>([])
  const [qrArchivos, setQrArchivos] = useState<File[]>([]) // the QR images, ready before the share button is tapped

  // Signed-in users buy as themselves; guests buy with an email instead (see comprarComoInvitado)
  useEffect(() => {
    createClient().auth.getSession().then(({ data }) => setLogueado(!!data.session))
  }, [])

  const ruta = `${nombreTerminal(viaje.origen_codigo)} → ${nombreTerminal(viaje.destino_codigo)}`
  const total = elegidos.length * totalConCargo(viaje.precio)
  const pasajeroDe = (a: Asiento) => pasajeros[a.id] ?? VACIO
  const cambiar = (a: Asiento, cambio: Partial<Pasajero>) =>
    setPasajeros(p => ({ ...p, [a.id]: { ...pasajeroDe(a), ...cambio } }))

  // Click a seat to add it, click again to remove it; seats stay front-to-back ordered
  function alternar(a: Asiento) {
    if (elegidos.some(x => x.id === a.id)) return setElegidos(e => e.filter(x => x.id !== a.id))
    if (elegidos.length >= MAX_ASIENTOS) return alert(t.limiteAsientos)
    setElegidos(e => asientos.filter(x => x.id === a.id || e.some(y => y.id === x.id)))
  }

  function irAPasajeros() {
    if (elegidos.length === 0) return alert(t.alertAsiento)
    setPaso(2)
  }

  function irAPago() {
    if (!logueado && via === 'correo' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) return alert(t.alertCorreo)
    if (!logueado && via === 'whatsapp' && !numeroWhatsApp(telefono)) return alert(t.alertTelefono)
    if (elegidos.some(a => !pasajeroDe(a).nombre.trim() || !pasajeroDe(a).identidad.trim())) return alert(t.alertDatos)
    setPaso(3)
  }

  /**
   * Guest checkout without a sign-in screen: an invisible anonymous Supabase
   * session (so the database rules work as for anyone else), then the guest's
   * email is attached to it. Supabase emails a confirmation link; opening it
   * turns the guest into a normal account that keeps these tickets.
   * The email goes out before any seat is taken, so every guest gets one.
   * A WhatsApp guest skips the email: the last step opens WhatsApp on their own number with the tickets
   * written in (free; automatic WhatsApp messages are paid), and the tickets stay in this browser.
   * Returns false when the purchase must stop.
   */
  async function comprarComoInvitado() {
    const supabase = createClient()
    const { error: e1 } = await supabase.auth.signInAnonymously()
    if (e1) { alert(t.errorInvitado); return false }
    if (via === 'whatsapp') {
      setWhatsappDe(numeroWhatsApp(telefono) ?? '')
      setLogueado(true)
      return true
    }
    const { error: e2 } = await supabase.auth.updateUser(
      { email: correo.trim() },
      { emailRedirectTo: `${location.origin}/entrar/callback?next=/mis-viajes` },
    )
    if (e2) {
      await supabase.auth.signOut() // drop the empty guest session
      // Supabase's reasons, in words the guest can act on (it checks the address can receive mail)
      alert(e2.code === 'email_exists' || /already/i.test(e2.message) ? t.correoConCuenta
        : e2.code === 'email_address_invalid' ? t.correoInvalido
        // shortcut: Supabase's built-in email only reaches the project team; connect an SMTP service for customers
        : e2.code === 'email_address_not_authorized' ? t.correoNoAutorizado
        : e2.code === 'over_email_send_rate_limit' || e2.status === 429 ? t.correoLimite
        : t.errorInvitado)
      return false
    }
    setCorreoEnviado(correo.trim())
    setLogueado(true) // a retry (e.g. seat taken) reuses this session and email
    return true
  }

  async function confirmarCompra() {
    setEnviando(true)
    try {
      if (!logueado && !(await comprarComoInvitado())) return
      const reservas = await reservarAsientos(viaje.id, elegidos.map(a => ({ asientoId: a.id, ...pasajeroDe(a) })))
      setBoletos(await Promise.all(reservas.map(async r => ({
        numero: elegidos.find(a => a.id === r.asientoId)?.numero ?? '',
        nombre: r.nombre,
        codigo: r.codigoQr,
        qr: await qrComoImagen(r.codigoQr, 150),
      }))))
      setPaso(4)
      // Made now, not on the tap: a phone only opens its share sheet straight from the tap itself
      setQrArchivos(await Promise.all(reservas.map(async r => {
        const blob = await (await fetch(await qrComoImagen(r.codigoQr, 600))).blob()
        return new File([blob], `sacbe-${r.codigoQr}.png`, { type: 'image/png' })
      })).catch(() => []))
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      if (msg.includes('ASIENTO_OCUPADO')) {
        // Someone took one of the seats meanwhile; nothing was booked, pick again
        alert(t.asientoOcupado)
        setElegidos([])
        setPaso(1)
      } else if (msg.includes('LIMITE_ASIENTOS')) {
        alert(t.limiteAsientos)
      } else if (msg.includes('LOGIN_REQUERIDO')) {
        alert(t.loginHint)
      } else {
        alert(t.errorCompra)
      }
    } finally {
      setEnviando(false)
    }
  }

  /**
   * Sends the tickets to WhatsApp. A phone shares the QR images themselves with the text as their caption
   * (the system share sheet; the person picks the chat). Elsewhere, wa.me takes text only, so each ticket
   * gets a link to its QR image (/qr/<code>), opened on the guest's own chat when they gave a number.
   */
  function compartirWhatsApp() {
    const lineas = boletos.map(b => `${t.asiento} ${b.numero} · ${b.nombre} · ${t.codigo}: ${b.codigo}`)
    const texto = `${t.whatsappMsg}\n${ruta}\n${formatoFechaHora(viaje.salida, locale)}\n${lineas.join('\n')}\n${t.whatsappAbordar}`
    const telefono = matchMedia('(pointer: coarse)').matches
    if (telefono && qrArchivos.length && navigator.canShare?.({ files: qrArchivos })) {
      navigator.share({ files: qrArchivos, text: texto }).catch(() => {}) // closing the sheet is not an error
      return
    }
    const enlaces = boletos.map(b => `QR ${t.asiento} ${b.numero}: ${location.origin}/qr/${b.codigo}`)
    window.open(`https://wa.me/${whatsappDe}?text=${encodeURIComponent(`${texto}\n${enlaces.join('\n')}`)}`, '_blank')
  }

  return (
    // Clicking the dark background closes the window; clicks inside don't
    <div className="sb-overlay" style={S.overlay} onClick={onCerrar}>
      <div className="sb-modal" role="dialog" aria-modal style={S.modal} onClick={e => e.stopPropagation()}>
        <div className="vm-barra">
          <span className="vv-puntos" aria-hidden="true"><i /><i /><i /></span>
          <span className="vm-ruta">Sacbé <span aria-hidden="true">/</span> <b>{ruta}</b>{paso < 4 && <> · {t.paso(paso)}</>}</span>
          <button className="vm-x" onClick={onCerrar} aria-label={t.cerrar}>✕</button>
        </div>
        {/* progress: the bar's macaw stripe, one pill per step */}
        <div className="vm-pasos" aria-hidden="true">{[1, 2, 3, 4].map(n => <i key={n} className={n <= paso ? 'is-on' : undefined} />)}</div>
        <div className="vm-cuerpo">

        {/* ── STEP 1: SEATS ── */}
        {paso === 1 && (
          <div>
            <div style={S.mTitle}>{t.seleccionaAsiento}</div>
            <div style={S.mSub}>
              {viaje.empresa} · {formatoHora(viaje.salida, locale)} · {t.hastaAsientos(MAX_ASIENTOS)}
            </div>
            <MapaAsientos asientos={asientos} cargado={cargado} seleccionados={elegidos} onSeleccionar={alternar} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', marginTop: '1rem' }}>
              <span style={{ color: 'var(--tenue)' }}>{elegidos.map(a => a.numero).join(', ')}</span>
              <button className="sb-btn" style={S.btnPagar} onClick={irAPasajeros}>{t.continuar}</button>
            </div>
          </div>
        )}

        {/* ── STEP 2: ONE PASSENGER PER SEAT ── */}
        {paso === 2 && (
          <div>
            <div style={S.mTitle}>{t.datosPasajero}</div>
            {!logueado && (
              <div style={S.pasajeroCaja}>
                <div role="radiogroup" aria-label={t.confirmacionPor} style={{ ...S.metodos, marginBottom: '.75rem' }}>
                  {(['correo', 'whatsapp'] as const).map(v => (
                    <button key={v} type="button" role="radio" aria-checked={via === v} onClick={() => setVia(v)}
                      style={{ ...S.metodo, ...(via === v ? S.metodoOn : {}), fontSize: '1rem', color: 'var(--tinta)' }}>
                      {v === 'correo' ? `✉ ${t.porCorreo}` : `📲 ${t.porWhatsapp}`}
                    </button>
                  ))}
                </div>
                {via === 'correo' ? (
                  <div style={S.ff}>
                    <label htmlFor="correo-invitado" style={S.ffLabel}>{t.correoConfirmacion}</label>
                    <input id="correo-invitado" type="email" autoComplete="email" required style={S.ffInput}
                      value={correo} onChange={e => setCorreo(e.target.value)} placeholder="tu@correo.com" />
                  </div>
                ) : (
                  <div style={S.ff}>
                    <label htmlFor="whatsapp-invitado" style={S.ffLabel}>{t.numeroWhatsapp}</label>
                    <input id="whatsapp-invitado" type="tel" inputMode="tel" autoComplete="tel" required style={S.ffInput}
                      value={telefono} onChange={e => setTelefono(e.target.value)} placeholder="9999-9999" />
                  </div>
                )}
                <p style={{ color: 'var(--tenue)', fontSize: '.9rem', margin: '.5rem 0' }}>{via === 'correo' ? t.correoInvitadoInfo : t.whatsappInvitadoInfo}</p>
                <a href={`/entrar?next=${encodeURIComponent(location.pathname + location.search)}`} style={S.loginHint}>
                  {t.loginHint}
                </a>
              </div>
            )}
            {elegidos.map(a => (
              <fieldset key={a.id} style={S.pasajeroCaja}>
                <legend style={S.pasajeroTitulo}>{t.asiento} {a.numero}</legend>
                <div className="sb-form2">
                  <div style={S.ff}>
                    <label style={S.ffLabel}>{t.nombreCompleto}</label>
                    <input style={S.ffInput} value={pasajeroDe(a).nombre} onChange={e => cambiar(a, { nombre: e.target.value })} placeholder="María García López" />
                  </div>
                  <div style={S.ff}>
                    <label style={S.ffLabel}>{t.identidad}</label>
                    <input style={S.ffInput} value={pasajeroDe(a).identidad} onChange={e => cambiar(a, { identidad: e.target.value })} placeholder="0801-1990-00000" />
                  </div>
                </div>
                <label style={{ ...S.checkRow, marginBottom: 0, marginTop: '.5rem' }}>
                  <input type="checkbox" checked={pasajeroDe(a).esMenor} onChange={e => cambiar(a, { esMenor: e.target.checked })} style={{ accentColor: 'var(--guacamaya)', width: 18, height: 18 }} />
                  <span>{t.esMenor}</span>
                </label>
              </fieldset>
            ))}
            <div style={{ display: 'flex', gap: '.5rem', marginTop: '1rem' }}>
              <button style={S.btnBack} onClick={() => setPaso(1)}>{t.atras}</button>
              <button className="sb-btn" style={{ ...S.btnPagar, flex: 1 }} onClick={irAPago}>{t.continuar}</button>
            </div>
          </div>
        )}

        {/* ── STEP 3: PAYMENT ── */}
        {paso === 3 && (
          <div>
            <div style={S.mTitle}>{t.metodoPago}</div>
            <div style={S.metodos}>
              {(['efectivo', 'tarjeta'] as const).map(m => (
                <button key={m} type="button" aria-pressed={metodo === m} style={{ ...S.metodo, ...(metodo === m ? S.metodoOn : {}) }} onClick={() => setMetodo(m)}>
                  <div>{m === 'tarjeta' ? '💳' : '💵'}</div>
                  <div style={{ fontSize: '.95rem', fontWeight: 500, color: 'var(--tinta)' }}>{m === 'tarjeta' ? t.tarjeta : t.efectivo}</div>
                </button>
              ))}
            </div>
            {metodo === 'efectivo' ? (
              <div style={S.infoEfectivo}>
                {t.efectivoInfoA} <strong style={{ color: 'var(--tinta)' }}>PagoExpress</strong>.
              </div>
            ) : (
              // Test mode: the card form holds the standard test card, read-only, so no real card is ever typed
              // here; nothing is sent or charged and the booking stays "reservado". Real cards need Stripe (issue #12).
              <>
                <p role="note" className="vm-demo">{t.tarjetaDemo}</p>
                <div className="sb-form2" style={{ marginTop: '.875rem' }}>
                  <div style={{ ...S.ff, gridColumn: '1/-1' }}><label style={S.ffLabel}>{t.numTarjeta}</label><input style={S.ffInput} value="4242 4242 4242 4242" readOnly /></div>
                  <div style={S.ff}><label style={S.ffLabel}>{t.vencimiento}</label><input style={S.ffInput} value="12/30" readOnly /></div>
                  <div style={S.ff}><label style={S.ffLabel}>CVV</label><input style={S.ffInput} value="123" readOnly /></div>
                </div>
              </>
            )}

            <dl className="tk-filas vm-recibo">
              <div><dt>{t.asiento}</dt><dd>{elegidos.map(a => a.numero).join(', ')}</dd></div>
              <div><dt>{t.boletosPor(elegidos.length, viaje.precio)}</dt><dd>L {elegidos.length * viaje.precio}</dd></div>
              <div><dt>{t.cargoPorServicio} × {elegidos.length}</dt><dd>L {elegidos.length * CARGO_SERVICIO}</dd></div>
              <div className="tk-total"><dt>{t.total}</dt><dd>L {total}</dd></div>
            </dl>
            <div style={{ display: 'flex', gap: '.5rem' }}>
              <button style={S.btnBack} onClick={() => setPaso(2)}>{t.atras}</button>
              <button className="sb-btn" style={{ ...S.btnPagar, flex: 1, opacity: enviando ? .7 : 1 }} onClick={confirmarCompra} disabled={enviando}>
                {enviando ? t.procesando : t.confirmarPagar}
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 4: CONFIRMATION: the receipt, then one QR card per ticket ── */}
        {paso === 4 && boletos.length > 0 && (
          <div>
            {/* Both ways the tickets stay "reservado" until the bus company confirms a cash payment in /panel */}
            <div style={S.mTitle}>{metodo === 'tarjeta' ? t.pruebaTitulo : t.reservaPendiente}</div>
            <p style={S.mSub}>{metodo === 'tarjeta' ? t.pruebaSub(total) : t.pagaEnPagoExpress(total)}</p>
            {correoEnviado && <p style={{ ...S.mSub, color: 'var(--tinta)', fontWeight: 600 }}>✉ {t.correoEnviado(correoEnviado)}</p>}
            <div className="vm-recibo-caja">
              <div className="tk-head"><b>{t.reserva} {boletos[0].codigo}{boletos.length > 1 ? ` +${boletos.length - 1}` : ''}</b><span className="vv-chip is-pocos">{t.estados.reservado}</span></div>
              <small>{viaje.empresa} · {formatoFechaHora(viaje.salida, locale)}</small>
              <small>{ruta}</small>
              <dl className="tk-filas">
                <div><dt>{t.asiento}</dt><dd>{boletos.map(b => b.numero).join(', ')}</dd></div>
                <div><dt>{t.boletosPor(boletos.length, viaje.precio)}</dt><dd>L {boletos.length * viaje.precio}</dd></div>
                <div><dt>{t.cargoPorServicio} × {boletos.length}</dt><dd>L {boletos.length * CARGO_SERVICIO}</dd></div>
                <div className="tk-total"><dt>{t.total}</dt><dd>L {total}</dd></div>
              </dl>
              <span className="vm-agencia">{metodo === 'tarjeta' ? t.tarjetaPrueba : 'PagoExpress'}</span>
            </div>

            {boletos.map(b => (
              <div key={b.codigo} className="vm-qr">
                {/* eslint-disable-next-line @next/next/no-img-element -- local data: URL, nothing to optimize */}
                <img src={b.qr} alt={`QR ${t.asiento} ${b.numero}`} width={112} height={112} />
                <div>
                  <div className="tk-head"><b>{t.asiento} {b.numero}</b></div>
                  <div>{b.nombre}</div>
                  <div className="tk-codigo" style={{ color: 'var(--tenue)' }}>{b.codigo}</div>
                  <a href={b.qr} download={`sacbe-${b.codigo}.png`} className="vm-descarga">{t.descargarQr}</a>
                </div>
              </div>
            ))}

            <button className="vm-whatsapp" onClick={compartirWhatsApp}>{whatsappDe ? t.enviarMiWhatsapp : t.whatsapp}</button>
            {siguiente && <a href={siguiente.href} className="sb-btn" style={{ ...S.btnPagar, display: 'block', textAlign: 'center', marginBottom: '.5rem' }}>{siguiente.texto}</a>}
            <a href="/mis-viajes" style={{ ...S.btnPagar, ...S.btnSecundario }}>{t.verBoletos}</a>
          </div>
        )}
        </div>
      </div>
    </div>
  )
}
