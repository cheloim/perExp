/** CSS mockup components for the Changes page. */
import SymbolicIcon, { type IconName } from "../../components/SymbolicIcon";

/* ─── Encryption Mockup ─────────────────────────────── */

/* ─── Encryption Mockup ─────────────────────────────── */

export function EncryptionMockup() {
  return (
    <div className="bg-gradient-to-br from-purple-500/10 to-blue-500/10 rounded-2xl p-5 border border-purple-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center">
          <SymbolicIcon name="settings" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Datos Encriptados</p>
          <p className="text-xs text-[var(--text-secondary)]">AES-128-CBC</p>
        </div>
        <div className="ml-auto flex items-center gap-1.5 text-xs text-green-500 font-medium">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          Protegido
        </div>
      </div>
      <div className="space-y-2">
        <div className="bg-black/10 rounded-lg p-3">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] text-[var(--text-secondary)] font-mono">full_name</span>
          </div>
          <p className="font-mono text-xs text-[var(--text-secondary)] truncate">
            gAAAAABqZ3hSv0gHxZmNxFADfs_HF_wmK_pYkSqBHGdvZig15w...
          </p>
        </div>
        <div className="bg-black/10 rounded-lg p-3">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] text-[var(--text-secondary)] font-mono">description</span>
          </div>
          <p className="font-mono text-xs text-[var(--text-secondary)] truncate">
            gAAAAABqZ3jJ-1GzGpLcQ3aZhNOdG5EN0V2hRzbqNolmyIfMrp...
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Search Mockup ──────────────────────────────────── */

export function SearchMockup() {
  return (
    <div className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 rounded-2xl p-5 border border-blue-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
          <SymbolicIcon name="chart-bar" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">
            Búsqueda en Datos Encriptados
          </p>
          <p className="text-xs text-[var(--text-secondary)]">Tokens de búsqueda</p>
        </div>
      </div>
      <div className="space-y-3">
        <div className="relative">
          <SymbolicIcon
            name="chart-bar"
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]"
          />
          <div className="w-full bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg pl-9 pr-3 py-2 text-sm text-[var(--text-secondary)]">
            farmacia
          </div>
        </div>
        <div className="space-y-1.5">
          {["FARMACITY", "DR. AHUMADA", "FARMACIA DEL PUEBLO"].map((name) => (
            <div
              key={name}
              className="flex items-center gap-2 bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg px-3 py-2"
            >
              <span className="text-xs text-[var(--text-primary)]">{name}</span>
              <span className="ml-auto text-[10px] text-green-500 font-medium">Match</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Telegram HMAC Mockup ───────────────────────────── */

export function TelegramHMACMockup() {
  return (
    <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 rounded-2xl p-5 border border-green-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-green-500/20 flex items-center justify-center">
          <SymbolicIcon name="telegram" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Verificación HMAC</p>
          <p className="text-xs text-[var(--text-secondary)]">Búsqueda O(1)</p>
        </div>
      </div>
      <div className="space-y-3">
        <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-3">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-6 h-6 rounded-full bg-blue-500/20 flex items-center justify-center">
              <SymbolicIcon name="telegram" size={12} />
            </div>
            <span className="text-xs font-medium text-[var(--text-primary)]">NikoFin Bot</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">gasté 1500 en farmacity</p>
        </div>
        <div className="flex items-center gap-2 px-2">
          <div className="flex-1 h-px bg-[var(--border-color)]" />
          <span className="text-[10px] text-[var(--text-secondary)] font-mono">
            HMAC: 932bc11f...
          </span>
          <div className="flex-1 h-px bg-[var(--border-color)]" />
        </div>
        <div className="bg-[var(--bg-primary)] border border-green-500/30 rounded-lg p-3">
          <div className="flex items-center gap-2">
            <SymbolicIcon name="settings" size={14} />
            <span className="text-xs text-green-500 font-medium">Usuario verificado</span>
            <span className="ml-auto text-[10px] text-[var(--text-secondary)]">0.1ms</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Migration Mockup ───────────────────────────────── */

export function MigrationMockup() {
  return (
    <div className="bg-gradient-to-br from-amber-500/10 to-orange-500/10 rounded-2xl p-5 border border-amber-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
          <SymbolicIcon name="settings" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Migración Segura</p>
          <p className="text-xs text-[var(--text-secondary)]">Dry-run + Verificación</p>
        </div>
      </div>
      <div className="space-y-2">
        {[
          { label: "Backup", status: "✓", color: "text-green-500" },
          { label: "Dry-run", status: "✓ PASS", color: "text-green-500" },
          { label: "Migrar", status: "✓", color: "text-green-500" },
          { label: "Verificar", status: "✓ PASS", color: "text-green-500" },
        ].map((step) => (
          <div
            key={step.label}
            className="flex items-center gap-2 bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg px-3 py-2"
          >
            <span className="text-xs text-[var(--text-primary)]">{step.label}</span>
            <span className={`ml-auto text-xs font-medium ${step.color}`}>{step.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Programados Mockup ────────────────────────────── */

export function ProgramadosMockup() {
  return (
    <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 rounded-2xl p-5 border border-green-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-green-500/20 flex items-center justify-center">
          <SymbolicIcon name="installments" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Programados</p>
          <p className="text-xs text-[var(--text-secondary)]">Cuotas + Recurrentes</p>
        </div>
      </div>
      <div className="space-y-2">
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-2 text-center">
            <p className="text-[10px] text-[var(--text-secondary)]">Este mes</p>
            <p className="text-sm font-bold text-green-500">5</p>
          </div>
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-2 text-center">
            <p className="text-[10px] text-[var(--text-secondary)]">Pendiente</p>
            <p className="text-sm font-bold text-blue-500">$450K</p>
          </div>
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-2 text-center">
            <p className="text-[10px] text-[var(--text-secondary)]">Recurrentes</p>
            <p className="text-sm font-bold text-purple-500">$37K</p>
          </div>
        </div>
        <div className="space-y-1">
          {[
            { icon: "📺", name: "Netflix", amount: "$5,000", color: "bg-purple-500/10" },
            { icon: "📱", name: "iPhone 15", amount: "$173K", color: "bg-blue-500/10" },
            { icon: "💪", name: "Gym", amount: "$8,000", color: "bg-green-500/10" },
          ].map((item) => (
            <div
              key={item.name}
              className={`flex items-center justify-between px-3 py-2 rounded-lg ${item.color}`}
            >
              <span className="text-xs text-[var(--text-primary)]">
                {item.icon} {item.name}
              </span>
              <span className="text-xs font-medium text-[var(--text-primary)]">{item.amount}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Subscriptions Mockup ──────────────────────────── */

export function SubscriptionsMockup() {
  return (
    <div className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 rounded-2xl p-5 border border-purple-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center">
          <SymbolicIcon name="sparkles" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Suscripciones</p>
          <p className="text-xs text-[var(--text-secondary)]">Gestión inteligente</p>
        </div>
      </div>
      <div className="space-y-2">
        {[
          { name: "Netflix", amount: "$5,000", status: "Activo", color: "text-green-500" },
          { name: "Spotify", amount: "$2,500", status: "Activo", color: "text-green-500" },
          { name: "Gym", amount: "$8,000", status: "Pausado", color: "text-amber-500" },
        ].map((sub) => (
          <div
            key={sub.name}
            className="flex items-center justify-between bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg px-3 py-2"
          >
            <span className="text-xs text-[var(--text-primary)]">{sub.name}</span>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[var(--text-primary)]">{sub.amount}</span>
              <span className={`text-[10px] font-medium ${sub.color}`}>{sub.status}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Trend Chart Mockup ────────────────────────────── */

export function TrendChartMockup() {
  return (
    <div className="bg-gradient-to-br from-blue-500/10 to-indigo-500/10 rounded-2xl p-5 border border-blue-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
          <SymbolicIcon name="chart-bar" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Tendencia Mensual</p>
          <p className="text-xs text-[var(--text-secondary)]">Gráfico mejorado</p>
        </div>
      </div>
      <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-4">
        <div className="flex items-end gap-1 h-20">
          {[40, 55, 45, 70, 60, 80].map((h, i) => (
            <div
              key={i}
              className={`flex-1 rounded-t ${
                i === 5 ? "bg-green-500" : i === 4 ? "bg-yellow-500" : "bg-blue-500"
              }`}
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
        <div className="flex justify-between mt-2">
          {["Feb", "Mar", "Abr", "May", "Jun", "Jul"].map((m) => (
            <span key={m} className="text-[10px] text-[var(--text-secondary)]">
              {m}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Email Validation Mockup ───────────────────────── */

export function EmailValidationMockup() {
  return (
    <div className="bg-gradient-to-br from-amber-500/10 to-orange-500/10 rounded-2xl p-5 border border-amber-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
          <SymbolicIcon name="settings" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Validación de Email</p>
          <p className="text-xs text-[var(--text-secondary)]">DNS + Dominios bloqueados</p>
        </div>
      </div>
      <div className="space-y-2">
        <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-3">
          <p className="text-xs text-[var(--text-secondary)] mb-1">Email válido</p>
          <p className="text-xs text-green-500 font-medium">✓ usuario@gmail.com</p>
        </div>
        <div className="bg-[var(--bg-primary)] border border-red-500/30 rounded-lg p-3">
          <p className="text-xs text-[var(--text-secondary)] mb-1">Email inválido</p>
          <p className="text-xs text-red-500 font-medium">✗ test@test.com (dominio bloqueado)</p>
        </div>
      </div>
    </div>
  );
}

/* ─── Mini App Phone Mockup ──────────────────────────── */

export function MiniAppPhoneMockup() {
  return (
    <div className="flex justify-center">
      <div className="w-[280px] bg-[var(--color-base)] rounded-[2rem] border-[3px] border-[var(--border-color)] overflow-hidden shadow-2xl">
        {/* Status bar */}
        <div className="flex items-center justify-between px-4 py-1 text-[10px] text-[var(--text-tertiary)]">
          <span>9:41</span>
          <span>●●●</span>
        </div>

        {/* Telegram bot header */}
        <div className="flex items-center gap-2.5 px-3 py-2 border-b border-[var(--border-color)]">
          <div className="w-7 h-7 rounded-full bg-[var(--color-primary)] flex items-center justify-center text-[var(--color-on-primary)] text-[10px] font-bold">
            N
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[var(--text-primary)] text-xs font-medium truncate">NikoFin</div>
            <div className="text-[9px] text-[var(--gnome-green-5)]">● en línea</div>
          </div>
          <span className="text-[var(--text-tertiary)] text-sm">✕</span>
        </div>

        {/* Mini App content */}
        <div className="p-3 space-y-2.5">
          {/* KPI row */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              {
                label: "Total",
                value: "$128K",
                bg: "var(--color-base-alt)",
                text: "var(--text-primary)",
              },
              {
                label: "Deuda",
                value: "$45K",
                bg: "var(--gnome-red-1)",
                text: "var(--gnome-red-5)",
              },
              {
                label: "vs Mes",
                value: "↓12%",
                bg: "var(--gnome-green-1)",
                text: "var(--gnome-green-5)",
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-lg p-1.5 text-center animate-fade-in-up"
                style={{ backgroundColor: kpi.bg }}
              >
                <div className="text-[8px]" style={{ color: "var(--text-tertiary)" }}>
                  {kpi.label}
                </div>
                <div className="text-[11px] font-bold" style={{ color: kpi.text }}>
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          {/* Category bars */}
          <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg p-2 space-y-1.5">
            {[
              { name: "Alimentación", pct: 75, color: "var(--gnome-green-5)" },
              { name: "Transporte", pct: 45, color: "var(--color-primary)" },
              { name: "Ocio", pct: 25, color: "var(--gnome-yellow-4)" },
            ].map((cat) => (
              <div key={cat.name} className="flex items-center gap-2">
                <span className="text-[8px] text-[var(--text-tertiary)] w-14 truncate">
                  {cat.name}
                </span>
                <div className="flex-1 h-1.5 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full animate-bar-grow"
                    style={{ width: `${cat.pct}%`, backgroundColor: cat.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Recent expenses */}
          <div className="space-y-1">
            {[
              { name: "Work Café Garay", amt: "$8.6K", emoji: "☕", cat: "Café" },
              { name: "Subte", amt: "$1.2K", emoji: "🚇", cat: "Transp." },
              { name: "Netflix", amt: "$5K", emoji: "📺", cat: "Suscr." },
            ].map((exp, i) => (
              <div
                key={exp.name}
                className="flex items-center gap-2 bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg px-2 py-1.5 animate-fade-in-up"
                style={{ animationDelay: `${300 + i * 100}ms` }}
              >
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] flex-shrink-0"
                  style={{ backgroundColor: "var(--color-base-alt)" }}
                >
                  {exp.emoji}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] text-[var(--text-primary)] font-medium truncate">
                    {exp.name}
                  </div>
                  <div className="text-[8px] text-[var(--text-tertiary)]">{exp.cat}</div>
                </div>
                <span className="text-[10px] text-[var(--text-primary)] font-semibold whitespace-nowrap">
                  {exp.amt}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom safe area */}
        <div className="h-5" />
      </div>
    </div>
  );
}

/* ─── Telegram SSO Flow Mockup ──────────────────────── */

export function TelegramSSOFlowMockup() {
  return (
    <div className="bg-gradient-to-br from-blue-500/10 to-green-500/10 rounded-2xl p-5 border border-blue-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
          <SymbolicIcon name="telegram" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">SSO con Telegram</p>
          <p className="text-xs text-[var(--text-secondary)]">Un toque para iniciar sesión</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        {/* Step 1: Chat */}
        <div className="flex-1 text-center">
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-xl p-2.5 mb-2">
            <div className="w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center mx-auto mb-1.5">
              <SymbolicIcon name="telegram" size={14} />
            </div>
            <p className="text-[10px] text-[var(--text-primary)] font-medium">NikoFin Bot</p>
            <div className="bg-blue-500/10 rounded px-1.5 py-0.5 mt-1.5">
              <p className="text-[8px] text-[var(--text-secondary)]">📱 Abrir Oikonomia</p>
            </div>
          </div>
          <p className="text-[9px] text-[var(--text-tertiary)]">Chat</p>
        </div>

        {/* Arrow 1 */}
        <div className="flex flex-col items-center gap-0.5 animate-pulse-travel">
          <div className="w-6 h-px bg-blue-400" />
          <span className="text-[10px] text-blue-400">→</span>
        </div>

        {/* Step 2: App */}
        <div className="flex-1 text-center">
          <div className="bg-[var(--bg-primary)] border border-green-500/30 rounded-xl p-2.5 mb-2">
            <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center mx-auto mb-1.5">
              <SymbolicIcon name="settings" size={14} />
            </div>
            <p className="text-[10px] text-green-500 font-medium">Oikonomia</p>
            <div className="bg-green-500/10 rounded px-1.5 py-0.5 mt-1.5">
              <p className="text-[8px] text-green-500">✓ Sesión iniciada</p>
            </div>
          </div>
          <p className="text-[9px] text-[var(--text-tertiary)]">App</p>
        </div>

        {/* Arrow 2 */}
        <div
          className="flex flex-col items-center gap-0.5 animate-pulse-travel"
          style={{ animationDelay: "0.5s" }}
        >
          <div className="w-6 h-px bg-green-400" />
          <span className="text-[10px] text-green-400">→</span>
        </div>

        {/* Step 3: User */}
        <div className="flex-1 text-center">
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-xl p-2.5 mb-2">
            <div className="w-8 h-8 rounded-full bg-purple-500/20 flex items-center justify-center mx-auto mb-1.5 text-[10px]">
              👤
            </div>
            <p className="text-[10px] text-[var(--text-primary)] font-medium">Marcelo</p>
            <div className="bg-purple-500/10 rounded px-1.5 py-0.5 mt-1.5">
              <p className="text-[8px] text-purple-500">Vinculado ✓</p>
            </div>
          </div>
          <p className="text-[9px] text-[var(--text-tertiary)]">Cuenta</p>
        </div>
      </div>
    </div>
  );
}

/* ─── Card Detection Mockup ──────────────────────────── */

export function CardDetectionMockup() {
  return (
    <div className="bg-gradient-to-br from-amber-500/10 to-orange-500/10 rounded-2xl p-5 border border-amber-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
          <SymbolicIcon name="list" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Detección Mejorada</p>
          <p className="text-xs text-[var(--text-secondary)]">Accent-insensitive + fuzzy</p>
        </div>
      </div>

      <div className="space-y-2">
        {/* Bank notification */}
        <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-2.5">
          <p className="text-[10px] text-[var(--text-secondary)] mb-1">Notificación bancaria:</p>
          <p className="text-xs text-[var(--text-primary)] font-mono">
            "Tarjeta Santander Visa Débito terminada en 3001..."
          </p>
        </div>

        {/* Matching process */}
        <div className="flex items-center gap-2 px-2">
          <div className="flex-1 h-px bg-[var(--border-color)]" />
          <span className="text-[9px] text-[var(--text-secondary)] font-mono animate-blink">
            accent + fuzzy match
          </span>
          <div className="flex-1 h-px bg-[var(--border-color)]" />
        </div>

        {/* Matched card */}
        <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-2.5 flex items-center gap-2">
          <span className="text-green-500 text-sm">✓</span>
          <div>
            <p className="text-xs text-green-600 dark:text-green-400 font-medium">
              Santander Visa Debito
            </p>
            <p className="text-[9px] text-[var(--text-secondary)]">Débito • Terminada en 3001</p>
          </div>
          <span className="ml-auto text-[9px] text-green-500">0.1ms</span>
        </div>
      </div>
    </div>
  );
}

/* ─── Bot Report Mockup ────────────────────────────── */

export function BotReportMockup() {
  return (
    <div className="bg-gradient-to-br from-blue-500/10 to-cyan-500/10 rounded-2xl p-5 border border-blue-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
          <span className="text-lg">🤖</span>
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">
            Reportes Inline del Bot
          </p>
          <p className="text-xs text-[var(--text-secondary)]">Telegram Bot</p>
        </div>
      </div>

      <div className="space-y-2.5">
        {/* User message */}
        <div className="flex justify-end">
          <div className="bg-blue-500/20 rounded-2xl rounded-br-md px-3 py-2 max-w-[80%] animate-fade-in-up">
            <p className="text-xs text-[var(--text-primary)]">/presupuesto</p>
          </div>
        </div>

        {/* Bot response */}
        <div className="flex justify-start">
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-2xl rounded-bl-md px-3 py-2.5 max-w-[85%] animate-fade-in-up delay-200">
            <div className="flex items-center gap-1.5 mb-2">
              <div className="w-5 h-5 rounded-full bg-blue-500 flex items-center justify-center text-white text-[8px] font-bold">
                N
              </div>
              <span className="text-[10px] font-medium text-[var(--text-primary)]">NikoFin</span>
            </div>
            <div className="space-y-1.5">
              <p className="text-[10px] text-[var(--text-secondary)]">
                📊 Presupuesto — Septiembre 2026
              </p>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-green-500 rounded-full animate-bar-grow"
                    style={{ width: "45%" }}
                  />
                </div>
                <span className="text-[9px] text-green-500 font-medium">45%</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500 rounded-full animate-bar-grow delay-100"
                    style={{ width: "72%" }}
                  />
                </div>
                <span className="text-[9px] text-blue-500 font-medium">72%</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 rounded-full animate-bar-grow delay-200"
                    style={{ width: "28%" }}
                  />
                </div>
                <span className="text-[9px] text-amber-500 font-medium">28%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Expense Edit Mockup ───────────────────────────── */

export function ExpenseEditMockup() {
  return (
    <div className="bg-gradient-to-br from-green-500/10 to-emerald-500/10 rounded-2xl p-5 border border-green-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-green-500/20 flex items-center justify-center">
          <span className="text-lg">✏️</span>
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">
            Edición de Gastos (48h)
          </p>
          <p className="text-xs text-[var(--text-secondary)]">Comando /editar</p>
        </div>
      </div>

      <div className="space-y-2.5">
        {/* User edit command */}
        <div className="flex justify-end">
          <div className="bg-green-500/20 rounded-2xl rounded-br-md px-3 py-2 max-w-[80%] animate-fade-in-up">
            <p className="text-xs text-[var(--text-primary)]">/editar</p>
          </div>
        </div>

        {/* Bot response with diff */}
        <div className="flex justify-start">
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-2xl rounded-bl-md px-3 py-2.5 max-w-[85%] animate-fade-in-up delay-200">
            <p className="text-[10px] text-[var(--text-secondary)] mb-1.5">📝 Editar gasto #142</p>
            <div className="space-y-1">
              <div className="flex items-center gap-2 bg-[var(--color-base-alt)] rounded px-2 py-1">
                <span className="text-[9px] text-[var(--text-tertiary)] w-12">Monto</span>
                <span className="text-[9px] text-red-500 line-through">$5,999</span>
                <span className="text-[9px] text-green-500 font-medium">→ $4,500</span>
              </div>
              <div className="flex items-center gap-2 bg-[var(--color-base-alt)] rounded px-2 py-1">
                <span className="text-[9px] text-[var(--text-tertiary)] w-12">Categoría</span>
                <span className="text-[9px] text-red-500 line-through">Almacén</span>
                <span className="text-[9px] text-green-500 font-medium">→ Supermercado</span>
              </div>
            </div>
            <div className="mt-2 flex gap-1.5">
              <span className="text-[8px] bg-green-500/20 text-green-500 px-2 py-0.5 rounded-full animate-count-up delay-300">
                ✓ Confirmado
              </span>
              <span className="text-[8px] bg-[var(--color-base-alt)] text-[var(--text-secondary)] px-2 py-0.5 rounded-full">
                Auditoría registrada
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Report Image Mockup ───────────────────────────── */

export function ReportImageMockup() {
  return (
    <div className="bg-gradient-to-br from-amber-500/10 to-orange-500/10 rounded-2xl p-5 border border-amber-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
          <span className="text-lg">📸</span>
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Imágenes de Reportes</p>
          <p className="text-xs text-[var(--text-secondary)]">PNG renderizado con Playwright</p>
        </div>
      </div>

      <div className="space-y-2.5">
        {/* Generating animation */}
        <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-xl p-3">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-5 h-5 rounded bg-amber-500/20 flex items-center justify-center animate-spin">
              <span className="text-[8px]">⚙️</span>
            </div>
            <span className="text-[10px] text-[var(--text-secondary)]">Generando imagen...</span>
          </div>
          <div className="h-1.5 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full animate-bar-grow"
              style={{ width: "78%" }}
            />
          </div>
        </div>

        {/* Result preview */}
        <div className="bg-[var(--bg-primary)] border border-amber-500/30 rounded-xl p-2.5 animate-fade-in-up delay-300">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-green-500 text-sm">✓</span>
            <span className="text-[10px] text-green-500 font-medium">Imagen generada</span>
            <span className="ml-auto text-[9px] text-[var(--text-secondary)]">2.3s</span>
          </div>
          {/* Mini chart preview */}
          <div className="flex items-end gap-0.5 h-8">
            {[30, 50, 40, 65, 55, 80, 70].map((h, i) => (
              <div
                key={i}
                className={`flex-1 rounded-t animate-fade-in-up ${
                  i === 6 ? "bg-amber-500" : "bg-amber-500/30"
                }`}
                style={{ height: `${h}%`, animationDelay: `${400 + i * 60}ms` }}
              />
            ))}
          </div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-[8px] text-[var(--text-secondary)]">
              Budget Status — Septiembre 2026
            </span>
            <span className="text-[8px] text-amber-500">📤 Enviar</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Quick View Loading Mockup ─────────────────────── */

export function QuickViewLoadingMockup() {
  return (
    <div className="flex justify-center">
      <div className="w-[280px] bg-[var(--color-base)] rounded-[2rem] border-[3px] border-[var(--border-color)] overflow-hidden shadow-2xl">
        {/* Status bar */}
        <div className="flex items-center justify-between px-4 py-1 text-[10px] text-[var(--text-tertiary)]">
          <span>9:41</span>
          <span>●●●</span>
        </div>

        {/* Telegram bot header */}
        <div className="flex items-center gap-2.5 px-3 py-2 border-b border-[var(--border-color)]">
          <div className="w-7 h-7 rounded-full bg-[var(--color-primary)] flex items-center justify-center text-[var(--color-on-primary)] text-[10px] font-bold">
            N
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[var(--text-primary)] text-xs font-medium truncate">NikoFin</div>
            <div className="text-[9px] text-[var(--gnome-green-5)]">● en línea</div>
          </div>
        </div>

        {/* Loading → reveal animation */}
        <div className="p-3 space-y-2">
          {/* Skeleton → content transition */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              {
                label: "Total",
                value: "$128K",
                bg: "var(--color-base-alt)",
                text: "var(--text-primary)",
                delay: "0ms",
              },
              {
                label: "Deuda",
                value: "$45K",
                bg: "var(--gnome-red-1)",
                text: "var(--gnome-red-5)",
                delay: "100ms",
              },
              {
                label: "vs Mes",
                value: "↓12%",
                bg: "var(--gnome-green-1)",
                text: "var(--gnome-green-5)",
                delay: "200ms",
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-lg p-1.5 text-center animate-fade-in-up"
                style={{ backgroundColor: kpi.bg, animationDelay: kpi.delay }}
              >
                <div className="text-[8px]" style={{ color: "var(--text-tertiary)" }}>
                  {kpi.label}
                </div>
                <div className="text-[11px] font-bold" style={{ color: kpi.text }}>
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          {/* Loading spinner → categories */}
          <div className="bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg p-2 animate-fade-in-up delay-300">
            <div className="flex items-center gap-1.5 mb-1.5">
              <span className="text-[8px]">📊</span>
              <span className="text-[8px] text-[var(--text-tertiary)]">Top categorías</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[8px] text-[var(--text-tertiary)] w-14 truncate">
                Alimentación
              </span>
              <div className="flex-1 h-1.5 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--gnome-green-5)] rounded-full animate-bar-grow delay-400"
                  style={{ width: "75%" }}
                />
              </div>
            </div>
          </div>

          {/* Recent expenses with stagger */}
          {[
            { name: "Work Café", amt: "$8.6K", emoji: "☕", delay: "400ms" },
            { name: "Subte", amt: "$1.2K", emoji: "🚇", delay: "500ms" },
            { name: "Netflix", amt: "$5K", emoji: "📺", delay: "600ms" },
          ].map((exp) => (
            <div
              key={exp.name}
              className="flex items-center gap-2 bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg px-2 py-1.5 animate-fade-in-up"
              style={{ animationDelay: exp.delay }}
            >
              <span className="text-[10px]">{exp.emoji}</span>
              <span className="text-[9px] text-[var(--text-primary)] flex-1 truncate">
                {exp.name}
              </span>
              <span className="text-[9px] text-[var(--text-primary)] font-semibold">{exp.amt}</span>
            </div>
          ))}
        </div>

        <div className="h-5" />
      </div>
    </div>
  );
}

/* ─── Currency Toggle Mockup ────────────────────────── */

export function CurrencyToggleMockup() {
  return (
    <div className="bg-gradient-to-br from-green-500/10 to-teal-500/10 rounded-2xl p-5 border border-green-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-green-500/20 flex items-center justify-center">
          <span className="text-lg">💱</span>
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Soporte Multi-Moneda</p>
          <p className="text-xs text-[var(--text-secondary)]">ARS y USD separados</p>
        </div>
      </div>

      <div className="space-y-2.5">
        {/* Currency toggle */}
        <div className="flex items-center justify-center gap-2">
          <span className="text-xs font-medium text-green-500 bg-green-500/10 px-3 py-1 rounded-full animate-fade-in-up">
            🇦🇷 ARS
          </span>
          <span className="text-[10px] text-[var(--text-tertiary)]">|</span>
          <span className="text-xs text-[var(--text-secondary)] bg-[var(--color-base-alt)] px-3 py-1 rounded-full animate-fade-in-up delay-100">
            🇺🇸 USD
          </span>
        </div>

        {/* Totals */}
        <div className="grid grid-cols-2 gap-2">
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-2.5 text-center animate-fade-in-up delay-200">
            <p className="text-[9px] text-[var(--text-tertiary)]">Este mes (ARS)</p>
            <p className="text-sm font-bold text-[var(--text-primary)]">$285,400</p>
          </div>
          <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg p-2.5 text-center animate-fade-in-up delay-300">
            <p className="text-[9px] text-[var(--text-tertiary)]">Este mes (USD)</p>
            <p className="text-sm font-bold text-[var(--text-primary)]">$312</p>
          </div>
        </div>

        {/* Example items */}
        <div className="space-y-1">
          {[
            { name: "Supermercado", amt: "$45,200", flag: "🇦🇷" },
            { name: "Netflix", amt: "$15.99", flag: "🇺🇸" },
            { name: "Spotify", amt: "$5.99", flag: "🇺🇸" },
          ].map((item, i) => (
            <div
              key={item.name}
              className="flex items-center justify-between bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg px-3 py-1.5 animate-fade-in-up"
              style={{ animationDelay: `${400 + i * 80}ms` }}
            >
              <span className="text-[10px] text-[var(--text-primary)]">
                {item.flag} {item.name}
              </span>
              <span className="text-[10px] font-medium text-[var(--text-primary)]">{item.amt}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Notification Slide Mockup ─────────────────────── */

export function NotificationSlideMockup() {
  return (
    <div className="bg-gradient-to-br from-amber-500/10 to-yellow-500/10 rounded-2xl p-5 border border-amber-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
          <span className="text-lg">🔔</span>
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Cuotas y Suscripciones</p>
          <p className="text-xs text-[var(--text-secondary)]">Avisos antes del vencimiento</p>
        </div>
      </div>

      <div className="space-y-2.5">
        {/* Notification slide-in 1 */}
        <div className="bg-[var(--bg-primary)] border border-amber-500/30 rounded-xl px-3 py-2.5 animate-slide-in">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-sm">⏰</span>
            <span className="text-[10px] font-medium text-amber-500">Vence mañana</span>
            <span className="ml-auto text-[9px] text-[var(--text-tertiary)]">Hace 2h</span>
          </div>
          <p className="text-[10px] text-[var(--text-primary)]">📱 Cuota 3/6 iPhone 15 — $43,333</p>
          <p className="text-[9px] text-[var(--text-secondary)] mt-0.5">Tarjeta Santander Visa</p>
        </div>

        {/* Notification slide-in 2 */}
        <div className="bg-[var(--bg-primary)] border border-green-500/30 rounded-xl px-3 py-2.5 animate-slide-in delay-200">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-sm">✅</span>
            <span className="text-[10px] font-medium text-green-500">Cuota registrada</span>
            <span className="ml-auto text-[9px] text-[var(--text-tertiary)]">Hoy 10:30</span>
          </div>
          <p className="text-[10px] text-[var(--text-primary)]">📺 Netflix — $5,000</p>
          <p className="text-[9px] text-[var(--text-secondary)] mt-0.5">
            Débito automático confirmado
          </p>
        </div>

        {/* Notification slide-in 3 */}
        <div className="bg-[var(--bg-primary)] border border-amber-500/30 rounded-xl px-3 py-2.5 animate-slide-in delay-400">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-sm">🔔</span>
            <span className="text-[10px] font-medium text-amber-500">Próximo vencimiento</span>
            <span className="ml-auto text-[9px] text-[var(--text-tertiary)]">En 3 días</span>
          </div>
          <p className="text-[10px] text-[var(--text-primary)]">💪 Gym — $8,000</p>
          <p className="text-[9px] text-[var(--text-secondary)] mt-0.5">Canal: Telegram + in-app</p>
        </div>
      </div>
    </div>
  );
}

/* ─── Tags System Mockup ─────────────────────────────── */

export function TagsSystemMockup() {
  const cats = [
    { name: "Alimentos", color: "#e01b24" },
    { name: "Transporte", color: "#3584e4" },
    { name: "Nafta", color: "#3584e4", prefix: "└ " },
    { name: "Salud", color: "#26a269" },
  ];

  return (
    <div className="rounded-xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)]">
      <div className="px-4 pt-4 pb-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">Clasificación</h3>
        <div className="h-7 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center px-2 mb-3">
          <span className="text-[10px] text-[var(--text-tertiary)]">🔍 Buscar…</span>
        </div>
        <div className="flex gap-1 mb-2">
          {["Categorías", "Cuentas", "Etiquetas"].map((tab, i) => (
            <span
              key={tab}
              className={`px-3 py-1 rounded-full text-[10px] font-medium ${
                i === 0
                  ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                  : "bg-[var(--bg-secondary)] text-[var(--text-secondary)]"
              }`}
            >
              {tab}
            </span>
          ))}
        </div>
      </div>
      <div className="px-4 pb-4 flex flex-wrap gap-1.5">
        {cats.map((c, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px]"
            style={{ backgroundColor: c.color + "1F", color: "var(--text-primary)" }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: c.color }} />
            {c.prefix}
            {c.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ─── Expense Table Cuenta Column Mockup ──────────────── */

export function ExpenseTableCuentaMockup() {
  const rows = [
    {
      desc: "Supermercado Coto",
      cat: "Alimentos",
      catColor: "#e01b24",
      cuenta: "Galicia Visa",
      cuentaColor: "#f5c211",
      amount: "$15.200",
      income: false,
    },
    {
      desc: "Sueldo septiembre",
      cat: "Ingresos",
      catColor: "#26a269",
      cuenta: "Caja Ahorro",
      cuentaColor: "#33d17a",
      amount: "$350.000",
      income: true,
    },
    {
      desc: "Nafta YPF",
      cat: "Nafta",
      catColor: "#3584e4",
      cuenta: null,
      cuentaColor: null,
      amount: "$8.500",
      income: false,
    },
  ];

  return (
    <div className="rounded-xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)]">
      <div className="grid grid-cols-[1fr_90px_90px_80px] gap-2 px-3 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border-color)]">
        {["Descripción", "Categoría", "Cuenta", "Monto"].map((h) => (
          <span key={h} className="text-[9px] font-semibold text-[var(--text-tertiary)] uppercase">
            {h}
          </span>
        ))}
      </div>
      {rows.map((r, i) => (
        <div
          key={i}
          className="grid grid-cols-[1fr_90px_90px_80px] gap-2 items-center px-3 py-2 border-b border-[var(--border-color)] last:border-0"
        >
          <span className="text-[10px] text-[var(--text-primary)] truncate">{r.desc}</span>
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] max-w-fit"
            style={{ backgroundColor: r.catColor + "1F", color: "var(--text-primary)" }}
          >
            <span className="w-1 h-1 rounded-full" style={{ backgroundColor: r.catColor }} />
            <span className="truncate">{r.cat}</span>
          </span>
          {r.cuenta ? (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] max-w-fit"
              style={{ backgroundColor: r.cuentaColor + "1F", color: "var(--text-primary)" }}
            >
              <span className="w-1 h-1 rounded-full" style={{ backgroundColor: r.cuentaColor }} />
              <span className="truncate">{r.cuenta}</span>
            </span>
          ) : (
            <span className="text-[9px] text-[var(--text-tertiary)]">—</span>
          )}
          <span
            className={`text-[10px] font-semibold text-right ${r.income ? "text-green-500" : "text-[var(--text-primary)]"}`}
          >
            {r.amount}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ─── Expense Modal Cuenta/Etiquetas Mockup ───────────── */

export function ExpenseModalCuentaMockup() {
  return (
    <div className="rounded-xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)] max-w-[240px]">
      <div className="px-3 py-2 border-b border-[var(--border-color)]">
        <span className="text-[10px] font-semibold text-[var(--text-primary)]">Nuevo gasto</span>
      </div>
      <div className="p-3 space-y-2.5">
        <div>
          <span className="text-[9px] font-medium text-[var(--text-tertiary)] block mb-1">
            Cuenta
          </span>
          <div className="flex gap-1">
            {[
              { name: "Galicia Visa", color: "#f5c211", selected: true },
              { name: "Efectivo", color: "#33d17a", selected: false },
            ].map((t) => (
              <span
                key={t.name}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-medium ${
                  t.selected
                    ? "text-white"
                    : "border border-[var(--border-color)] text-[var(--text-secondary)]"
                }`}
                style={t.selected ? { backgroundColor: t.color } : undefined}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: t.selected ? "#fff" : t.color }}
                />
                {t.name}
              </span>
            ))}
          </div>
        </div>
        <div>
          <span className="text-[9px] font-medium text-[var(--text-tertiary)] block mb-1">
            Etiquetas
          </span>
          <div className="flex gap-1 mb-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] text-white bg-[#9141ac]">
              vacaciones ✕
            </span>
          </div>
          <div className="h-6 rounded-md border border-[var(--border-color)] flex items-center px-2">
            <span className="text-[9px] text-[var(--text-tertiary)]">Buscar o crear etiqueta…</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Dashboard Enriched Donut Mockup ─────────────────── */

export function DashboardEnrichedMockup() {
  const items = [
    { name: "Galicia Visa", color: "#f5c211", amount: "$120.000" },
    { name: "Efectivo", color: "#33d17a", amount: "$95.000" },
    { name: "MercadoPago", color: "#3584e4", amount: "$45.000" },
  ];

  return (
    <div className="rounded-xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)] p-3">
      <span className="text-[10px] font-semibold text-[var(--text-primary)] block mb-2">
        Gastos por Cuenta
      </span>
      <div className="flex items-center gap-3">
        <div className="relative w-20 h-20 flex-shrink-0">
          <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="none"
              stroke="#f5c211"
              strokeWidth="4"
              strokeDasharray="40 60"
            />
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="none"
              stroke="#33d17a"
              strokeWidth="4"
              strokeDasharray="30 70"
              strokeDashoffset="-40"
            />
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="none"
              stroke="#3584e4"
              strokeWidth="4"
              strokeDasharray="15 85"
              strokeDashoffset="-70"
            />
            <circle cx="18" cy="18" r="10" fill="var(--bg-primary)" />
          </svg>
        </div>
        <div className="flex-1 space-y-1.5">
          {items.map((t) => (
            <div key={t.name} className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: t.color }} />
              <span className="text-[9px] text-[var(--text-primary)] flex-1">{t.name}</span>
              <span className="text-[9px] text-[var(--text-tertiary)]">{t.amount}</span>
              <svg width="36" height="8" className="flex-shrink-0 opacity-50">
                <polyline
                  points="0,6 8,3 16,5 24,2 36,4"
                  fill="none"
                  stroke={t.color}
                  strokeWidth="1"
                />
              </svg>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-1 border-t border-[var(--border-color)]">
            <span className="w-2 h-2 rounded-full bg-[var(--text-tertiary)]" />
            <span className="text-[9px] font-semibold text-[var(--text-primary)] flex-1">
              Total
            </span>
            <span className="text-[9px] font-bold text-[var(--text-primary)]">$260.000</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Cuotas KPI Mockup ───────────────────────────────── */

export function CuotasKPIMockup() {
  const bars = [35, 50, 75, 100, 60, 40, 30];
  const months = ["Jul", "Ago", "Sep", "Oct", "Nov", "Dic", "Ene"];

  return (
    <div className="rounded-xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)] p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-semibold text-[var(--text-primary)]">
          Carga de Cuotas
        </span>
        <div className="text-right">
          <span className="text-[11px] font-bold text-[var(--text-primary)]">$45.000</span>
          <span className="text-[9px] text-[var(--text-tertiary)] ml-1">3 cuotas</span>
        </div>
      </div>
      <div className="flex items-end gap-1 h-12">
        {bars.map((h, i) => (
          <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
            <div
              className="w-full rounded-t-sm"
              style={{
                height: `${h}%`,
                backgroundColor: "var(--color-primary)",
                opacity: i < 3 ? 0.3 : i === 3 ? 1 : 0.6,
              }}
            />
            <span className="text-[7px] text-[var(--text-tertiary)]">{months[i]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Voice and Receipt Capture Mockup ───────────────── */

export function VoiceCaptureMockup() {
  const receipt = [
    ["Monto", "$12.400"],
    ["Fecha", "Hoy"],
    ["Comercio", "Supermercado"],
    ["Moneda", "ARS"],
  ];

  return (
    <div className="bg-gradient-to-br from-blue-500/10 to-purple-500/10 rounded-2xl p-5 border border-blue-500/20">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
          <SymbolicIcon name="sparkles" size={20} />
        </div>
        <div>
          <p className="font-semibold text-sm text-[var(--text-primary)]">Captura por voz y foto</p>
          <p className="text-xs text-[var(--text-secondary)]">
            Dictá o escaneá. El gasto se completa solo.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <div className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-xl p-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-red-500/15 flex items-center justify-center">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
            </div>
            <div className="flex items-end gap-0.5 h-5 flex-1">
              {[6, 10, 16, 9, 18, 12, 7, 14, 10, 5].map((height, i) => (
                <span
                  key={i}
                  className="w-1 rounded-full bg-blue-500/70"
                  style={{ height: `${height}px` }}
                />
              ))}
            </div>
            <span className="text-[10px] font-mono text-[var(--text-tertiary)]">0:07</span>
          </div>
          <p className="text-[10px] text-[var(--text-secondary)] mt-2">
            “Gasté 12.400 en el supermercado con la Visa”
          </p>
        </div>

        <div className="bg-[var(--bg-primary)] border border-green-500/30 rounded-xl p-3">
          <div className="flex items-start gap-3">
            <div className="w-12 h-14 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] flex flex-col items-center justify-center gap-1 flex-shrink-0">
              <SymbolicIcon name="upload" size={14} />
              <span className="text-[7px] text-[var(--text-tertiary)]">TICKET</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <SymbolicIcon name="check" size={12} className="text-green-500" />
                <span className="text-[10px] font-medium text-green-500">Comprobante leído</span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2">
                {receipt.map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[8px] text-[var(--text-tertiary)]">{label}</p>
                    <p className="text-[10px] text-[var(--text-primary)]">{value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Assistant Revamp Mockup ─────────────────────────── */

export function AssistantRevampMockup() {
  const periods = ["3 meses", "6 meses", "12 meses"];

  return (
    <div className="rounded-2xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)]">
      <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center gap-2">
        <SymbolicIcon name="bot" size={16} />
        <span className="text-xs font-semibold text-[var(--text-primary)]">Asistente</span>
        <span className="ml-auto text-[9px] text-[var(--text-tertiary)]">Limpiar</span>
      </div>
      <div className="p-4 space-y-3">
        <div className="flex gap-1">
          {periods.map((period, i) => (
            <span
              key={period}
              className={`px-2.5 py-1 rounded-full text-[9px] font-medium ${
                i === periods.length - 1
                  ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                  : "bg-[var(--bg-secondary)] text-[var(--text-secondary)]"
              }`}
            >
              {period}
            </span>
          ))}
        </div>
        <div className="flex justify-end">
          <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-[var(--color-primary)] px-3 py-2 text-[10px] text-[var(--color-on-primary)]">
            ¿En qué gasté más este año?
          </div>
        </div>
        <div className="max-w-[90%] rounded-2xl rounded-bl-sm bg-[var(--bg-secondary)] px-3 py-2 space-y-1.5">
          <p className="text-[10px] text-[var(--text-primary)]">
            Tu mayor gasto fue{" "}
            <strong className="text-[var(--color-primary-strong)]">Supermercado</strong> con{" "}
            <strong className="text-green-500">$480.000</strong> en 12 meses.
          </p>
          <div className="h-1.5 rounded-full bg-[var(--border-color)] overflow-hidden">
            <div className="h-full w-[68%] rounded-full bg-[var(--color-primary)]" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["Comparar con el año pasado", "Ver por mes"].map((suggestion) => (
            <span
              key={suggestion}
              className="px-2 py-1 rounded-full border border-[var(--color-primary)]/30 text-[9px] text-[var(--color-primary-strong)]"
            >
              {suggestion} →
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Notifications Sidebar Mockup ────────────────────── */

export function NotificationsSidebarMockup() {
  const items = [
    {
      title: "Presupuesto de Alimentos",
      body: "Vas 82% del límite mensual. Te quedan $18.000 para los próximos 9 días.",
      tone: "amber",
    },
    {
      title: "Cuota 3/6 próxima",
      body: "El 5 de noviembre vence la cuota de $43.333 de tu Visa.",
      tone: "blue",
    },
  ];
  const navigation: { icon: IconName; label: string }[] = [
    { icon: "home", label: "Inicio" },
    { icon: "chart-bar", label: "Dashboard" },
    { icon: "bell", label: "Notificaciones" },
    { icon: "wallet", label: "Gastos" },
  ];

  return (
    <div className="rounded-2xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)] flex">
      <div className="w-28 border-r border-[var(--border-color)] p-3 space-y-1.5 bg-[var(--bg-secondary)]/40">
        {navigation.map((item) => (
          <div
            key={item.label}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] ${
              item.label === "Notificaciones"
                ? "bg-[var(--color-primary)]/10 text-[var(--color-primary-strong)] font-medium"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <SymbolicIcon name={item.icon} size={11} />
            <span className="truncate">{item.label}</span>
          </div>
        ))}
      </div>
      <div className="flex-1 p-3 space-y-2">
        {items.map((notification) => (
          <div
            key={notification.title}
            className={`rounded-xl border border-[var(--border-color)] border-l-2 p-2.5 ${
              notification.tone === "amber" ? "border-l-amber-500" : "border-l-blue-500"
            }`}
          >
            <div className="flex items-start gap-2">
              <span
                className={`mt-0.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                  notification.tone === "amber" ? "bg-amber-500" : "bg-blue-500"
                }`}
              />
              <div className="min-w-0">
                <p className="text-[9px] font-semibold text-[var(--text-primary)]">
                  {notification.title}
                </p>
                <p className="text-[8px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  {notification.body}
                </p>
              </div>
              <SymbolicIcon
                name="trash"
                size={10}
                className="text-[var(--text-tertiary)] flex-shrink-0"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Expenses Search and Bulk Mockup ─────────────────── */

export function ExpensesSearchBulkMockup() {
  const rows = [
    { description: "Supermercado Coto", amount: "$12.400", selected: true },
    { description: "Farmacity", amount: "$4.800", selected: true },
    { description: "Nafta Shell", amount: "$18.000", selected: false },
  ];

  return (
    <div className="rounded-2xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)] p-3">
      <div className="flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 px-2.5 py-1.5">
        <SymbolicIcon name="search" size={12} className="text-[var(--text-tertiary)]" />
        <span className="text-[10px] text-[var(--text-secondary)] flex-1">super</span>
        <span className="text-[8px] text-[var(--text-tertiary)]">2 resultados</span>
        <span className="text-[10px] text-[var(--text-tertiary)]">×</span>
      </div>
      <div className="mt-2 space-y-1">
        {rows.map((row) => (
          <div
            key={row.description}
            className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${
              row.selected ? "bg-[var(--color-primary)]/10" : ""
            }`}
          >
            <span
              className={`w-3 h-3 rounded border flex items-center justify-center ${
                row.selected
                  ? "bg-[var(--color-primary)] border-[var(--color-primary)]"
                  : "border-[var(--border-color)]"
              }`}
            >
              {row.selected && <SymbolicIcon name="check" size={8} className="text-white" />}
            </span>
            <span className="text-[9px] text-[var(--text-primary)] flex-1">{row.description}</span>
            <span className="text-[9px] text-[var(--text-secondary)]">{row.amount}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 rounded-xl bg-[var(--text-primary)] px-3 py-2 text-[var(--bg-primary)]">
        <span className="text-[9px] font-medium flex-1">2 gastos seleccionados</span>
        {["Categoría", "Etiqueta", "Exportar"].map((action) => (
          <span key={action} className="text-[8px] opacity-80">
            {action}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ─── Budget and Dashboard Mockup ─────────────────────── */

export function BudgetDashboardMockup() {
  return (
    <div className="rounded-2xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)] p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[9px] text-[var(--text-tertiary)]">Presupuesto · Alimentos</p>
          <p className="text-[13px] font-bold text-[var(--text-primary)]">
            $68.000{" "}
            <span className="text-[9px] font-normal text-[var(--text-tertiary)]">de $100.000</span>
          </p>
        </div>
        <span className="rounded-full bg-green-500/10 px-2 py-0.5 text-[8px] font-medium text-green-500">
          En ritmo
        </span>
      </div>
      <div className="h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
        <div className="h-full w-[68%] rounded-full bg-[var(--color-primary)]" />
      </div>
      <div className="flex items-center gap-2 text-[8px] text-[var(--text-tertiary)]">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-primary)]" />
        <span>Ritmo diario: $2.200</span>
        <span className="ml-auto">Ideal hoy: $2.900</span>
      </div>
      <div className="grid grid-cols-2 gap-2 pt-1">
        <div className="rounded-lg bg-[var(--bg-secondary)]/50 p-2">
          <p className="text-[8px] text-[var(--text-tertiary)]">MTD vs mismo día</p>
          <p className="text-[11px] font-bold text-green-500">−12%</p>
        </div>
        <div className="rounded-lg bg-[var(--bg-secondary)]/50 p-2">
          <p className="text-[8px] text-[var(--text-tertiary)]">Proyección de cierre</p>
          <p className="text-[11px] font-bold text-[var(--text-primary)]">$96.400</p>
        </div>
      </div>
    </div>
  );
}

/* ─── Mini App and Accessibility Mockup ───────────────── */

export function MiniAppA11yMockup() {
  const groups = [
    { label: "Necesidades", pct: 72, color: "#3584e4" },
    { label: "Gustos", pct: 48, color: "#e5a50a" },
    { label: "Ahorro", pct: 90, color: "#2ec27e" },
  ];
  const checks: { icon: IconName; label: string }[] = [
    { icon: "sun", label: "Tema claro y oscuro" },
    { icon: "eye", label: "Contraste AA" },
    { icon: "check", label: "Foco y teclado" },
  ];

  return (
    <div className="rounded-2xl overflow-hidden border border-[var(--border-color)] bg-[var(--bg-primary)] p-4 flex items-center justify-center gap-5">
      <div className="w-32 rounded-[1.4rem] border-2 border-[var(--text-tertiary)]/40 bg-[var(--bg-secondary)]/40 p-2 shadow-sm">
        <div className="mx-auto mb-1.5 h-1 w-8 rounded-full bg-[var(--text-tertiary)]/40" />
        <div className="rounded-xl bg-[var(--bg-primary)] p-2">
          <p className="text-[8px] font-semibold text-[var(--text-primary)]">Presupuesto</p>
          <div className="mt-1.5 flex gap-1">
            {["Resumen", "Grupos", "Cuotas"].map((tab, i) => (
              <span
                key={tab}
                className={`rounded-full px-1.5 py-0.5 text-[6px] ${
                  i === 1
                    ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                    : "bg-[var(--bg-secondary)] text-[var(--text-secondary)]"
                }`}
              >
                {tab}
              </span>
            ))}
          </div>
          <div className="mt-2 space-y-1.5">
            {groups.map((group) => (
              <div key={group.label}>
                <div className="flex justify-between text-[6px] text-[var(--text-secondary)]">
                  <span>{group.label}</span>
                  <span>{group.pct}%</span>
                </div>
                <div className="mt-0.5 h-1 rounded-full bg-[var(--border-color)]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${group.pct}%`, backgroundColor: group.color }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 rounded-md border-2 border-[var(--color-primary)] px-1.5 py-1 text-[6px] text-[var(--color-primary-strong)]">
            Foco visible al navegar con teclado
          </div>
        </div>
      </div>
      <div className="space-y-2">
        {checks.map((check) => (
          <div
            key={check.label}
            className="flex items-center gap-2 text-[9px] text-[var(--text-secondary)]"
          >
            <span className="w-6 h-6 rounded-lg bg-[var(--color-primary)]/10 text-[var(--color-primary-strong)] flex items-center justify-center">
              <SymbolicIcon name={check.icon} size={12} />
            </span>
            {check.label}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── v1.10: Monthly budget plan with 20% umbrella ────── */

export function BudgetPlanV110Mockup() {
  const cards = [
    {
      label: "Necesidades · 50%",
      amount: "$1.500.000",
      meta: "101% · Excedido",
      width: "100%",
      color: "var(--color-danger)",
      metaClass: "text-[var(--color-danger-text)]",
    },
    {
      label: "Gustos · 30%",
      amount: "$900.000",
      meta: "65% · Restan $316.966",
      width: "65%",
      color: "var(--color-primary)",
      metaClass: "text-[var(--text-tertiary)]",
    },
  ];
  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Presupuesto</p>
          <p className="text-[10px] text-[var(--text-tertiary)]">
            Diciembre 2026 · Plan mensual · Montos en ARS
          </p>
        </div>
        <span className="rounded-lg bg-[var(--color-primary)] px-2.5 py-1 text-[9px] font-semibold text-[var(--color-on-primary)]">
          Editar plan
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-2.5"
          >
            <p className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
              {card.label}
            </p>
            <p className="mt-1 text-base font-bold tabular-nums text-[var(--text-primary)]">
              {card.amount}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border-color)]">
              <div
                className="h-full rounded-full"
                style={{ width: card.width, backgroundColor: card.color }}
              />
            </div>
            <p className={`mt-1.5 text-[9px] font-medium ${card.metaClass}`}>{card.meta}</p>
          </div>
        ))}
        <div className="rounded-xl border border-[var(--color-success)]/30 bg-[var(--color-success)]/5 p-2.5">
          <p className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
            Ahorro · 20%
          </p>
          <p className="mt-1 text-base font-bold tabular-nums text-[var(--text-primary)]">
            $600.000
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border-color)]">
            <div className="h-full w-[58%] rounded-full bg-[var(--color-success)]" />
          </div>
          <p className="mt-1.5 text-[9px] font-medium text-[var(--color-success-text)]">
            Asignado $350.000 · 58%
          </p>
          <div className="mt-2 space-y-1 border-t border-[var(--border-color)] pt-1.5 text-[8px] text-[var(--text-secondary)]">
            <div className="flex justify-between gap-2">
              <span>Ahorro/Inversión</span>
              <b className="tabular-nums text-[var(--text-primary)]">$150.000</b>
            </div>
            <div className="flex justify-between gap-2">
              <span>Adelantos · Créditos</span>
              <b className="tabular-nums text-[var(--text-primary)]">$200.000</b>
            </div>
          </div>
        </div>
      </div>
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9px] font-semibold text-[var(--text-primary)]">
            Editar plan · Distribuir Necesidades
          </span>
          <span className="text-[8px] text-[var(--text-tertiary)]">
            Asignado $1.460.000 de $1.500.000 · Sin asignar $40.000
          </span>
        </div>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
          {[
            ["Supermercado", "$348.100"],
            ["Delivery", "$147.900"],
            ["Combustible", "$224.500"],
          ].map(([name, amount]) => (
            <div
              key={name}
              className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-primary)] px-2 py-1.5 text-[8px]"
            >
              <span className="text-[var(--text-secondary)]">{name}</span>
              <span className="border-b border-dashed border-[var(--color-primary)] font-semibold tabular-nums text-[var(--text-primary)]">
                {amount}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-between text-[8px] text-[var(--text-tertiary)]">
          <span>Acumulado histórico del 20%: $1.250.000</span>
          <span className="rounded-full bg-[var(--bg-primary)] px-2 py-0.5">
            Meses pasados congelados
          </span>
        </div>
      </div>
    </div>
  );
}

/* ─── v1.10: Loans with advances and safe delete ──────── */

export function LoansV110Mockup() {
  return (
    <div className="grid gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4 sm:grid-cols-[1.25fr_0.85fr]">
      <div className="space-y-2.5">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[8px] uppercase tracking-wide text-[var(--text-tertiary)]">
                Hipotecario · Banco Galicia
              </p>
              <p className="text-sm font-semibold text-[var(--text-primary)]">$8.450.000</p>
            </div>
            <span className="rounded-full bg-green-500/10 px-2 py-0.5 text-[8px] font-semibold text-green-500">
              Activo
            </span>
          </div>
          <div className="mt-2.5 flex gap-1 text-[8px]">
            {["Cronograma", "Proyección", "Adelantos", "Datos"].map((tab, index) => (
              <span
                key={tab}
                className={`rounded-full px-2 py-0.5 ${
                  index === 2
                    ? "bg-[var(--color-primary)]/15 font-semibold text-[var(--color-primary-strong)]"
                    : "bg-[var(--bg-primary)] text-[var(--text-tertiary)]"
                }`}
              >
                {tab}
              </span>
            ))}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-color)] p-2.5">
            <p className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
              Último adelanto
            </p>
            <p className="mt-1 text-[11px] font-bold text-[var(--text-primary)]">
              $2.000.000 · reduce plazo
            </p>
            <p className="mt-1 text-[8px] text-[var(--text-secondary)]">
              Impacto: 4 cuotas anuladas · interés próximo período −$184.300
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-color)] p-2.5">
            <p className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
              Proyección
            </p>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between text-[8px]">
                <span className="text-[var(--text-secondary)]">Contractual</span>
                <span className="font-semibold text-[var(--text-primary)]">2039</span>
              </div>
              <div className="h-1 rounded-full bg-sky-500/60" />
              <div className="flex items-center justify-between text-[8px]">
                <span className="text-[var(--text-secondary)]">Real</span>
                <span className="font-semibold text-[var(--text-primary)]">2035</span>
              </div>
              <div className="h-1 w-4/5 rounded-full bg-emerald-500/70" />
            </div>
          </div>
        </div>
      </div>
      <div className="rounded-xl border border-[var(--color-danger)]/35 bg-[var(--bg-secondary)]/50 p-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-500/10 text-[var(--color-danger-text)]">
            <SymbolicIcon name="trash" size={14} />
          </span>
          <p className="text-[11px] font-semibold text-[var(--text-primary)]">Eliminar crédito</p>
        </div>
        <p className="mt-2 text-[8px] font-medium text-[var(--color-danger-text)]">
          Esta acción es permanente y no se puede deshacer.
        </p>
        <p className="mt-1.5 text-[8px] leading-relaxed text-[var(--text-secondary)]">
          Se borran cronograma, cuotas pagas, adelantos e instantáneas del crédito. Los adelantos
          dejan de contar en el 20% de Presupuesto.
        </p>
        <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-[var(--border-color)] px-2 py-1.5">
          <span className="mt-0.5 flex h-3 w-3 items-center justify-center rounded bg-[var(--color-primary)] text-[var(--color-on-primary)]">
            <SymbolicIcon name="check" size={8} />
          </span>
          <span className="text-[8px] text-[var(--text-secondary)]">
            Entiendo que se borran también las cuotas pagas y el historial.
          </span>
        </div>
        <div className="mt-2.5 flex justify-end gap-1.5">
          <span className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-[8px] text-[var(--text-secondary)]">
            Cancelar
          </span>
          <span className="rounded-lg bg-[var(--color-danger)] px-2 py-1 text-[8px] font-semibold text-white">
            Eliminar crédito
          </span>
        </div>
      </div>
    </div>
  );
}

/* ─── v1.10: Monthly HTML report ──────────────────────── */

export function ReportHtmlV110Mockup() {
  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Reporte mensual</p>
          <p className="text-[10px] text-[var(--text-tertiary)]">Diciembre 2026 · HTML inline</p>
        </div>
        <div className="flex items-center gap-1.5 text-[8px]">
          <span className="rounded-full bg-[var(--color-primary)]/15 px-2 py-0.5 font-semibold text-[var(--color-primary-strong)]">
            Resumen
          </span>
          <span className="rounded-full bg-[var(--bg-secondary)] px-2 py-0.5 text-[var(--text-secondary)]">
            Créditos
          </span>
          <span className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-[var(--text-secondary)]">
            Exportar HTML
          </span>
          <span className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-[var(--text-secondary)]">
            Imprimir
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Gastaste", "$2.093.942", "87% del presupuesto"],
          ["Ahorraste", "$350.000", "58% de la meta 20%"],
          ["Próximo mes", "$1.240.000", "reserva sugerida"],
        ].map(([label, value, detail]) => (
          <div
            key={label}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-2.5"
          >
            <p className="text-[8px] uppercase tracking-wide text-[var(--text-tertiary)]">
              {label}
            </p>
            <p className="mt-1 text-[12px] font-bold tabular-nums text-[var(--text-primary)]">
              {value}
            </p>
            <p className="mt-0.5 text-[8px] text-[var(--text-tertiary)]">{detail}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-color)] p-2.5">
          <p className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
            Qué cambió vs 3 meses
          </p>
          <p className="mt-1.5 text-[9px] leading-relaxed text-[var(--text-secondary)]">
            Delivery subió por tercer mes consecutivo. Supermercado cruzó el 100% por primera vez.
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-color)] p-2.5">
          <p className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
            Créditos · último adelanto
          </p>
          <p className="mt-1.5 text-[9px] font-semibold text-[var(--text-primary)]">
            $2.000.000 · cuota −$12.400 · 4 cuotas anuladas
          </p>
          <p className="mt-0.5 text-[8px] text-[var(--text-tertiary)]">
            Interés próximo período −$184.300
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── v1.10: Simpler actions and mobile ───────────────── */

export function SimpleActionsV110Mockup() {
  return (
    <div className="grid gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4 sm:grid-cols-2">
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-3">
        <p className="text-[10px] font-semibold text-[var(--text-primary)]">Gastos</p>
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-primary)] px-2.5 py-2">
          <div>
            <p className="text-[9px] font-medium text-[var(--text-primary)]">Supermercado</p>
            <p className="text-[8px] text-[var(--text-tertiary)]">12 dic · Caja de Ahorro</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-semibold tabular-nums text-[var(--text-primary)]">
              $12.500
            </span>
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
              ⋯
            </span>
          </div>
        </div>
        <div className="ml-auto mt-1.5 w-40 rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] p-1.5 text-[8px] text-[var(--text-secondary)] shadow-sm">
          {["Ver detalle", "Editar", "Cambiar categoría", "Cambiar cuenta"].map((item) => (
            <p key={item} className="rounded px-2 py-1">
              {item}
            </p>
          ))}
          <p className="rounded px-2 py-1 font-medium text-[var(--color-danger-text)]">Eliminar</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-3">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold text-[var(--text-primary)]">Nuevo gasto</p>
            <div className="flex gap-1 text-[8px]">
              <span className="rounded-full bg-[var(--color-primary)] px-2 py-0.5 font-semibold text-[var(--color-on-primary)]">
                Manual
              </span>
              <span className="rounded-full bg-[var(--bg-primary)] px-2 py-0.5 text-[var(--text-tertiary)]">
                Comprobante
              </span>
            </div>
          </div>
          <div className="mt-2 rounded-lg border border-[var(--color-primary)] bg-[var(--bg-primary)] px-2.5 py-2 text-base font-bold tabular-nums text-[var(--text-primary)]">
            $<span className="text-[var(--text-tertiary)]"> 0,00</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[8px] text-[var(--text-tertiary)]">
            <span>Más opciones · etiquetas · notas · cuotas</span>
            <span className="rounded-lg bg-[var(--color-primary)] px-2 py-1 text-[8px] font-semibold text-[var(--color-on-primary)]">
              Guardar
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[8px] text-[var(--text-secondary)]">
          {["Análisis", "Etiquetas y cuentas", "Más: Importar · Guía", "44 px targets"].map(
            (chip) => (
              <span
                key={chip}
                className="rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 px-2 py-1"
              >
                {chip}
              </span>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── v1.10: Telegram and Mini App alignment ──────────── */

export function TelegramV110Mockup() {
  return (
    <div className="grid items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4 sm:grid-cols-[1.1fr_0.9fr]">
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500/15 text-sky-500">
            <SymbolicIcon name="telegram" size={12} />
          </span>
          <span className="text-[9px] font-semibold text-[var(--text-primary)]">NikoFin</span>
        </div>
        <div className="mt-2 rounded-xl bg-[var(--bg-primary)] px-2.5 py-2 text-[9px] text-[var(--text-secondary)]">
          gasté 12.500 en supermercado
        </div>
        <div className="ml-6 mt-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2">
          <p className="text-[9px] font-semibold text-[var(--text-primary)]">
            Supermercado · $12.500
          </p>
          <p className="text-[8px] text-[var(--text-tertiary)]">Guardado · Alimentos</p>
          <div className="mt-1.5 flex gap-1.5 text-[8px]">
            <span className="rounded-lg border border-[var(--border-color)] px-2 py-0.5 text-[var(--text-secondary)]">
              Editar
            </span>
            <span className="rounded-lg border border-[var(--border-color)] px-2 py-0.5 text-[var(--text-secondary)]">
              Deshacer
            </span>
          </div>
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5 text-[8px] text-[var(--text-secondary)]">
          {["/presupuesto", "/gastos", "/cuotas", "/suscripciones", "/ayuda"].map((command) => (
            <span
              key={command}
              className="rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 px-2 py-1 font-mono"
            >
              {command}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Quick Summary", "Gastos + neto"],
            ["Quick Budget", "Promedio + proyección"],
            ["Quick Upcoming", "30 días + sin fecha"],
            ["Safe area", "Tokens y guía"],
          ].map(([title, detail]) => (
            <div
              key={title}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-2"
            >
              <p className="text-[8px] font-semibold text-[var(--text-primary)]">{title}</p>
              <p className="mt-0.5 text-[7px] text-[var(--text-tertiary)]">{detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── v1.10: Theme, receipts and security ─────────────── */

export function ThemeSecurityV110Mockup() {
  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--color-primary)]/15 text-[var(--color-primary-strong)]">
            <SymbolicIcon name="moon" size={12} />
          </span>
          <span className="text-[9px] font-semibold text-[var(--text-primary)]">
            Tema claro / oscuro en el header
          </span>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-[var(--bg-primary)] p-0.5 text-[8px]">
          <span className="flex items-center gap-1 rounded-full bg-[var(--color-primary)] px-2 py-0.5 text-[var(--color-on-primary)]">
            <SymbolicIcon name="sun" size={10} /> Claro
          </span>
          <span className="flex items-center gap-1 px-2 py-0.5 text-[var(--text-secondary)]">
            <SymbolicIcon name="moon" size={10} /> Oscuro
          </span>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-color)] p-3">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
              <SymbolicIcon name="card" size={12} />
            </span>
            <p className="text-[9px] font-semibold text-[var(--text-primary)]">Comprobante</p>
          </div>
          <p className="mt-2 text-[8px] text-[var(--text-secondary)]">
            Medio de pago detectado: <b className="text-[var(--text-primary)]">Caja de Ahorro</b>
          </p>
          <p className="mt-1 text-[8px] text-[var(--text-tertiary)]">
            Sin guardar dígitos de tarjeta en logs ni respuestas.
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-color)] p-3">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-red-500/10 text-[var(--color-danger-text)]">
              <SymbolicIcon name="lock" size={12} />
            </span>
            <p className="text-[9px] font-semibold text-[var(--text-primary)]">
              Credenciales de Inversiones
            </p>
          </div>
          <p className="mt-2 text-[8px] text-[var(--text-secondary)]">
            Cifradas en la base y fuera de la API admin/settings. Si estuvieron visibles, rotalas.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1 text-[7px] text-[var(--text-tertiary)]">
            <span className="rounded-full bg-[var(--bg-secondary)] px-1.5 py-0.5">
              IOL configurado
            </span>
            <span className="rounded-full bg-[var(--bg-secondary)] px-1.5 py-0.5">
              PPI configurado
            </span>
            <span className="rounded-full bg-[var(--bg-secondary)] px-1.5 py-0.5">Emails</span>
          </div>
        </div>
      </div>
    </div>
  );
}
