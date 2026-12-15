export type EnvironmentPreset = 'none' | 'datacenter-1970s' | 'retrofutura'

export const ENVIRONMENT_PRESETS: Record<EnvironmentPreset, string> = {
  retrofutura: 'Bay 07 · Night shift',
  none: 'Studio (default)',
  'datacenter-1970s': '1970s Research Datacenter'
}
