/** Literal paths let pack-assets check all eight files before any client is built. */
export const headFiles = new Map<string, string[]>([
  ['orb:jack', ['/assets/avatars/drawn/gaussian-01/jack.splat', '/assets/avatars/drawn/gaussian-02/jack.face']],
  ['orb:jane', ['/assets/avatars/drawn/gaussian-01/jane.splat', '/assets/avatars/drawn/gaussian-02/jane.face']],
  ['orb:john', ['/assets/avatars/drawn/gaussian-01/john.splat', '/assets/avatars/drawn/gaussian-02/john.face']],
  ['orb:sasha', ['/assets/avatars/drawn/gaussian-01/sasha.splat', '/assets/avatars/drawn/gaussian-02/sasha.face']]
])
