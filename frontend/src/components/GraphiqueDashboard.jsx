import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../context/ThemeContext';

function Donut({ pct, value, total, compact, modeSombre }) {
  const nombre = pct === undefined ? value : pct;
  const totalDonut = pct === undefined ? total : 100;
  const couleurs = modeSombre ? ['#32885a', '#34443a'] : ['#23935d', '#e4ebe6'];
  const donnees = [
    { nom: pct === undefined ? 'Enrôlés' : 'Terminé', valeur: nombre || 0 },
    { nom: pct === undefined ? 'Non enrôlés' : 'Restant', valeur: Math.max(0, totalDonut - (nombre || 0)) },
  ];

  return (
    <div
      className={compact ? 'dz-donut-compact' : 'dz-arc'}
      style={compact
        ? { width: 56, height: 56, flex: 'none' }
        : { width: 144, maxWidth: 144, height: 144 }}
      role="img"
      aria-label={pct === undefined ? `${nombre || 0} sur ${totalDonut || 0} étudiants enrôlés` : `${nombre || 0} %`}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
        <PieChart>
          <Pie
            data={donnees}
            dataKey="valeur"
            nameKey="nom"
            innerRadius={compact ? 15 : 38}
            outerRadius={compact ? 22 : 54}
            paddingAngle={totalDonut > 0 && nombre > 0 && nombre < totalDonut ? 2 : 0}
            stroke="none"
            startAngle={90}
            endAngle={-270}
          >
            {donnees.map((point, index) => <Cell key={point.nom} fill={couleurs[index]} />)}
          </Pie>
          <Tooltip
            formatter={(valeur, nom) => [valeur, nom]}
            contentStyle={modeSombre
              ? { backgroundColor: '#202f27', borderColor: '#304138', color: '#cbd5ce' }
              : { backgroundColor: '#f1f4f9', borderColor: '#e4e9e6', color: '#1b1d3a' }}
            itemStyle={{ color: modeSombre ? '#cbd5ce' : '#1b1d3a' }}
            labelStyle={{ color: modeSombre ? '#cbd5ce' : '#1b1d3a' }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function ExamensSemaine({ data, modeSombre, ariaLabel }) {
  const valeurMax = Math.max(0, ...data.map((point) => point.n));
  const indexMax = data.findIndex((point) => point.n === valeurMax);
  const motifId = modeSombre ? 'dzExamensBarreSombre' : 'dzExamensBarre';
  const barreClaire = modeSombre ? '#547d64' : '#a7cbb7';
  const hachure = modeSombre ? '#75a987' : '#86b69b';

  return (
    <div className="dz-chart-semaine" role="img" aria-label={ariaLabel || 'Nombre d’examens sur la période'}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
        <BarChart data={data} margin={{ top: 20, right: 4, bottom: 0, left: -18 }}>
          <defs>
            <pattern id={motifId} width="6" height="6" patternUnits="userSpaceOnUse">
              <rect width="6" height="6" fill={barreClaire} />
              <path d="M-1 1L1-1M0 6L6 0M5 7L7 5" stroke={hachure} strokeWidth="1" />
            </pattern>
          </defs>
          <CartesianGrid vertical={false} stroke={modeSombre ? '#304138' : '#dfe8e2'} strokeDasharray="4 4" />
          <XAxis dataKey="l" tickLine={false} axisLine={false} tick={{ fill: modeSombre ? '#a0b0a6' : '#77827b', fontSize: 10 }} />
          <YAxis allowDecimals={false} width={32} tickLine={false} axisLine={false} tick={{ fill: modeSombre ? '#a0b0a6' : '#77827b', fontSize: 10 }} />
          <Tooltip
            content={({ active, payload, label }) => active && payload?.length ? (
              <div className="dz-chart-tooltip">
                <b>{payload[0].payload.tooltip || payload[0].payload.date}</b>
                <p>{label} · {payload[0].value} examen(s)</p>
              </div>
            ) : null}
          />
          <Bar dataKey="n" name="Examens" radius={[18, 18, 18, 18]} maxBarSize={36}>
            {data.map((point, index) => (
              <Cell
                key={`${point.date}-${index}`}
                fill={index === indexMax && valeurMax > 0
                  ? modeSombre ? '#29945c' : '#14834f'
                  : `url(#${motifId})`}
              />
            ))}
            <LabelList
              dataKey="n"
              content={({ x, y, width, value, index }) => {
                if (index !== indexMax || !value) return null;
                return (
                  <g>
                    <rect
                      x={x + width / 2 - 18}
                      y={y - 23}
                      width="36"
                      height="18"
                      rx="9"
                      fill={modeSombre ? '#29945c' : '#14834f'}
                    />
                    <text
                      x={x + width / 2}
                      y={y - 11}
                      textAnchor="middle"
                      fill="#fff"
                      fontSize="10"
                      fontWeight="600"
                    >
                      {value}
                    </text>
                  </g>
                );
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function DemiCamembert({ value, total, modeSombre }) {
  const pourcentage = total ? Math.min(100, Math.round((value * 100) / total)) : 0;
  const donnees = [
    { nom: 'Présents', valeur: pourcentage },
    { nom: 'Restants', valeur: 100 - pourcentage },
  ];
  const couleurs = modeSombre ? ['#52b879', '#34443a'] : ['#23935d', '#e4ebe6'];

  return (
    <div className="dz-jauge" role="img" aria-label={`Taux de présence : ${pourcentage} %`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
        <PieChart>
          <Pie
            data={donnees}
            dataKey="valeur"
            cx="50%"
            cy="94%"
            innerRadius="62%"
            outerRadius="94%"
            startAngle={180}
            endAngle={0}
            stroke="none"
          >
            {donnees.map((point, index) => <Cell key={point.nom} fill={couleurs[index]} />)}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function GraphiqueEtatsDecharges({ data, modeSombre, ariaLabel }) {
  const texte = modeSombre ? '#d8eadf' : '#f1f8f3';
  const barre = modeSombre ? '#b9e1c7' : '#f1f8f3';
  return (
    <div className="sc-chart-etats" role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 24, left: -18 }}>
          <CartesianGrid vertical={false} stroke={modeSombre ? 'rgba(216, 234, 223, 0.16)' : 'rgba(241, 248, 243, 0.2)'} />
          <XAxis
            dataKey="label"
            interval={0}
            angle={-24}
            textAnchor="end"
            height={54}
            axisLine={false}
            tickLine={false}
            tick={{ fill: texte, fontSize: 9 }}
          />
          <YAxis
            allowDecimals={false}
            width={32}
            axisLine={false}
            tickLine={false}
            tick={{ fill: texte, fontSize: 10 }}
          />
          <Tooltip
            content={({ active, payload, label }) => active && payload?.length ? (
              <div className="dz-chart-tooltip">
                <b>{label}</b>
                <p>{payload[0].value} · {payload[0].name}</p>
              </div>
            ) : null}
          />
          <Bar dataKey="value" name={data[0]?.seriesLabel || ''} radius={[5, 5, 0, 0]} maxBarSize={22}>
            {data.map((point) => <Cell key={point.label} fill={barre} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function GraphiqueEvolutionDecharges({ data, modeSombre, ariaLabel, labels, seriesVisibles }) {
  const texte = modeSombre ? '#a0b0a6' : '#77728a';
  const couleurs = {
    examens: modeSombre ? '#a7a4d8' : '#51458f',
    decharges: modeSombre ? '#6bc7a5' : '#55b899',
    circuits: modeSombre ? '#e58c89' : '#d47570',
  };
  return (
    <div className="sc-chart-evolution" role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
        <LineChart data={data} margin={{ top: 12, right: 10, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke={modeSombre ? '#34483a' : '#e8e8ec'} strokeDasharray="4 5" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: texte, fontSize: 10 }}
            minTickGap={18}
          />
          <YAxis
            allowDecimals={false}
            width={32}
            axisLine={false}
            tickLine={false}
            tick={{ fill: texte, fontSize: 10 }}
            tickCount={5}
          />
          <Tooltip
            content={({ active, payload, label }) => active && payload?.length ? (
              <div className="dz-chart-tooltip">
                <b>{payload[0].payload.tooltip || label}</b>
                {payload.map((point) => (
                  <p key={point.dataKey}>{point.name} · {point.value}</p>
                ))}
              </div>
            ) : null}
          />
          {Object.entries(labels).map(([key, name]) => seriesVisibles[key] && (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              name={name}
              stroke={couleurs[key]}
              strokeWidth={2.8}
              activeDot={{ r: 5, fill: couleurs[key], strokeWidth: 2, stroke: modeSombre ? '#19261e' : '#f1f4f9' }}
              dot={{ r: 3, fill: couleurs[key], stroke: modeSombre ? '#19261e' : '#f8f7f8', strokeWidth: 2 }}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function GraphiqueDashboard({ type, ...props }) {
  const { modeSombre } = useTheme();
  return type === 'donut'
    ? <Donut {...props} modeSombre={modeSombre} />
    : type === 'demi-camembert'
      ? <DemiCamembert {...props} modeSombre={modeSombre} />
      : type === 'decharges-etats'
        ? <GraphiqueEtatsDecharges {...props} modeSombre={modeSombre} />
        : type === 'decharges-evolution'
          ? <GraphiqueEvolutionDecharges {...props} modeSombre={modeSombre} />
          : <ExamensSemaine {...props} modeSombre={modeSombre} />;
}