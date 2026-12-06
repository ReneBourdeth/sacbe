'use client'

import { useEffect, useState } from 'react'
import { useLang } from '@/lib/i18n'
import { getResumenEmpresas, type ResumenEmpresa } from '@/lib/api'

type Props = {
  empresaId: string | null        // the company the panel works as now
  onElegir: (empresaId: string) => void
}

/** Admin mode: every company at a glance; "Abrir" makes the panel below work as that company. */
export default function Admin({ empresaId, onElegir }: Props) {
  const { t } = useLang()
  const [filas, setFilas] = useState<ResumenEmpresa[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => { getResumenEmpresas().then(setFilas).catch(() => setError(true)) }, [empresaId])

  return (
    <section className="tk" style={{ display: 'block' }} aria-labelledby="admin-h">
      <div className="tk-head" style={{ marginBottom: '.5rem' }}>
        <b id="admin-h">{t.modoAdmin}</b>
        <span className="vv-chip">{t.todasEmpresas}</span>
      </div>
      {error ? <p style={{ color: 'var(--rojo)' }}>{t.errorViajes}</p>
        : filas === null ? <p style={{ color: 'var(--tenue)' }}>{t.cargando}</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.95rem' }}>
              <thead>
                <tr>{[t.empresa, t.rutas, t.viajesProximos, t.boletosVendidos, t.ingresos, ''].map((h, i) => (
                  <th key={i} style={{ textAlign: i && i < 5 ? 'right' : 'left', color: 'var(--tenue)', fontWeight: 500, padding: '8px', borderBottom: '1px solid var(--borde)' }}>{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                {filas.map(f => (
                  <tr key={f.empresa_id} style={f.empresa_id === empresaId ? { background: 'color-mix(in srgb, var(--guacamaya) 14%, transparent)' } : undefined}>
                    <td style={C.td}><strong>{f.nombre}</strong></td>
                    <td style={C.num}>{f.rutas}</td>
                    <td style={C.num}>{f.viajes_proximos}</td>
                    <td style={C.num}>{f.boletos_vendidos}</td>
                    <td style={C.num}>L {f.ingresos.toLocaleString('en-US')}</td>
                    <td style={{ ...C.td, textAlign: 'right' }}>
                      {f.empresa_id === empresaId ? <span style={{ color: 'var(--tenue)' }}>{t.abierta}</span>
                        : <button className="sb-btn" style={C.btn} onClick={() => onElegir(f.empresa_id)}>{t.abrir}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  )
}

const C: Record<string, React.CSSProperties> = {
  td: { padding: '8px', borderBottom: '1px solid var(--borde2)' },
  num: { padding: '8px', borderBottom: '1px solid var(--borde2)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
  btn: { background: 'var(--guacamaya)', borderRadius: 'var(--radio-btn)', color: 'var(--sobre-accion)', border: 'none', padding: '5px 14px', fontSize: '.85rem', fontWeight: 600, cursor: 'pointer' },
}
