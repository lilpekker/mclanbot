export function findEscalationStep(settings, warnCount) {
  return settings.warnEscalation.find((step) => step.warns === warnCount) ?? null;
}

export function describeEscalation(step) {
  return `${step.warns} uyari -> ${Math.round(step.durationMs / 60000)} dakika timeout`;
}
