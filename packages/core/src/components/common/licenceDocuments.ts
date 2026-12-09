import { vadAssetPaths } from '../../services/vad/vadAssets'

export interface LicenceDocument {
  title: string
  /** A file the app ships, relative to its own page. */
  url: string
}

/**
 * The licence and notice files the iOS app ships. Its notices step (apps/mobile `notices:ios`, which
 * `sync:ios` runs) writes the first two into licenses/, and every build ships the voice detector's
 * licences beside the detector's files.
 */
export function licenceDocuments(): LicenceDocument[] {
  const documents = [
    { title: 'Third-party notices', url: 'licenses/THIRD-PARTY-NOTICES.txt' },
    { title: 'App licence', url: 'licenses/LICENSE.txt' }
  ]
  try {
    const voice = vadAssetPaths().baseAssetPath
    documents.push(
      { title: 'Voice detector licences', url: `${voice}LICENSES.txt` },
      { title: 'ONNX Runtime third-party notices', url: `${voice}ThirdPartyNotices.txt` }
    )
  } catch {
    // A build without the voice detector's files has no licences of theirs to show.
  }
  return documents
}
