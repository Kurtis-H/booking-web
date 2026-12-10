// Turns a test's trace, as Jaeger's query API returns it, into a few lines a person
// can read in the test report: what the API did, what was slow and what failed.

type JaegerTag = { key: string; value: unknown };
export type JaegerSpan = {
  spanID: string;
  operationName: string;
  startTime: number; // microseconds
  duration: number; // microseconds
  tags?: JaegerTag[];
};
export type JaegerTrace = { traceID: string; spans: JaegerSpan[] };

/** A W3C traceparent for one test: every API call the test makes joins the same trace. */
export function newTraceparent(random: (bytes: number) => string): {
  traceId: string;
  header: string;
} {
  const traceId = random(16);
  return { traceId, header: `00-${traceId}-${random(8)}-01` };
}

const tag = (span: JaegerSpan, ...keys: string[]) =>
  span.tags?.find((t) => keys.includes(t.key))?.value;

function failed(span: JaegerSpan): boolean {
  if (tag(span, "error") === true || tag(span, "otel.status_code") === "ERROR") return true;
  const status = Number(tag(span, "http.response.status_code", "http.status_code"));
  return status >= 500;
}

const ms = (us: number) => `${(us / 1000).toFixed(1)} ms`;

export function summarize(trace: JaegerTrace, slowest = 5): string {
  const spans = [...trace.spans].sort((a, b) => a.startTime - b.startTime);
  if (!spans.length)
    return `Trace ${trace.traceID}: no spans. Did the API get the traceparent header?`;
  const requests = spans.filter(
    (s) => !/^(SELECT|INSERT|UPDATE|DELETE|WITH|BEGIN|COMMIT|ROLLBACK)\b/i.test(s.operationName),
  );
  const queries = spans.length - requests.length;
  const lines = [`Trace ${trace.traceID}: ${requests.length} API requests, ${queries} SQL queries`];
  const names = [...new Set(requests.map((s) => s.operationName))];
  lines.push(`Requests: ${names.slice(0, 12).join(", ")}${names.length > 12 ? ", ..." : ""}`);
  const errors = spans.filter(failed);
  if (errors.length) {
    lines.push("Failed in the API:");
    for (const s of errors) {
      const status = tag(s, "http.response.status_code", "http.status_code");
      lines.push(
        `  ${s.operationName}${status ? ` -> ${String(status)}` : ""} (${ms(s.duration)})`,
      );
    }
  }
  lines.push("Slowest:");
  for (const s of [...spans].sort((a, b) => b.duration - a.duration).slice(0, slowest)) {
    lines.push(`  ${ms(s.duration).padStart(9)}  ${s.operationName}`);
  }
  return lines.join("\n");
}
