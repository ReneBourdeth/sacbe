'use client'

import { useEffect, useState } from 'react'
import { createClient, type Boleto, type Clase } from '@/lib/supabase'
import { elegirEmpresa, getMiEmpresa, getViajesEmpresa, marcarPagado, marcarReembolsado, soyAdmin } from '@/lib/api'
import { useLang } from '@/lib/i18n'
import { formatoHora, hoyHonduras } from '@/lib/fecha'
import { nombreTerminal } from '@/lib/terminales'
import SiteHeader, { SiteFooter } from '@/components/SiteHeader'
import Escaner from './Escaner'
import Horarios, { EditarViaje } from './Horarios'
import Ingresos from './Ingresos'
import Admin from './Admin'

// Shape returned by getViajesEmpresa
type ViajeEmpresa = {
  id: string
  salida: string
  clase: Clase
  precio: number
  capacidad: number
  asientos_disp: number
  rutas: { duracion_min: number; origen: { codigo: string } | null; destino: { codigo: string } | null }
  boletos: { id: string; nombre_pasajero: string; identidad_pas: string; estado: Boleto['estado']; codigo_qr: string; reembolso: number | null; reembolsado_at: string | null; asientos: { numero: string } | null }[]
}

/**
 * /panel — website for bus company staff. Email + password login; only logins
 * listed in empresa_usuarios get in, and the database (RLS) only returns their
 * own company's trips and passengers (docs/panel-empresa.sql).
 */
export default function PanelPage() {
  const { t, locale } = useLang()
  const [verificando, setVerificando] = useState(true)
  const [logueado, setLogueado] = useState(false)
  const [empresa, setEmpresa] = useState<{ id: string; nombre: string } | null>(null)
  const [sinAcceso, setSinAcceso] = useState(false)
  const [admin, setAdmin] = useState(false) // Sacbé admin: sees every company and picks which one to run
  const [errorCarga, setErrorCarga] = useState(false)
  const [email, setEmail] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [fecha, setFecha] = useState(hoyHonduras())
  const [viajes, setViajes] = useState<ViajeEmpresa[] | null>(null)
  const [recarga, setRecarga] = useState(0) // bump to reload the list after a change

  async function cargarEmpresa() {
    // Only an empty answer means "not staff"; a failed request is shown as an error
    try {
      const [fila, esAdmin] = await Promise.all([getMiEmpresa(), soyAdmin()])
      setAdmin(esAdmin)
      if (fila) setEmpresa({ id: fila.empresa_id, nombre: fila.empresas?.nombre ?? '' })
      else if (!esAdmin) setSinAcceso(true)
    } catch {
      setErrorCarga(true)
    }
  }

  // Already signed in from an earlier visit?
  useEffect(() => {
    createClient().auth.getSession().then(async ({ data }) => {
      // A guest buyer's invisible session is not a staff login: show them the password form
      if (data.session && !data.session.user.is_anonymous) { setLogueado(true); await cargarEmpresa() }
      setVerificando(false)
    })
  }, [])

  useEffect(() => {
    if (!empresa) return
    let activo = true // drop answers for a date that is no longer selected
    setViajes(null)
    getViajesEmpresa(empresa.id, fecha)
      .then(data => { if (activo) setViajes(data as unknown as ViajeEmpresa[]) })
      .catch(() => { if (activo) setViajes([]) })
    return () => { activo = false }
  }, [empresa, fecha, recarga])

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError('')
    const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password: contrasena })
    if (error) {
      setError(t.errorContrasena)
    } else {
      setLogueado(true)
      await cargarEmpresa()
    }
    setEnviando(false)
  }

  async function salir() {
    await createClient().auth.signOut()
    setLogueado(false); setEmpresa(null); setAdmin(false); setSinAcceso(false); setErrorCarga(false); setViajes(null); setContrasena('')
  }

  return (
    <main style={S.main}>
      <SiteHeader>
        {logueado && <button style={S.salir} onClick={salir}>{t.salir}</button>}
      </SiteHeader>

      {verificando ? null : !logueado ? (
        // ── Login ──
        <form onSubmit={entrar} style={S.card}>
          <h1 style={S.title}>{t.panelEmpresas}</h1>
          <p style={S.sub}>{t.panelSub}</p>
          <label htmlFor="email" style={S.label}>{t.correo}</label>
          <input id="email" type="email" required autoComplete="username" value={email}
            onChange={e => setEmail(e.target.value)} style={S.input} />
          <label htmlFor="contrasena" style={S.label}>{t.contrasena}</label>
          <input id="contrasena" type="password" required autoComplete="current-password" value={contrasena}
            onChange={e => setContrasena(e.target.value)} style={S.input} />
          <button className="sb-btn" style={{ ...S.btn, opacity: enviando ? .7 : 1 }} disabled={enviando}>
            {enviando ? t.verificando : t.entrar}
          </button>
          {error && <p role="alert" style={S.error}>{error}</p>}
        </form>
      ) : errorCarga ? (
        <div style={S.card}>
          <p style={S.error}>{t.errorViajes}</p>
          <p style={{ textAlign: 'center', marginTop: '.5rem' }}><a href="/panel" style={{ color: 'var(--turquesa)', textDecoration: 'underline' }}>{t.intentarDeNuevo}</a></p>
        </div>
      ) : sinAcceso ? (
        <div style={S.card}><p style={S.error}>{t.sinAcceso}</p></div>
      ) : (
        // ── Dashboard (an admin first sees every company and picks one) ──
        <div style={S.wrap}>
          {admin && <Admin empresaId={empresa?.id ?? null} onElegir={async id => {
            try { await elegirEmpresa(id); await cargarEmpresa(); setRecarga(n => n + 1) } catch { alert(t.errorViajes) }
          }} />}
          {empresa && <>
          <h1 className="sb-titulo-pagina" style={{ marginBottom: '.5rem' }}>{empresa.nombre}</h1>
          <Escaner onValidado={() => setRecarga(n => n + 1)} />
          <Ingresos recarga={recarga} />
          <Horarios empresaId={empresa.id} fecha={fecha} onCambio={() => setRecarga(n => n + 1)} />
          <div style={S.barra}>
            <h2 style={{ fontSize: '1.4rem' }}>{t.viajesDelDia}</h2>
            <input type="date" aria-label={t.fecha} value={fecha} onChange={e => setFecha(e.target.value)} style={{ ...S.input, width: 'auto', marginBottom: 0 }} />
          </div>

          {viajes === null ? (
            <p style={S.muted}>{t.cargando}</p>
          ) : viajes.length === 0 ? (
            <p style={S.muted}>{t.sinViajesDia}</p>
          ) : viajes.map(v => (
            <section key={v.id} style={S.viaje}>
              <div style={S.viajeFila}>
                <strong style={{ fontSize: '1.2rem', fontFamily: 'var(--font-display)', letterSpacing: '-.02em' }}><i className="vv-punto" data-clase={v.clase} style={{ marginRight: 8 }} />{formatoHora(v.salida, locale)}</strong>
                <span>{nombreTerminal(v.rutas.origen?.codigo ?? '')} → {nombreTerminal(v.rutas.destino?.codigo ?? '')}</span>
                <span style={S.muted}>{t[v.clase]}</span>
                <span className="vv-chip" style={S.vendidos}>{t.vendidos(v.capacidad - v.asientos_disp, v.capacidad)}</span>
              </div>
              <EditarViaje key={v.salida + v.precio} viaje={{ id: v.id, salida: v.salida, precio: v.precio, duracion_min: v.rutas.duracion_min }} onCambio={() => setRecarga(n => n + 1)} />
              <details>
                <summary style={S.summary}>{t.pasajeros} ({v.boletos.length})</summary>
                {v.boletos.length === 0 ? (
                  <p style={S.muted}>{t.sinPasajeros}</p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={S.tabla}>
                      <thead>
                        <tr><th style={S.th}>{t.asiento}</th><th style={S.th}>{t.pasajero}</th><th style={S.th}>{t.identidad}</th><th style={S.th}>{t.codigo}</th><th style={S.th} /></tr>
                      </thead>
                      <tbody>
                        {[...v.boletos].sort((a, b) => (a.asientos?.numero ?? '').localeCompare(b.asientos?.numero ?? '', undefined, { numeric: true })).map(b => (
                          <tr key={b.id}>
                            <td style={S.td}><strong>{b.asientos?.numero}</strong></td>
                            <td style={S.td}>{b.nombre_pasajero}</td>
                            <td style={S.td}>{b.identidad_pas}</td>
                            <td style={{ ...S.td, fontFamily: 'monospace' }}>{b.codigo_qr}</td>
                            <td style={S.td}>
                              {b.estado === 'reservado' ? (
                                <button className="sb-btn" style={S.btnPagado} onClick={async () => {
                                  try { await marcarPagado(b.id); setRecarga(n => n + 1) } catch { alert(t.errorViajes) }
                                }}>{t.marcarPagado}</button>
                              ) : b.estado === 'cancelado' && Number(b.reembolso) > 0 && !b.reembolsado_at ? (
                                // Paid ticket cancelled by the passenger: the company owes the money back
                                <button className="sb-btn" style={S.btnPagado} title={t.reembolsoPendiente(Number(b.reembolso))} onClick={async () => {
                                  try { await marcarReembolsado(b.id); setRecarga(n => n + 1) } catch { alert(t.errorViajes) }
                                }}>{t.reembolsado} · L. {Number(b.reembolso)}</button>
                              ) : (
                                <>
                                  <span className={`vv-chip${b.estado === 'cancelado' ? ' is-off' : ''}`}>{t.estados[b.estado]}</span>
                                  {b.reembolsado_at && <span style={S.muted}> · {t.reembolsoHecho(Number(b.reembolso))}</span>}
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </details>
            </section>
          ))}
          </>}
        </div>
      )}
      <SiteFooter />
    </main>
  )
}

const S: Record<string, React.CSSProperties> = {
  main: { minHeight: '100vh', position: 'relative', zIndex: 1 },
  card: { maxWidth: 420, margin: '4rem auto', padding: '2rem', background: 'var(--superficie)', border: '1px solid var(--borde2)', borderRadius: 'var(--radio)' },
  title: { fontSize: '2rem', marginBottom: '.5rem' },
  sub: { color: 'var(--tenue)', marginBottom: '1.25rem' },
  label: { display: 'block', fontSize: '.9rem', fontWeight: 500, color: 'var(--tenue)', marginBottom: 6 },
  input: { width: '100%', height: 46, padding: '0 13px', background: 'var(--hundido)', border: '1px solid var(--borde)', marginBottom: '1rem' },
  btn: { width: '100%', background: 'var(--guacamaya)', borderRadius: 'var(--radio-btn)', color: 'var(--sobre-accion)', border: 'none', padding: 13, fontWeight: 600, cursor: 'pointer' },
  error: { marginTop: '1rem', color: 'var(--rojo)', fontWeight: 500, textAlign: 'center' },
  salir: { background: 'none', border: 'none', color: 'var(--tinta)', fontWeight: 500, cursor: 'pointer', textDecoration: 'underline' },
  wrap: { maxWidth: 960, margin: '2rem auto', padding: '0 1.5rem 4rem' },
  barra: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', margin: '1rem 0' },
  muted: { color: 'var(--tenue)' },
  viaje: { background: 'var(--superficie)', border: '1px solid var(--borde2)', borderRadius: 'var(--radio)', padding: '1.25rem 1.5rem', marginBottom: '.75rem' },
  viajeFila: { display: 'flex', alignItems: 'baseline', gap: '1.25rem', flexWrap: 'wrap', marginBottom: '.5rem' },
  vendidos: { marginLeft: 'auto', fontWeight: 500 },
  summary: { cursor: 'pointer', color: 'var(--turquesa)', fontWeight: 500, marginBottom: '.5rem' },
  tabla: { width: '100%', borderCollapse: 'collapse', fontSize: '.95rem' },
  th: { textAlign: 'left', color: 'var(--tenue)', fontWeight: 500, padding: '6px 8px', borderBottom: '1px solid var(--borde)' },
  btnPagado: { background: 'var(--guacamaya)', borderRadius: 'var(--radio-btn)', color: 'var(--sobre-accion)', border: 'none', padding: '5px 10px', fontSize: '.85rem', fontWeight: 600, cursor: 'pointer' },
  td: { padding: '6px 8px', borderBottom: '1px solid var(--borde2)' },
}
