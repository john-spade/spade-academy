import React, { useEffect, useState } from 'react';
import {
    ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line,
    XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { Info, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/adminConsole.css';
import '../styles/ownerReview.css';

const usd = (value) =>
    value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/* Pulled from the stylesheet so the charts follow the same palette as the app. */
const INK = '#091018';
const GOLD = '#d0a868';
const GOLD_DEEP = '#9a6e28';
const GREEN = '#196448';
const MUTED = '#56626f';
const RULE = '#e6eaee';

const axis = { stroke: MUTED, fontSize: 11, tickLine: false, axisLine: false };

const tooltipStyle = {
    contentStyle: {
        background: '#fff',
        border: `1px solid ${RULE}`,
        borderRadius: 8,
        fontSize: 13,
        boxShadow: '0 4px 14px rgb(9 16 24 / 12%)',
    },
    labelStyle: { fontWeight: 700, color: INK, marginBottom: 4 },
};

const ChartPanel = ({ title, note, children, height = 260 }) => (
    <section className="panel">
        <div className="panel-head">
            <div>
                <h2>{title}</h2>
                {note && <p className="panel-sub">{note}</p>}
            </div>
        </div>
        <div style={{ width: '100%', height }}>
            {/* minWidth/minHeight matter: if the first measurement lands at zero
                — a hidden tab, a pane that has not been laid out yet — the
                container would otherwise render nothing and never retry. */}
            <ResponsiveContainer width="100%" height="100%" minWidth={280} minHeight={height}>
                {children}
            </ResponsiveContainer>
        </div>
    </section>
);

/**
 * Owner's review: the commercial picture, drawn rather than tabulated.
 *
 * Money here is modelled from seats at list price, because Verge has no
 * payment processor yet. That is stated at the top rather than buried, so
 * nobody reads these lines as collected revenue.
 */
export function OwnerReviewPage() {
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        let cancelled = false;
        api.businessReview()
            .then((payload) => { if (!cancelled) setData(payload); })
            .catch((err) => { if (!cancelled) setError(errorMessage(err, 'We could not load the review.')); });
        return () => { cancelled = true; };
    }, []);

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!data) return <LoadingScreen message="Loading the owner review…" />;

    const { revenue, revenueBasis, trainees, organizations, delivery, monthlySeries, coursePerformance } = data;

    const mixData = [
        { name: 'Corporate', value: trainees.corporate },
        { name: 'Individual', value: trainees.personal },
    ];

    const funnel = [
        { stage: 'Assigned', value: delivery.enrolled },
        { stage: 'Completed', value: delivery.completed },
        { stage: 'Certified', value: delivery.certificatesIssued },
    ];

    return (
        <div className="admin-console owner-review">
            <header className="console-head">
                <div>
                    <p className="eyebrow">Verge operations</p>
                    <h1>Owner&rsquo;s review</h1>
                    <p className="page-sub">
                        Book value, headcount, and delivery over the last twelve months.
                    </p>
                </div>
                <div className="headline-figures">
                    <div>
                        <span className="headline-label">Contracted</span>
                        <strong>{usd(revenue.contractedAnnualUsd)}</strong>
                    </div>
                    <div>
                        <span className="headline-label">Trainees</span>
                        <strong>{trainees.total}</strong>
                    </div>
                    <div>
                        <span className="headline-label">Certificates</span>
                        <strong>{delivery.certificatesIssued}</strong>
                    </div>
                </div>
            </header>

            {/* Stated up front, not in a footnote — these are not collected funds. */}
            <div className="basis-note">
                <Info size={18} aria-hidden="true" />
                <div>
                    <strong>These figures are modelled, not booked.</strong>
                    <p>
                        {revenueBasis.caveat} Seats are valued at {usd(revenueBasis.seatPriceUsd)} per employee per
                        annual cycle. Replace with real charges once billing is connected.
                    </p>
                </div>
            </div>

            <ChartPanel
                title="Book value"
                note="Cumulative value of seats sold, at list price"
                height={300}
            >
                <AreaChart data={monthlySeries} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                    <defs>
                        <linearGradient id="valueFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={GOLD} stopOpacity={0.55} />
                            <stop offset="100%" stopColor={GOLD} stopOpacity={0.04} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid stroke={RULE} vertical={false} />
                    <XAxis dataKey="label" {...axis} />
                    <YAxis {...axis} width={64} tickFormatter={(v) => usd(v)} />
                    <Tooltip {...tooltipStyle} formatter={(v) => [usd(v), 'Book value']} />
                    <Area
                        type="monotone"
                        dataKey="cumulativeValueUsd"
                        name="Book value"
                        stroke={GOLD_DEEP}
                        strokeWidth={2}
                        fill="url(#valueFill)"
                    />
                </AreaChart>
            </ChartPanel>

            <div className="chart-grid">
                <ChartPanel title="Trainees" note="Total on the platform, and new each month">
                    <LineChart data={monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={RULE} vertical={false} />
                        <XAxis dataKey="label" {...axis} />
                        <YAxis {...axis} width={38} allowDecimals={false} />
                        <Tooltip {...tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line type="monotone" dataKey="totalTrainees" name="Total" stroke={INK} strokeWidth={2} dot={false} />
                        <Line type="monotone" dataKey="newTrainees" name="New" stroke={GOLD} strokeWidth={2} dot={false} />
                    </LineChart>
                </ChartPanel>

                <ChartPanel title="Certificates issued" note="Delivered training, month by month">
                    <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={RULE} vertical={false} />
                        <XAxis dataKey="label" {...axis} />
                        <YAxis {...axis} width={38} allowDecimals={false} />
                        <Tooltip {...tooltipStyle} cursor={{ fill: 'rgb(9 16 24 / 4%)' }} />
                        <Bar dataKey="certificates" name="Certificates" fill={GOLD} radius={[3, 3, 0, 0]} maxBarSize={38} />
                    </BarChart>
                </ChartPanel>

                <ChartPanel title="Assignments" note="Training assigned each month">
                    <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={RULE} vertical={false} />
                        <XAxis dataKey="label" {...axis} />
                        <YAxis {...axis} width={38} allowDecimals={false} />
                        <Tooltip {...tooltipStyle} cursor={{ fill: 'rgb(9 16 24 / 4%)' }} />
                        <Bar dataKey="assignments" name="Assigned" fill={GREEN} radius={[3, 3, 0, 0]} maxBarSize={38} />
                    </BarChart>
                </ChartPanel>

                <ChartPanel title="Assigned to certified" note="Where training drops off">
                    <BarChart data={funnel} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                        <CartesianGrid stroke={RULE} horizontal={false} />
                        <XAxis type="number" {...axis} allowDecimals={false} />
                        <YAxis type="category" dataKey="stage" {...axis} width={78} />
                        <Tooltip {...tooltipStyle} cursor={{ fill: 'rgb(9 16 24 / 4%)' }} />
                        <Bar dataKey="value" name="People" fill={GOLD_DEEP} radius={[0, 3, 3, 0]} maxBarSize={34} />
                    </BarChart>
                </ChartPanel>

                <ChartPanel title="Who is training" note="Corporate seats against individual signups">
                    <BarChart data={mixData} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                        <CartesianGrid stroke={RULE} horizontal={false} />
                        <XAxis type="number" {...axis} allowDecimals={false} />
                        <YAxis type="category" dataKey="name" {...axis} width={78} />
                        <Tooltip {...tooltipStyle} cursor={{ fill: 'rgb(9 16 24 / 4%)' }} />
                        <Bar dataKey="value" name="Trainees" fill={INK} radius={[0, 3, 3, 0]} maxBarSize={34} />
                    </BarChart>
                </ChartPanel>

                <ChartPanel title="Course completion" note="Certified against assigned, per course">
                    <BarChart data={coursePerformance} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                        <CartesianGrid stroke={RULE} horizontal={false} />
                        <XAxis type="number" {...axis} domain={[0, 100]} unit="%" />
                        <YAxis
                            type="category"
                            dataKey="title"
                            {...axis}
                            width={128}
                            tickFormatter={(v) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)}
                        />
                        <Tooltip {...tooltipStyle} cursor={{ fill: 'rgb(9 16 24 / 4%)' }}
                            formatter={(v) => [`${v}%`, 'Completion']} />
                        <Bar dataKey="completionRate" name="Completion" fill={GREEN} radius={[0, 3, 3, 0]} maxBarSize={30} />
                    </BarChart>
                </ChartPanel>
            </div>

            <section className="panel">
                <div className="panel-head">
                    <h2>Pipeline and headroom</h2>
                    <span className="muted">
                        {organizations.active} active &middot; {organizations.pending} awaiting activation
                    </span>
                </div>
                <div style={{ width: '100%', height: 210 }}>
                    <ResponsiveContainer width="100%" height="100%" minWidth={280} minHeight={210}>
                        <BarChart
                            data={[
                                { stage: 'Contracted', value: revenue.contractedAnnualUsd },
                                { stage: 'Pipeline', value: revenue.pipelineAnnualUsd },
                                { stage: 'Headroom', value: revenue.expansionAnnualUsd },
                            ]}
                            layout="vertical"
                            margin={{ top: 8, right: 20, left: 8, bottom: 0 }}
                        >
                            <CartesianGrid stroke={RULE} horizontal={false} />
                            <XAxis type="number" {...axis} tickFormatter={(v) => usd(v)} />
                            <YAxis type="category" dataKey="stage" {...axis} width={92} />
                            <Tooltip {...tooltipStyle} cursor={{ fill: 'rgb(9 16 24 / 4%)' }}
                                formatter={(v) => [usd(v), 'Modelled annual']} />
                            <Bar dataKey="value" name="Modelled annual" fill={GOLD} radius={[0, 3, 3, 0]} maxBarSize={34} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
                <p className="footnote">
                    Headroom is employees an organization has declared but not bought seats for &mdash;
                    {' '}{revenue.unconvertedSeats} of them today.
                </p>
            </section>
        </div>
    );
}

export default OwnerReviewPage;
