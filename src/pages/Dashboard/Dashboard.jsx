// src/pages/Dashboard/Dashboard.jsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PieChart, Pie, Cell,
  BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer,
  Legend
} from 'recharts';

import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import * as XLSX from 'xlsx';

import {
  fetchOverview,
  downloadExcel,
  downloadPDF
} from '../../services/dashboardService';

/* ====== PALETA NAF ====== */
const COLORS = {
  primary: "#FFD400",
  ink: "#111827",
  inkSoft: "#374151",
  line: "#E5E7EB",
  bg: "#FFFFFF",
  card: "#FFFFFF"
};
const CHART = {
  naf: COLORS.primary,
  blue: "#3B82F6",
  green: "#10B981",
  orange: "#F59E0B",
  red: "#EF4444",
  gray: "#9CA3AF",
  purple: "#8B5CF6"
};

// Helpers dinero
const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const fmtMoney = (v) =>
  new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB', maximumFractionDigits: 0 }).format(toNumber(v));
const fmtDateTime = (value) => {
  if (!value) return '--';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleString('es-BO', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
};
const topTen = (arr = []) => arr.slice(0, 10);

const Dashboard = () => {
  // ====== Filtros (sólo start/end para el nuevo backend) ======
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  // ====== Data del nuevo backend ======
  const [info, setInfo] = useState({
    filtros: { start: null, end: null },
    usuario: null,
    ingresos: { total_general: 0, desglose: [], por_especie: [] },
    listas: {
      proximas_citas: [],
      ultimas_mascotas: [],
      tratamientos_activos: [],
      refugio_con_enfermedades: [],
      proximas_campanias: [],
      ultimas_donaciones: []
    },
    adopciones: { aprobadas: 0, rechazadas: 0 },
    inventario: { vacunas: [], medicamentos: [] }
  });

  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState('');

  const filters = useMemo(() => {
    const f = {};
    if (start) f.start = start;
    if (end) f.end = end;
    return f;
  }, [start, end]);

  // ====== Refs para export (fallback cliente) ======
  const pageRef = useRef(null);
  const chartRefs = {
    pieDesglose: useRef(null),
    barEspecie: useRef(null),
  };

  // ====== Carga principal ======
  const loadAll = async () => {
    setLoading(true);
    try {
      const data = await fetchOverview(filters);
      setInfo({
        filtros: data?.filtros || {},
        usuario: data?.usuario || null,
        ingresos: data?.ingresos || { total_general: 0, desglose: [], por_especie: [] },
        listas: data?.listas || {
          proximas_citas: [], ultimas_mascotas: [], tratamientos_activos: [],
          refugio_con_enfermedades: [], proximas_campanias: [], ultimas_donaciones: []
        },
        adopciones: data?.adopciones || { aprobadas: 0, rechazadas: 0 },
        inventario: data?.inventario || { vacunas: [], medicamentos: [] }
      });
      setErrMsg('');
    } catch (e) {
      console.error(e);
      setErrMsg('Error cargando dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); /* eslint-disable-next-line */ }, []);

  // ====== Handlers ======
  const applyFilters = () => loadAll();

  // ====== Export (server) + fallback cliente ======
  const renderCanvas = async (node) =>
    html2canvas(node, { scale: 2, backgroundColor: '#FFFFFF', useCORS: true });

  const exportPDFClientSnapshot = async () => {
    const canvas = await renderCanvas(pageRef.current);
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgW = pageW;
    const imgH = canvas.height * (imgW / canvas.width);

    let heightLeft = imgH;
    let position = 0;
    pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH);
    heightLeft -= pageH;

    while (heightLeft > 0) {
      pdf.addPage();
      position = heightLeft - imgH;
      pdf.addImage(imgData, 'JPEG', 0, position, imgW, imgH);
      heightLeft -= pageH;
    }
    pdf.save('dashboard_naf.pdf');
  };

  const exportExcelClientSimple = async () => {
    // Resumen minimal si el server export falla
    const wb = XLSX.utils.book_new();
    const d = info || {};
    const desg = d.ingresos?.desglose || [];
    const especie = d.ingresos?.por_especie || [];

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Concepto','Monto (Bs)'],
        ...desg.map(x => [x.concepto, toNumber(x.monto)]),
        ['TOTAL GENERAL', toNumber(d.ingresos?.total_general || 0)]
      ]),
      'Ingresos'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Especie','Ingresos (Bs)'],
        ...especie.map(x => [x.especie, toNumber(x.ingresos)])
      ]),
      'IngresosEspecie'
    );
    XLSX.writeFile(wb, 'dashboard_naf_simple.xlsx');
  };

  const handleExportExcel = async () => {
    try {
      await downloadExcel(filters);
    } catch (e) {
      console.warn('Fallo export Excel server, usando fallback:', e);
      await exportExcelClientSimple();
    }
  };
  const handleExportPDF = async () => {
    try {
      await downloadPDF(filters);
    } catch (e) {
      console.warn('Fallo export PDF server, usando fallback snapshot:', e);
      await exportPDFClientSnapshot();
    }
  };

  // ====== Derivados de UI ======
  const usuarioNombre = info?.usuario
    ? `${info.usuario.nombre || ''} ${info.usuario.primer_apellido || ''}`.trim()
    : '—';

  if (loading) {
    return (
      <div className="min-h-[60vh] grid place-items-center" style={{ background: COLORS.bg, color: COLORS.ink }}>
        <div className="flex items-center gap-3">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-black/10 border-t-[#FFD400]" />
          <p className="text-sm">Cargando dashboard…</p>
        </div>
      </div>
    );
  }
  if (errMsg) return <p className="p-6 text-red-600">{errMsg}</p>;

  return (
    <div
      ref={pageRef}
      className="min-h-screen"
      style={{
        fontFamily: '"Plus Jakarta Sans","Inter","Noto Sans",system-ui,sans-serif',
        background: COLORS.bg,
        color: COLORS.ink
      }}
    >
      {/* Topbar */}
      <header
        className="px-6 md:px-10 py-5 sticky top-0 z-20"
        style={{
          backdropFilter: 'saturate(180%) blur(6px)',
          background: '#FFFFFFE6',
          borderBottom: `1px solid ${COLORS.line}`
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl" style={{ background: '#FFF2B3' }}>
              <span className="font-extrabold" style={{ color: '#1a1a1a' }}>NAF</span>
            </span>
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight" style={{ color: COLORS.ink }}>
                Dashboard — Narices Frías
              </h1>
              <p className="text-xs" style={{ color: COLORS.inkSoft }}>
                Usuario: <strong style={{ color: COLORS.ink }}>{usuarioNombre}</strong> · Rol: {info?.usuario?.rol || '—'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportExcel}
              className="rounded-xl px-4 py-2 font-semibold transition"
              style={{ background: COLORS.card, color: COLORS.ink, border: `1px solid ${COLORS.line}` }}>
              Exportar Excel
            </button>
            <button
              onClick={handleExportPDF}
              className="rounded-xl px-4 py-2 font-extrabold transition"
              style={{ background: COLORS.primary, color: COLORS.ink }}>
              Exportar PDF
            </button>
          </div>
        </div>

        {/* Filtros (solo fecha) */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="Inicio">
            <input type="date" value={start} onChange={e=>setStart(e.target.value)} className="input" />
          </Field>
          <Field label="Fin">
            <input type="date" value={end} onChange={e=>setEnd(e.target.value)} className="input" />
          </Field>
          <div className="md:col-span-1 flex items-end justify-end">
            <button
              onClick={applyFilters}
              className="rounded-xl px-4 py-2 transition"
              style={{ background: COLORS.card, color: COLORS.ink, border: `1px solid ${COLORS.line}` }}>
              Aplicar filtros
            </button>
          </div>
        </div>
      </header>

      <main className="px-6 md:px-10 py-8 space-y-8">
        {/* KPIs */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <KPI title="Total recaudado" value={fmtMoney(info.ingresos.total_general)} highlight />
          <KPI title="Adopciones aprobadas" value={toNumber(info.adopciones.aprobadas)} />
          <KPI title="Adopciones rechazadas" value={toNumber(info.adopciones.rechazadas)} />
          <KPI title="Vacunas disponibles" value={toNumber(info.inventario.vacunas.length)} />
        </section>

        {/* Desglose ingresos + Ingresos por especie */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card title="Desglose de ingresos (rango)">
            <div ref={chartRefs.pieDesglose}>
              {info.ingresos.desglose.length === 0
                ? <Empty text="Sin datos." />
                : (
                  <ResponsiveContainer width="100%" height={280}>
                    <PieChart>
                      <Pie
                        data={info.ingresos.desglose.map(d=>({name: d.concepto, value: toNumber(d.monto)}))}
                        dataKey="value"
                        nameKey="name"
                        cx="50%" cy="50%"
                        outerRadius={100}
                        label
                      >
                        <Cell fill={CHART.naf} />
                        <Cell fill={CHART.blue} />
                        <Cell fill={CHART.green} />
                        <Cell fill={CHART.orange} />
                        <Cell fill={CHART.purple} />
                        <Cell fill={CHART.red} />
                      </Pie>
                      <Tooltip formatter={(v)=>fmtMoney(v)} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
            </div>
          </Card>

          <Card title="Ingresos por especie">
            <div ref={chartRefs.barEspecie}>
              {info.ingresos.por_especie.length === 0 ? <Empty text="Sin datos." /> : (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={info.ingresos.por_especie.map(x => ({ especie: x.especie, ingresos: toNumber(x.ingresos) }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="especie" stroke={COLORS.inkSoft} />
                    <YAxis stroke={COLORS.inkSoft} />
                    <Tooltip formatter={(v)=>fmtMoney(v)} />
                    <Bar dataKey="ingresos" fill={CHART.naf} radius={[8,8,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        </section>

        {/* Listas principales: Citas, Mascotas, Tratamientos */}
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Card title="Próximas citas">
            {info.listas.proximas_citas.length === 0 ? <Empty text="No hay próximas citas." /> : (
              <ul className="divide-y" style={{ borderColor: COLORS.line }}>
                {topTen(info.listas.proximas_citas).map(c => (
                  <li key={c.id} className="py-3 flex items-center justify-between" style={{ color: COLORS.ink }}>
                    <div>
                      <div className="font-semibold">{c.mascota} <span className="text-xs" style={{ color: COLORS.inkSoft }}>({c.tipo})</span></div>
                      <div className="text-xs" style={{ color: COLORS.inkSoft }}>
                        Dueño: {c.dueno || '—'} · Vet: {c.veterinario}
                      </div>
                    </div>
                    <div className="text-sm text-right">
                      <div style={{ color: COLORS.inkSoft }}>{fmtDateTime(c.fecha_hora)}</div>
                      {c.precio != null && <div className="font-semibold">{fmtMoney(c.precio)}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Últimas mascotas ingresadas">
            {info.listas.ultimas_mascotas.length === 0 ? <Empty text="Sin mascotas." /> : (
              <ul className="divide-y" style={{ borderColor: COLORS.line }}>
                {topTen(info.listas.ultimas_mascotas).map(m => (
                  <li key={m.id} className="py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl grid place-items-center font-bold"
                           style={{ background: '#F9FAFB', border: `1px solid ${COLORS.line}`, color: COLORS.ink }}>
                        {(m.nombre || '?').slice(0,1).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-semibold">{m.nombre || '—'}</div>
                        <div className="text-xs" style={{ color: COLORS.inkSoft }}>
                          {m.especie || '—'} · {m.raza || '—'} · {m.estado_llegada || '—'}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs" style={{ color: COLORS.inkSoft }}>{fmtDateTime(m.fecha_ingreso) || '—'}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Tratamientos activos">
            {info.listas.tratamientos_activos.length === 0 ? <Empty text="No hay tratamientos activos." /> : (
              <ul className="divide-y" style={{ borderColor: COLORS.line }}>
                {topTen(info.listas.tratamientos_activos).map(t => (
                  <li key={t.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{t.mascota || '—'}</div>
                      <div className="text-xs" style={{ color: COLORS.inkSoft }}>
                        {t.diagnostico || '—'}
                      </div>
                    </div>
                    <div className="text-xs text-right" style={{ color: COLORS.inkSoft }}>
                      Inicio: {fmtDateTime(t.fecha_inicio) || '—'}
                      {t.precio != null && <div className="font-semibold" style={{ color: COLORS.ink }}>{fmtMoney(t.precio)}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        {/* Más listas: Refugio con enfermedades, Próximas campañas, Donaciones */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card title="Refugio — Mascotas con enfermedades">
            {info.listas.refugio_con_enfermedades.length === 0 ? <Empty text="Sin registros." /> : (
              <ul className="divide-y" style={{ borderColor: COLORS.line }}>
                {topTen(info.listas.refugio_con_enfermedades).map(r => (
                  <li key={`${r.id}-${r.enfermedad}`} className="py-2 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{r.mascota} <span className="text-xs" style={{ color: COLORS.inkSoft }}>({r.especie})</span></div>
                      <div className="text-xs" style={{ color: COLORS.inkSoft }}>Enfermedad: {r.enfermedad}</div>
                    </div>
                    <div className="text-xs" style={{ color: COLORS.inkSoft }}>{fmtDateTime(r.fecha_diagnostico) || '—'}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Próximas campañas">
            {info.listas.proximas_campanias.length === 0 ? <Empty text="No hay campañas próximas." /> : (
              <ul className="divide-y" style={{ borderColor: COLORS.line }}>
                {topTen(info.listas.proximas_campanias).map(ca => (
                  <li key={ca.id} className="py-2 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{ca.nombre}</div>
                      <div className="text-xs" style={{ color: COLORS.inkSoft }}>
                        Inversión: {fmtMoney(ca.monto_invertido)} · Recaudado: {fmtMoney(ca.total_recaudado)}
                      </div>
                    </div>
                    <div className="text-xs" style={{ color: COLORS.inkSoft }}>{fmtDateTime(ca.fecha) || '—'}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Últimas donaciones">
            {info.listas.ultimas_donaciones.length === 0 ? <Empty text="Sin donaciones." /> : (
              <ul className="divide-y" style={{ borderColor: COLORS.line }}>
                {topTen(info.listas.ultimas_donaciones).map(d => (
                  <li key={d.id} className="py-2 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">
                        {d.tipo === 'Monetaria' ? (d.nombre_donante || 'Anónimo') : (d.nombre_donante || 'Anónimo')}
                        <span className="ml-2 text-xs px-2 py-0.5 rounded-full"
                          style={{ background:'#FFF7D1', border:`1px solid ${COLORS.primary}`, color: COLORS.ink }}>
                          {d.tipo}
                        </span>
                      </div>
                      <div className="text-xs" style={{ color: COLORS.inkSoft }}>
                        {d.tipo === 'Monetaria' ? `Monto: ${fmtMoney(d.monto)}` : `Especie: ${d.descripcion_especie || '—'}`} · Resp: {d.responsable}
                      </div>
                    </div>
                    <div className="text-xs" style={{ color: COLORS.inkSoft }}>{fmtDateTime(d.fecha_donacion) || '—'}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        {/* Inventario */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="Vacunas disponibles">
            {info.inventario.vacunas.length === 0 ? <Empty text="Sin vacunas registradas." /> : (
              <ul className="divide-y" style={{ borderColor: COLORS.line }}>
                {info.inventario.vacunas.map(v => (
                  <li key={v.id} className="py-2 flex items-center justify-between" style={{ color: COLORS.ink }}>
                    <span>{v.nombre}</span>
                    <span className="font-semibold" style={{ color: COLORS.ink }}>{fmtMoney(v.precio)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Medicamentos disponibles">
            {info.inventario.medicamentos.length === 0 ? <Empty text="Sin medicamentos registrados." /> : (
              <ul className="divide-y" style={{ borderColor: COLORS.line }}>
                {info.inventario.medicamentos.map(m => (
                  <li key={m.id} className="py-2 flex items-center justify-between" style={{ color: COLORS.ink }}>
                    <span>{m.nombre}</span>
                    <span className="font-semibold" style={{ color: COLORS.ink }}>{fmtMoney(m.precio)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      </main>

      <footer className="px-6 md:px-10 py-10 text-center" style={{ color: '#9CA3AF' }}>
        Hecho con dedicacion para Narices Frias � {new Date().getFullYear()}
      </footer>

      {/* Styles locales para inputs */}
      <style>{`
        .input{
          width:100%;
          background:#FFFFFF;
          color:#111827;
          border:1px solid #E5E7EB;
          padding:10px 12px;
          border-radius:12px;
          outline:none;
          transition:.2s ease;
        }
        .input:focus{ border-color:#FFD400; box-shadow:0 0 0 3px rgba(255,212,0,.2); }
      `}</style>
    </div>
  );
};

/* ================= Subcomponentes ================= */

const Card = ({ title, children }) => (
  <section
    className="rounded-2xl overflow-hidden bg-white"
    style={{
      border: `1px solid ${COLORS.line}`,
      boxShadow: "0 10px 30px rgba(17,24,39,0.06)"
    }}
  >
    <div className="px-5 py-4 border-b" style={{ borderColor: COLORS.line, background: "#FFFDF0" }}>
      <h2 className="text-lg font-extrabold" style={{ color: COLORS.ink }}>{title}</h2>
    </div>
    <div className="p-5">{children}</div>
  </section>
);

const KPI = ({ title, value, highlight }) => (
  <div
    className="relative rounded-2xl p-5"
    style={{
      background: highlight ? COLORS.primary : '#FFFFFF',
      color: COLORS.ink,
      border: `1px solid ${highlight ? '#F5D000' : COLORS.line}`,
      boxShadow: highlight ? "0 14px 36px rgba(255,212,0,0.35)" : "0 10px 30px rgba(17,24,39,0.06)"
    }}
  >
    <div className="flex items-center justify-between">
      <span className="text-xs" style={{ color: '#6B7280' }}>{highlight ? 'Finanzas' : 'Indicador'}</span>
      <span className="h-2 w-2 rounded-full" style={{ background: highlight ? '#111827' : COLORS.primary }} />
    </div>
    <h3 className="mt-2 text-sm font-semibold" style={{ color: COLORS.ink }}>{title}</h3>
    <p className="mt-1 text-3xl md:text-4xl font-extrabold tracking-tight" style={{ color: COLORS.ink }}>
      {value}
    </p>
  </div>
);

const Field = ({ label, children }) => (
  <label className="text-xs space-y-1" style={{ color: COLORS.inkSoft }}>
    <div>{label}</div>
    {children}
  </label>
);

const Empty = ({ text }) => (
  <div className="grid place-items-center h-56 text-sm" style={{ color: COLORS.inkSoft }}>
    {text}
  </div>
);

export default Dashboard;






