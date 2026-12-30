import { motion } from "framer-motion";
import type { AnalysisReport } from "@procab/engine";

function barColor(score: number): string {
  if (score >= 78) return "#16A34A";
  if (score >= 52) return "#FFD600";
  return "#E61E14";
}

function gradeLabel(score: number): string {
  if (score >= 88) return "SHARP";
  if (score >= 72) return "SOLID";
  if (score >= 52) return "NEEDS WORK";
  return "ROUGH";
}

function formatDomain(domain: string): string {
  return domain
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function ScorePanel({ report }: { report: AnalysisReport }) {
  const active = report.wordCount > 0;
  const overall = active ? report.scores.overall : 0;
  const stampBg = !active ? "#E8E3D9" : overall >= 72 ? "#16A34A" : overall >= 52 ? "#FFD600" : "#E61E14";
  const stampFg = !active || (overall >= 52 && overall < 72) ? "#0D0D0D" : "#FFFFFF";

  const metrics: readonly { key: keyof typeof report.scores; label: string }[] = [
    { key: "clarity", label: "Clarity" },
    { key: "precision", label: "Precision" },
    { key: "structure", label: "Structure" },
    { key: "actionability", label: "Actionable" },
  ];

  return (
    <div className="brutal-card rounded-2xl p-3.5">
      <div className="flex items-stretch gap-3.5">
        {/* Clean Rounded Score Badge */}
        <div
          className="relative flex w-[90px] shrink-0 flex-col items-center justify-center rounded-2xl border-[2.5px] border-[var(--ink)] py-2"
          style={{
            background: stampBg,
            color: stampFg,
            boxShadow: "2px 3px 0px #0D0D0D",
          }}
        >
          <motion.span
            key={overall}
            initial={{ scale: 0.9, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.16 }}
            className="font-display text-[32px] font-black leading-none tabular-nums"
          >
            {active ? overall : "--"}
          </motion.span>
          <span className="mt-1 font-mono text-[8.5px] font-black tracking-[0.08em]">
            {active ? gradeLabel(overall) : "READY"}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--paper)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--ink)]">
              {report.taskLabel}
            </span>
            {report.detectedDomains
              .filter((d) => formatDomain(d.domain).toLowerCase() !== report.taskLabel.toLowerCase())
              .slice(0, 2)
              .map((d) => (
                <span
                  key={d.domain}
                  className="rounded-full border border-[var(--ink)]/30 bg-[var(--paper-dim)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-soft)]"
                >
                  {formatDomain(d.domain)}
                </span>
              ))}
            {report.safeTokenSavings > 0 && (
              <span className="rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--red)] px-2 py-0.5 text-[10px] font-bold text-white">
                Save ~{report.safeTokenSavings} tok
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {metrics.map(({ key, label }) => {
              const val = active ? report.scores[key] : 0;
              return (
                <div key={key} className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span className="text-[var(--ink-soft)]">{label}</span>
                    <span className="font-mono tabular-nums text-[var(--ink)]">{active ? val : "--"}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--paper-dim)]">
                    <motion.div
                      className="h-full rounded-full"
                      initial={false}
                      animate={{ width: `${val}%`, backgroundColor: barColor(val) }}
                      transition={{ duration: 0.22 }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
