export interface PowerRecommendation {
  lowPower: boolean;
  recommendedGpuLayers: number;
  orbParticleScale: number;
  reason: string;
}

/**
 * Lightweight low-power / thermal recommendation engine for iPhone 11 (A13, 4 GB RAM).
 * Zero extra native dependencies; integrates with user-toggled Low-Power Mode or future
 * native thermal callbacks.
 */
export function getPowerRecommendation(lowPowerMode: boolean): PowerRecommendation {
  if (lowPowerMode) {
    return {
      lowPower: true,
      recommendedGpuLayers: 0,
      orbParticleScale: 0.5,
      reason: 'Low-Power Guard active: GPU 0 (CPU), reduced orb animation, prefer smaller .gguf.',
    };
  }
  return {
    lowPower: false,
    recommendedGpuLayers: 16,
    orbParticleScale: 1.0,
    reason: 'Balanced A13 profile: GPU 16, n_ctx 1024, full 60fps orb.',
  };
}
