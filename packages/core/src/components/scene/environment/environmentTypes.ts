export type EnvironmentPreset = 'none' | 'datacenter-1970s' | 'retrofutura'

export const ENVIRONMENT_PRESETS: Record<EnvironmentPreset, string> = {
  'datacenter-1970s': '1970s mainframe hall (default)',
  none: 'Studio',
  retrofutura: 'Bay 07 · Night shift'
}
