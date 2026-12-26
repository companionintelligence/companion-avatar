import { lazy, type ComponentType } from 'react'

import type { OrbBodyName } from './orbCatalog'
import type { OrbBodyProps } from './orbUniforms'

/** The bodies a drawn avatar can have. Each one's shaders load when a visitor chooses it. */
export const ORB_BODIES: Readonly<Record<OrbBodyName, ComponentType<OrbBodyProps>>> = {
  neural: lazy(() => import('./bodies/NeuralHead')),
  ball: lazy(() => import('./bodies/BallBody')),
  hologram: lazy(() => import('./bodies/HologramBody')),
  liquid: lazy(() => import('./bodies/LiquidBody')),
  mark: lazy(() => import('./bodies/MarkBody')),
  swarm: lazy(() => import('./bodies/SwarmBody'))
}
