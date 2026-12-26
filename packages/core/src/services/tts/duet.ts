/** Short, self-contained rehearsals. Either presenter can play either part. */
export const duetSources = ['orb:jane', 'orb:john', 'orb:sasha', 'orb:jack'] as const
export const rehearsals = [
  {
    title: 'The campaign handoff',
    lines: [
      'Our new designer starts tomorrow. Where should we begin?',
      'Show her the first sketch, before we changed the colors.',
      'The one with the orange sky?',
      'Exactly. That was the moment the whole campaign came together.'
    ]
  },
  {
    title: 'The night shift',
    lines: [
      'Did you hear that click behind us?',
      'The last tape just finished. We have a copy of every file.',
      'Even the photos from opening night?',
      'Every single one. Look for the picture with the paper hats.'
    ]
  }
] as const
