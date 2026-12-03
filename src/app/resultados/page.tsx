'use client'

import { useState, useEffect, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { getProximoDia, getViajes } from '@/lib/api'
import { hoyHonduras } from '@/lib/fecha'
import { useLang } from '@/lib/i18n'
import type { Viaje } from '@/lib/supabase'
import ResultadosClient from './ResultadosClient'

/**
 * /resultados?origen=SPS&destino=TGU&fecha=2026-10-15[&regreso=2026-10-18[&tramo=vuelta]]
 * A round trip (regreso) shows one leg at a time: the trip out, or with tramo=vuelta the trip back
 * (destino → origen on the return date); both legs keep the same link apart from tramo.
 * Reads the search from the URL, loads matching trips, then hands them to
 * ResultadosClient. Shows a loading or error screen in between.
 */
function ResultadosInner() {
  const searchParams = useSearchParams()
  const { t } = useLang()
  const origenIda = searchParams.get('origen') || 'SPS'
  const destinoIda = searchParams.get('destino') || 'TGU'
  const ida = searchParams.get('fecha') || hoyHonduras()
  const regreso = searchParams.get('regreso')
  const enVuelta = !!regreso && searchParams.get('tramo') === 'vuelta'
  // the leg shown: the trip out, or the trip back with the cities swapped
  const [origen, destino, fecha] = enVuelta ? [destinoIda, origenIda, regreso] : [origenIda, destinoIda, ida]
  const base = { origen: origenIda, destino: destinoIda, fecha: ida, ...(regreso ? { regreso } : {}) }
  const redondo = regreso ? {
    enVuelta,
    ida: { href: `/resultados?${new URLSearchParams(base)}`, origen: origenIda, destino: destinoIda, fecha: ida },
    vuelta: { href: `/resultados?${new URLSearchParams({ ...base, tramo: 'vuelta' })}`, origen: destinoIda, destino: origenIda, fecha: regreso },
  } : null

  const [viajes, setViajes] = useState<Viaje[]>([])
  const [proximoDia, setProximoDia] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setCargando(true)
    setError('')
    getViajes(origen, destino, fecha)
      .then(async v => {
        setViajes(v)
        // Nothing that day: find the next day with buses, so the visitor isn't left guessing.
        // A failure here only hides that hint, it never blocks the results.
        setProximoDia(v.length ? null : await getProximoDia(origen, destino, fecha).catch(() => null))
      })
      .catch(err => setError(err.message))
      .finally(() => setCargando(false))
  }, [origen, destino, fecha])

  if (cargando) return <div style={S.pantalla}>{t.buscando}</div>

  if (error) {
    return (
      <div style={{ ...S.pantalla, flexDirection: 'column', gap: '1rem' }}>
        <p>{t.errorViajes}</p>
        <p style={{ color: 'var(--tenue)', fontSize: '.95rem', fontFamily: 'var(--font-sans)', fontWeight: 400 }}>{error}</p>
      </div>
    )
  }

  return <ResultadosClient viajes={viajes} origen={origen} destino={destino} fecha={fecha} proximoDia={proximoDia} redondo={redondo} />
}

// useSearchParams needs a Suspense boundary in Next.js 14, or the build fails
export default function ResultadosPage() {
  return (
    <Suspense fallback={<div style={S.pantalla}>…</div>}>
      <ResultadosInner />
    </Suspense>
  )
}

const S: Record<string, React.CSSProperties> = {
  pantalla: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '2rem', color: 'var(--tinta)', fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 700, letterSpacing: '-.03em' },
}
