// Shared inline styles for the results page and its booking window.
// Layout that changes with screen size lives in globals.css (sb-* classes).

// Main action button: macaw red. Add className="sb-btn" for the hover color.
const boton: React.CSSProperties = { background: 'var(--guacamaya)', borderRadius: 'var(--radio-btn)', color: 'var(--sobre-accion)', border: 'none', fontWeight: 600, cursor: 'pointer' }
// Inner panels: a little darker than the white cards around them
const panel: React.CSSProperties = { background: 'var(--hundido)', borderRadius: 'var(--radio)' }
const etiqueta: React.CSSProperties = { fontSize: '.9rem', fontWeight: 500, color: 'var(--tenue)' }

export const S: Record<string, React.CSSProperties> = {
  subhead: { background: 'var(--superficie)', borderBottom: '1px solid var(--borde2)', padding: '2rem clamp(1rem, 4vw, 2.5rem) 1.25rem', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' },
  shRuta: { width: '100%' }, // own line, so the date and Edit sit under the big title
  shFecha: { borderRadius: 'var(--radio-btn)', fontSize: '.95rem', color: 'var(--tinta)', background: 'var(--hundido)', padding: '3px 12px' },
  shEdit: { fontSize: '.95rem', color: 'var(--turquesa)', textDecoration: 'underline', marginLeft: 'auto', cursor: 'pointer' },
  // The trip line is a small white road with stone edges, like the home illustration
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, .75)', zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', backdropFilter: 'blur(4px)' },
  modal: { background: 'var(--fondo)', border: '1px solid var(--borde2)', borderRadius: 'var(--radio)', width: '100%', maxWidth: 600, maxHeight: '95vh', overflowY: 'auto', padding: 0, position: 'relative' },
  // Progress: one macaw-feather segment per step
  mTitle: { fontFamily: 'var(--font-display)', fontSize: '1.6rem', fontWeight: 700, letterSpacing: '-.03em', marginBottom: '.25rem' },
  mSub: { fontSize: '.95rem', color: 'var(--tenue)', marginBottom: '1.25rem' },
  checkRow: { ...panel, display: 'flex', alignItems: 'center', gap: 10, padding: '.75rem', cursor: 'pointer', marginBottom: '.875rem' },
  ff: { display: 'flex', flexDirection: 'column', gap: 6 },
  ffLabel: etiqueta,
  ffInput: { height: 44, padding: '0 12px', background: 'var(--superficie)', border: '1px solid var(--borde)' },
  metodos: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.625rem', marginBottom: '1rem' },
  metodo: { padding: '.875rem', border: '1px solid var(--borde)', borderRadius: 'var(--radio)', background: 'var(--superficie)', cursor: 'pointer', textAlign: 'center', fontSize: '1.3rem' },
  metodoOn: { border: '2px solid var(--tinta)', background: 'var(--hundido)' },
  btnPagar: { ...boton, width: '100%', padding: 13 },
  loginHint: { display: 'block', fontSize: '.95rem', color: 'var(--turquesa)', marginBottom: '.875rem', textDecoration: 'underline' },
  btnBack: { borderRadius: 'var(--radio-btn)', background: 'var(--superficie)', border: '1px solid var(--borde)', color: 'var(--tinta)', padding: '11px 18px', fontWeight: 500, cursor: 'pointer' },

  // Header link + empty state
  back: { fontSize: '.95rem', fontWeight: 500, color: 'var(--tinta)' },
  proximoDia: { ...boton, display: 'inline-block', marginTop: '.75rem', padding: '11px 22px' },

  // Selection summary

  // Booking window: cash info + confirmation step
  pasajeroCaja: { border: '1px solid var(--borde2)', borderRadius: 'var(--radio)', padding: '.75rem 1rem 1rem', marginBottom: '.75rem' },
  pasajeroTitulo: { padding: '0 .4rem', fontWeight: 500 },
  infoEfectivo: { ...panel, padding: '1rem', color: 'var(--tenue)', marginTop: '.875rem' },
  btnSecundario: { borderRadius: 'var(--radio-btn)', display: 'block', textAlign: 'center', background: 'var(--superficie)', border: '1px solid var(--borde)', color: 'var(--tinta)' },
}
